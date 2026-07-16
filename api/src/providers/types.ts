import type { ChargingStation, LatLng } from '../core/types.js';

/**
 * Provider abstractions. The plan logic only ever sees these interfaces,
 * so OSRM/OCM/Nominatim/Open-Elevation can each be swapped for self-hosted
 * or commercial alternatives without touching the planner.
 */

export interface RouteResult {
  /** Full route geometry, ordered start → destination. */
  geometry: LatLng[];
  distanceKm: number;
  durationMin: number;
  /**
   * Per-leg speed lookup support: cumulative distance (km) and time (min)
   * at each geometry vertex. Same length as geometry when available.
   */
  cumDistKm?: number[];
  cumTimeMin?: number[];
}

export interface RoutingProvider {
  getRoute(start: LatLng, destination: LatLng): Promise<RouteResult>;
  /**
   * Up to `maxAlternatives` distinct routes (including the primary), best
   * first. Enables charger-aware route selection — picking the road with
   * usable charging rather than just the fastest one.
   */
  getRoutes(
    start: LatLng,
    destination: LatLng,
    maxAlternatives?: number,
  ): Promise<RouteResult[]>;
  /** A single route passing through the given waypoints in order. */
  getRouteVia(points: LatLng[]): Promise<RouteResult>;
}

export interface ChargingStationProvider {
  /** All known stations within radiusKm of a point. */
  findNear(point: LatLng, radiusKm: number): Promise<ChargingStation[]>;
}

export interface ElevationProvider {
  /** Elevation in metres for each input point, same order. */
  getElevations(points: LatLng[]): Promise<number[]>;
}

export interface GeocodeResult {
  name: string;
  lat: number;
  lng: number;
  type?: string;
}

export interface GeocodingProvider {
  search(query: string, limit?: number): Promise<GeocodeResult[]>;
}
