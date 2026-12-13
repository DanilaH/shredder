package com.danilah.shredder;

import android.view.HapticFeedbackConstants;

final class ImpactHaptic {
    private ImpactHaptic() {}
    // Named OS effects preserve accessibility and hardware fallbacks.
    static int kind(String name, int sdk) {
        if (name == null) return HapticFeedbackConstants.CLOCK_TICK;
        switch (name) {
            case "coinCut":
                return sdk >= 34 ? HapticFeedbackConstants.SEGMENT_FREQUENT_TICK : HapticFeedbackConstants.CLOCK_TICK;
            case "paperCut":
                return HapticFeedbackConstants.CONTEXT_CLICK;
            case "stackCut":
                return sdk >= 34 ? HapticFeedbackConstants.GESTURE_THRESHOLD_ACTIVATE : HapticFeedbackConstants.VIRTUAL_KEY;
            case "success":
                return sdk >= 30 ? HapticFeedbackConstants.CONFIRM : HapticFeedbackConstants.VIRTUAL_KEY;
            default:
                return HapticFeedbackConstants.CLOCK_TICK;
        }
    }
}
