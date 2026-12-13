package com.danilah.shredder;

import android.annotation.SuppressLint;
import android.annotation.TargetApi;
import android.app.Activity;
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
import android.view.HapticFeedbackConstants;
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
import android.window.OnBackInvokedDispatcher;
import org.json.JSONException;
import org.json.JSONObject;

public final class MainActivity extends Activity implements AdController.Host {
    private static final int SURFACE = 0xff291d27;
    private static final String CHOICE = "choice-v1";
    private final Handler ui = new Handler(Looper.getMainLooper());
    private SharedPreferences prefs;
    private LinearLayout root;
    private WebView web;
    private AdController ads;
    private Telemetry telemetry;
    private boolean ready, resumed, focused, prompting, destroyed;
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
        if (Build.VERSION.SDK_INT >= 33) Back33.install(this);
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
        new AlertDialog.Builder(this).setTitle("Не удалось открыть игру")
            .setMessage("Повторите запуск. Если ошибка повторится, обновите Android System WebView или Chrome. Сохранять данные вручную не нужно.")
            .setPositiveButton("Повторить", (dialog, which) -> recreate())
            .setNegativeButton("Закрыть", (dialog, which) -> finish())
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
            @Override @TargetApi(26)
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
            sync();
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
            case "track": telemetry.event(message.getString("name"), message.optJSONObject("params")); break;
            case "haptic":
                long now = SystemClock.elapsedRealtime();
                if (interactive() && !ads.displaying() && now - hapticAt >= 40) {
                    hapticAt = now;
                    web.performHapticFeedback("tap".equals(message.optString("kind")) ?
                            HapticFeedbackConstants.CLOCK_TICK : HapticFeedbackConstants.VIRTUAL_KEY);
                }
                break;
            default: break;
        }
    }

    private boolean interactive() { return ready && resumed && focused && !prompting && !destroyed; }
    private void sync() {
        if (!ready || destroyed || ads == null) return;
        if (interactive() && !prefs.contains(CHOICE)) { privacy(); return; }
        ads.foreground(interactive());
        telemetry.foreground(interactive() && !ads.displaying());
        changed();
    }
    @Override public void changed() {
        if (destroyed || !ready || web == null) return;
        boolean paused = !interactive() || ads.displaying();
        String packet = "{op:'state',paused:" + paused + ",rewarded:" + ads.available(AdGate.REWARD)
             + ",interstitial:" + ads.available(AdGate.BREAK) + ",receipt:" + JSONObject.quote(ads.pending()) + "}";
        if (!previous.equals(packet)) { previous = packet; send(packet); }
    }
    @Override public void result(int id, String kind, boolean ok, String receipt) {
        if (destroyed || !ready || web == null) return;
        send("{op:'result',id:" + id + ",kind:" + JSONObject.quote(kind) + ",ok:" + ok +
            ",receipt:" + JSONObject.quote(receipt) + "}");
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
        notice.setText("Прогресс остаётся на устройстве. Можно играть без обоих сервисов. " +
                "Выбор меняется в настройках игры.\n\n" +
                "С разрешения Яндекс получает технические данные об устройстве и сети, IP-адрес " +
                "и события показов для подбора и измерения рекламы. " +
                (test ? "В этой сборке только демонстрационные блоки. Игровая аналитика отключена."
                    : "Отдельно AppMetrica может получать сведения о запусках и действиях в игре для улучшения баланса."));
        notice.setTextSize(15);
        choices.addView(notice);
        CheckBox adChoice = new CheckBox(this);
        adChoice.setText("Разрешить рекламу Яндекса");
        adChoice.setChecked(prefs.getBoolean("ads", false));
        choices.addView(adChoice);
        CheckBox stats = new CheckBox(this);
        stats.setText("Разрешить аналитику AppMetrica");
        stats.setChecked(!test && prefs.getBoolean("analytics", false));
        if (!test) choices.addView(stats);
        if (!BuildConfig.PRIVACY_URL.isEmpty()) {
            android.widget.Button more = new android.widget.Button(this);
            more.setText("Политика конфиденциальности");
            more.setOnClickListener(view -> {
                try { startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(BuildConfig.PRIVACY_URL))); }
                catch (ActivityNotFoundException | SecurityException unavailable) {
                    Toast.makeText(this, BuildConfig.PRIVACY_URL, Toast.LENGTH_LONG).show();
                }
            });
            choices.addView(more);
        }
        new AlertDialog.Builder(this).setTitle("Реклама и данные").setView(scroll)
            .setPositiveButton("Сохранить", (dialog, which) -> decide(adChoice.isChecked(), stats.isChecked()))
            .setNegativeButton("Без сервисов", (dialog, which) -> decide(false, false))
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
        focused = value;
        sync();
    }
    @Override protected void onResume() {
        super.onResume();
        resumed = true;
        if (web != null) web.onResume();
        sync();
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
    @TargetApi(33)
    private static final class Back33 {
        static void install(MainActivity activity) {
            activity.getOnBackInvokedDispatcher().registerOnBackInvokedCallback(
                    OnBackInvokedDispatcher.PRIORITY_DEFAULT, activity::gameBack);
        }
    }
    @Override @SuppressWarnings("deprecation")
    public void onBackPressed() { gameBack(); }
    private void gameBack() {
        if (!ready || web == null) { finish(); return; }
        if (prompting || ads.displaying()) return;
        web.evaluateJavascript("!!(window.ShredNative && window.ShredNative.__back())", handled -> {
            if (!destroyed && !"true".equals(handled)) moveTaskToBack(true);
        });
    }
}
