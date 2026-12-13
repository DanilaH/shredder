package com.danilah.shredder;

import android.content.SharedPreferences;
import java.util.UUID;
import java.util.regex.Pattern;

/** Durable, local-only receipt. An old UUID-only receipt belongs to press_boost. */
final class RewardReceipt {
    private static final String ID_KEY = "unclaimed", PLACE_KEY = "unclaimed-placement";
    private static final Pattern UUID4 = Pattern.compile(
        "[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}");
    final String id, placement;

    private RewardReceipt(String id, String placement) {
        this.id = id;
        this.placement = placement;
    }
    static boolean validId(String id) { return id != null && UUID4.matcher(id).matches(); }
    static RewardReceipt decode(String id, String placement) {
        if (!validId(id)) return null;
        if (placement == null) placement = AdGate.BOOST;
        if (!AdGate.rewardedPlacement(placement)) return null;
        return new RewardReceipt(id, placement);
    }
    static RewardReceipt read(SharedPreferences prefs) {
        try { return decode(prefs.getString(ID_KEY, null), prefs.getString(PLACE_KEY, null)); }
        catch (ClassCastException malformed) { return null; }
    }
    static RewardReceipt persist(SharedPreferences prefs, AdGate.End end, String placement) {
        if (end != AdGate.End.REWARDED || !AdGate.rewardedPlacement(placement) || read(prefs) != null) return null;
        String id = UUID.randomUUID().toString();
        if (prefs.edit().putString(ID_KEY, id).putString(PLACE_KEY, placement).commit()) {
            return new RewardReceipt(id, placement);
        }
        // Android's preference memory is changed even if the disk write
        // failed. Do not replay a receipt we could not durably confirm.
        prefs.edit().remove(ID_KEY).remove(PLACE_KEY).apply();
        return null;
    }
    boolean acknowledge(SharedPreferences prefs, String ack) {
        if (!id.equals(ack)) return false;
        RewardReceipt stored = read(prefs);
        if (stored == null || !id.equals(stored.id) || !placement.equals(stored.placement)) return false;
        if (prefs.edit().remove(ID_KEY).remove(PLACE_KEY).commit()) return true;
        // Failed storage deletion is not an acknowledgement. Keep the same
        // in-memory pair for a later idempotent replay, without minting again.
        prefs.edit().putString(ID_KEY, id).putString(PLACE_KEY, placement).apply();
        return false;
    }
}
