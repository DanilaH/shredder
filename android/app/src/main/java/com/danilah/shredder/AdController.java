package com.danilah.shredder;

import android.app.Activity;
import android.content.SharedPreferences;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.view.Gravity;
import android.view.View;
import android.widget.FrameLayout;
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
        void result(int id, String kind, String placement, boolean ok, String receipt);
        void acknowledged(String id, boolean ok);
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
    private boolean foreground, enabled, initializing, initialized, destroyed, bannerShown = true;
    private long rewardToken, breakToken, nextBanner, bannerTimeout;
    private long initDeadline, nextInit;
    private RewardReceipt receipt;
    private AdGate.Show reportAfterReturn;

    AdController(Activity activity, SharedPreferences prefs, FrameLayout slot, Host host) {
        this.activity = activity;
        this.host = host;
        this.prefs = prefs;
        this.slot = slot;
        receipt = RewardReceipt.read(prefs);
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

    private boolean online() {
        try {
            ConnectivityManager cm = activity.getSystemService(ConnectivityManager.class);
            if (cm == null) return false;
            Network active = cm.getActiveNetwork();
            if (active == null) return false;
            NetworkCapabilities caps = cm.getNetworkCapabilities(active);
            return caps != null && caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET) &&
                caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED);
        } catch (RuntimeException unavailable) {
            return false;
        }
    }

    void consent(boolean allowed) {
        if (allowed == enabled || destroyed) return;
        enabled = allowed;
        initEpoch++;
        initializing = false;
        initialized = false;
        nextInit = 0;
        if (!allowed) {
            // Revoke the ticket before detaching callbacks or changing the SDK
            // epoch; a delayed confirmation can no longer persist a receipt.
            AdGate.Show aborted = gate.active();
            if (aborted != null) finish(aborted, false);
            disposeAds();
            bestEffort(() -> YandexAds.setUserConsent(false));
        }
        refreshSlot();
        host.changed();
        schedule();
    }
    private void maybeInitialize(long now) {
        if (initializing && now >= initDeadline) {
            initializing = false;
            initEpoch++;
            nextInit = now + 90_000;
        }
        if (initialized || initializing || now < nextInit) return;
        initializing = true;
        initDeadline = now + 30_000;
        int epoch = ++initEpoch;
        try {
            YandexAds.setLocationTracking(false);
            YandexAds.setAppAdAnalyticsReporting(false);
            YandexAds.setUserConsent(true);
            // Post even if the SDK calls back synchronously: do not recurse
            // through schedule() or accidentally start two ticks.
            YandexAds.initialize(activity.getApplicationContext(), () -> main.post(() -> {
                if (destroyed || initEpoch != epoch || !enabled || !initializing) return;
                initializing = false;
                initialized = true;
                schedule();
            }));
        } catch (RuntimeException | LinkageError unavailable) {
            initializing = false;
            nextInit = now + 90_000;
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
            (foreground && bannerShown && !displaying() && online() ? View.VISIBLE : View.INVISIBLE));
    }
    void foreground(boolean value) {
        foreground = value;
        gate.foreground(value, now());
        refreshSlot();
        if (value && reportAfterReturn != null) {
            AdGate.Show pending = reportAfterReturn;
            reportAfterReturn = null;
            // Both callbacks and durable write already completed before any
            // later opt-out. Delivering this local entitlement calls no SDK.
            boolean payable = receipt != null;
            host.result(pending.id, pending.kind, pending.placement, payable, payable ? receipt.id : "");
        }
        schedule();
    }
    boolean available(String kind) {
        long now = now();
        if (AdGate.BREAK.equals(kind) && BuildConfig.INTERSTITIAL_ID.isEmpty()) return false;
        boolean loaded = AdGate.REWARD.equals(kind) ? rewards.ready(now) : breaks.ready(now);
        return enabled && initialized && reportAfterReturn == null && online() &&
            gate.canShow(kind, loaded, receipt != null, now);
    }
    boolean displaying() { return !gate.idle() || reportAfterReturn != null; }
    boolean optedIn() { return enabled; }
    // Recovered, already earned receipts can be replayed offline. Keep the
    // page paused and the receipt hidden until the actual Activity is back.
    RewardReceipt pending() { return foreground && !displaying() ? receipt : null; }
    void ack(String id) {
        if (!RewardReceipt.validId(id)) {
            host.acknowledged("", false);
            return;
        }
        boolean ok = !displaying() && (receipt == null || receipt.acknowledge(prefs, id));
        if (ok) receipt = null;
        host.acknowledged(id, ok);
        // The bridge retries after a failed or lost acknowledgement. Publish
        // only after success, not an unbounded ACK/state/reward loop.
        if (ok) host.changed();
    }

    private final Runnable tick = this::schedule;
    private void schedule() {
        main.removeCallbacks(tick);
        if (destroyed || !foreground || !enabled) return;
        long now = now();
        AdGate.Show lost = gate.abandoned(now);
        if (lost != null) { finish(lost, false); return; }
        boolean online = online();
        refreshSlot();
        if (online && !initialized) maybeInitialize(now);
        if (online && initialized && !displaying()) {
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
        // Optional legacy path; without a production ID no load is requested.
        if (BuildConfig.INTERSTITIAL_ID.isEmpty()) return;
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
        AdGate.Show show = gate.begin(id, kind, placement, available(kind), receipt != null, now());
        if (show == null) { host.result(id, kind, placement, false, ""); return; }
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
                            if (granted == null || !enabled || !initialized || !gate.confirmReward(show, now())) return;
                            if (show.dismissed >= 0) finish(show, true);
                        });
                    }
                    @Override public void onAdDismissed() {
                        ui(() -> {
                            boolean first = gate.dismiss(show, now());
                            finish(show, true);
                            if (first && gate.owns(show)) {
                                // Allow callbacks from the same SDK show to cross
                                // in the UI queue, without granting at dismissal.
                                main.postDelayed(() -> finish(show, true), AdGate.REORDER_GRACE);
                            }
                        });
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
                    @Override public void onAdDismissed() { ui(() -> { gate.dismiss(show, now()); finish(show, true); }); }
                    @Override public void onAdFailedToShow(AdError error) { ui(() -> finish(show, false)); }
                    @Override public void onAdClicked() { }
                    @Override public void onAdImpression(ImpressionData data) { }
                });
                interstitial.show(activity);
            }
        } catch (RuntimeException | LinkageError unavailable) { finish(show, false); }
    }
    private void finish(AdGate.Show show, boolean normal) {
        if (destroyed || !gate.owns(show)) return;
        // A trusted SDK view started while online. It remains valid if
        // connectivity drops before a normal dismissal.
        AdGate.End end = gate.resolve(show, normal && enabled && initialized, now());
        if (end == AdGate.End.WAIT || end == AdGate.End.STALE) return;
        detachShows();
        RewardReceipt earned = RewardReceipt.persist(prefs, end, show.placement);
        if (earned != null) receipt = earned;
        if (earned != null && !foreground) reportAfterReturn = show;
        else host.result(show.id, show.kind, show.placement,
            earned != null || end == AdGate.End.CLOSED, earned == null ? "" : earned.id);
        refreshSlot();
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
