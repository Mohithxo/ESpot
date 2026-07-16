import { config } from '../config.js';
import type { LatLng } from '../core/types.js';
import type { Cache } from '../cache/cache.js';
import type { RouteResult, RoutingProvider } from './types.js';

const ROUTE_TTL_SECONDS = 6 * 3600;

interface OsrmResponse {
  code: string;
  routes?: {
    distance: number; // metres
    duration: number; // seconds
    geometry: { coordinates: [number, number][] }; // [lng, lat]
    legs: { annotation?: { distance: number[]; duration: number[] } }[];
  }[];
}

/**
 * OSRM public demo server. Demo-use only per its usage policy — responses
 * are cached aggressively and the base URL is configurable for
 * self-hosting later.
 */
export class OsrmRoutingProvider implements RoutingProvider {
  constructor(private cache: Cache) {}

  async getRoute(start: LatLng, destination: LatLng): Promise<RouteResult> {
    return (await this.getRoutes(start, destination, 0))[0];
  }

  async getRouteVia(points: LatLng[]): Promise<RouteResult> {
    if (points.length < 2) throw new Error('getRouteVia needs at least 2 points');
    const key = `routeVia:v1:${points.map((p) => `${p.lat.toFixed(3)},${p.lng.toFixed(3)}`).join(';')}`;
    const cached = await this.cache.get<RouteResult>(key);
    if (cached) return cached;

    const coords = points.map((p) => `${p.lng},${p.lat}`).join(';');
    const url =
      `${config.osrmBaseUrl}/route/v1/driving/${coords}` +
      `?overview=full&geometries=geojson&annotations=distance,duration&steps=false`;
    const res = await fetch(url, { headers: { 'User-Agent': config.nominatimUserAgent } });
    if (!res.ok) throw new Error(`OSRM request failed: HTTP ${res.status}`);
    const body = (await res.json()) as OsrmResponse;
    if (body.code !== 'Ok' || !body.routes?.length) {
      throw new Error(`OSRM found no route (code: ${body.code})`);
    }
    const result = mapOsrmRoute(body.routes[0]);
    await this.cache.set(key, result, ROUTE_TTL_SECONDS);
    return result;
  }

  async getRoutes(
    start: LatLng,
    destination: LatLng,
    maxAlternatives = 2,
  ): Promise<RouteResult[]> {
    const key =
      `routes:v2:${start.lat.toFixed(4)},${start.lng.toFixed(4)}:` +
      `${destination.lat.toFixed(4)},${destination.lng.toFixed(4)}:${maxAlternatives}`;
    const cached = await this.cache.get<RouteResult[]>(key);
    if (cached) return cached;

    const coords = `${start.lng},${start.lat};${destination.lng},${destination.lat}`;
    // alternatives=N asks OSRM for up to N extra routes; 0 disables them.
    const altParam = maxAlternatives > 0 ? String(maxAlternatives) : 'false';
    const url =
      `${config.osrmBaseUrl}/route/v1/driving/${coords}` +
      `?overview=full&geometries=geojson&annotations=distance,duration&steps=false` +
      `&alternatives=${altParam}`;
    const res = await fetch(url, { headers: { 'User-Agent': config.nominatimUserAgent } });
    if (!res.ok) {
      throw new Error(`OSRM request failed: HTTP ${res.status}`);
    }
    const body = (await res.json()) as OsrmResponse;
    if (body.code !== 'Ok' || !body.routes?.length) {
      throw new Error(`OSRM found no route (code: ${body.code})`);
    }
    const results = body.routes.map(mapOsrmRoute);
    await this.cache.set(key, results, ROUTE_TTL_SECONDS);
    return results;
  }
}

type OsrmRoute = NonNullable<OsrmResponse['routes']>[number];

function mapOsrmRoute(route: OsrmRoute): RouteResult {
  const geometry = route.geometry.coordinates.map(([lng, lat]) => ({ lat, lng }));

  // Flatten per-edge annotations (across all legs, for multi-waypoint
  // routes) into cumulative distance/time per vertex so the planner can
  // derive average speed over any route window.
  let cumDistKm: number[] | undefined;
  let cumTimeMin: number[] | undefined;
  const dist: number[] = [];
  const dur: number[] = [];
  for (const leg of route.legs) {
    if (leg.annotation) {
      dist.push(...leg.annotation.distance);
      dur.push(...leg.annotation.duration);
    }
  }
  if (dist.length === geometry.length - 1) {
    cumDistKm = [0];
    cumTimeMin = [0];
    for (let i = 0; i < dist.length; i++) {
      cumDistKm.push(cumDistKm[i] + dist[i] / 1000);
      cumTimeMin.push(cumTimeMin[i] + dur[i] / 60);
    }
  }

  return {
    geometry,
    distanceKm: route.distance / 1000,
    durationMin: route.duration / 60,
    cumDistKm,
    cumTimeMin,
  };
}
