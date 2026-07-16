import type {
  ChargingStopPlan,
  PlanObjective,
  StationCandidate,
  TripPlan,
  VehicleSpec,
} from './types.js';
import { chargeTimeMinutes, chargeCostInr, energyAddedKwh } from './charging.js';

/**
 * Plan generation: greedy constrained selection of charging stops along a
 * route, run once per objective, then deduplicated.
 *
 * The route's physics are pre-baked into an energy profile (cumulative kWh
 * from the start, already elevation- and speed-adjusted by the range
 * engine), so the planner itself only reasons about energy between two
 * route positions. Pure — no I/O.
 */

export interface EnergyProfilePoint {
  distKm: number;
  cumEnergyKwh: number;
}

export interface PlannerRoute {
  totalDistanceKm: number;
  driveDurationMin: number;
  /** Monotonic in distKm, starting at {0, 0}. */
  energyProfile: EnergyProfilePoint[];
}

export interface PlannerOptions {
  reserveBatteryPercent: number;
  maxBatteryPercent: number;
  /** Ignore stations closer than this to the current position (km). */
  minHopKm: number;
  /** Per-stop plug-in/payment/break overhead (minutes). */
  stopOverheadMin: number;
  /** Assumed speed for off-route detours (km/h). */
  detourSpeedKmh: number;
  /** Extra SoC margin added when charging "just enough" (percent). */
  arrivalMarginPercent: number;
  maxStops: number;
}

export const DEFAULT_PLANNER_OPTIONS: PlannerOptions = {
  reserveBatteryPercent: 15,
  maxBatteryPercent: 100,
  minHopKm: 20,
  stopOverheadMin: 10,
  detourSpeedKmh: 40,
  arrivalMarginPercent: 3,
  maxStops: 12,
};

/** Interpolated energy (kWh) needed to drive from one route km to another. */
export function energyBetweenKm(
  profile: EnergyProfilePoint[],
  fromKm: number,
  toKm: number,
): number {
  return cumEnergyAt(profile, toKm) - cumEnergyAt(profile, fromKm);
}

function cumEnergyAt(profile: EnergyProfilePoint[], km: number): number {
  if (profile.length === 0) return 0;
  if (km <= profile[0].distKm) return profile[0].cumEnergyKwh;
  const last = profile[profile.length - 1];
  if (km >= last.distKm) return last.cumEnergyKwh;
  // Binary search for the surrounding pair.
  let lo = 0;
  let hi = profile.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (profile[mid].distKm <= km) lo = mid;
    else hi = mid;
  }
  const a = profile[lo];
  const b = profile[hi];
  const t = b.distKm > a.distKm ? (km - a.distKm) / (b.distKm - a.distKm) : 0;
  return a.cumEnergyKwh + (b.cumEnergyKwh - a.cumEnergyKwh) * t;
}

interface ObjectiveConfig {
  objective: PlanObjective;
  label: string;
  /** SoC to charge to when a stop is not the last one before destination. */
  targetSocPercent: number;
  score: (c: ScoredCandidate, ctx: ScoreContext) => number;
}

interface ScoreContext {
  vehicle: VehicleSpec;
  posKm: number;
  maxCandidateDistKm: number;
}

interface ScoredCandidate {
  station: StationCandidate;
  arrivalSoc: number;
}

const progressFrac = (c: ScoredCandidate, ctx: ScoreContext): number => {
  const span = ctx.maxCandidateDistKm - ctx.posKm;
  return span > 0 ? (c.station.distAlongKm - ctx.posKm) / span : 1;
};

const powerFrac = (c: ScoredCandidate, ctx: ScoreContext): number => {
  const cap = Math.max(ctx.vehicle.maxDcChargingKw, 7);
  return Math.min(c.station.effectiveMaxPowerKw / cap, 1);
};

const OBJECTIVES: ObjectiveConfig[] = [
  {
    objective: 'fastest',
    label: 'Fastest trip',
    targetSocPercent: 80,
    score: (c, ctx) =>
      powerFrac(c, ctx) * 2 + progressFrac(c, ctx) - c.station.detourKm * 0.08,
  },
  {
    objective: 'cheapest',
    label: 'Cheapest',
    targetSocPercent: 90,
    score: (c, ctx) =>
      -c.station.costPerKwhInr / 10 +
      progressFrac(c, ctx) * 0.4 +
      powerFrac(c, ctx) * 0.15,
  },
  {
    objective: 'fewest_stops',
    label: 'Fewest stops',
    targetSocPercent: 100,
    score: (c, ctx) => progressFrac(c, ctx) * 3 + powerFrac(c, ctx) * 0.5,
  },
  {
    objective: 'highest_rated',
    label: 'Highest rated',
    targetSocPercent: 90,
    score: (c, ctx) =>
      c.station.communityScore +
      progressFrac(c, ctx) * 0.5 +
      powerFrac(c, ctx) * 0.3,
  },
  {
    objective: 'balanced',
    label: 'Balanced family trip',
    targetSocPercent: 85,
    score: (c, ctx) =>
      c.station.amenityScore * 2 +
      c.station.communityScore * 0.4 +
      powerFrac(c, ctx) * 0.7 +
      progressFrac(c, ctx) * 0.8 -
      c.station.detourKm * 0.04,
  },
];

export function generatePlans(
  vehicle: VehicleSpec,
  route: PlannerRoute,
  stations: StationCandidate[],
  startBatteryPercent: number,
  options: Partial<PlannerOptions> = {},
): TripPlan[] {
  const opts: PlannerOptions = { ...DEFAULT_PLANNER_OPTIONS, ...options };
  const usable = stations
    .filter((s) => s.effectiveMaxPowerKw >= 3)
    .sort((a, b) => a.distAlongKm - b.distAlongKm);

  const plans: TripPlan[] = [];
  for (const objective of OBJECTIVES) {
    const plan = buildPlan(vehicle, route, usable, startBatteryPercent, objective, opts);
    const signature = plan.stops.map((s) => s.stationId).join('|');
    const existing = plans.find(
      (p) =>
        p.feasible === plan.feasible &&
        p.stops.map((s) => s.stationId).join('|') === signature,
    );
    if (existing) {
      existing.alsoOptimalFor.push(objective.objective);
    } else {
      plans.push(plan);
    }
  }
  // Feasible plans first, then by total duration.
  return plans.sort((a, b) =>
    a.feasible !== b.feasible
      ? a.feasible
        ? -1
        : 1
      : a.totalDurationMin - b.totalDurationMin,
  );
}

function socToKwh(vehicle: VehicleSpec, socPercent: number): number {
  return (vehicle.batteryCapacityKwh * socPercent) / 100;
}
function kwhToSoc(vehicle: VehicleSpec, kwh: number): number {
  return (kwh / vehicle.batteryCapacityKwh) * 100;
}

function buildPlan(
  vehicle: VehicleSpec,
  route: PlannerRoute,
  stations: StationCandidate[],
  startBatteryPercent: number,
  objective: ObjectiveConfig,
  opts: PlannerOptions,
): TripPlan {
  const { energyProfile, totalDistanceKm } = route;
  const warnings: string[] = [];
  const stops: ChargingStopPlan[] = [];
  let posKm = 0;
  let soc = startBatteryPercent;
  let feasible = true;
  let detourTotalKm = 0;

  // Energy to reach a station includes the one-way detour off the route,
  // driven at rated consumption (and back after charging — the return leg
  // is paid from the freshly charged battery, folded into the next hop's
  // margin via arrivalMarginPercent).
  const detourEnergyKwh = (s: StationCandidate) =>
    (s.detourKm * vehicle.efficiencyWhPerKm) / 1000;

  const arrivalSocAt = (s: StationCandidate, fromKm: number, fromSoc: number) =>
    fromSoc -
    kwhToSoc(
      vehicle,
      energyBetweenKm(energyProfile, fromKm, s.distAlongKm) + detourEnergyKwh(s),
    );

  for (let iter = 0; iter <= opts.maxStops; iter++) {
    const toDestKwh = energyBetweenKm(energyProfile, posKm, totalDistanceKm);
    const socAtDest = soc - kwhToSoc(vehicle, toDestKwh);
    if (socAtDest >= opts.reserveBatteryPercent - 1e-9) break; // done

    if (iter === opts.maxStops) {
      feasible = false;
      warnings.push(
        `Plan exceeded ${opts.maxStops} charging stops — route may not be practical for this vehicle.`,
      );
      break;
    }

    const ahead = stations.filter(
      (s) => s.distAlongKm > posKm + 0.5 && s.distAlongKm < totalDistanceKm - 0.5,
    );
    let reachable = ahead
      .map((station) => ({ station, arrivalSoc: arrivalSocAt(station, posKm, soc) }))
      .filter((c) => c.arrivalSoc >= opts.reserveBatteryPercent - 1e-9);

    // Prefer meaningful hops; fall back to nearby chargers if that's all
    // that's reachable.
    const farEnough = reachable.filter(
      (c) => c.station.distAlongKm >= posKm + opts.minHopKm,
    );
    if (farEnough.length > 0) reachable = farEnough;

    if (reachable.length === 0) {
      feasible = false;
      const rangeKm = estimateRemainingKm(vehicle, soc, energyProfile, posKm, totalDistanceKm, opts);
      warnings.push(
        `No compatible charger reachable after the ${Math.round(posKm)} km mark ` +
          `(usable range from there ≈ ${Math.round(rangeKm)} km without dipping below the ` +
          `${opts.reserveBatteryPercent}% reserve).`,
      );
      break;
    }

    const ctx: ScoreContext = {
      vehicle,
      posKm,
      maxCandidateDistKm: Math.max(...reachable.map((c) => c.station.distAlongKm)),
    };
    const best = reachable.reduce((a, b) =>
      objective.score(b, ctx) > objective.score(a, ctx) ? b : a,
    );
    const station = best.station;
    const arrivalSoc = best.arrivalSoc;

    // How much do we actually need here?
    const restKwh = energyBetweenKm(energyProfile, station.distAlongKm, totalDistanceKm);
    const socNeededForDest =
      opts.reserveBatteryPercent +
      kwhToSoc(vehicle, restKwh) +
      opts.arrivalMarginPercent;

    // SoC needed at this station to reach each onward charger.
    const nextOnwards = stations.filter((s) => s.distAlongKm > station.distAlongKm + 0.5);
    const requiredForNext = nextOnwards.map(
      (s) =>
        opts.reserveBatteryPercent +
        kwhToSoc(
          vehicle,
          energyBetweenKm(energyProfile, station.distAlongKm, s.distAlongKm) +
            detourEnergyKwh(s),
        ) +
        opts.arrivalMarginPercent,
    );

    // Dead-end check: even charged to 100% here, can we reach the
    // destination or any onward charger? If not, this route has a gap no
    // amount of charging at this stop can bridge.
    const canFinishFromHere = socNeededForDest <= opts.maxBatteryPercent;
    const canReachAnyNext = requiredForNext.some((r) => r <= opts.maxBatteryPercent);
    if (!canFinishFromHere && !canReachAnyNext) {
      feasible = false;
      const nextObstacleKm =
        nextOnwards.length > 0
          ? Math.min(...nextOnwards.map((s) => s.distAlongKm))
          : totalDistanceKm;
      const reachFromHere = estimateRemainingKm(
        vehicle,
        opts.maxBatteryPercent,
        energyProfile,
        station.distAlongKm,
        totalDistanceKm,
        opts,
      );
      const gapKm = nextObstacleKm - (station.distAlongKm + reachFromHere);
      // A sub-minHop fallback stop this early is just noise — only keep the
      // stop if it's a genuine waypoint that got us meaningfully forward.
      const isNearFallback = station.distAlongKm < posKm + opts.minHopKm;
      const fromKm = isNearFallback ? posKm : station.distAlongKm;
      const label =
        nextObstacleKm >= totalDistanceKm - 1 ? 'the destination' : `the next charger`;
      warnings.push(
        `Charging gap on this route: after about the ${Math.round(fromKm)} km mark, ` +
          `${label} is ${Math.round(nextObstacleKm)} km in — roughly a ` +
          `${Math.round(Math.max(gapKm, 0))} km stretch with no known compatible charger, ` +
          `beyond this vehicle's usable range even on a full charge. ` +
          `Consider a longer-range EV or a route through larger towns.`,
      );
      if (!isNearFallback) {
        // Record how far you *can* get as the last (informative) stop.
        const departSoc = opts.maxBatteryPercent;
        pushStop(stops, vehicle, station, arrivalSoc, departSoc);
        detourTotalKm += station.detourKm * 2;
        posKm = station.distAlongKm;
        soc = departSoc;
      }
      break;
    }

    let departSoc: number;
    if (socNeededForDest <= objective.targetSocPercent) {
      // Last stop: charge just enough to finish with the reserve intact.
      departSoc = Math.max(socNeededForDest, arrivalSoc);
    } else {
      departSoc = objective.targetSocPercent;
      // Make sure the target actually lets us reach the next charger (or
      // the destination); bump toward 100% if it doesn't.
      const cheapestNext = Math.min(...requiredForNext, socNeededForDest);
      if (departSoc < cheapestNext) {
        departSoc = Math.min(cheapestNext, opts.maxBatteryPercent);
      }
    }
    departSoc = Math.min(departSoc, opts.maxBatteryPercent);
    // Guarantee forward progress even when the heuristic says "no charge
    // needed" (can happen when the scorer picks a nearby station).
    departSoc = Math.max(departSoc, Math.min(arrivalSoc + 10, opts.maxBatteryPercent));

    pushStop(stops, vehicle, station, arrivalSoc, departSoc);
    detourTotalKm += station.detourKm * 2;
    posKm = station.distAlongKm;
    soc = departSoc;
  }

  const chargeDurationMin = stops.reduce((sum, s) => sum + s.chargeTimeMin, 0);
  const overheadDurationMin = stops.length * opts.stopOverheadMin;
  const detourDurationMin = (detourTotalKm / opts.detourSpeedKmh) * 60;
  const driveDurationMin = route.driveDurationMin + detourDurationMin;
  const arrivalSocAtDest = feasible
    ? soc - kwhToSoc(vehicle, energyBetweenKm(energyProfile, posKm, totalDistanceKm))
    : Number.NaN;

  return {
    objective: objective.objective,
    label: objective.label,
    explanation: explain(objective.objective, stops, feasible),
    alsoOptimalFor: [],
    feasible,
    stops,
    distanceKm: round1(totalDistanceKm + detourTotalKm),
    driveDurationMin: Math.round(driveDurationMin),
    chargeDurationMin: Math.round(chargeDurationMin),
    overheadDurationMin,
    totalDurationMin: Math.round(driveDurationMin + chargeDurationMin + overheadDurationMin),
    totalCostInr: stops.reduce((sum, s) => sum + s.costInr, 0),
    totalEnergyAddedKwh: round1(stops.reduce((sum, s) => sum + s.energyAddedKwh, 0)),
    arrivalBatteryPercent: Number.isNaN(arrivalSocAtDest) ? -1 : round1(arrivalSocAtDest),
    warnings,
  };
}

/** Compute the time/energy/cost of a charge session and append it. */
function pushStop(
  stops: ChargingStopPlan[],
  vehicle: VehicleSpec,
  station: StationCandidate,
  arrivalSoc: number,
  departSoc: number,
): void {
  const chargeTimeMin = chargeTimeMinutes(
    vehicle.batteryCapacityKwh,
    arrivalSoc,
    departSoc,
    station.effectiveMaxPowerKw,
  );
  const energyKwh = energyAddedKwh(vehicle.batteryCapacityKwh, arrivalSoc, departSoc);
  const costInr = chargeCostInr(
    vehicle.batteryCapacityKwh,
    arrivalSoc,
    departSoc,
    station.costPerKwhInr,
  );
  stops.push({
    stationId: station.id,
    name: station.name,
    address: station.address,
    operator: station.operator,
    location: station.location,
    powerKw: station.effectiveMaxPowerKw,
    distAlongKm: round1(station.distAlongKm),
    detourKm: round1(station.detourKm),
    arrivalBatteryPercent: round1(arrivalSoc),
    departBatteryPercent: round1(departSoc),
    energyAddedKwh: round1(energyKwh),
    chargeTimeMin: Math.round(chargeTimeMin),
    costInr: Math.round(costInr),
    communityScore: station.communityScore,
    amenityScore: station.amenityScore,
  });
}

function estimateRemainingKm(
  vehicle: VehicleSpec,
  soc: number,
  profile: EnergyProfilePoint[],
  posKm: number,
  totalKm: number,
  opts: PlannerOptions,
): number {
  const budgetKwh = socToKwh(vehicle, Math.max(soc - opts.reserveBatteryPercent, 0));
  let lo = posKm;
  let hi = totalKm;
  for (let i = 0; i < 40; i++) {
    const mid = (lo + hi) / 2;
    if (energyBetweenKm(profile, posKm, mid) <= budgetKwh) lo = mid;
    else hi = mid;
  }
  return lo - posKm;
}

function explain(
  objective: PlanObjective,
  stops: ChargingStopPlan[],
  feasible: boolean,
): string {
  if (!feasible) {
    return 'This strategy could not complete the route with the selected vehicle — see warnings.';
  }
  const n = stops.length;
  if (n === 0) {
    return 'No charging needed — the whole trip fits in your current charge with the safety reserve intact.';
  }
  const maxKw = Math.max(...stops.map((s) => s.powerKw));
  switch (objective) {
    case 'fastest':
      return `Prioritises high-power chargers (up to ${Math.round(maxKw)} kW) and charges only to ~80% each time, since the last 20% charges slowest. Best if you want to minimise total travel time.`;
    case 'cheapest':
      return `Picks the lowest-tariff operators along the way, even when that means slower charging. Best if budget matters more than the clock.`;
    case 'fewest_stops':
      return `Just ${n} stop${n === 1 ? '' : 's'} — charges longer and fuller each time so you unplug less often. Good if you'd rather charge once over lunch than three times briefly.`;
    case 'highest_rated':
      return `Sticks to chargers with the strongest community track record (recently verified, operational). Best when charger reliability is the top worry.`;
    case 'balanced':
      return `Weights food and restroom options at each stop with a moderate stop count — designed for family breaks rather than pure speed.`;
  }
}

const round1 = (n: number) => Math.round(n * 10) / 10;
