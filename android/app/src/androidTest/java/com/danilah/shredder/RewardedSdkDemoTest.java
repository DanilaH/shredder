package com.danilah.shredder;

import android.app.Instrumentation;
import android.content.Context;
import android.content.SharedPreferences;
import android.os.Build;
import android.os.SystemClock;
import android.view.KeyEvent;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.WebView;
import androidx.test.core.app.ActivityScenario;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.platform.app.InstrumentationRegistry;
import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.TimeUnit;
import org.json.JSONObject;
import org.junit.Test;
import org.junit.runner.RunWith;
import static org.junit.Assert.*;
import static org.junit.Assume.assumeTrue;

/** Opt-in vendor demo, never run against a live unit and never tap the creative. */
@RunWith(AndroidJUnit4.class)
public class RewardedSdkDemoTest {
    @Test public void vendorCallbacksReachPackagedBridge() throws Exception {
        String mode = InstrumentationRegistry.getArguments().getString("sdkDemo", "");
        assumeTrue("Enable only with sdkDemo=complete or sdkDemo=cancel",
            "complete".equals(mode) || "cancel".equals(mode));
        Instrumentation test = InstrumentationRegistry.getInstrumentation();
        Context target = test.getTargetContext();
        assertTrue(BuildConfig.DEBUG);
        assertEquals("com.danilah.shredder.debug", target.getPackageName());
        assertEquals("demo-banner-yandex", BuildConfig.BANNER_ID);
        assertEquals("demo-interstitial-yandex", BuildConfig.INTERSTITIAL_ID);
        assertEquals("demo-rewarded-yandex", BuildConfig.REWARDED_ID);
        assertEquals("", BuildConfig.METRICA);
        assertTrue("Run only on an Android Emulator", Build.HARDWARE.contains("ranchu") ||
            Build.HARDWARE.contains("goldfish"));

        SharedPreferences prefs = target.getSharedPreferences("shredder-host", Context.MODE_PRIVATE);
        assertFalse("This opt-in test requires a fresh disposable app install", prefs.contains("choice-v1"));
        assertNull(RewardReceipt.read(prefs));
        // Opt-in is a fixture on this isolated test installation, never on a
        // user's device or normal CI run.
        assertTrue(prefs.edit().putBoolean("choice-v1", true)
            .putBoolean("ads", true).putBoolean("analytics", false).commit());
        try (ActivityScenario<MainActivity> app = ActivityScenario.launch(MainActivity.class)) {
            until(app, "window.ShredNative?.available('rewarded')===true", 75_000);
            assertEquals("true", evaluate(app, "window.demoOutcome=null;" +
                "ShredNative.rewarded('shredder_turbo').then(ok=>{" +
                "  demoOutcome={ok,receipt:ShredNative.pendingReward()};" +
                "});ShredNative.paused"));
            if ("cancel".equals(mode)) {
                SystemClock.sleep(1500);
                assertNull("No receipt while the ad owns the screen", RewardReceipt.read(prefs));
                test.sendKeyDownUpSync(KeyEvent.KEYCODE_BACK);
            }
            // For complete mode, the operator waits for the demo to finish and
            // uses only the SDK's normal close control in the emulator.
            until(app, "!!window.demoOutcome && !ShredNative.paused", 110_000);
            JSONObject result = new JSONObject(evaluate(app, "window.demoOutcome"));
            assertEquals("complete".equals(mode), result.getBoolean("ok"));
            if ("complete".equals(mode)) {
                JSONObject earned = result.getJSONObject("receipt");
                RewardReceipt parsed = RewardReceipt.decode(earned.getString("id"), earned.getString("placement"));
                assertNotNull(parsed);
                assertEquals(AdGate.TURBO, parsed.placement);
            } else {
                assertTrue(result.isNull("receipt"));
                assertNull(RewardReceipt.read(prefs));
            }

            until(app, "!document.getElementById('sheet').getAnimations().length && !ShredNative.paused", 5000);
            evaluate(app, "document.getElementById('settingsBtn').click()");
            until(app, "!document.getElementById('modal').hidden", 5000);
            test.sendKeyDownUpSync(KeyEvent.KEYCODE_BACK);
            until(app, "document.getElementById('modal').hidden && !ShredNative.paused", 5000);
        } finally {
            prefs.edit().remove("choice-v1").remove("ads").remove("analytics")
                .remove("unclaimed").remove("unclaimed-placement").commit();
        }
    }
    private static WebView find(View root) {
        if (root instanceof WebView) return (WebView) root;
        if (root instanceof ViewGroup) {
            ViewGroup group = (ViewGroup) root;
            for (int i = 0; i < group.getChildCount(); i++) {
                WebView found = find(group.getChildAt(i));
                if (found != null) return found;
            }
        }
        return null;
    }
    private static String evaluate(ActivityScenario<MainActivity> app, String expression) throws Exception {
        ArrayBlockingQueue<String> queue = new ArrayBlockingQueue<>(1);
        app.onActivity(activity -> {
            WebView web = find(activity.getWindow().getDecorView());
            assertNotNull(web);
            web.evaluateJavascript(expression, queue::offer);
        });
        return queue.poll(4, TimeUnit.SECONDS);
    }
    private static void until(ActivityScenario<MainActivity> app, String expression, long timeout) throws Exception {
        long until = SystemClock.elapsedRealtime() + timeout;
        do {
            if ("true".equals(evaluate(app, expression))) return;
            SystemClock.sleep(200);
        } while (SystemClock.elapsedRealtime() < until);
        fail("Demo did not establish: " + expression);
    }
}
