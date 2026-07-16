import { createClient, type RedisClientType } from 'redis';
import { config } from '../config.js';

/**
 * TTL cache abstraction. Redis when REDIS_URL is set and reachable,
 * otherwise an in-process LRU-ish memory cache — so the app always runs,
 * with or without local infra.
 */
export interface Cache {
  get<T>(key: string): Promise<T | null>;
  set(key: string, value: unknown, ttlSeconds: number): Promise<void>;
  getMany<T>(keys: string[]): Promise<(T | null)[]>;
  setMany(entries: { key: string; value: unknown }[], ttlSeconds: number): Promise<void>;
}

const MEMORY_CACHE_MAX_ENTRIES = 5000;

class MemoryCache implements Cache {
  private store = new Map<string, { value: unknown; expiresAt: number }>();

  async get<T>(key: string): Promise<T | null> {
    const entry = this.store.get(key);
    if (!entry) return null;
    if (entry.expiresAt < Date.now()) {
      this.store.delete(key);
      return null;
    }
    return entry.value as T;
  }

  async set(key: string, value: unknown, ttlSeconds: number): Promise<void> {
    if (this.store.size >= MEMORY_CACHE_MAX_ENTRIES) {
      // Evict the oldest-inserted entries (Map preserves insertion order).
      const evict = Math.ceil(MEMORY_CACHE_MAX_ENTRIES * 0.1);
      let i = 0;
      for (const k of this.store.keys()) {
        this.store.delete(k);
        if (++i >= evict) break;
      }
    }
    this.store.set(key, { value, expiresAt: Date.now() + ttlSeconds * 1000 });
  }

  async getMany<T>(keys: string[]): Promise<(T | null)[]> {
    return Promise.all(keys.map((k) => this.get<T>(k)));
  }

  async setMany(entries: { key: string; value: unknown }[], ttlSeconds: number): Promise<void> {
    for (const e of entries) await this.set(e.key, e.value, ttlSeconds);
  }
}

class RedisCache implements Cache {
  constructor(private client: RedisClientType) {}

  async get<T>(key: string): Promise<T | null> {
    const raw = await this.client.get(key);
    return raw === null ? null : (JSON.parse(raw) as T);
  }

  async set(key: string, value: unknown, ttlSeconds: number): Promise<void> {
    await this.client.set(key, JSON.stringify(value), { EX: ttlSeconds });
  }

  async getMany<T>(keys: string[]): Promise<(T | null)[]> {
    if (keys.length === 0) return [];
    const raws = await this.client.mGet(keys);
    return raws.map((raw) => (raw === null ? null : (JSON.parse(raw) as T)));
  }

  async setMany(entries: { key: string; value: unknown }[], ttlSeconds: number): Promise<void> {
    if (entries.length === 0) return;
    const multi = this.client.multi();
    for (const e of entries) {
      multi.set(e.key, JSON.stringify(e.value), { EX: ttlSeconds });
    }
    await multi.exec();
  }
}

let instance: Cache | null = null;

export async function getCache(): Promise<Cache> {
  if (instance) return instance;
  if (config.redisUrl) {
    try {
      const client: RedisClientType = createClient({
        url: config.redisUrl,
        socket: { connectTimeout: 3000, reconnectStrategy: (r) => (r > 5 ? false : 500) },
      });
      client.on('error', (err) => console.warn('[cache] redis error:', err.message));
      await client.connect();
      console.log('[cache] using Redis');
      instance = new RedisCache(client);
      return instance;
    } catch (err) {
      console.warn(
        `[cache] Redis unavailable (${(err as Error).message}) — falling back to memory cache`,
      );
    }
  } else {
    console.log('[cache] REDIS_URL not set — using in-process memory cache');
  }
  instance = new MemoryCache();
  return instance;
}
