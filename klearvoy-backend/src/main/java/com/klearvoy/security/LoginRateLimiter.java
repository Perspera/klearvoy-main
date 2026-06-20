package com.klearvoy.security;

import org.springframework.stereotype.Component;

import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.TimeUnit;

/**
 * Simple in-memory IP-based login rate limiter.
 * 5 failures in 5 minutes → 15 minute lockout.
 */
@Component
public class LoginRateLimiter {

    private static final int MAX_ATTEMPTS = 5;
    private static final long WINDOW_MS = TimeUnit.MINUTES.toMillis(5);
    private static final long LOCKOUT_MS = TimeUnit.MINUTES.toMillis(15);

    private final Map<String, AttemptRecord> attempts = new ConcurrentHashMap<>();

    /**
     * Check if the IP is allowed to attempt login.
     * @return remaining seconds if locked out, 0 if allowed
     */
    public long checkAllowed(String ip) {
        AttemptRecord record = attempts.get(ip);
        if (record == null) return 0;

        long now = System.currentTimeMillis();

        // Check if currently locked out
        if (record.lockedUntil > 0 && now < record.lockedUntil) {
            return (record.lockedUntil - now) / 1000;
        }

        // Reset if window has passed
        if (now - record.firstAttempt > WINDOW_MS) {
            attempts.remove(ip);
        }

        return 0;
    }

    /**
     * Record a failed login attempt.
     * @return true if the IP is now locked out
     */
    public boolean recordFailure(String ip) {
        long now = System.currentTimeMillis();
        AttemptRecord record = attempts.computeIfAbsent(ip, k -> new AttemptRecord());

        if (record.firstAttempt == 0 || now - record.firstAttempt > WINDOW_MS) {
            record.firstAttempt = now;
            record.count = 1;
        } else {
            record.count++;
        }

        if (record.count >= MAX_ATTEMPTS) {
            record.lockedUntil = now + LOCKOUT_MS;
            return true;
        }
        return false;
    }

    /**
     * Clear the record for a successful login.
     */
    public void clear(String ip) {
        attempts.remove(ip);
    }

    private static class AttemptRecord {
        long firstAttempt;
        long lockedUntil;
        int count;
    }
}
