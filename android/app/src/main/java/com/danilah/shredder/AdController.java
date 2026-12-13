package com.danilah.shredder;

import android.app.Activity;
import android.content.SharedPreferences;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.view.Gravity;
import android.view.View;
import android.widget.FrameLayout;
import java.util.UUID;
import com.yandex.mobile.ads.banner.BannerAdEventListener;
import com.yandex.mobile.ads.banner.BannerAdSize;
import com.yandex.mobile.ads.banner.BannerAdView;
import com.yandex.mobile.ads.common.AdError;
import com.yandex.mobile.ads.common.AdRequest;
import com.yandex.mobile.ads.common.AdRequestError;
import com.yandex.mobile.ads.common.ImpressionData;
import com.yandex.mobile.ads.common.YandexAds;
import com.yandex.mobile.ads.interstitial.InterstitialAd;
import com.yandex.mobile.ads.interstitial.InterstitialAdEventListener;
import com.yandex.mobile.ads.interstitial.InterstitialAdLoadListener;
import com.yandex.mobile.ads.interstitial.InterstitialAdLoader;
import com.yandex.mobile.ads.rewarded.Reward;
import com.yandex.mobile.ads.rewarded.RewardedAd;
import com.yandex.mobile.ads.rewarded.RewardedAdEventListener;
import com.yandex.mobile.ads.rewarded.RewardedAdLoadListener;
import com.yandex.mobile.ads.rewarded.RewardedAdLoader;

/** Main-thread controller. SDK load/display exceptions must not stop the game. */
final class AdController {
    interface Host {
        void changed();
        void result(int id, String kind, boolean ok, String receipt);
    }
    private final Activity activity;
    private final SharedPreferences prefs;
    private final FrameLayout slot;
    private final Host host;
    private final Handler main = new Handler(Looper.getMainLooper());
    private final AdGate gate = new AdGate();
    private final Preload<RewardedAd> rewards = new Preload<>();
    private final Preload<InterstitialAd> breaks = new Preload<>();
    private RewardedAdLoader rewardLoader;
    private InterstitialAdLoader breakLoader;
    private RewardedAd reward;
    private InterstitialAd interstitial;
    private BannerAdView banner;
    private int bannerWidth, initEpoch;
    private boolean foreground, enabled, initialized, destroyed, bannerShown = true;
    private long rewardToken, breakToken, nextBanner, bannerTimeout;
    private String receipt;

    AdController(Activity activity, SharedPreferences prefs, FrameLayout slot, Host host) {
        this.activity = activity;
        this.host = host;
        this.prefs = prefs;
        this.slot = slot;
        receipt = prefs.getString("unclaimed", "");
    }

    private static long now() { return SystemClock.elapsedRealtime(); }
    private static void bestEffort(Runnable operation) {
        try { operation.run(); } catch (RuntimeException | LinkageError ignored) { }
    }
    private void ui(Runnable callback) {
        if (destroyed) return;
        if (Looper.myLooper() == Looper.getMainLooper()) callback.run();
        else main.post(() -> { if (!destroyed) callback.run(); });
    }

    void consent(boolean allowed) {
        if (allowed == enabled || destroyed) return;
        enabled = allowed;
        int epoch = ++initEpoch;
        if (!allowed) {
            initialized = false;
            disposeAds();
            bestEffort(() -> YandexAds.setUserConsent(false));
            refreshSlot();
            host.changed();
            return;
        }
        refreshSlot();
        try {
            YandexAds.setLocationTracking(false);
            YandexAds.setAppAdAnalyticsReporting(false);
            YandexAds.setUserConsent(true);
            YandexAds.initialize(activity.getApplicationContext(), () -> ui(() -> {
                if (initEpoch != epoch || !enabled) return;
                initialized = true;
                schedule();
            }));
        } catch (RuntimeException | LinkageError unavailable) {
            initialized = false; // Leave inventory unavailable, never auto-grant.
        }
    }

    void viewport(int width, int height) {
        float dp = activity.getResources().getDisplayMetrics().density;
        int next = height >= 536 * dp && width >= 320 * dp ? (int)(width / dp) : 0;
        if (next == bannerWidth) return;
        bannerWidth = next;
        dropBanner();
        nextBanner = 0;
        refreshSlot();
        schedule();
    }
    void banner(boolean show) { bannerShown = show; refreshSlot(); }
    private void refreshSlot() {
        // A stable native lane owns both the ad and the 6dp non-clickable gutter.
        // Never resize the playfield because of a preload, a dialog or a no-fill.
        boolean reserved = enabled && bannerWidth > 0;
        slot.setVisibility(!reserved ? View.GONE :
            (foreground && bannerShown && gate.idle() ? View.VISIBLE : View.INVISIBLE));
    }
    void foreground(boolean value) {
        foreground = value;
        gate.foreground(value, now());
        refreshSlot();
        schedule();
    }
    boolean available(String kind) {
        long now = now();
        boolean loaded = AdGate.REWARD.equals(kind) ? rewards.ready(now) : breaks.ready(now);
        return enabled && initialized && gate.canShow(kind, loaded, !receipt.isEmpty(), now);
    }
    boolean displaying() { return !gate.idle(); }
    String pending() { return gate.idle() ? receipt : ""; }
    void ack(String id) {
        if (gate.idle() && !id.isEmpty() && id.equals(receipt)) {
            if (prefs.edit().remove("unclaimed").commit()) receipt = "";
            host.changed();
        }
    }

    private final Runnable tick = this::schedule;
    private void schedule() {
        main.removeCallbacks(tick);
        if (destroyed || !foreground || !enabled || !initialized) return;
        long now = now();
        AdGate.Show lost = gate.abandoned(now);
        if (lost != null) { finish(lost, false); return; }
        if (gate.idle()) {
            loadRewards(now);
            loadBreaks(now);
            if (bannerTimeout > 0 && now >= bannerTimeout) {
                dropBanner();
                nextBanner = now + 90_000;
            }
            if (banner == null && bannerWidth > 0 && bannerShown && now >= nextBanner) loadBanner();
        }
        host.changed();
        main.postDelayed(tick, 1000);
    }

    private void loadRewards(long now) {
        if (rewards.expiredLoad(now)) {
            rewards.complete(rewardToken, null, now);
            if (rewardLoader != null) bestEffort(rewardLoader::cancelLoading);
        }
        final long ticket = rewards.begin(now);
        if (ticket == 0) return;
        rewardToken = ticket;
        try {
            rewardLoader = new RewardedAdLoader(activity);
            rewardLoader.loadAd(new AdRequest.Builder(BuildConfig.REWARDED_ID).build(),
                new RewardedAdLoadListener() {
                    @Override public void onAdLoaded(RewardedAd ad) {
                        ui(() -> { if (rewards.complete(ticket, ad, now())) host.changed(); });
                    }
                    @Override public void onAdFailedToLoad(AdRequestError error) {
                        ui(() -> rewards.complete(ticket, null, now()));
                    }
                });
        } catch (RuntimeException | LinkageError unavailable) { rewards.complete(ticket, null, now); }
    }
    private void loadBreaks(long now) {
        if (breaks.expiredLoad(now)) {
            breaks.complete(breakToken, null, now);
            if (breakLoader != null) bestEffort(breakLoader::cancelLoading);
        }
        final long ticket = breaks.begin(now);
        if (ticket == 0) return;
        breakToken = ticket;
        try {
            breakLoader = new InterstitialAdLoader(activity);
            breakLoader.loadAd(new AdRequest.Builder(BuildConfig.INTERSTITIAL_ID).build(),
                new InterstitialAdLoadListener() {
                    @Override public void onAdLoaded(InterstitialAd ad) {
                        ui(() -> { if (breaks.complete(ticket, ad, now())) host.changed(); });
                    }
                    @Override public void onAdFailedToLoad(AdRequestError error) {
                        ui(() -> breaks.complete(ticket, null, now()));
                    }
                });
        } catch (RuntimeException | LinkageError unavailable) { breaks.complete(ticket, null, now); }
    }

    private void loadBanner() {
        try {
            BannerAdView view = new BannerAdView(activity);
            banner = view;
            view.setAdSize(BannerAdSize.inline(activity, bannerWidth, 50));
            view.setBannerAdEventListener(new BannerAdEventListener() {
                @Override public void onAdLoaded() {
                    ui(() -> { if (banner == view) bannerTimeout = 0; });
                }
                @Override public void onAdFailedToLoad(AdRequestError error) {
                    ui(() -> {
                        if (banner != view) return;
                        dropBanner();
                        nextBanner = now() + 90_000;
                    });
                }
                @Override public void onAdClicked() { }
                @Override public void onImpression(ImpressionData impression) { }
            });
            slot.addView(view, new FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.WRAP_CONTENT, FrameLayout.LayoutParams.WRAP_CONTENT,
                Gravity.CENTER_HORIZONTAL | Gravity.BOTTOM));
            bannerTimeout = now() + 30_000;
            view.loadAd(new AdRequest.Builder(BuildConfig.BANNER_ID).build());
        } catch (RuntimeException | LinkageError unavailable) {
            dropBanner();
            nextBanner = now() + 90_000;
        }
    }
    private void dropBanner() {
        BannerAdView previous = banner;
        banner = null;
        bannerTimeout = 0;
        if (previous != null) {
            slot.removeView(previous);
            bestEffort(() -> previous.setBannerAdEventListener(null));
            bestEffort(previous::destroy);
        }
    }

    void show(int id, String kind, String placement) {
        AdGate.Show show = gate.begin(id, kind, placement, available(kind), !receipt.isEmpty(), now());
        if (show == null) { host.result(id, kind, false, ""); return; }
        refreshSlot();
        host.changed();
        try {
            if (AdGate.REWARD.equals(kind)) {
                reward = rewards.take(now());
                if (reward == null) { finish(show, false); return; }
                reward.setAdEventListener(new RewardedAdEventListener() {
                    @Override public void onAdShown() { ui(() -> gate.shown(show, now())); }
                    @Override public void onRewarded(Reward granted) {
                        ui(() -> {
                            if (!gate.confirmReward(show)) return;
                            gate.shown(show, now());
                            // Commit on confirmation, not close. SDK can background or kill
                            // the Activity before the WebView gets the dismissal callback.
                            receipt = UUID.randomUUID().toString();
                            saveReceipt(receipt, true);
                        });
                    }
                    @Override public void onAdDismissed() {
                        // Let an already queued reward callback complete before settlement.
                        ui(() -> main.postDelayed(() -> finish(show, true), 350));
                    }
                    @Override public void onAdFailedToShow(AdError error) { ui(() -> finish(show, false)); }
                    @Override public void onAdClicked() { }
                    @Override public void onAdImpression(ImpressionData data) { }
                });
                reward.show(activity);
            } else {
                interstitial = breaks.take(now());
                if (interstitial == null) { finish(show, false); return; }
                interstitial.setAdEventListener(new InterstitialAdEventListener() {
                    @Override public void onAdShown() { ui(() -> gate.shown(show, now())); }
                    @Override public void onAdDismissed() { ui(() -> finish(show, true)); }
                    @Override public void onAdFailedToShow(AdError error) { ui(() -> finish(show, false)); }
                    @Override public void onAdClicked() { }
                    @Override public void onAdImpression(ImpressionData data) { }
                });
                interstitial.show(activity);
            }
        } catch (RuntimeException | LinkageError unavailable) { finish(show, false); }
    }
    private void saveReceipt(String id, boolean retry) {
        if (!id.equals(receipt) || destroyed) return;
        // A failed disk write must not erase a confirmed bonus in memory. Keep
        // the same ID for a bounded retry; never resurrect an acknowledged one.
        if (!prefs.edit().putString("unclaimed", id).commit() && retry) {
            main.postDelayed(() -> saveReceipt(id, false), 1000);
        }
    }
    private void finish(AdGate.Show show, boolean dismissed) {
        if (destroyed || !gate.finish(show, now())) return;
        detachShows();
        refreshSlot();
        boolean earned = show.credited && !receipt.isEmpty();
        boolean ok = AdGate.REWARD.equals(show.kind) ? earned : show.shown && dismissed;
        host.result(show.id, show.kind, ok, earned ? receipt : "");
        host.changed();
        schedule();
    }
    private void detachShows() {
        if (reward != null) bestEffort(() -> reward.setAdEventListener(null));
        if (interstitial != null) bestEffort(() -> interstitial.setAdEventListener(null));
        reward = null;
        interstitial = null;
    }
    private void disposeAds() {
        main.removeCallbacksAndMessages(null);
        rewards.reset();
        breaks.reset();
        if (rewardLoader != null) bestEffort(rewardLoader::cancelLoading);
        if (breakLoader != null) bestEffort(breakLoader::cancelLoading);
        rewardLoader = null;
        breakLoader = null;
        detachShows();
        dropBanner();
    }
    void destroy() {
        destroyed = true;
        initEpoch++;
        disposeAds();
    }
}
