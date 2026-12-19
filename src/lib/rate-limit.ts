/**
 * Lightweight in-memory rate limiter (per server instance).
 * For multi-instance deployments replace with Redis-backed storage.
 */

interface Bucket {
  count: number;
  resetAt: number;
}

const buckets = new Map<string, Bucket>();

// Periodically drop expired buckets so the map doesn't grow unbounded.
const SWEEP_MS = 60_000;
let lastSweep = Date.now();

function sweep() {
  const now = Date.now();
  if (now - lastSweep < SWEEP_MS) return;
  lastSweep = now;
  for (const [k, b] of buckets) {
    if (b.resetAt <= now) buckets.delete(k);
  }
}

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
}

/**
 * Fixed-window limiter.
 * @param key      unique bucket key, e.g. `login:${ip}` or `reset:${email}`
 * @param limit    max requests per window
 * @param windowMs window length in milliseconds
 */
export function rateLimit(key: string, limit: number, windowMs: number): RateLimitResult {
  sweep();
  const now = Date.now();
  const b = buckets.get(key);
  if (!b || b.resetAt <= now) {
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    return { allowed: true, remaining: limit - 1, retryAfterSeconds: 0 };
  }
  b.count += 1;
  if (b.count > limit) {
    return { allowed: false, remaining: 0, retryAfterSeconds: Math.ceil((b.resetAt - now) / 1000) };
  }
  return { allowed: true, remaining: limit - b.count, retryAfterSeconds: 0 };
}

/** Record a failed attempt; returns true when the caller is now locked out. */
export function recordFailure(key: string, maxFailures: number, lockMs: number): boolean {
  sweep();
  const now = Date.now();
  const lockKey = `fail:${key}`;
  const b = buckets.get(lockKey);
  if (!b || b.resetAt <= now) {
    buckets.set(lockKey, { count: 1, resetAt: now + lockMs });
    return false;
  }
  b.count += 1;
  return b.count >= maxFailures;
}

/** Reset the failure counter (e.g. after a successful login). */
export function clearFailures(key: string): void {
  buckets.delete(`fail:${key}`);
}

/** Best-effort client IP extraction (works behind nginx/Cloudflare). */
export function clientIp(req: Request): string {
  const h = req.headers;
  return (
    h.get("cf-connecting-ip") ||
    h.get("x-real-ip") ||
    h.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    "unknown"
  );
}
