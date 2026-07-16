import type { RouteSegment, VehicleSpec } from './types.js';

/**
 * Range estimation engine.
 *
 * Pure functions only — no I/O, no config reads. Everything the planner
 * trusts about "can we make it to that charger" comes from here, so this
 * module is deliberately small and heavily unit-tested.
 */

export interface RangeOptions {
  /** Never plan to arrive anywhere below this battery percentage. */
  reserveBatteryPercent: number;
  /** Battery-to-wheels efficiency applied to climbing energy. */
  drivetrainEfficiency: number;
  /** Fraction of descent potential energy recovered via regen. */
  regenEfficiency: number;
}

export const DEFAULT_RANGE_OPTIONS: RangeOptions = {
  reserveBatteryPercent: 15,
  drivetrainEfficiency: 0.92,
  regenEfficiency: 0.62,
};

const GRAVITY = 9.81;
const JOULES_PER_KWH = 3.6e6;

/**
 * Consumption multiplier for driving conditions, relative to the vehicle's
 * rated real-world Wh/km (which reflects mixed driving).
 *
 * EVs are most efficient at moderate steady speeds; stop-and-go city
 * driving is slightly better than rated thanks to regen, while aero drag
 * makes consumption climb steeply past ~70 km/h.
 */
export function speedEfficiencyMultiplier(
  segment: Pick<RouteSegment, 'avgSpeedKmh' | 'roadType'>,
): number {
  const { avgSpeedKmh, roadType } = segment;
  if (avgSpeedKmh !== undefined && avgSpeedKmh > 0) {
    if (avgSpeedKmh <= 45) return 0.92;
    if (avgSpeedKmh <= 70) return 0.92 + ((avgSpeedKmh - 45) / 25) * 0.08;
    return Math.min(1 + (avgSpeedKmh - 70) * 0.009, 1.45);
  }
  switch (roadType) {
    case 'city':
      return 0.92;
    case 'highway':
      return 1.15;
    default:
      return 1.0;
  }
}

/** Energy (kWh) needed to traverse a route segment. Never negative. */
export function segmentEnergyKwh(
  vehicle: VehicleSpec,
  segment: RouteSegment,
  opts: RangeOptions = DEFAULT_RANGE_OPTIONS,
): number {
  if (!(segment.distanceKm >= 0)) {
    throw new Error(`Invalid segment distance: ${segment.distanceKm}`);
  }
  const rollingKwh =
    (segment.distanceKm *
      vehicle.efficiencyWhPerKm *
      speedEfficiencyMultiplier(segment)) /
    1000;
  const climbKwh =
    (vehicle.curbWeightKg * GRAVITY * Math.max(segment.elevationGainM, 0)) /
    JOULES_PER_KWH /
    opts.drivetrainEfficiency;
  const regenKwh =
    ((vehicle.curbWeightKg * GRAVITY * Math.max(segment.elevationLossM, 0)) /
      JOULES_PER_KWH) *
    opts.regenEfficiency;
  return Math.max(rollingKwh + climbKwh - regenKwh, 0);
}

/** Energy (kWh) available above the safety reserve at a given SoC. */
export function usableEnergyKwh(
  vehicle: VehicleSpec,
  batteryPercent: number,
  opts: RangeOptions = DEFAULT_RANGE_OPTIONS,
): number {
  const pct = Math.min(Math.max(batteryPercent, 0), 100);
  return (
    (vehicle.batteryCapacityKwh *
      Math.max(pct - opts.reserveBatteryPercent, 0)) /
    100
  );
}

/**
 * How far (km) the vehicle can drive before hitting the safety reserve,
 * assuming conditions like the given segment continue. With no segment,
 * assumes rated mixed-driving consumption on flat ground.
 */
export function estimateRange(
  vehicle: VehicleSpec,
  batteryPercent: number,
  segment?: RouteSegment,
  opts: RangeOptions = DEFAULT_RANGE_OPTIONS,
): number {
  const usable = usableEnergyKwh(vehicle, batteryPercent, opts);
  let perKmKwh: number;
  if (segment && segment.distanceKm > 0) {
    perKmKwh = segmentEnergyKwh(vehicle, segment, opts) / segment.distanceKm;
  } else {
    perKmKwh =
      (vehicle.efficiencyWhPerKm *
        speedEfficiencyMultiplier(segment ?? {})) /
      1000;
  }
  if (perKmKwh <= 1e-9) return Number.POSITIVE_INFINITY;
  return usable / perKmKwh;
}

/** Battery percentage after traversing a segment. May go below zero. */
export function arrivalBatteryPercent(
  vehicle: VehicleSpec,
  startBatteryPercent: number,
  segment: RouteSegment,
  opts: RangeOptions = DEFAULT_RANGE_OPTIONS,
): number {
  const energy = segmentEnergyKwh(vehicle, segment, opts);
  return startBatteryPercent - (energy / vehicle.batteryCapacityKwh) * 100;
}

/** Can the segment be driven without dipping below the safety reserve? */
export function canTraverse(
  vehicle: VehicleSpec,
  startBatteryPercent: number,
  segment: RouteSegment,
  opts: RangeOptions = DEFAULT_RANGE_OPTIONS,
): boolean {
  return (
    arrivalBatteryPercent(vehicle, startBatteryPercent, segment, opts) >=
    opts.reserveBatteryPercent - 1e-9
  );
}
