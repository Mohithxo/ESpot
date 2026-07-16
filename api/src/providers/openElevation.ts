import { config } from '../config.js';
import type { Cache } from '../cache/cache.js';
import type { LatLng } from '../core/types.js';
import type { ElevationProvider } from './types.js';

const ELEV_TTL_SECONDS = 30 * 24 * 3600; // terrain doesn't move
const BATCH_SIZE = 100;

/**
 * Open-Elevation public API. Elevations are cached per rounded point
 * (~110 m grid) so overlapping routes reuse each other's lookups.
 * Failures return zeros — the caller treats that as "flat" and warns.
 */
export class OpenElevationProvider implements ElevationProvider {
  constructor(private cache: Cache) {}

  private keyOf(p: LatLng): string {
    return `elev:v1:${p.lat.toFixed(3)},${p.lng.toFixed(3)}`;
  }

  async getElevations(points: LatLng[]): Promise<number[]> {
    if (points.length === 0) return [];
    const keys = points.map((p) => this.keyOf(p));
    const cached = await this.cache.getMany<number>(keys);

    const missingIdx: number[] = [];
    for (let i = 0; i < cached.length; i++) {
      if (cached[i] === null) missingIdx.push(i);
    }

    const results = cached.map((v) => v ?? 0);
    if (missingIdx.length === 0) return results;

    for (let offset = 0; offset < missingIdx.length; offset += BATCH_SIZE) {
      const batchIdx = missingIdx.slice(offset, offset + BATCH_SIZE);
      const locations = batchIdx.map((i) => ({
        latitude: points[i].lat,
        longitude: points[i].lng,
      }));
      const res = await fetch(`${config.openElevationBaseUrl}/api/v1/lookup`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ locations }),
      });
      if (!res.ok) throw new Error(`Open-Elevation HTTP ${res.status}`);
      const body = (await res.json()) as { results: { elevation: number }[] };
      if (!body.results || body.results.length !== batchIdx.length) {
        throw new Error('Open-Elevation returned a malformed response');
      }
      const toCache: { key: string; value: number }[] = [];
      body.results.forEach((r, j) => {
        const i = batchIdx[j];
        results[i] = r.elevation ?? 0;
        toCache.push({ key: keys[i], value: results[i] });
      });
      await this.cache.setMany(toCache, ELEV_TTL_SECONDS);
    }
    return results;
  }
}
