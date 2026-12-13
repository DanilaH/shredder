package com.danilah.shredder;

import static org.junit.Assert.*;
import android.app.Instrumentation;
import android.accessibilityservice.AccessibilityServiceInfo;
import android.app.UiAutomation;
import android.os.Build;
import android.view.accessibility.AccessibilityWindowInfo;
import android.os.SystemClock;
import android.view.InputDevice;
import android.view.MotionEvent;
import android.view.View;
import org.json.JSONArray;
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
        String status = evaluate(app, "JSON.stringify({focus:document.hasFocus(), visibility:document.visibilityState," +
                "host:window.ShredNative?.isAndroid, paused:window.ShredNative?.paused, " +
                "height:document.getElementById('board')?.getBoundingClientRect().height," +
                "progress:document.getElementById('progress')?.textContent," +
                "wallet:document.getElementById('wallet')?.textContent,events:window.inputLog})");
        StringBuilder nativeState = new StringBuilder();
        app.onActivity(activity -> {
            WebView web = find(activity.getWindow().getDecorView());
            nativeState.append("lifecycle=").append(activity.getLifecycle().getCurrentState())
                    .append(",windowFocus=").append(activity.hasWindowFocus())
                    .append(",viewFocus=").append(web != null && web.hasWindowFocus())
                    .append(",shown=").append(web != null && web.isShown())
                    .append(",choice=").append(activity.getSharedPreferences("shredder-host", 0).contains("choice-v1"));
        });
        fail("Timed out waiting for: " + expression + " / " + status + " / " + nativeState);
    }
    // A visible, interactive touch WebView need not own DOM keyboard focus.
    // Require focus on the actual Android window and a live, unpaused game.
    private static void foreground(ActivityScenario<MainActivity> app) throws Exception {
        until(app, "window.ShredNative?.isAndroid === true && document.visibilityState === 'visible' && " +
                "ShredNative.paused === false && document.getElementById('board').getBoundingClientRect().height>100");
        app.onActivity(activity -> {
            WebView web = find(activity.getWindow().getDecorView());
            assertNotNull(web);
            assertTrue("Activity lacks foreground focus", activity.hasWindowFocus());
            assertTrue("WebView not in the foreground", web.isShown() && web.hasWindowFocus());
        });
    }
    private static float[] hit(ActivityScenario<MainActivity> app, int kopecks) throws Exception {
        // Resolve the current item position from the saved tray. The final point
        // for a swipe lies on the belt, never in a service, dialog or ad lane.
        String target = evaluate(app, "(()=>{const data=Vault.open(localStorage,{economy:Economy.valid," +
                "collection:Collection.valid,consistent:Collection.consistent}).data;" +
                "const m=Economy.create(data.engine),s=m.snapshot();" +
                "const item=Machine.layout(s).find(i=>!i.rare&&i.kopecks===" + kopecks + ");" +
                "const r=document.getElementById('board').getBoundingClientRect();" +
                "return [(r.x+r.width*item.home.x/360)/innerWidth,(r.y+r.height*item.home.y/400)/innerHeight," +
                "(r.x+r.width*307/360)/innerWidth]})()");
        JSONArray position = new JSONArray(target);
        float rx=(float) position.getDouble(0), ry=(float) position.getDouble(1), rb=(float) position.getDouble(2);
        assertTrue(rx>0 && rx<1 && ry>0 && ry<1 && rb>rx && rb<1);
        float[] point=new float[3];
        app.onActivity(activity -> {
            assertTrue(activity.hasWindowFocus());
            WebView view=find(activity.getWindow().getDecorView());
            assertNotNull(view);
            int[] origin=new int[2];
            view.getLocationOnScreen(origin);
            point[0]=origin[0]+rx*view.getWidth();
            point[1]=origin[1]+ry*view.getHeight();
            point[2]=origin[0]+rb*view.getWidth();
        });
        return point;
    }
    private static void touch(Instrumentation test, float[] p, boolean swipe) {
        long down = SystemClock.uptimeMillis();
        int steps=swipe ? 8 : 1;
        for(int i=0; i<=steps; i++) {
            int action=i==0 ? MotionEvent.ACTION_DOWN : i==steps ? MotionEvent.ACTION_UP : MotionEvent.ACTION_MOVE;
            float x=swipe ? p[0]+(p[2]-p[0])*i/steps : p[0];
            MotionEvent event=MotionEvent.obtain(down, SystemClock.uptimeMillis(), action, x, p[1], 0);
            event.setSource(InputDevice.SOURCE_TOUCHSCREEN);
            try { test.sendPointerSync(event); } finally { event.recycle(); }
            if(swipe && i<steps) SystemClock.sleep(24);
        }
    }
    private static void credited(ActivityScenario<MainActivity> app, int remaining, int kopecks) throws Exception {
        until(app, "document.getElementById('progress').textContent==='" + remaining + "/14' && " +
                "Vault.open(localStorage,{economy:Economy.valid,collection:Collection.valid}).data.engine.walletKopecks===" +
                kopecks + " && document.getElementById('shelfCount').hidden");
    }

    private static boolean offlineChoice(AccessibilityNodeInfo root, StringBuilder seen) {
        if (root == null || !"com.danilah.shredder.debug".contentEquals(String.valueOf(root.getPackageName()))) {
            return false;
        }
        seen.append(root.getClassName()).append(":");
        for (AccessibilityNodeInfo node : root.findAccessibilityNodeInfosByViewId("android:id/button2")) {
            seen.append("negative(").append(node.isVisibleToUser()).append(",").append(node.isEnabled()).append(")");
            if (node.isVisibleToUser() && node.isEnabled() && node.isClickable() &&
                    "Без сервисов".equalsIgnoreCase(String.valueOf(node.getText()).trim()) &&
                    node.performAction(AccessibilityNodeInfo.ACTION_CLICK)) return true;
        }
        return false;
    }
    private static void refuse(Instrumentation test) {
        // Accessibility focus may remain in the game's virtual DOM after an
        // Activity recreation. Query active native windows, never a cached root.
        UiAutomation ui=test.getUiAutomation();
        AccessibilityServiceInfo info=ui.getServiceInfo();
        info.flags |= AccessibilityServiceInfo.FLAG_RETRIEVE_INTERACTIVE_WINDOWS |
                AccessibilityServiceInfo.FLAG_REPORT_VIEW_IDS;
        ui.setServiceInfo(info);
        long deadline = SystemClock.elapsedRealtime() + 20_000;
        StringBuilder seen=new StringBuilder();
        do {
            if (Build.VERSION.SDK_INT>=33) ui.clearCache();
            seen.setLength(0);
            for (AccessibilityWindowInfo win : ui.getWindows()) {
                if ((win.isActive() || win.isFocused()) && offlineChoice(win.getRoot(), seen)) return;
            }
            if (offlineChoice(ui.getRootInActiveWindow(),seen)) return;
            SystemClock.sleep(180);
        } while (SystemClock.elapsedRealtime() < deadline);
        fail("No exact offline choice in the active native dialog. Game windows: " + seen);
    }
    private static void open(ActivityScenario<MainActivity> app, String id) throws Exception {
        String button="document.getElementById('"+id+"')";
        until(app, "!!"+button+" && !"+button+".disabled && " + button + ".getBoundingClientRect().height>0 && "+
                "!document.getElementById('sheet').getAnimations().length");
        evaluate(app,button+".click()");
    }
    @Test public void bootDialogShopBackgroundAndRestart() throws Exception {
        Instrumentation test = InstrumentationRegistry.getInstrumentation();
        assertEquals("com.danilah.shredder.debug", test.getTargetContext().getPackageName());
        test.getTargetContext().getSharedPreferences("shredder-host", 0).edit().remove("choice-v1").commit();
        try (ActivityScenario<MainActivity> app = ActivityScenario.launch(MainActivity.class)) {
            refuse(test);
            foreground(app);
            assertEquals("\"https://appassets.androidplatform.net/index.html\"", evaluate(app, "location.href"));
            assertEquals("false", evaluate(app, "ShredNative.available('rewarded')"));
            assertEquals("false", evaluate(app, "ShredNative.available('interstitial')"));
            // Let the first drop settle in game time, including slow software rendering.
            until(app, "document.getElementById('progress').textContent==='14/14'");
            SystemClock.sleep(1600);
            evaluate(app, "window.inputLog=[];['pointerdown','pointerup','keydown','click'].forEach(t=>" +
                    "document.getElementById('board').addEventListener(t,e=>" +
                    "inputLog.push([e.type,e.detail,e.pointerType||'',e.isTrusted,e.key||''])))");
            touch(test, hit(app, 100), false);
            credited(app, 13, 100);
            // A compatibility-click guard must never throttle two actual contacts.
            float[] second = hit(app, 200), third = hit(app, 10);
            touch(test, second, false);
            SystemClock.sleep(80);
            touch(test, third, false);
            credited(app, 11, 310);
            touch(test, hit(app, 50), true);
            credited(app, 10, 360);
            until(app, "Vault.open(localStorage,{economy:Economy.valid,collection:Collection.valid}).data.record.conveyor===4");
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
            until(app, "window.testPaused===true && window.testResumed===true && !window.ShredNative.paused");
            foreground(app);
            app.recreate();
            foreground(app);
            // The restored game must be actionable, not merely a drawn frame.
            open(app, "settingsBtn");
            until(app, "!document.getElementById('modal').hidden");
            assertEquals("true", evaluate(app, "ShredNative.__back()"));
            until(app, "document.getElementById('modal').hidden");
            credited(app, 10, 360);
            until(app, "localStorage.getItem('android.smoke') === 'persistent'");
            evaluate(app, "localStorage.removeItem('android.smoke')");
            // Follow the same route as a returning player, after the new host
            // has finished its startup handshake. Never invoke the SDK directly.
            until(app, "document.readyState==='complete' && !ShredNative.paused");
            open(app, "settingsBtn");
            open(app, "openPrivacy");
            open(app, "nativePrivacy");
            until(app, "window.ShredNative.paused === true");
            refuse(test);
            foreground(app);
            assertFalse(test.getTargetContext().getSharedPreferences("shredder-host", 0).getBoolean("ads",true));
            assertEquals("false", evaluate(app, "ShredNative.available('rewarded')"));
        }
    }
}
