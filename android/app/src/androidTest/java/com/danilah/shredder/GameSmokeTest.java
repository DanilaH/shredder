package com.danilah.shredder;

import static org.junit.Assert.*;
import android.app.Instrumentation;
import android.os.SystemClock;
import android.view.View;
import android.view.ViewGroup;
import android.view.accessibility.AccessibilityNodeInfo;
import android.webkit.WebView;
import androidx.lifecycle.Lifecycle;
import androidx.test.core.app.ActivityScenario;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.platform.app.InstrumentationRegistry;
import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.TimeUnit;
import org.junit.Test;
import org.junit.runner.RunWith;

/** Run on a disposable emulator only. Does not request or click ads. */
@RunWith(AndroidJUnit4.class)
public class GameSmokeTest {
    private static WebView find(View v) {
        if (v instanceof WebView) return (WebView) v;
        if (v instanceof ViewGroup) {
            ViewGroup group = (ViewGroup) v;
            for (int i = 0; i < group.getChildCount(); i++) {
                WebView web = find(group.getChildAt(i));
                if (web != null) return web;
            }
        }
        return null;
    }

    private static String evaluate(ActivityScenario<MainActivity> app, String expression) throws Exception {
        ArrayBlockingQueue<String> answer = new ArrayBlockingQueue<>(1);
        app.onActivity(activity -> {
            WebView web = find(activity.getWindow().getDecorView());
            assertNotNull("Game WebView is missing", web);
            web.evaluateJavascript(expression, answer::offer);
        });
        return answer.poll(15, TimeUnit.SECONDS);
    }
    private static void until(ActivityScenario<MainActivity> app, String expression) throws Exception {
        long deadline = SystemClock.elapsedRealtime() + 45_000;
        do {
            if ("true".equals(evaluate(app, expression))) return;
            SystemClock.sleep(100);
        } while (SystemClock.elapsedRealtime() < deadline);
        fail("Timed out waiting for: " + expression);
    }
    private static void refuse(Instrumentation test) {
        long deadline = SystemClock.elapsedRealtime() + 55_000;
        do {
            AccessibilityNodeInfo root = test.getUiAutomation().getRootInActiveWindow();
            if (root != null) {
                for (AccessibilityNodeInfo node : root.findAccessibilityNodeInfosByText("Без сервисов")) {
                    if (node.performAction(AccessibilityNodeInfo.ACTION_CLICK)) return;
                }
            }
            SystemClock.sleep(100);
        } while (SystemClock.elapsedRealtime() < deadline);
        fail("The native consent dialog did not offer an offline path");
    }

    @Test public void bootDialogShopBackgroundAndRestart() throws Exception {
        Instrumentation test = InstrumentationRegistry.getInstrumentation();
        assertEquals("com.danilah.shredder.debug", test.getTargetContext().getPackageName());
        test.getTargetContext().getSharedPreferences("shredder-host", 0).edit().remove("choice-v1").commit();
        try (ActivityScenario<MainActivity> app = ActivityScenario.launch(MainActivity.class)) {
            refuse(test);
            until(app, "window.ShredNative?.isAndroid === true && document.hasFocus() && window.ShredNative?.paused === false && " +
                    "document.getElementById('board').getBoundingClientRect().height > 100");
            assertEquals("\"https://appassets.androidplatform.net/index.html\"", evaluate(app, "location.href"));
            assertEquals("false", evaluate(app, "ShredNative.available('rewarded')"));
            assertEquals("false", evaluate(app, "ShredNative.available('interstitial')"));
            // Exercise the board's accessible activation path after the staggered first drop.
            evaluate(app, "window.beforeCut=document.getElementById('progress').textContent");
            until(app, "(()=>{if(document.getElementById('progress').textContent!==window.beforeCut) " +
                    "return true;document.getElementById('board').click();return false;})()");
            evaluate(app, "document.getElementById('shopBtn').click()");
            until(app, "!document.getElementById('modal').hidden");
            assertEquals("true", evaluate(app, "ShredNative.__back()"));
            until(app, "document.getElementById('modal').hidden");
            evaluate(app, "window.testPaused=false; window.testResumed=false; " +
                    "addEventListener('shred:pause',()=>window.testPaused=true);" +
                    "addEventListener('shred:resume',()=>window.testResumed=true);" +
                    "localStorage.setItem('android.smoke','persistent')");
            app.moveToState(Lifecycle.State.CREATED);
            app.moveToState(Lifecycle.State.RESUMED);
            until(app, "window.testPaused===true && window.testResumed===true && document.hasFocus() && !window.ShredNative.paused");
            app.recreate();
            until(app, "document.hasFocus() && window.ShredNative?.paused === false && window.ShredNative?.isAndroid === true && " +
                    "localStorage.getItem('android.smoke') === 'persistent'");
            evaluate(app, "localStorage.removeItem('android.smoke')");
            evaluate(app, "ShredNative.privacy()");
            refuse(test);
            until(app, "document.hasFocus() && window.ShredNative?.paused === false && !ShredNative.available('rewarded')");
        }
    }
}
