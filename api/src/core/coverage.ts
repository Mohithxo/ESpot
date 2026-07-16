import { estimateRange } from './range.js';
import type { RouteSegment, VehicleSpec } from './types.js';

/**
 * Route coverage scoring for charger-aware route selection.
 *
 * Given a route's total length and the along-route positions of compatible
 * chargers, decides whether the vehicle can complete the route without any
 * charging gap exceeding its range — and how bad the worst gap is. Pure.
 *
 * Used to pick the best of several OSRM route alternatives: the shortest
 * road is useless if it has a 300 km stretch with no chargers.
 */

export interface CoverageOptions {
  reserveBatteryPercent: number;
  /** Safety fraction applied to computed range when checking a gap. */
  rangeSafetyFactor: number;
  /** SoC assumed available at a charger for onward gaps. */
  chargeToPercent: number;
}

export const DEFAULT_COVERAGE_OPTIONS: CoverageOptions = {
  reserveBatteryPercent: 15,
  rangeSafetyFactor: 0.95,
  chargeToPercent: 100,
};

export interface CoverageResult {
  feasible: boolean;
  /** Largest single stretch with no compatible charger (km). */
  maxGapKm: number;
  /**
   * Worst amount by which a gap exceeds the range available to cross it
   * (km). 0 when feasible. Lower is better when comparing routes.
   */
  worstDeficitKm: number;
  /** Along-route km where the worst deficit begins. */
  worstDeficitAtKm: number;
  compatibleStations: number;
}

const HIGHWAY_SEGMENT: RouteSegment = {
  distanceKm: 1,
  elevationGainM: 0,
  elevationLossM: 0,
  roadType: 'highway',
};

/**
 * @param stationDistancesKm along-route positions of compatible chargers
 *        (any order); positions outside (0, totalKm) are ignored.
 */
export function scoreRouteCoverage(
  vehicle: VehicleSpec,
  totalKm: number,
  stationDistancesKm: number[],
  startBatteryPercent: number,
  options: Partial<CoverageOptions> = {},
): CoverageResult {
  const opts = { ...DEFAULT_COVERAGE_OPTIONS, ...options };
  const rangeOpts = { reserveBatteryPercent: opts.reserveBatteryPercent };

  const rangeFrom = (batteryPercent: number) =>
    estimateRange(vehicle, batteryPercent, HIGHWAY_SEGMENT, {
      ...rangeOpts,
      drivetrainEfficiency: 0.92,
      regenEfficiency: 0.62,
    }) * opts.rangeSafetyFactor;

  const positions = stationDistancesKm
    .filter((d) => d > 0.5 && d < totalKm - 0.5)
    .sort((a, b) => a - b);

  // Boundaries: start (with the actual starting charge) → each charger →
  // destination. The first hop uses the starting SoC; every later hop
  // assumes a charge to `chargeToPercent`.
  let prevKm = 0;
  let availableRange = rangeFrom(startBatteryPercent);
  let maxGapKm = 0;
  let worstDeficitKm = 0;
  let worstDeficitAtKm = 0;

  const checkpoints = [...positions, totalKm];
  for (const km of checkpoints) {
    const gap = km - prevKm;
    if (gap > maxGapKm) maxGapKm = gap;
    const deficit = gap - availableRange;
    if (deficit > worstDeficitKm) {
      worstDeficitKm = deficit;
      worstDeficitAtKm = prevKm;
    }
    prevKm = km;
    availableRange = rangeFrom(opts.chargeToPercent);
  }

  return {
    feasible: worstDeficitKm <= 0,
    maxGapKm,
    worstDeficitKm: Math.max(worstDeficitKm, 0),
    worstDeficitAtKm,
    compatibleStations: positions.length,
  };
}

/**
 * Rank routes for charger-aware selection. Feasible routes win; ties broken
 * by the caller-supplied cost (usually drive time). Among infeasible
 * routes, the one with the smallest deficit is "least bad".
 */
export function compareCoverage(
  a: { coverage: CoverageResult; tieBreak: number },
  b: { coverage: CoverageResult; tieBreak: number },
): number {
  if (a.coverage.feasible !== b.coverage.feasible) {
    return a.coverage.feasible ? -1 : 1;
  }
  if (a.coverage.feasible) {
    return a.tieBreak - b.tieBreak; // both feasible: prefer lower cost
  }
  // Both infeasible: prefer the smaller worst deficit.
  return a.coverage.worstDeficitKm - b.coverage.worstDeficitKm;
}
