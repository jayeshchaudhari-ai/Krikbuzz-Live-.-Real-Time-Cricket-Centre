import { EventEmitter } from 'node:events';
import Redis from 'ioredis';
import { config } from '../config.js';

const CHANNEL_PREFIX = 'krikbuzz:match:';

/**
 * Pub/Sub abstraction supporting multi-instance Redis Pub/Sub (G1)
 * with graceful in-memory fallback when Redis is unavailable or unconfigured.
 */
class MatchPubSub {
  constructor() {
    this.local = new EventEmitter();
    this.local.setMaxListeners(0);
    this.redisPub = null;
    this.redisSub = null;
    this.usingRedis = false;
    this.subscribedMatches = new Set();
    this.handlers = new Map();
  }

  async connect(redisUrl = config.redisUrl) {
    if (!redisUrl) {
      this.usingRedis = false;
      return false;
    }

    try {
      const pub = new Redis(redisUrl, {
        maxRetriesPerRequest: 2,
        retryStrategy: (times) => (times > 3 ? null : Math.min(times * 200, 1000)),
        lazyConnect: true,
      });
      const sub = new Redis(redisUrl, {
        maxRetriesPerRequest: 2,
        retryStrategy: (times) => (times > 3 ? null : Math.min(times * 200, 1000)),
        lazyConnect: true,
      });

      pub.on('error', (err) => {
        if (this.usingRedis) {
          console.warn('[pubsub] Redis pub error:', err.message);
        }
      });
      sub.on('error', (err) => {
        if (this.usingRedis) {
          console.warn('[pubsub] Redis sub error:', err.message);
        }
      });

      await Promise.all([pub.connect(), sub.connect()]);
      await pub.ping();

      sub.on('message', (channel, rawMessage) => {
        const matchId = channel.startsWith(CHANNEL_PREFIX)
          ? channel.slice(CHANNEL_PREFIX.length)
          : channel;
        try {
          const payload = JSON.parse(rawMessage);
          this._dispatchLocal(matchId, payload);
        } catch (err) {
          console.warn('[pubsub] Failed to parse Redis message:', err.message);
        }
      });

      this.redisPub = pub;
      this.redisSub = sub;
      this.usingRedis = true;
      console.log(`[pubsub] Connected to Redis Pub/Sub (${redisUrl})`);
      return true;
    } catch (err) {
      console.warn(
        `[pubsub] Redis unavailable (${err.message}). Falling back to in-memory pub/sub.`
      );
      this.redisPub = null;
      this.redisSub = null;
      this.usingRedis = false;
      return false;
    }
  }

  _dispatchLocal(matchId, payload) {
    this.local.emit(`match:${matchId}`, payload);
  }

  async subscribe(matchId, handler) {
    const key = `match:${matchId}`;
    this.local.on(key, handler);

    if (this.usingRedis && this.redisSub && !this.subscribedMatches.has(matchId)) {
      this.subscribedMatches.add(matchId);
      await this.redisSub.subscribe(`${CHANNEL_PREFIX}${matchId}`);
    }

    return () => {
      this.local.off(key, handler);
    };
  }

  async publish(matchId, payload) {
    if (this.usingRedis && this.redisPub) {
      try {
        await this.redisPub.publish(
          `${CHANNEL_PREFIX}${matchId}`,
          JSON.stringify(payload)
        );
        return;
      } catch (err) {
        console.warn('[pubsub] Redis publish failed, using local:', err.message);
      }
    }
    this._dispatchLocal(matchId, payload);
  }

  getRedisClient() {
    return this.usingRedis ? this.redisPub : null;
  }

  async close() {
    this.subscribedMatches.clear();
    if (this.redisPub) {
      await this.redisPub.quit().catch(() => {});
      this.redisPub = null;
    }
    if (this.redisSub) {
      await this.redisSub.quit().catch(() => {});
      this.redisSub = null;
    }
    this.usingRedis = false;
  }
}

export const pubsub = new MatchPubSub();
