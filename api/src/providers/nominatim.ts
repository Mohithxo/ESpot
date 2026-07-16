import { config } from '../config.js';
import type { Cache } from '../cache/cache.js';
import type { GeocodeResult, GeocodingProvider } from './types.js';

const GEOCODE_TTL_SECONDS = 7 * 24 * 3600;
const MIN_REQUEST_INTERVAL_MS = 1100; // Nominatim policy: max 1 req/sec

interface NominatimItem {
  display_name: string;
  lat: string;
  lon: string;
  type?: string;
  importance?: number;
}

/**
 * Nominatim search, throttled to the public usage policy (1 req/sec,
 * identifying User-Agent) with a long cache in front so repeat queries
 * never hit the network.
 */
export class NominatimGeocodingProvider implements GeocodingProvider {
  private queue: Promise<unknown> = Promise.resolve();
  private lastRequestAt = 0;

  constructor(private cache: Cache) {}

  async search(query: string, limit = 6): Promise<GeocodeResult[]> {
    const normalized = query.trim().toLowerCase();
    if (normalized.length < 3) return [];
    const key = `nominatim:v1:${limit}:${normalized}`;
    const cached = await this.cache.get<GeocodeResult[]>(key);
    if (cached) return cached;

    const results = await this.enqueue(() => this.fetchSearch(normalized, limit));
    await this.cache.set(key, results, GEOCODE_TTL_SECONDS);
    return results;
  }

  /** Serialise requests and enforce the minimum interval between them. */
  private enqueue<T>(task: () => Promise<T>): Promise<T> {
    const run = this.queue.then(async () => {
      const wait = this.lastRequestAt + MIN_REQUEST_INTERVAL_MS - Date.now();
      if (wait > 0) await new Promise((r) => setTimeout(r, wait));
      this.lastRequestAt = Date.now();
      return task();
    });
    this.queue = run.catch(() => undefined);
    return run;
  }

  private async fetchSearch(query: string, limit: number): Promise<GeocodeResult[]> {
    const params = new URLSearchParams({
      q: query,
      format: 'json',
      countrycodes: 'in',
      limit: String(limit),
      addressdetails: '0',
    });
    const res = await fetch(`${config.nominatimBaseUrl}/search?${params}`, {
      headers: { 'User-Agent': config.nominatimUserAgent },
    });
    if (!res.ok) throw new Error(`Nominatim HTTP ${res.status}`);
    const items = (await res.json()) as NominatimItem[];
    return items.map((i) => ({
      name: i.display_name,
      lat: Number(i.lat),
      lng: Number(i.lon),
      type: i.type,
    }));
  }
}
