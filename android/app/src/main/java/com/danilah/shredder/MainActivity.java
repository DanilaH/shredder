package com.danilah.shredder;

import android.annotation.SuppressLint;
import androidx.annotation.RequiresApi;
import androidx.activity.ComponentActivity;
import androidx.activity.OnBackPressedCallback;
import android.app.AlertDialog;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.view.View;
import android.view.WindowInsets;
import android.view.WindowManager;
import android.webkit.CookieManager;
import android.webkit.JavascriptInterface;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.widget.CheckBox;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import android.widget.Toast;
import org.json.JSONException;
import org.json.JSONObject;

public final class MainActivity extends ComponentActivity implements AdController.Host {
    private static final int SURFACE = 0xff291d27;
    private static final String CHOICE = "choice-v1";
    private final Handler ui = new Handler(Looper.getMainLooper());
    private SharedPreferences prefs;
    private LinearLayout root;
    private WebView web;
    private AdController ads;
    private Telemetry telemetry;
    private boolean ready, resumed, prompting, destroyed;
    private String previous = "";
    private long hapticAt;
    private int dp(int n) { return Math.round(n * getResources().getDisplayMetrics().density); }

    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        prefs = getSharedPreferences("shredder-host", MODE_PRIVATE);
        telemetry = new Telemetry(this);
        root = column();
        root.setBackgroundColor(SURFACE);
        setContentView(root);
        configureInsets();
        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override public void handleOnBackPressed() { gameBack(); }
        });
        try {
            web = new WebView(this);
            configureWeb();
            root.addView(web, new LinearLayout.LayoutParams(-1, 0, 1f));
            FrameLayout lane = new FrameLayout(this);
            lane.setVisibility(View.GONE);
            lane.setPadding(0, dp(6), 0, 0);
            lane.setBackgroundColor(SURFACE);
            root.addView(lane, new LinearLayout.LayoutParams(-1, dp(56)));
            ads = new AdController(this, prefs, lane, this);
            root.addOnLayoutChangeListener((v,l,t,r,b,ol,ot,or,ob) -> viewport());
            web.loadUrl(LocalGame.START);
            ui.postDelayed(() -> { if (!ready && !destroyed && !isFinishing()) failed(); }, BuildConfig.DEBUG ? 45_000 : 20_000);
        } catch (RuntimeException | LinkageError unavailable) {
            failed();
        }
    }

    private LinearLayout column() {
        LinearLayout view = new LinearLayout(this);
        view.setOrientation(LinearLayout.VERTICAL);
        return view;
    }
    private void failed() {
        if (destroyed || isFinishing() || prompting) return;
        prompting = true;
        sync();
        new AlertDialog.Builder(this).setTitle(R.string.launch_error_title)
            .setMessage(R.string.launch_error)
            .setPositiveButton(R.string.retry, (dialog, which) -> recreate())
            .setNegativeButton(R.string.close, (dialog, which) -> finish())
            .setCancelable(false).show();
    }

    @SuppressWarnings("deprecation")
    private void configureInsets() {
        if (Build.VERSION.SDK_INT >= 30) getWindow().setDecorFitsSystemWindows(false);
        else getWindow().getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN |
                View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_LAYOUT_STABLE);
        if (Build.VERSION.SDK_INT < 35) {
            getWindow().setStatusBarColor(Color.TRANSPARENT);
            getWindow().setNavigationBarColor(Color.TRANSPARENT);
        }
        if (Build.VERSION.SDK_INT >= 28) {
            WindowManager.LayoutParams p = getWindow().getAttributes();
            p.layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
            getWindow().setAttributes(p);
        }
        root.setOnApplyWindowInsetsListener((v, insets) -> {
            int l, t, r, b;
            if (Build.VERSION.SDK_INT >= 30) {
                android.graphics.Insets safe = insets.getInsetsIgnoringVisibility(
                        WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout());
                l = safe.left; t = safe.top; r = safe.right; b = safe.bottom;
            } else {
                l = insets.getStableInsetLeft(); t = insets.getStableInsetTop();
                r = insets.getStableInsetRight(); b = insets.getStableInsetBottom();
                if (Build.VERSION.SDK_INT >= 28 && insets.getDisplayCutout() != null) {
                    l = Math.max(l, insets.getDisplayCutout().getSafeInsetLeft());
                    t = Math.max(t, insets.getDisplayCutout().getSafeInsetTop());
                    r = Math.max(r, insets.getDisplayCutout().getSafeInsetRight());
                    b = Math.max(b, insets.getDisplayCutout().getSafeInsetBottom());
                }
            }
            v.setPadding(l, t, r, b);
            v.post(this::viewport);
            // Android owns all outer insets. Do not subtract the same bars in CSS.
            return Build.VERSION.SDK_INT >= 30 ? WindowInsets.CONSUMED :
                    insets.consumeStableInsets().consumeSystemWindowInsets();
        });
        root.requestApplyInsets();
    }
    private void viewport() {
        if (ads != null && !destroyed) ads.viewport(
            root.getWidth() - root.getPaddingLeft() - root.getPaddingRight(),
            root.getHeight() - root.getPaddingTop() - root.getPaddingBottom());
    }

    @SuppressLint("SetJavaScriptEnabled")
    @SuppressWarnings("deprecation")
    private void configureWeb() {
        WebView.setWebContentsDebuggingEnabled(BuildConfig.DEBUG);
        web.setBackgroundColor(SURFACE);
        web.setOverScrollMode(View.OVER_SCROLL_NEVER);
        web.setVerticalScrollBarEnabled(false);
        web.setHorizontalScrollBarEnabled(false);
        if (Build.VERSION.SDK_INT >= 26) web.setImportantForAutofill(View.IMPORTANT_FOR_AUTOFILL_NO_EXCLUDE_DESCENDANTS);
        WebSettings settings = web.getSettings();
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setAllowFileAccessFromFileURLs(false);
        settings.setAllowUniversalAccessFromFileURLs(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setJavaScriptCanOpenWindowsAutomatically(false);
        settings.setSupportMultipleWindows(false);
        settings.setTextZoom(100); // Web layout owns sizing; no implicit double scaling.
        settings.setDomStorageEnabled(true);
        settings.setJavaScriptEnabled(true);
        CookieManager.getInstance().setAcceptThirdPartyCookies(web, false);
        web.setWebViewClient(new LocalGame(getAssets()) {
            @Override @RequiresApi(26)
            public boolean onRenderProcessGone(WebView lost, RenderProcessGoneDetail detail) {
                if (lost == web) {
                    ready = false;
                    root.removeView(lost);
                    lost.destroy();
                    web = null;
                    failed();
                }
                return true;
            }
        });
        web.addJavascriptInterface(new Bridge(), "ShredHost");
    }

    public final class Bridge {
        @JavascriptInterface public void postMessage(String value) {
            if (value == null || value.length() > 2048) return;
            ui.post(() -> {
                if (web == null || destroyed || !LocalGame.START.equals(web.getUrl())) return;
                try { message(new JSONObject(value)); }
                catch (JSONException malformed) { /* Ignore invalid bridge data. */ }
            });
        }
    }

    private void message(JSONObject message) throws JSONException {
        String op = message.getString("op");
        if ("ready".equals(op) && !ready) {
            ready = true;
            viewport();
            if (prefs.contains(CHOICE)) applyConsent();
            syncAfterAttach();
            return;
        }
        if (!ready) return;
        switch (op) {
            case "sync": previous = ""; changed(); break;
            case "show":
                String kind = message.getString("kind");
                if (AdGate.REWARD.equals(kind) || AdGate.BREAK.equals(kind)) {
                    ads.show(message.getInt("id"), kind, message.getString("placement"));
                }
                break;
            case "ack": ads.ack(message.getString("id")); break;
            case "banner": ads.banner(message.getBoolean("show")); break;
            case "privacy": if (interactive() && !ads.displaying()) privacy(); break;
            case "track":
                String name = message.getString("name");
                // The two consents remain independent. A recovered local ad
                // entitlement after ad opt-out must not produce funnel telemetry.
                if (!Telemetry.isAdFunnel(name) || ads.optedIn()) telemetry.event(name, message.optJSONObject("params"));
                break;
            case "haptic":
                long now = SystemClock.elapsedRealtime();
                if (interactive() && !ads.displaying() && now - hapticAt >= 40) {
                    hapticAt = now;
                    web.performHapticFeedback(ImpactHaptic.kind(message.optString("kind"), Build.VERSION.SDK_INT));
                }
                break;
            default: break;
        }
    }

    // A recreated Activity can inherit a focused window without receiving a
    // new focus transition. A cached callback flag can leave a restored game
    // paused forever. Query the attached window, not the DOM keyboard focus.
    private boolean interactive() {
        return ready && resumed && !prompting && !destroyed && hasWindowFocus();
    }
    private void syncAfterAttach() {
        sync();
        if (web == null || destroyed) return;
        web.postOnAnimation(() -> {
            if (destroyed || web == null || !resumed || !ready) return;
            // Re-send once after layout, when the new document and its view
            // have both attached. A pending dialog or ad continues to block.
            previous = "";
            sync();
        });
    }
    private void sync() {
        if (!ready || destroyed || ads == null) return;
        if (interactive() && !prefs.contains(CHOICE)) { privacy(); return; }
        ads.foreground(interactive());
        telemetry.foreground(interactive() && !ads.displaying());
        changed();
    }
    @Override public void changed() {
        if (destroyed || !ready || web == null) return;
        boolean runningAd = ads.displaying();
        boolean paused = !interactive() || runningAd;
        RewardReceipt pending = ads.pending();
        String packet = "{op:'state',paused:" + paused + ",adPending:" + runningAd
             + ",rewarded:" + ads.available(AdGate.REWARD)
             + ",interstitial:" + ads.available(AdGate.BREAK)
             + ",receipt:" + JSONObject.quote(pending == null ? "" : pending.id)
             + ",receiptPlacement:" + JSONObject.quote(pending == null ? "" : pending.placement) + "}";
        if (!previous.equals(packet)) { previous = packet; send(packet); }
    }
    @Override public void result(int id, String kind, String placement, boolean ok, String receipt) {
        if (destroyed || !ready || web == null) return;
        send("{op:'result',id:" + id + ",kind:" + JSONObject.quote(kind) + ",ok:" + ok +
            ",placement:" + JSONObject.quote(placement) + ",receipt:" + JSONObject.quote(receipt) + "}");
    }
    @Override public void acknowledged(String id, boolean ok) {
        if (destroyed || !ready || web == null) return;
        send("{op:'ack',id:" + JSONObject.quote(id) + ",ok:" + ok + "}");
    }
    private void send(String packet) {
        web.evaluateJavascript("window.ShredNative && window.ShredNative.__receive(" + packet + ")", null);
    }

    private void applyConsent() {
        telemetry.enable(prefs.getBoolean("analytics", false));
        ads.consent(prefs.getBoolean("ads", false));
    }
    private void privacy() {
        prompting = true;
        sync();
        ScrollView scroll = new ScrollView(this);
        LinearLayout choices = column();
        choices.setPadding(dp(22), dp(10), dp(22), dp(8));
        scroll.addView(choices);
        TextView notice = new TextView(this);
        boolean test = BuildConfig.METRICA.isEmpty();
        notice.setText(getString(R.string.privacy_description,
                getString(test ? R.string.privacy_demo : R.string.privacy_full)));
        notice.setTextSize(15);
        choices.addView(notice);
        CheckBox adChoice = new CheckBox(this);
        adChoice.setText(R.string.allow_ads);
        adChoice.setChecked(prefs.getBoolean("ads", false));
        choices.addView(adChoice);
        CheckBox stats = new CheckBox(this);
        stats.setText(R.string.allow_stats);
        stats.setChecked(!test && prefs.getBoolean("analytics", false));
        if (!test) choices.addView(stats);
        if (!BuildConfig.PRIVACY_URL.isEmpty()) {
            android.widget.Button more = new android.widget.Button(this);
            more.setText(R.string.privacy_policy);
            more.setOnClickListener(view -> {
                try { startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(BuildConfig.PRIVACY_URL))); }
                catch (ActivityNotFoundException | SecurityException unavailable) {
                    Toast.makeText(this, BuildConfig.PRIVACY_URL, Toast.LENGTH_LONG).show();
                }
            });
            choices.addView(more);
        }
        new AlertDialog.Builder(this).setTitle(R.string.privacy_title).setView(scroll)
            .setPositiveButton(R.string.privacy_save, (dialog, which) -> decide(adChoice.isChecked(), stats.isChecked()))
            .setNegativeButton(R.string.privacy_off, (dialog, which) -> decide(false, false))
            .setCancelable(false).show();
    }
    private void decide(boolean adsAllowed, boolean analyticsAllowed) {
        boolean firstChoice = !prefs.contains(CHOICE);
        prefs.edit().putBoolean(CHOICE, true).putBoolean("ads", adsAllowed)
            .putBoolean("analytics", analyticsAllowed).apply();
        applyConsent();
        if (firstChoice && analyticsAllowed) telemetry.event("app_start", null);
        prompting = false;
        sync();
    }

    @Override public void onWindowFocusChanged(boolean value) {
        super.onWindowFocusChanged(value);
        sync();
    }
    @Override protected void onResume() {
        super.onResume();
        resumed = true;
        if (web != null) web.onResume();
        syncAfterAttach();
    }
    @Override protected void onPause() {
        resumed = false;
        sync();
        if (web != null) web.onPause();
        super.onPause();
    }
    @Override protected void onDestroy() {
        destroyed = true;
        ui.removeCallbacksAndMessages(null);
        if (telemetry != null) telemetry.foreground(false);
        if (ads != null) ads.destroy();
        if (web != null) {
            root.removeView(web);
            web.removeJavascriptInterface("ShredHost");
            web.destroy();
            web = null;
        }
        super.onDestroy();
    }
    private void gameBack() {
        if (!ready || web == null) { finish(); return; }
        if (prompting || ads.displaying()) return;
        web.evaluateJavascript("!!(window.ShredNative && window.ShredNative.__back())", handled -> {
            if (!destroyed && !"true".equals(handled)) moveTaskToBack(true);
        });
    }
}
