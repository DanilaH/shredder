package com.danilah.shredder;

/** One ad format, one active request. No recursive retries from SDK callbacks. */
final class Preload<T> {
    private static final long[] BACKOFF = { 30_000, 90_000, 300_000 };
    private static final long LOAD_TIMEOUT = 30_000, TTL = 45 * 60_000L;
    private long generation, deadline, retryAt;
    private int failures;
    private boolean loading;
    private T loaded;

    boolean ready(long now) { return loaded != null && now < deadline; }
    boolean expiredLoad(long now) { return loading && now >= deadline; }
    long begin(long now) {
        if (loading || ready(now) || now < retryAt) return 0;
        loaded = null;
        loading = true;
        deadline = now + LOAD_TIMEOUT;
        return ++generation;
    }
    boolean complete(long ticket, T value, long now) {
        if (!loading || ticket != generation) return false;
        loading = false;
        if (value == null || now >= deadline) {
            retryAt = now + BACKOFF[Math.min(failures++, BACKOFF.length - 1)];
            return false;
        }
        failures = 0;
        deadline = now + TTL;
        loaded = value;
        return true;
    }
    T take(long now) {
        T result = ready(now) ? loaded : null;
        loaded = null;
        return result;
    }
    void reset() {
        generation++;
        loading = false;
        loaded = null;
        retryAt = 0;
        failures = 0;
    }
}
