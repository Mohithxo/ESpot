import { haversineKm } from '../core/geo.js';
import type { LatLng } from '../core/types.js';

/**
 * Major Indian cities with dense public fast-charging. Used as optional
 * routing waypoints: when the shortest road between two places runs through
 * a charging desert, routing via one of these hubs often follows a
 * well-charged national highway instead.
 */
export interface EvHub {
  name: string;
  lat: number;
  lng: number;
}

export const EV_HUBS: EvHub[] = [
  { name: 'Bengaluru', lat: 12.9716, lng: 77.5946 },
  { name: 'Hyderabad', lat: 17.385, lng: 78.4867 },
  { name: 'Pune', lat: 18.5204, lng: 73.8567 },
  { name: 'Mumbai', lat: 19.076, lng: 72.8777 },
  { name: 'Chennai', lat: 13.0827, lng: 80.2707 },
  { name: 'Coimbatore', lat: 11.0168, lng: 76.9558 },
  { name: 'Vijayawada', lat: 16.5062, lng: 80.648 },
  { name: 'Nagpur', lat: 21.1458, lng: 79.0882 },
  { name: 'Ahmedabad', lat: 23.0225, lng: 72.5714 },
  { name: 'Surat', lat: 21.1702, lng: 72.8311 },
  { name: 'Indore', lat: 22.7196, lng: 75.8577 },
  { name: 'Nashik', lat: 19.9975, lng: 73.7898 },
  { name: 'Delhi', lat: 28.6139, lng: 77.209 },
  { name: 'Jaipur', lat: 26.9124, lng: 75.7873 },
  { name: 'Kochi', lat: 9.9312, lng: 76.2673 },
];

/**
 * Hubs worth routing through for a start→dest trip: roughly between the two
 * endpoints and not a wild detour. Returns at most `limit`, nearest-detour
 * first. Excludes hubs essentially at the start or destination.
 */
export function candidateHubsFor(
  start: LatLng,
  dest: LatLng,
  maxDetourFactor = 1.35,
  limit = 3,
): EvHub[] {
  const direct = haversineKm(start, dest);
  if (direct < 250) return []; // short trips don't need hub routing
  return EV_HUBS.map((hub) => {
    const via = haversineKm(start, hub) + haversineKm(hub, dest);
    return { hub, via, factor: via / direct };
  })
    .filter(
      (h) =>
        h.factor <= maxDetourFactor &&
        haversineKm(start, h.hub) > 60 &&
        haversineKm(dest, h.hub) > 60,
    )
    .sort((a, b) => a.via - b.via)
    .slice(0, limit)
    .map((h) => h.hub);
}
