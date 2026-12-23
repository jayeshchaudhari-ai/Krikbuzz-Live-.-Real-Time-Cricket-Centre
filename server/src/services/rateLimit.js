import { config } from '../config.js';
import { pubsub } from './pubsub.js';

// In-memory sliding-window buckets fallback (key -> array of timestamps ms)
const memoryWindows = new Map();

/**
 * Sliding-window rate limiter (default: 5 messages per 10 seconds per user).
 * Uses Redis sorted sets when Redis is connected so limits hold across WS instances.
 */
export async function checkRateLimit(
  key,
  max = config.rateLimitMax,
  windowMs = config.rateLimitWindowMs
) {
  const now = Date.now();
  const cutoff = now - windowMs;
  const redis = pubsub.getRedisClient();

  if (redis) {
    const redisKey = `krikbuzz:rl:${key}`;
    const member = `${now}-${Math.random().toString(36).slice(2, 8)}`;
    try {
      const results = await redis
        .multi()
        .zremrangebyscore(redisKey, 0, cutoff)
        .zcard(redisKey)
        .zadd(redisKey, now, member)
        .pexpire(redisKey, windowMs)
        .exec();

      const currentCount = Number(results?.[1]?.[1] || 0);
      if (currentCount >= max) {
        // Undo the speculative add so rejected calls don't extend the lock
        await redis.zrem(redisKey, member).catch(() => {});
        const oldest = await redis.zrange(redisKey, 0, 0, 'WITHSCORES');
        const oldestTs = oldest?.[1] ? Number(oldest[1]) : now;
        const retryAfterMs = Math.max(200, windowMs - (now - oldestTs));
        return { allowed: false, remaining: 0, retryAfterMs };
      }
      return {
        allowed: true,
        remaining: Math.max(0, max - currentCount - 1),
        retryAfterMs: 0,
      };
    } catch {
      // Fall through to in-memory limiter if Redis hiccups
    }
  }

  const timestamps = (memoryWindows.get(key) || []).filter((ts) => ts > cutoff);
  if (timestamps.length >= max) {
    const retryAfterMs = Math.max(200, windowMs - (now - timestamps[0]));
    memoryWindows.set(key, timestamps);
    return { allowed: false, remaining: 0, retryAfterMs };
  }

  timestamps.push(now);
  memoryWindows.set(key, timestamps);
  return {
    allowed: true,
    remaining: Math.max(0, max - timestamps.length),
    retryAfterMs: 0,
  };
}

export function resetRateLimitsForTest() {
  memoryWindows.clear();
}
