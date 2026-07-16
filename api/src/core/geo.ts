import type { LatLng } from './types.js';

const EARTH_RADIUS_KM = 6371;
const toRad = (deg: number) => (deg * Math.PI) / 180;

export function haversineKm(a: LatLng, b: LatLng): number {
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const sinLat = Math.sin(dLat / 2);
  const sinLng = Math.sin(dLng / 2);
  const h =
    sinLat * sinLat +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * sinLng * sinLng;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.min(Math.sqrt(h), 1));
}

/** Running distance (km) from the first point to each vertex. */
export function cumulativeDistancesKm(points: LatLng[]): number[] {
  const cum: number[] = new Array(points.length);
  cum[0] = 0;
  for (let i = 1; i < points.length; i++) {
    cum[i] = cum[i - 1] + haversineKm(points[i - 1], points[i]);
  }
  return cum;
}

export interface RoutePoint extends LatLng {
  /** Distance along the polyline from its start. */
  distKm: number;
}

function lerp(a: LatLng, b: LatLng, t: number): LatLng {
  return { lat: a.lat + (b.lat - a.lat) * t, lng: a.lng + (b.lng - a.lng) * t };
}

/**
 * Resample a polyline at a fixed interval. Always includes the first and
 * last points. Interval must be > 0.
 */
export function samplePolyline(points: LatLng[], everyKm: number): RoutePoint[] {
  if (points.length === 0) return [];
  if (!(everyKm > 0)) throw new Error(`Invalid sample interval: ${everyKm}`);
  const cum = cumulativeDistancesKm(points);
  const total = cum[cum.length - 1];
  const samples: RoutePoint[] = [{ ...points[0], distKm: 0 }];
  let seg = 1;
  for (let d = everyKm; d < total; d += everyKm) {
    while (seg < points.length - 1 && cum[seg] < d) seg++;
    const segLen = cum[seg] - cum[seg - 1];
    const t = segLen > 0 ? (d - cum[seg - 1]) / segLen : 0;
    samples.push({ ...lerp(points[seg - 1], points[seg], t), distKm: d });
  }
  if (total > 0) {
    samples.push({ ...points[points.length - 1], distKm: total });
  }
  return samples;
}

/**
 * Locate the nearest polyline sample to a point. Vertex-nearest
 * approximation — accurate to roughly half the polyline's vertex spacing,
 * so project against a densely sampled polyline (~1 km spacing).
 */
export function nearestOnPolyline(
  point: LatLng,
  polyline: RoutePoint[],
): { distAlongKm: number; offsetKm: number } {
  let best = Number.POSITIVE_INFINITY;
  let bestDist = 0;
  for (const p of polyline) {
    const d = haversineKm(point, p);
    if (d < best) {
      best = d;
      bestDist = p.distKm;
    }
  }
  return { distAlongKm: bestDist, offsetKm: best };
}

export interface BBox {
  minLat: number;
  minLng: number;
  maxLat: number;
  maxLng: number;
}

export function boundingBox(points: LatLng[], padKm = 0): BBox {
  let minLat = Infinity;
  let minLng = Infinity;
  let maxLat = -Infinity;
  let maxLng = -Infinity;
  for (const p of points) {
    if (p.lat < minLat) minLat = p.lat;
    if (p.lat > maxLat) maxLat = p.lat;
    if (p.lng < minLng) minLng = p.lng;
    if (p.lng > maxLng) maxLng = p.lng;
  }
  const latPad = padKm / 110.574;
  const midLat = (minLat + maxLat) / 2;
  const lngPad = padKm / (111.32 * Math.max(Math.cos(toRad(midLat)), 0.1));
  return {
    minLat: minLat - latPad,
    minLng: minLng - lngPad,
    maxLat: maxLat + latPad,
    maxLng: maxLng + lngPad,
  };
}

/** Thin a polyline to at most maxPoints, keeping endpoints. */
export function downsamplePolyline(points: LatLng[], maxPoints: number): LatLng[] {
  if (points.length <= maxPoints) return points;
  const stride = (points.length - 1) / (maxPoints - 1);
  const out: LatLng[] = [];
  for (let i = 0; i < maxPoints; i++) {
    out.push(points[Math.round(i * stride)]);
  }
  return out;
}
