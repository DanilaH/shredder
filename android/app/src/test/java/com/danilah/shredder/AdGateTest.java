package com.danilah.shredder;

import org.junit.Test;
import static org.junit.Assert.*;

public class AdGateTest {
    private static AdGate.Show reward(AdGate gate, long now) {
        return gate.begin(1, "rewarded", "press_boost", true, false, now);
    }
    @Test public void foregroundOnlyAndNaturalBreak() {
        AdGate gate = new AdGate();
        assertNull(reward(gate, 0));
        gate.foreground(true, 1000);
        gate.foreground(false, 61_000);
        gate.foreground(true, 61_000_000);
        assertFalse(gate.canShow("interstitial", true, false, 61_119_999));
        assertTrue(gate.canShow("interstitial", true, false, 61_120_000));
        assertNull(gate.begin(1, "interstitial", "boot", true, false, 61_120_000));
        AdGate.Show ad = gate.begin(1, "interstitial", "batch_clear", true, false, 61_120_000);
        assertNotNull(ad);
        gate.shown(ad, 61_121_000);
        assertFalse(gate.confirmReward(ad));
        assertNull(reward(gate, 61_122_000));
        assertTrue(gate.finish(ad, 61_125_000));
        assertFalse(gate.canShow("interstitial", true, false, 61_304_999));
        assertTrue(gate.canShow("interstitial", true, false, 61_305_000));
    }
    @Test public void rewardOnlyOnceAndNeverForStaleShow() {
        AdGate gate = new AdGate();
        gate.foreground(true, 0);
        assertNull(gate.begin(1, "rewarded", "batch_clear", true, false, 10));
        assertNull(gate.begin(1, "rewarded", "press_boost", false, false, 10));
        assertNull(gate.begin(1, "rewarded", "press_boost", true, true, 10));
        AdGate.Show first = reward(gate, 10);
        assertNotNull(first);
        gate.shown(first, 20);
        assertTrue(gate.confirmReward(first));
        assertFalse(gate.confirmReward(first));
        assertTrue(gate.finish(first, 30));
        AdGate.Show second = reward(gate, 31);
        assertNotNull(second);
        assertFalse(gate.finish(first, 32));
        assertFalse(gate.confirmReward(first));
        assertFalse(second.credited);
        assertTrue(gate.owns(second));
        assertTrue(gate.finish(second, 40));
        assertFalse(second.credited);
    }
    @Test public void backgroundNeverSettlesMovieWhileSdkOwnsScreen() {
        AdGate gate = new AdGate();
        gate.foreground(true, 0);
        AdGate.Show ad = reward(gate, 1);
        gate.shown(ad, 2);
        gate.foreground(false, 3);
        assertNull(gate.abandoned(170_000));
        gate.foreground(true, 180_000);
        // Hard timeout returns only after the game is back in the foreground.
        assertSame(ad, gate.abandoned(180_001));
        assertTrue(gate.finish(ad, 180_002));
        assertFalse(ad.credited);
    }
    @Test public void missingShowOrDismissRecoversAndLateCallbackCannotPay() {
        AdGate gate = new AdGate();
        gate.foreground(true, 0);
        AdGate.Show first = reward(gate, 10);
        assertNull(gate.abandoned(12_009));
        assertSame(first, gate.abandoned(12_010));
        gate.finish(first, 12_011);
        AdGate.Show second = reward(gate, 14_000);
        gate.shown(second, 14_010);
        gate.foreground(false, 14_012);
        gate.foreground(true, 31_000);
        assertNull(gate.abandoned(33_499));
        assertSame(second, gate.abandoned(33_500));
        assertTrue(gate.finish(second, 33_500));
        assertFalse(gate.confirmReward(first));
        assertFalse(gate.confirmReward(second));
    }
    @Test public void preloadGenerationsBackoffExpiryAndInvalidation() {
        Preload<String> cache = new Preload<>();
        long stale = cache.begin(0);
        assertNotEquals(0, stale);
        assertEquals(0, cache.begin(1));
        assertTrue(cache.expiredLoad(30_000));
        cache.complete(stale, null, 30_000);
        assertEquals(0, cache.begin(59_999));
        long fresh = cache.begin(60_000);
        assertNotEquals(0, fresh);
        assertFalse(cache.complete(stale, "stale", 60_001));
        assertTrue(cache.complete(fresh, "fresh", 60_002));
        assertEquals("fresh", cache.take(60_002));
        assertNull(cache.take(60_002));
        long pending = cache.begin(60_003);
        cache.reset();
        assertFalse(cache.complete(pending, "after refusal", 60_004));
        long ok = cache.begin(60_005);
        assertTrue(cache.complete(ok, "new", 60_006));
        assertFalse(cache.ready(60_006 + 45 * 60_000));
    }
    @Test public void analyticsRejectIdentifiersAndUnboundedStrings() {
        assertTrue(Telemetry.accepts("batch_clear"));
        assertFalse(Telemetry.accepts("user_id"));
        assertEquals(3L, Telemetry.clean("wave", 3));
        assertEquals("belt", Telemetry.clean("route", "belt"));
        assertEquals("drive", Telemetry.clean("type", "drive"));
        assertNull(Telemetry.clean("route", "domain.example"));
        assertNull(Telemetry.clean("email", "direct"));
        assertNull(Telemetry.clean("count", Double.NaN));
        assertNull(Telemetry.clean("elapsed", -1));
        assertNull(Telemetry.clean("amount", 1e24));
    }
    @Test public void localGameRefusesUnbundledDocumentsAndPathEscape() {
        assertEquals("text/html", LocalGame.mime("/index.html"));
        assertEquals("application/javascript", LocalGame.mime("/game.js"));
        assertNull(LocalGame.mime("/privacy.html"));
        assertNull(LocalGame.mime("/../index.html"));
        assertNull(LocalGame.mime("/%2e%2e/attack.js"));
        assertNull(LocalGame.mime("//host/script.js"));
        assertNull(LocalGame.mime("/private/notes.md"));
    }
}
