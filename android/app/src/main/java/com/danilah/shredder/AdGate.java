package com.danilah.shredder;

/**
 * Single UI-thread state machine. A preload generation is not a show ticket.
 * Time is monotonic and supplied by the caller so lifecycle races are testable.
 */
final class AdGate {
    static final String REWARD = "rewarded", BREAK = "interstitial";
    static final long FIRST_BREAK_MS = 180_000, COOLDOWN_MS = 180_000;
    static final long SHOW_START_TIMEOUT = 12_000, RETURN_GRACE = 2_500, STUCK_TIMEOUT = 150_000;

    static final class Show {
        final int id;
        final String kind;
        final long started;
        boolean shown, departed, credited;
        long returned = -1;
        Show(int id, String kind, long now) {
            this.id = id;
            this.kind = kind;
            this.started = now;
        }
    }

    private Show current;
    private long elapsed, since = -1, nextBreak = FIRST_BREAK_MS;
    private boolean foreground;
    private long playing(long now) {
        return elapsed + (since < 0 ? 0 : Math.max(0, now - since));
    }
    private void account(long now) {
        elapsed = playing(now);
        since = foreground && current == null ? now : -1;
    }
    void foreground(boolean value, long now) {
        if (foreground == value) return;
        foreground = value;
        account(now);
        if (current != null) {
            if (!value) current.departed = true;
            current.returned = value && current.departed ? now : -1;
        }
    }
    boolean idle() { return current == null; }
    boolean owns(Show show) { return show != null && show == current; }
    boolean canShow(String kind, boolean ready, boolean pending, long now) {
        if (!foreground || !ready || current != null) return false;
        if (REWARD.equals(kind)) return !pending;
        return BREAK.equals(kind) && playing(now) >= nextBreak;
    }
    Show begin(int id, String kind, String placement, boolean ready, boolean pending, long now) {
        if (id <= 0 || !canShow(kind, ready, pending, now)) return null;
        if (!(REWARD.equals(kind) ? "press_boost" : "batch_clear").equals(placement)) return null;
        current = new Show(id, kind, now);
        account(now);
        return current;
    }
    void shown(Show show, long now) {
        if (owns(show) && !show.shown) {
            show.shown = true;
            nextBreak = playing(now) + COOLDOWN_MS;
        }
    }
    boolean confirmReward(Show show) {
        if (!owns(show) || show.credited || !REWARD.equals(show.kind)) return false;
        show.credited = true;
        return true;
    }
    boolean finish(Show show, long now) {
        if (!owns(show)) return false;
        current = null;
        account(now);
        return true;
    }
    Show abandoned(long now) {
        if (!foreground || current == null) return null;
        if (current.returned >= 0 && now - current.returned >= RETURN_GRACE) return current;
        if (!current.shown && !current.departed && now - current.started >= SHOW_START_TIMEOUT) return current;
        return now - current.started >= STUCK_TIMEOUT ? current : null;
    }
}
