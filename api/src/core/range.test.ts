import { describe, expect, it } from 'vitest';
import {
  DEFAULT_RANGE_OPTIONS,
  arrivalBatteryPercent,
  canTraverse,
  estimateRange,
  segmentEnergyKwh,
  speedEfficiencyMultiplier,
  usableEnergyKwh,
} from './range.js';
import type { RouteSegment, VehicleSpec } from './types.js';

// Roughly a Tata Nexon EV LR.
const nexon: VehicleSpec = {
  batteryCapacityKwh: 40,
  efficiencyWhPerKm: 150,
  maxDcChargingKw: 60,
  maxAcChargingKw: 7.2,
  curbWeightKg: 1560,
  connectorTypes: ['CCS2'],
};

const flat = (distanceKm: number, extra: Partial<RouteSegment> = {}): RouteSegment => ({
  distanceKm,
  elevationGainM: 0,
  elevationLossM: 0,
  ...extra,
});

describe('speedEfficiencyMultiplier', () => {
  it('is 1.0 for mixed/unknown conditions', () => {
    expect(speedEfficiencyMultiplier({})).toBe(1.0);
    expect(speedEfficiencyMultiplier({ roadType: 'mixed' })).toBe(1.0);
  });

  it('penalises highway speeds and rewards city driving', () => {
    expect(speedEfficiencyMultiplier({ roadType: 'highway' })).toBeGreaterThan(1);
    expect(speedEfficiencyMultiplier({ roadType: 'city' })).toBeLessThan(1);
  });

  it('grows monotonically with speed above 70 km/h and stays capped', () => {
    const at80 = speedEfficiencyMultiplier({ avgSpeedKmh: 80 });
    const at100 = speedEfficiencyMultiplier({ avgSpeedKmh: 100 });
    expect(at100).toBeGreaterThan(at80);
    expect(speedEfficiencyMultiplier({ avgSpeedKmh: 200 })).toBeLessThanOrEqual(1.45);
  });

  it('prefers explicit speed over roadType', () => {
    expect(
      speedEfficiencyMultiplier({ avgSpeedKmh: 60, roadType: 'highway' }),
    ).toBeLessThan(speedEfficiencyMultiplier({ roadType: 'highway' }));
  });
});

describe('segmentEnergyKwh', () => {
  it('matches rated consumption on flat mixed roads', () => {
    // 100 km at 150 Wh/km = 15 kWh
    expect(segmentEnergyKwh(nexon, flat(100))).toBeCloseTo(15, 5);
  });

  it('costs more on the highway than in the city', () => {
    const hwy = segmentEnergyKwh(nexon, flat(100, { roadType: 'highway' }));
    const city = segmentEnergyKwh(nexon, flat(100, { roadType: 'city' }));
    expect(hwy).toBeGreaterThan(city);
  });

  it('adds climbing energy close to m*g*h with drivetrain losses', () => {
    const climb = segmentEnergyKwh(nexon, flat(100, { elevationGainM: 500 }));
    const base = segmentEnergyKwh(nexon, flat(100));
    // 1560 kg * 9.81 * 500 m = 7.65 MJ = 2.126 kWh; / 0.92 ≈ 2.31 kWh
    expect(climb - base).toBeCloseTo(2.31, 1);
  });

  it('recovers part of descents via regen but never goes negative', () => {
    const descent = segmentEnergyKwh(nexon, flat(100, { elevationLossM: 500 }));
    const base = segmentEnergyKwh(nexon, flat(100));
    expect(descent).toBeLessThan(base);
    expect(descent).toBeGreaterThan(0);
    // Extreme descent: clamps to zero rather than "generating" range.
    expect(segmentEnergyKwh(nexon, flat(1, { elevationLossM: 5000 }))).toBe(0);
  });

  it('a climb followed by an equal descent costs more than flat (losses both ways)', () => {
    const upDown = segmentEnergyKwh(nexon, flat(100, { elevationGainM: 500, elevationLossM: 500 }));
    expect(upDown).toBeGreaterThan(segmentEnergyKwh(nexon, flat(100)));
  });

  it('rejects negative distances', () => {
    expect(() => segmentEnergyKwh(nexon, flat(-1))).toThrow();
  });
});

describe('usableEnergyKwh / estimateRange', () => {
  it('excludes the safety reserve', () => {
    // 40 kWh, 100% - 15% reserve = 34 kWh usable
    expect(usableEnergyKwh(nexon, 100)).toBeCloseTo(34, 5);
    expect(usableEnergyKwh(nexon, 15)).toBe(0);
    expect(usableEnergyKwh(nexon, 5)).toBe(0);
  });

  it('clamps out-of-range battery percentages', () => {
    expect(usableEnergyKwh(nexon, 150)).toBeCloseTo(34, 5);
    expect(usableEnergyKwh(nexon, -10)).toBe(0);
  });

  it('estimates flat-ground range at rated consumption', () => {
    // 34 kWh usable / 0.150 kWh/km ≈ 226.7 km
    expect(estimateRange(nexon, 100)).toBeCloseTo(226.7, 0);
  });

  it('shrinks range on highway segments and uphill', () => {
    const base = estimateRange(nexon, 100);
    const hwy = estimateRange(nexon, 100, flat(100, { roadType: 'highway' }));
    const uphill = estimateRange(nexon, 100, flat(100, { elevationGainM: 1000 }));
    expect(hwy).toBeLessThan(base);
    expect(uphill).toBeLessThan(base);
  });

  it('returns zero range at or below the reserve', () => {
    expect(estimateRange(nexon, 15)).toBe(0);
  });
});

describe('arrivalBatteryPercent / canTraverse', () => {
  it('computes arrival SoC linearly with energy', () => {
    // 100 km flat costs 15 kWh = 37.5% of 40 kWh
    expect(arrivalBatteryPercent(nexon, 80, flat(100))).toBeCloseTo(42.5, 5);
  });

  it('respects the 15% reserve as the go/no-go line', () => {
    // From 55%: arrives at 17.5% -> ok; from 50%: arrives 12.5% -> not ok
    expect(canTraverse(nexon, 55, flat(100))).toBe(true);
    expect(canTraverse(nexon, 50, flat(100))).toBe(false);
  });

  it('honours a custom reserve', () => {
    const relaxed = { ...DEFAULT_RANGE_OPTIONS, reserveBatteryPercent: 10 };
    expect(canTraverse(nexon, 50, flat(100), relaxed)).toBe(true);
  });
});
