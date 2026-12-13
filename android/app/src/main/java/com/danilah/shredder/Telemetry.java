package com.danilah.shredder;

import android.app.Activity;
import java.util.Arrays;
import java.util.HashMap;
import java.util.HashSet;
import java.util.Iterator;
import java.util.Map;
import java.util.Set;
import org.json.JSONObject;
import io.appmetrica.analytics.AppMetrica;
import io.appmetrica.analytics.AppMetricaConfig;

/** Never forward arbitrary JSON, save payloads, error messages or receipt IDs. */
final class Telemetry {
    private static final Set<String> EVENTS = new HashSet<>(Arrays.asList(
        "app_start", "first_action", "batch_clear", "refill", "upgrade", "collection_find",
        "collection_claim", "stage_open", "prestige", "boost_claim", "offline_claim",
        "save_recovery", "ad_result", "ad_offer", "ad_choice"));
    private static final Set<String> FUNNEL_EVENTS = new HashSet<>(Arrays.asList(
        "ad_offer", "ad_choice", "ad_result", "boost_claim"));
    private static final Set<String> FUNNEL_STATES = new HashSet<>(Arrays.asList(
        "accepted", "declined", "pending", "granted", "cancelled", "closed", "failed", "error", "unavailable"));
    private static final Set<String> NUMBERS = new HashSet<>(Arrays.asList(
        "wave", "stage", "count", "level", "elapsed", "amount"));
    private static final Set<String> TOKENS = new HashSet<>(Arrays.asList(
        "direct", "belt", "conveyor", "feed", "drag", "tap", "auto", "manual", "idle",
        "press", "issuance", "drive", "grip", "reach", "hopper", "banknote", "coin", "rare",
        "batch_clear", "press_boost", "shredder_turbo", "rewarded", "interstitial", "banner",
        "shown", "closed", "error", "failed", "unavailable", "granted", "cancelled",
        "ok", "recovered", "primary", "backup", "migrated", "reset", "loaded"));
    private static boolean activated;
    private final Activity activity;
    private boolean enabled, session;
    Telemetry(Activity activity) { this.activity = activity; }

    void enable(boolean allowed) {
        if (BuildConfig.METRICA.isEmpty()) return;
        try {
            if (allowed && !activated) {
                AppMetrica.activate(activity.getApplicationContext(),
                    AppMetricaConfig.newConfigBuilder(BuildConfig.METRICA)
                        .withLocationTracking(false).withAdvIdentifiersTracking(false)
                        .withCrashReporting(false).withNativeCrashReporting(false)
                        .withAnrMonitoring(false).withRevenueAutoTrackingEnabled(false)
                        .withAppOpenTrackingEnabled(false).withSessionsAutoTrackingEnabled(false)
                        .withDataSendingEnabled(true).build());
                activated = true;
            }
            if (!allowed) foreground(false);
            if (activated) AppMetrica.setDataSendingEnabled(allowed);
            enabled = allowed && activated;
        } catch (RuntimeException | LinkageError unavailable) {
            enabled = false;
        }
    }
    void foreground(boolean active) {
        if (active == session || !enabled) return;
        try {
            if (active) AppMetrica.resumeSession(activity);
            else AppMetrica.pauseSession(activity);
            session = active;
        } catch (RuntimeException | LinkageError unavailable) { enabled = false; }
    }
    static boolean accepts(String name) { return EVENTS.contains(name); }
    static Object clean(String key, Object value) {
        if (NUMBERS.contains(key) && value instanceof Number) {
            double n = ((Number)value).doubleValue();
            return n >= 0 && n <= 1e15 ? ((Number)value).longValue() : null;
        }
        if (("type".equals(key) || "placement".equals(key) || "status".equals(key) ||
                "route".equals(key)) && value instanceof String && TOKENS.contains(value)) return value;
        return null;
    }
    static boolean isAdFunnel(String event) { return FUNNEL_EVENTS.contains(event); }
    static Object cleanForEvent(String event, String key, Object value) {
        if (!isAdFunnel(event)) return clean(key, value);
        if ("placement".equals(key) && value instanceof String) {
            String placement = (String) value;
            return AdGate.rewardedPlacement(placement) || AdGate.BATCH.equals(placement) ? value : null;
        }
        if ("status".equals(key)) return FUNNEL_STATES.contains(value) ? value : null;
        if ("wave".equals(key) || "stage".equals(key) || "elapsed".equals(key)) return clean(key, value);
        return null;
    }
    void event(String name, JSONObject raw) {
        if (!enabled || !accepts(name)) return;
        Map<String,Object> fields = new HashMap<>();
        if (raw != null) {
            for (Iterator<String> it = raw.keys(); it.hasNext();) {
                String key = it.next();
                Object value = cleanForEvent(name, key, raw.opt(key));
                if (value != null) fields.put(key, value);
            }
        }
        try { AppMetrica.reportEvent(name, fields); }
        catch (RuntimeException | LinkageError unavailable) { enabled = false; }
    }
}
