package com.danilah.shredder;

import static android.view.HapticFeedbackConstants.*;
import static org.junit.Assert.*;
import org.junit.Test;

public final class ImpactHapticTest {
    @Test public void sdk24UsesAvailableFallbacks() {
        assertEquals(CLOCK_TICK, ImpactHaptic.kind("coinCut", 24));
        assertEquals(CONTEXT_CLICK, ImpactHaptic.kind("paperCut", 24));
        assertEquals(VIRTUAL_KEY, ImpactHaptic.kind("stackCut", 24));
        assertEquals(VIRTUAL_KEY, ImpactHaptic.kind("success", 24));
        assertEquals(CLOCK_TICK, ImpactHaptic.kind("tap", 24));
    }
    @Test public void sdk30EnablesConfirmationButKeepsMaterialFallbacks() {
        assertEquals(CLOCK_TICK, ImpactHaptic.kind("coinCut", 30));
        assertEquals(CONTEXT_CLICK, ImpactHaptic.kind("paperCut", 30));
        assertEquals(VIRTUAL_KEY, ImpactHaptic.kind("stackCut", 30));
        assertEquals(CONFIRM, ImpactHaptic.kind("success", 30));
        assertEquals(CLOCK_TICK, ImpactHaptic.kind("tap", 30));
    }
    @Test public void sdk35DistinguishesEveryMaterial() {
        assertEquals(SEGMENT_FREQUENT_TICK, ImpactHaptic.kind("coinCut", 35));
        assertEquals(CONTEXT_CLICK, ImpactHaptic.kind("paperCut", 35));
        assertEquals(GESTURE_THRESHOLD_ACTIVATE, ImpactHaptic.kind("stackCut", 35));
        assertEquals(CONFIRM, ImpactHaptic.kind("success", 35));
        assertEquals(CLOCK_TICK, ImpactHaptic.kind("tap", 35));
        assertEquals(CLOCK_TICK, ImpactHaptic.kind("unexpected", 35));
        assertEquals(CLOCK_TICK, ImpactHaptic.kind(null, 35));
    }
}
