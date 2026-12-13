package com.danilah.shredder;

import org.junit.Test;
import static org.junit.Assert.*;

public class AdGateTest {
    private static AdGate.Show reward(AdGate gate, long now) {
        return gate.begin(1, AdGate.REWARD, AdGate.BOOST, true, false, now);
    }
    @Test public void foregroundOnlyAndNaturalBreak() {
        AdGate gate = new AdGate();
        assertNull(reward(gate, 0));
        gate.foreground(true, 1000);
        gate.foreground(false, 61_000);
        gate.foreground(true, 61_000_000);
        assertFalse(gate.canShow(AdGate.BREAK, true, false, 61_119_999));
        assertTrue(gate.canShow(AdGate.BREAK, true, false, 61_120_000));
        assertNull(gate.begin(1, AdGate.BREAK, "boot", true, false, 61_120_000));
        AdGate.Show ad = gate.begin(1, AdGate.BREAK, AdGate.BATCH, true, false, 61_120_000);
        assertNotNull(ad);
        gate.shown(ad, 61_121_000);
        assertFalse(gate.confirmReward(ad, 61_121_000));
        assertNull(reward(gate, 61_122_000));
        assertTrue(gate.dismiss(ad, 61_125_000));
        assertEquals(AdGate.End.CLOSED, gate.resolve(ad, true, 61_125_000));
        assertFalse(gate.canShow(AdGate.BREAK, true, false, 61_304_999));
        assertTrue(gate.canShow(AdGate.BREAK, true, false, 61_305_000));
    }
    @Test public void exactSlugsAndNoAdditionalShowWithAPendingReceipt() {
        AdGate gate = new AdGate();
        gate.foreground(true, 0);
        for (String slug : new String[]{"", "other", AdGate.BATCH, "turbo_early", "shift_double"}) {
            assertNull(gate.begin(1, AdGate.REWARD, slug, true, false, 10));
        }
        assertNull(gate.begin(1, AdGate.REWARD, AdGate.TURBO, false, false, 10));
        assertNull(gate.begin(1, AdGate.REWARD, AdGate.TURBO, true, true, 10));
        assertNull(gate.begin(0, AdGate.REWARD, AdGate.BOOST, true, false, 10));
        AdGate.Show turbo = gate.begin(1, AdGate.REWARD, AdGate.TURBO, true, false, 10);
        assertEquals(AdGate.TURBO, turbo.placement);
        assertNull(reward(gate, 11));
        assertEquals(AdGate.End.CANCELLED, gate.resolve(turbo, false, 12));
        assertEquals(AdGate.BOOST, reward(gate, 13).placement);
    }
    @Test public void onRewardedDoesNotSettleUntilNormalDismissAndDoesNotReplay() {
        AdGate gate = new AdGate();
        gate.foreground(true, 0);
        AdGate.Show first = reward(gate, 10);
        gate.shown(first, 20);
        gate.foreground(false, 21);
        assertTrue(gate.confirmReward(first, 25));
        assertFalse(gate.confirmReward(first, 26));
        assertEquals(AdGate.End.WAIT, gate.resolve(first, true, 26));
        assertFalse(gate.idle());
        assertTrue(gate.dismiss(first, 27));
        assertEquals(AdGate.End.REWARDED, gate.resolve(first, true, 27));
        assertTrue(gate.idle());
        gate.foreground(true, 29);
        AdGate.Show second = reward(gate, 31);  // IDs may repeat after document recreation.
        assertNotNull(second);
        assertFalse(gate.dismiss(first, 32));
        assertFalse(gate.confirmReward(first, 32));
        assertEquals(AdGate.End.STALE, gate.resolve(first, true, 32));
        assertTrue(gate.owns(second));
        assertFalse(second.rewarded);
    }
    @Test public void toleratesReorderedCallbackOnlyInTheSameShortDismissWindow() {
        AdGate gate = new AdGate();
        gate.foreground(true, 0);
        AdGate.Show a = reward(gate, 1);
        gate.shown(a, 2);
        assertTrue(gate.dismiss(a, 100));
        assertEquals(AdGate.End.WAIT, gate.resolve(a, true, 101));
        assertFalse(gate.dismiss(a, 995));
        assertTrue(gate.confirmReward(a, 1099));
        assertEquals(AdGate.End.REWARDED, gate.resolve(a, true, 1099));
        AdGate.Show b = reward(gate, 1200);
        gate.shown(b, 1210);
        assertTrue(gate.dismiss(b, 1300));
        assertFalse(gate.confirmReward(b, 2300));
        assertEquals(AdGate.End.CANCELLED, gate.resolve(b, true, 2300));
        assertFalse(gate.confirmReward(b, 2400));
    }
    @Test public void failureOrRevocationCannotPayEvenAfterRewardCallback() {
        for (boolean dismissed : new boolean[]{false, true}) {
            AdGate gate = new AdGate();
            gate.foreground(true, 0);
            AdGate.Show ad = reward(gate, 1);
            assertTrue(gate.confirmReward(ad, 2));
            if (dismissed) assertTrue(gate.dismiss(ad, 3));
            assertEquals(AdGate.End.CANCELLED, gate.resolve(ad, false, 4));
            assertEquals(AdGate.End.STALE, gate.resolve(ad, true, 5));
        }
    }
    @Test public void newShowNeedsConnectivityButCompletedViewSurvivesDisconnectBeforeDismiss() {
        AdGate gate = new AdGate();
        gate.foreground(true, 0);
        boolean online = false;
        assertNull(gate.begin(1, AdGate.REWARD, AdGate.TURBO, online, false, 10));
        online = true;
        AdGate.Show show = gate.begin(1, AdGate.REWARD, AdGate.TURBO, online, false, 20);
        gate.shown(show, 21);
        gate.foreground(false, 22);
        assertTrue(gate.confirmReward(show, 23));
        online = false;
        assertFalse(online);
        assertEquals(AdGate.End.WAIT, gate.resolve(show, true, 24));
        assertTrue(gate.dismiss(show, 25));
        // Trust the matching SDK callbacks and live consent, not whatever
        // the device network happens to say after a real show started.
        assertEquals(AdGate.End.REWARDED, gate.resolve(show, true, 26));
        gate.foreground(true, 30);
        assertNull(gate.begin(2, AdGate.REWARD, AdGate.TURBO, online, false, 31));
    }
    @Test public void backgroundNeverSettlesAMissingDismissWhileSdkOwnsScreen() {
        AdGate gate = new AdGate();
        gate.foreground(true, 0);
        AdGate.Show ad = reward(gate, 1);
        gate.shown(ad, 2);
        gate.foreground(false, 3);
        assertTrue(gate.confirmReward(ad, 4));
        assertNull(gate.abandoned(170_000));
        assertFalse(gate.dismiss(ad, 170_001));
        gate.foreground(true, 180_000);
        assertSame(ad, gate.abandoned(180_001));
        assertEquals(AdGate.End.CANCELLED, gate.resolve(ad, true, 180_002));
    }
    @Test public void missingShowAndMissingCloseRecoverWithoutLaterPayout() {
        AdGate gate = new AdGate();
        gate.foreground(true, 0);
        AdGate.Show first = reward(gate, 10);
        assertNull(gate.abandoned(12_009));
        assertSame(first, gate.abandoned(12_010));
        assertFalse(gate.confirmReward(first, 12_010));
        assertEquals(AdGate.End.CANCELLED, gate.resolve(first, false, 12_011));
        AdGate.Show second = reward(gate, 14_000);
        gate.shown(second, 14_010);
        gate.foreground(false, 14_012);
        assertTrue(gate.confirmReward(second, 22_000));
        gate.foreground(true, 31_000);
        assertNull(gate.abandoned(33_499));
        assertSame(second, gate.abandoned(33_500));
        assertFalse(gate.dismiss(second, 33_500));
        assertEquals(AdGate.End.CANCELLED, gate.resolve(second, true, 33_500));
        assertFalse(gate.confirmReward(first, 33_501));
        assertFalse(gate.confirmReward(second, 33_501));
    }
    @Test public void onlyCanonicalUuidV4AndKnownRewardPlacementsAreRead() {
        String id = "046c5178-8238-4df2-b087-2921709c00a1";
        assertEquals(AdGate.BOOST, RewardReceipt.decode(id, null).placement);
        assertEquals(AdGate.BOOST, RewardReceipt.decode(id, AdGate.BOOST).placement);
        assertEquals(AdGate.TURBO, RewardReceipt.decode(id, AdGate.TURBO).placement);
        assertNull(RewardReceipt.decode(id, AdGate.BATCH));
        assertNull(RewardReceipt.decode(id, ""));
        assertNull(RewardReceipt.decode(id.replace("-4df2", "-1df2"), AdGate.TURBO));
        assertNull(RewardReceipt.decode(id.toUpperCase(java.util.Locale.ROOT), AdGate.TURBO));
        assertNull(RewardReceipt.decode("1-1-1-1-1", null));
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
        assertEquals(AdGate.TURBO, Telemetry.clean("placement", AdGate.TURBO));
        assertNull(Telemetry.clean("placement", "actor-123"));
        assertTrue(Telemetry.accepts("ad_offer"));
        assertTrue(Telemetry.accepts("ad_choice"));
        assertEquals(AdGate.TURBO, Telemetry.cleanForEvent("ad_choice", "placement", AdGate.TURBO));
        assertEquals("accepted", Telemetry.cleanForEvent("ad_choice", "status", "accepted"));
        assertEquals("declined", Telemetry.cleanForEvent("ad_choice", "status", "declined"));
        assertEquals("pending", Telemetry.cleanForEvent("ad_result", "status", "pending"));
        assertEquals(20L, Telemetry.cleanForEvent("ad_offer", "wave", 20));
        assertNull(Telemetry.cleanForEvent("ad_offer", "receipt", "046c5178-8238-4df2-b087-2921709c00a1"));
        assertNull(Telemetry.cleanForEvent("ad_choice", "status", "secret"));
        assertNull(Telemetry.cleanForEvent("ad_choice", "count", 1));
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
