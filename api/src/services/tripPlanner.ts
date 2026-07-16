import { config } from '../config.js';
import type {
  ChargingStation,
  LatLng,
  StationCandidate,
  TripPlan,
  VehicleSpec,
} from '../core/types.js';
import {
  downsamplePolyline,
  haversineKm,
  nearestOnPolyline,
  samplePolyline,
  type RoutePoint,
} from '../core/geo.js';
import { segmentEnergyKwh } from '../core/range.js';
import { compareCoverage, scoreRouteCoverage } from '../core/coverage.js';
import { candidateHubsFor } from '../data/hubs.js';
import {
  generatePlans,
  type EnergyProfilePoint,
  type PlannerRoute,
} from '../core/planner.js';
import type {
  ChargingStationProvider,
  ElevationProvider,
  RouteResult,
  RoutingProvider,
} from '../providers/types.js';

/**
 * The full route → corridor → stations → elevation → plans pipeline.
 * Providers are injected, so this service never knows it's talking to
 * OSRM/OCM/Open-Elevation specifically.
 */

// Corridor discovery: sample every SPACING km and search RADIUS km around
// each sample. RADIUS > sqrt((SPACING/2)^2 + buffer^2), so every point
// within the corridor buffer of the route is covered by some circle.
const CORRIDOR_SAMPLE_SPACING_KM = 50;
const CORRIDOR_SEARCH_RADIUS_KM = 30;
const ELEVATION_SAMPLE_KM = 5;
const PROJECTION_SAMPLE_KM = 1;
const OCM_CONCURRENCY = 4;
const MAX_GEOMETRY_POINTS = 700;
// Extra OSRM route alternatives to consider for charger coverage (0 = just
// the fastest). Each adds a corridor sweep, so kept small.
const MAX_ROUTE_ALTERNATIVES = 2;

export interface PlanTripInput {
  vehicle: VehicleSpec & { slug: string; displayName: string };
  start: { name: string; lat: number; lng: number };
  destination: { name: string; lat: number; lng: number };
  startBatteryPercent: number;
  passengers?: number;
  corridorBufferKm?: number;
}

export interface PlanTripResult {
  route: {
    geometry: [number, number][]; // [lat, lng] pairs, downsampled for display
    distanceKm: number;
    driveDurationMin: number;
  };
  plans: TripPlan[];
  stationsConsidered: number;
  compatibleStations: number;
  /** How many OSRM route alternatives were evaluated for charger coverage. */
  routesEvaluated: number;
  /** Present when charger-aware selection chose a non-fastest route. */
  routeNote?: string;
  warnings: string[];
  disclaimer: string;
}

interface RouteDiscovery {
  route: RouteResult;
  dense: RoutePoint[];
  totalKm: number;
  candidates: StationCandidate[];
  considered: number;
  failures: number;
  samples: number;
}

export class TripPlannerService {
  constructor(
    private routing: RoutingProvider,
    private stations: ChargingStationProvider,
    private elevation: ElevationProvider,
  ) {}

  async planTrip(input: PlanTripInput): Promise<PlanTripResult> {
    const warnings: string[] = [];
    const bufferKm = input.corridorBufferKm ?? config.corridorBufferKm;

    const directRoutes = await this.routing.getRoutes(
      input.start,
      input.destination,
      MAX_ROUTE_ALTERNATIVES,
    );
    if (directRoutes.length === 0 || directRoutes[0].distanceKm < 1) {
      throw new HttpError(400, 'Start and destination are effectively the same place.');
    }

    // Add candidate routes that detour through major EV-hub cities. The
    // shortest road can run through a charging desert; a route via a hub
    // usually follows a well-charged national highway. The coverage scorer
    // below decides whether any of them is actually worth the detour.
    const hubs = candidateHubsFor(input.start, input.destination);
    const hubRoutes = await Promise.all(
      hubs.map((hub) =>
        this.routing
          .getRouteVia([input.start, hub, input.destination])
          .then((r) => ({ route: r, hub }))
          .catch(() => null),
      ),
    );
    const okHubRoutes = hubRoutes.filter((h) => h !== null);
    const routes = [...directRoutes, ...okHubRoutes.map((h) => h.route)];
    const hubForRoute = new Map<RouteResult, string>();
    for (const h of okHubRoutes) hubForRoute.set(h.route, h.hub.name);

    // Charger-aware selection: discover chargers along each alternative and
    // score how well this vehicle can actually complete it, then plan on
    // the best road rather than blindly on the fastest one.
    const discoveries = await Promise.all(
      routes.map((route) => this.discoverForRoute(input.vehicle, route, bufferKm)),
    );
    const ranked = discoveries
      .map((d) => ({
        discovery: d,
        coverage: scoreRouteCoverage(
          input.vehicle,
          d.totalKm,
          d.candidates.map((c) => c.distAlongKm),
          input.startBatteryPercent,
          { reserveBatteryPercent: config.reserveBatteryPercent },
        ),
        tieBreak: d.route.durationMin,
      }))
      .sort(compareCoverage);

    const chosen = ranked[0];
    const { discovery } = chosen;
    const { route, dense, totalKm, candidates } = discovery;

    if (discovery.failures > 0) {
      warnings.push(
        `${discovery.failures} of ${discovery.samples} charging-station lookups failed — coverage along parts of the route may be incomplete.`,
      );
    }

    const energyProfile = await this.buildEnergyProfile(
      input.vehicle,
      route,
      dense,
      totalKm,
      warnings,
    );

    const plannerRoute: PlannerRoute = {
      totalDistanceKm: totalKm,
      driveDurationMin: route.durationMin,
      energyProfile,
    };
    const plans = generatePlans(
      input.vehicle,
      plannerRoute,
      candidates,
      input.startBatteryPercent,
      { reserveBatteryPercent: config.reserveBatteryPercent },
    );

    if (input.vehicle.maxDcChargingKw === 0) {
      warnings.push(
        `${input.vehicle.displayName} has no DC fast charging — long intercity trips are impractical; plans below rely on slow AC charging.`,
      );
    }

    // Route note reflects the *actual* outcome, not the (optimistic)
    // coverage estimate used only for ranking.
    let routeNote: string | undefined;
    const fastestRoute = directRoutes[0];
    const viaHub = hubForRoute.get(route);
    const anyFeasible = plans.some((p) => p.feasible);
    if (route !== fastestRoute && routes.length > 1) {
      const extraMin = route.durationMin - fastestRoute.durationMin;
      const longer =
        extraMin > 3 ? ` (about ${Math.round((extraMin / 60) * 10) / 10} h longer to drive)` : '';
      if (anyFeasible) {
        routeNote = viaHub
          ? `Routed via ${viaHub} instead of the fastest road${longer} — the quickest route had a charging gap too long for this vehicle, but this one stays on well-charged highways.`
          : `Chose a route with better charging over the fastest one${longer} — the quickest road had a charging gap too long for this vehicle.`;
      } else {
        routeNote =
          `Tried ${routes.length} routes (including detours via ${viaHub ?? 'major hubs'}) to find better charging — ` +
          `none fully works for this vehicle on current data. The best-covered option is shown; see the gap warning below.`;
      }
    }

    return {
      route: {
        geometry: downsamplePolyline(route.geometry, MAX_GEOMETRY_POINTS).map(
          (p) => [p.lat, p.lng] as [number, number],
        ),
        distanceKm: Math.round(route.distanceKm * 10) / 10,
        driveDurationMin: Math.round(route.durationMin),
      },
      plans,
      stationsConsidered: discovery.considered,
      compatibleStations: candidates.length,
      routesEvaluated: routes.length,
      routeNote,
      warnings,
      disclaimer:
        'Charging station data is community-maintained (Open Charge Map) and availability is best-effort, not real-time. Tariffs are operator-level estimates. Always keep a backup charger in mind.',
    };
  }

  /** Route geometry + the compatible chargers within its corridor. */
  private async discoverForRoute(
    vehicle: VehicleSpec,
    route: RouteResult,
    bufferKm: number,
  ): Promise<RouteDiscovery> {
    const dense = samplePolyline(route.geometry, PROJECTION_SAMPLE_KM);
    const totalKm = dense[dense.length - 1].distKm;
    const samples = samplePolyline(dense, CORRIDOR_SAMPLE_SPACING_KM);

    // Query OCM around each sample with bounded concurrency, dedupe by id.
    const byId = new Map<string, ChargingStation>();
    let failures = 0;
    for (let i = 0; i < samples.length; i += OCM_CONCURRENCY) {
      const batch = samples.slice(i, i + OCM_CONCURRENCY);
      const settled = await Promise.allSettled(
        batch.map((p) => this.stations.findNear(p, CORRIDOR_SEARCH_RADIUS_KM)),
      );
      for (const result of settled) {
        if (result.status === 'fulfilled') {
          for (const s of result.value) byId.set(s.id, s);
        } else {
          failures++;
        }
      }
    }

    const candidates: StationCandidate[] = [];
    for (const station of byId.values()) {
      const effectiveMaxPowerKw = effectivePowerFor(vehicle, station);
      if (effectiveMaxPowerKw <= 0) continue; // no compatible connector

      const { distAlongKm, offsetKm } = nearestOnPolyline(station.location, dense);
      if (offsetKm > bufferKm) continue; // outside the corridor
      if (distAlongKm < 2 || distAlongKm > totalKm - 2) continue;

      candidates.push({ ...station, distAlongKm, detourKm: offsetKm, effectiveMaxPowerKw });
    }
    return { route, dense, totalKm, candidates, considered: byId.size, failures, samples: samples.length };
  }

  private async buildEnergyProfile(
    vehicle: VehicleSpec,
    route: RouteResult,
    dense: RoutePoint[],
    totalKm: number,
    warnings: string[],
  ): Promise<EnergyProfilePoint[]> {
    const samples = samplePolyline(dense, ELEVATION_SAMPLE_KM);

    let elevations: number[];
    try {
      elevations = await this.elevation.getElevations(samples);
    } catch (err) {
      warnings.push(
        'Elevation service unavailable — range estimates assume flat terrain for this trip.',
      );
      elevations = new Array(samples.length).fill(0);
    }

    const avgSpeed = makeSpeedLookup(route);
    const profile: EnergyProfilePoint[] = [{ distKm: 0, cumEnergyKwh: 0 }];
    for (let i = 1; i < samples.length; i++) {
      const distanceKm = samples[i].distKm - samples[i - 1].distKm;
      const dElev = elevations[i] - elevations[i - 1];
      const energy = segmentEnergyKwh(vehicle, {
        distanceKm,
        elevationGainM: Math.max(dElev, 0),
        elevationLossM: Math.max(-dElev, 0),
        avgSpeedKmh: avgSpeed(samples[i - 1].distKm, samples[i].distKm),
        roadType: 'highway',
      });
      profile.push({
        distKm: samples[i].distKm,
        cumEnergyKwh: profile[i - 1].cumEnergyKwh + energy,
      });
    }
    if (profile[profile.length - 1].distKm < totalKm) {
      // Guard: profile must span the whole route for the planner.
      const last = profile[profile.length - 1];
      const perKm = last.distKm > 0 ? last.cumEnergyKwh / last.distKm : vehicle.efficiencyWhPerKm / 1000;
      profile.push({
        distKm: totalKm,
        cumEnergyKwh: last.cumEnergyKwh + (totalKm - last.distKm) * perKm,
      });
    }
    return profile;
  }
}

/** Best power (kW) this vehicle can pull at this station, or 0 if incompatible. */
export function effectivePowerFor(vehicle: VehicleSpec, station: ChargingStation): number {
  let best = 0;
  for (const conn of station.connectors) {
    if (conn.type === 'OTHER') continue;
    if (!vehicle.connectorTypes.includes(conn.type)) continue;
    const stationPower = conn.powerKw > 0 ? conn.powerKw : conn.isDc ? 30 : 7;
    const vehicleCap = conn.isDc
      ? vehicle.maxDcChargingKw
      : vehicle.maxAcChargingKw;
    best = Math.max(best, Math.min(stationPower, vehicleCap));
  }
  return best;
}

/** Average speed (km/h) between two route positions, from OSRM annotations. */
function makeSpeedLookup(route: RouteResult): (fromKm: number, toKm: number) => number | undefined {
  const { cumDistKm, cumTimeMin } = route;
  if (!cumDistKm || !cumTimeMin || cumDistKm.length < 2) {
    // Fall back to the route-wide average.
    const avg = route.durationMin > 0 ? (route.distanceKm / route.durationMin) * 60 : undefined;
    return () => avg;
  }
  const timeAt = (km: number): number => {
    if (km <= 0) return 0;
    if (km >= cumDistKm[cumDistKm.length - 1]) return cumTimeMin[cumTimeMin.length - 1];
    let lo = 0;
    let hi = cumDistKm.length - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (cumDistKm[mid] <= km) lo = mid;
      else hi = mid;
    }
    const span = cumDistKm[hi] - cumDistKm[lo];
    const t = span > 0 ? (km - cumDistKm[lo]) / span : 0;
    return cumTimeMin[lo] + (cumTimeMin[hi] - cumTimeMin[lo]) * t;
  };
  return (fromKm, toKm) => {
    const minutes = timeAt(toKm) - timeAt(fromKm);
    if (minutes <= 0) return undefined;
    return ((toKm - fromKm) / minutes) * 60;
  };
}

export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}
