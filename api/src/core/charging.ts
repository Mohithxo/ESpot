/**
 * DC fast-charging time/cost model. Pure numeric functions.
 *
 * Real charging curves are vehicle-specific; we use a standard
 * approximation: full power up to the taper knee (80% SoC), then a linear
 * fall-off to a trickle near 100%. This matches the practical advice the
 * app encodes — charging 80→100% is disproportionately slow.
 */

export interface ChargeCurveOptions {
  /** SoC percentage where the charge rate starts tapering. */
  taperStartPercent: number;
  /** Fraction of peak power remaining at 100% SoC. */
  taperEndFactor: number;
  /** Wall-to-battery efficiency; billed energy = stored energy / this. */
  chargeEfficiency: number;
}

export const DEFAULT_CHARGE_OPTIONS: ChargeCurveOptions = {
  taperStartPercent: 80,
  taperEndFactor: 0.18,
  chargeEfficiency: 0.94,
};

/** Instantaneous charge power (kW) at a given SoC for a capped peak power. */
export function chargePowerAtSoc(
  peakPowerKw: number,
  socPercent: number,
  opts: ChargeCurveOptions = DEFAULT_CHARGE_OPTIONS,
): number {
  if (peakPowerKw <= 0) return 0;
  if (socPercent < opts.taperStartPercent) return peakPowerKw;
  const span = 100 - opts.taperStartPercent;
  const frac = Math.min((socPercent - opts.taperStartPercent) / span, 1);
  return peakPowerKw * (1 - frac * (1 - opts.taperEndFactor));
}

/**
 * Minutes to charge a battery from one SoC to another at a given peak
 * power (already capped to min(station, vehicle)). Integrates the taper
 * curve in 1%-of-capacity steps.
 */
export function chargeTimeMinutes(
  batteryCapacityKwh: number,
  fromSocPercent: number,
  toSocPercent: number,
  peakPowerKw: number,
  opts: ChargeCurveOptions = DEFAULT_CHARGE_OPTIONS,
): number {
  if (toSocPercent <= fromSocPercent) return 0;
  if (peakPowerKw <= 0) return Number.POSITIVE_INFINITY;
  const from = Math.max(fromSocPercent, 0);
  const to = Math.min(toSocPercent, 100);
  let minutes = 0;
  const step = 1; // percent
  for (let soc = from; soc < to; soc += step) {
    const upper = Math.min(soc + step, to);
    const stepKwh = (batteryCapacityKwh * (upper - soc)) / 100;
    const power = chargePowerAtSoc(peakPowerKw, (soc + upper) / 2, opts);
    minutes += (stepKwh / power) * 60;
  }
  return minutes;
}

/** Energy stored in the battery for a SoC delta. */
export function energyAddedKwh(
  batteryCapacityKwh: number,
  fromSocPercent: number,
  toSocPercent: number,
): number {
  return (
    (batteryCapacityKwh * Math.max(toSocPercent - fromSocPercent, 0)) / 100
  );
}

/** Cost of a charge session — billed on wall energy, not stored energy. */
export function chargeCostInr(
  batteryCapacityKwh: number,
  fromSocPercent: number,
  toSocPercent: number,
  ratePerKwhInr: number,
  opts: ChargeCurveOptions = DEFAULT_CHARGE_OPTIONS,
): number {
  const stored = energyAddedKwh(batteryCapacityKwh, fromSocPercent, toSocPercent);
  return (stored / opts.chargeEfficiency) * ratePerKwhInr;
}
