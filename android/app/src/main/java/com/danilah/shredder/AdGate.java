package com.danilah.shredder;

/**
 * Single UI-thread state machine. A loader generation is not a show ticket.
 * Time is monotonic and supplied by the caller so callback races are testable.
 */
final class AdGate {
    static final String REWARD = "rewarded", BREAK = "interstitial";
    static final String TURBO = "shredder_turbo", BOOST = "press_boost", BATCH = "batch_clear";
    static final long FIRST_BREAK_MS = 180_000, COOLDOWN_MS = 180_000;
    static final long SHOW_START_TIMEOUT = 12_000, RETURN_GRACE = 2_500, STUCK_TIMEOUT = 150_000;
    static final long REORDER_GRACE = 1_000;

    enum End { WAIT, STALE, CANCELLED, CLOSED, REWARDED }

    static final class Show {
        final int id;
        final String kind, placement;
        final long started;
        boolean shown, departed, rewarded;
        long returned = -1, dismissed = -1;
        Show(int id, String kind, String placement, long now) {
            this.id = id;
            this.kind = kind;
            this.placement = placement;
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
    Show active() { return current; }
    boolean owns(Show show) { return show != null && show == current; }
    static boolean rewardedPlacement(String placement) {
        return TURBO.equals(placement) || BOOST.equals(placement);
    }
    boolean canShow(String kind, boolean ready, boolean pending, long now) {
        if (!foreground || !ready || current != null) return false;
        if (REWARD.equals(kind)) return !pending;
        return BREAK.equals(kind) && playing(now) >= nextBreak;
    }
    Show begin(int id, String kind, String placement, boolean ready, boolean pending, long now) {
        if (id <= 0 || !canShow(kind, ready, pending, now)) return null;
        if (REWARD.equals(kind) ? !rewardedPlacement(placement) : !BATCH.equals(placement)) return null;
        current = new Show(id, kind, placement, now);
        account(now);
        return current;
    }
    void shown(Show show, long now) {
        if (owns(show) && !show.shown && !expired(show, now)) {
            show.shown = true;
            nextBreak = playing(now) + COOLDOWN_MS;
        }
    }
    boolean confirmReward(Show show, long now) {
        if (!owns(show) || show.rewarded || !REWARD.equals(show.kind) || expired(show, now) ||
                (show.dismissed >= 0 && now - show.dismissed >= REORDER_GRACE)) return false;
        show.rewarded = true;
        // The SDK identifying a completed view also establishes it was shown.
        shown(show, now);
        return true;
    }
    boolean dismiss(Show show, long now) {
        if (!owns(show) || show.dismissed >= 0 || expired(show, now)) return false;
        show.dismissed = now;
        return true;
    }
    End resolve(Show show, boolean safe, long now) {
        if (!owns(show)) return End.STALE;
        End end;
        if (!safe || expired(show, now)) end = End.CANCELLED;
        else if (show.dismissed < 0) return End.WAIT;
        else if (REWARD.equals(show.kind)) {
            if (show.rewarded) end = End.REWARDED;
            else if (now - show.dismissed < REORDER_GRACE) return End.WAIT;
            else end = End.CANCELLED;
        } else end = show.shown ? End.CLOSED : End.CANCELLED;
        current = null;
        account(now);
        return end;
    }
    private static boolean expired(Show show, long now) {
        if (now - show.started >= STUCK_TIMEOUT) return true;
        if (show.returned >= 0 && now - show.returned >= RETURN_GRACE) return true;
        return !show.shown && !show.departed && now - show.started >= SHOW_START_TIMEOUT;
    }
    Show abandoned(long now) {
        return foreground && current != null && expired(current, now) ? current : null;
    }
}
