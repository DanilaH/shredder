package com.danilah.shredder;

import android.app.Activity;
import android.app.Instrumentation;
import android.content.Context;
import android.content.SharedPreferences;
import android.widget.FrameLayout;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.platform.app.InstrumentationRegistry;
import java.util.UUID;
import org.junit.Test;
import org.junit.runner.RunWith;

import static org.junit.Assert.*;

/** Real Android preferences, fake SDK callback timeline, no network or ad impressions. */
@RunWith(AndroidJUnit4.class)
public class RewardReceiptInstrumentedTest {
    @Test public void confirmThenClosePersistsOneReceiptAndReopenCanAcknowledgeIt() {
        Context app = InstrumentationRegistry.getInstrumentation().getTargetContext();
        assertEquals("com.danilah.shredder.debug", app.getPackageName());
        assertEquals("demo-rewarded-yandex", BuildConfig.REWARDED_ID);
        assertEquals("", BuildConfig.METRICA);
        String name = "instrumented-reward-" + UUID.randomUUID();
        SharedPreferences prefs = app.getSharedPreferences(name, Context.MODE_PRIVATE);
        try {
            AdGate gate = new AdGate();
            gate.foreground(true, 1);
            AdGate.Show turbo = gate.begin(1, AdGate.REWARD, AdGate.TURBO, true, false, 2);
            gate.shown(turbo, 3);
            gate.foreground(false, 4);
            assertTrue(gate.confirmReward(turbo, 100));
            assertNull(RewardReceipt.persist(prefs, gate.resolve(turbo, true, 100), turbo.placement));
            assertNull(RewardReceipt.read(prefs));
            assertTrue(gate.dismiss(turbo, 104));
            RewardReceipt receipt = RewardReceipt.persist(prefs, gate.resolve(turbo, true, 104), turbo.placement);
            assertNotNull(receipt);
            assertEquals(AdGate.TURBO, receipt.placement);
            gate.foreground(true, 108);
            assertEquals(AdGate.End.STALE, gate.resolve(turbo, true, 110));
            assertNull(gate.begin(2, AdGate.REWARD, AdGate.BOOST, true, true, 114));
            RewardReceipt replay = RewardReceipt.read(app.getSharedPreferences(name, Context.MODE_PRIVATE));
            assertEquals(receipt.id, replay.id);
            assertEquals(receipt.placement, replay.placement);
            assertFalse(replay.acknowledge(prefs, "another-id"));
            assertTrue(replay.acknowledge(prefs, replay.id));
            assertNull(RewardReceipt.read(prefs));

            String legacy = "046c5178-8238-4df2-b087-2921709c00a1";
            assertTrue(prefs.edit().putString("unclaimed", legacy).commit());
            assertEquals(AdGate.BOOST, RewardReceipt.read(prefs).placement);
            assertTrue(RewardReceipt.read(prefs).acknowledge(prefs, legacy));
            assertFalse(prefs.contains("unclaimed-placement"));

            // Android Back after a short view corresponds to dismissal without
            // reward. The guard expires without exposing an unearned receipt.
            AdGate.Show cancelled = gate.begin(2, AdGate.REWARD, AdGate.BOOST, true, false, 120);
            gate.shown(cancelled, 124);
            assertTrue(gate.dismiss(cancelled, 150));
            assertNull(RewardReceipt.persist(prefs, gate.resolve(cancelled, true, 150), cancelled.placement));
            assertNull(RewardReceipt.persist(prefs, gate.resolve(cancelled, true, 1150), cancelled.placement));
            assertTrue(gate.idle());
            assertNull(RewardReceipt.read(prefs));
        } finally {
            prefs.edit().clear().commit(); // Only the uniquely named test preference.
        }
    }

    @Test public void nativeAcknowledgementChecksCurrentReceiptAndIsIdempotent() {
        Instrumentation test = InstrumentationRegistry.getInstrumentation();
        Context app = test.getTargetContext();
        assertEquals("com.danilah.shredder.debug", app.getPackageName());
        SharedPreferences prefs = app.getSharedPreferences("test-ack-" + UUID.randomUUID(), Context.MODE_PRIVATE);
        test.runOnMainSync(() -> {
            RewardReceipt paid = RewardReceipt.persist(prefs, AdGate.End.REWARDED, AdGate.TURBO);
            assertNotNull(paid);
            String[] ackId = {null};
            boolean[] ackOk = {false};
            AdController controller = new AdController(new Activity(), prefs, new FrameLayout(app),
                new AdController.Host() {
                    @Override public void changed() { }
                    @Override public void result(int id, String kind, String placement, boolean ok, String receipt) {
                        fail("ACK cannot produce an ad result");
                    }
                    @Override public void acknowledged(String id, boolean ok) {
                        ackId[0] = id;
                        ackOk[0] = ok;
                    }
                });
            try {
                // Cold-start with a durable entitlement and ads opted out.
                assertNull(controller.pending());
                controller.foreground(true);
                assertEquals(paid.id, controller.pending().id);
                assertFalse(controller.available(AdGate.REWARD));
                controller.foreground(false);
                assertNull(controller.pending());
                controller.foreground(true);
                assertEquals(paid.id, controller.pending().id);
                controller.ack("unknown");
                assertFalse(ackOk[0]);
                assertEquals("", ackId[0]);
                String other = "046c5178-8238-4df2-b087-2921709c00a1";
                controller.ack(other);
                assertFalse(ackOk[0]);
                assertEquals(other, ackId[0]);
                assertEquals(paid.id, RewardReceipt.read(prefs).id);
                controller.ack(paid.id);
                assertTrue(ackOk[0]);
                assertEquals(paid.id, ackId[0]);
                assertNull(RewardReceipt.read(prefs));
                controller.ack(paid.id); // The JavaScript reply may have been lost.
                assertTrue(ackOk[0]);
                assertEquals(paid.id, ackId[0]);
                assertNull(RewardReceipt.read(prefs));
            } finally {
                controller.destroy();
                prefs.edit().clear().commit();
            }
        });
    }

}
