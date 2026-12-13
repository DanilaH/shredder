package com.danilah.shredder;

import android.content.SharedPreferences;
import java.lang.reflect.Proxy;
import java.util.HashMap;
import java.util.HashSet;
import java.util.Map;
import java.util.Set;
import org.junit.Test;
import static org.junit.Assert.*;

public class RewardReceiptTest {
    private static class Preferences {
        final Map<String,String> values = new HashMap<>();
        boolean failNextCommit;
        int commits;
        final SharedPreferences prefs = (SharedPreferences) Proxy.newProxyInstance(
            SharedPreferences.class.getClassLoader(), new Class<?>[]{SharedPreferences.class},
            (proxy, method, args) -> {
                if ("getString".equals(method.getName())) return values.getOrDefault(args[0], (String) args[1]);
                if ("edit".equals(method.getName())) return editor();
                throw new AssertionError(method.getName());
            });
        private SharedPreferences.Editor editor() {
            Map<String,String> updates = new HashMap<>();
            Set<String> removals = new HashSet<>();
            return (SharedPreferences.Editor) Proxy.newProxyInstance(
                SharedPreferences.Editor.class.getClassLoader(), new Class<?>[]{SharedPreferences.Editor.class},
                (proxy, method, args) -> {
                    switch (method.getName()) {
                        case "putString": updates.put((String) args[0], (String) args[1]); return proxy;
                        case "remove": removals.add((String) args[0]); return proxy;
                        case "apply":
                        case "commit":
                            removals.forEach(values::remove);
                            values.putAll(updates);
                            if ("apply".equals(method.getName())) return null;
                            commits++;
                            boolean ok = !failNextCommit;
                            failNextCommit = false;
                            return ok;
                        default: throw new AssertionError(method.getName());
                    }
                });
        }
    }

    @Test public void noReceiptUnlessBothCallbacksWereSettledAndDurablyWritten() {
        Preferences backing = new Preferences();
        assertNull(RewardReceipt.persist(backing.prefs, AdGate.End.WAIT, AdGate.TURBO));
        assertNull(RewardReceipt.persist(backing.prefs, AdGate.End.CANCELLED, AdGate.TURBO));
        assertEquals(0, backing.commits);
        backing.failNextCommit = true;
        assertNull(RewardReceipt.persist(backing.prefs, AdGate.End.REWARDED, AdGate.TURBO));
        assertTrue(backing.values.isEmpty());
        assertEquals(1, backing.commits);
        RewardReceipt paid = RewardReceipt.persist(backing.prefs, AdGate.End.REWARDED, AdGate.TURBO);
        assertNotNull(paid);
        assertEquals(2, backing.commits); // One transaction for the pair.
        assertEquals(paid.id, RewardReceipt.read(backing.prefs).id);
        assertEquals(AdGate.TURBO, RewardReceipt.read(backing.prefs).placement);
        assertNull(RewardReceipt.persist(backing.prefs, AdGate.End.REWARDED, AdGate.BOOST));
        assertEquals(2, backing.commits); // Cannot overwrite an unacknowledged pair.
    }

    @Test public void failedAcknowledgementRetainsSameDurablePairAndCanBeRetried() {
        Preferences backing = new Preferences();
        RewardReceipt paid = RewardReceipt.persist(backing.prefs, AdGate.End.REWARDED, AdGate.BOOST);
        assertNotNull(paid);
        assertFalse(paid.acknowledge(backing.prefs, "bad"));
        assertEquals(1, backing.commits);
        backing.failNextCommit = true;
        assertFalse(paid.acknowledge(backing.prefs, paid.id));
        assertEquals(paid.id, RewardReceipt.read(backing.prefs).id);
        assertEquals(AdGate.BOOST, RewardReceipt.read(backing.prefs).placement);
        assertTrue(paid.acknowledge(backing.prefs, paid.id));
        assertNull(RewardReceipt.read(backing.prefs));
        assertTrue(backing.values.isEmpty());
    }
}
