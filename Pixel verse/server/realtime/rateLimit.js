'use strict';
/* Per-key token bucket rate limiter (in-memory, injected clock for tests). */

function createRateLimiter({ capacity = 30, refillPerSec = 10, now = Date.now } = {}) {
  const cap = Math.max(1, Number(capacity) || 1);
  const rate = Math.max(0.001, Number(refillPerSec) || 1);
  const buckets = new Map();
  const idleMs = 10 * 60 * 1000;

  function refill(bucket, t) {
    const elapsed = Math.max(0, t - bucket.ts) / 1000;
    if (elapsed > 0) {
      bucket.tokens = Math.min(cap, bucket.tokens + elapsed * rate);
      bucket.ts = t;
    }
    return bucket;
  }

  function take(key, cost = 1) {
    const t = now();
    let bucket = buckets.get(key);
    if (!bucket) {
      bucket = { tokens: cap, ts: t };
      buckets.set(key, bucket);
    }
    refill(bucket, t);
    if (bucket.tokens < cost) {
      return { ok: false, remaining: Math.floor(bucket.tokens), retryAfterMs: Math.max(1, Math.ceil((cost - bucket.tokens) / rate * 1000)) };
    }
    bucket.tokens -= cost;
    return { ok: true, remaining: Math.floor(bucket.tokens), retryAfterMs: 0 };
  }

  function prune() {
    const t = now();
    for (const [key, bucket] of buckets) {
      if (t - bucket.ts > idleMs) buckets.delete(key);
    }
  }

  function reset(key) {
    if (key === undefined) buckets.clear();
    else buckets.delete(key);
  }

  return { take, prune, reset, size: () => buckets.size };
}

module.exports = { createRateLimiter };
