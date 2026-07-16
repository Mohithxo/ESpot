import { describe, expect, it } from 'vitest';
import { compareCoverage, scoreRouteCoverage } from './coverage.js';
import type { VehicleSpec } from './types.js';

// ~55 kWh SUV. Full-charge highway range to 15% reserve is ~250 km.
const be6: VehicleSpec = {
  batteryCapacityKwh: 55,
  efficiencyWhPerKm: 150,
  maxDcChargingKw: 140,
  maxAcChargingKw: 11,
  curbWeightKg: 1900,
  connectorTypes: ['CCS2'],
};

describe('scoreRouteCoverage', () => {
  it('is feasible when chargers are spaced within range', () => {
    // 600 km with chargers every ~150 km.
    const r = scoreRouteCoverage(be6, 600, [150, 300, 450], 90);
    expect(r.feasible).toBe(true);
    expect(r.worstDeficitKm).toBe(0);
    expect(r.compatibleStations).toBe(3);
  });

  it('is infeasible when a mid-route gap exceeds full-charge range', () => {
    // Chargers at 100 km then nothing until 500 km — a 400 km gap.
    const r = scoreRouteCoverage(be6, 600, [100], 90);
    expect(r.feasible).toBe(false);
    expect(r.maxGapKm).toBeCloseTo(500, 0); // 100 -> 600
    expect(r.worstDeficitKm).toBeGreaterThan(0);
    expect(r.worstDeficitAtKm).toBe(100);
  });

  it('flags an unreachable first charger using the starting charge', () => {
    // Start at 30% (~60 km usable); first charger at 200 km is too far.
    const r = scoreRouteCoverage(be6, 600, [200, 350, 500], 30);
    expect(r.feasible).toBe(false);
    expect(r.worstDeficitAtKm).toBe(0);
  });

  it('a well-covered route beats a sparse one via compareCoverage', () => {
    const dense = scoreRouteCoverage(be6, 900, [150, 300, 450, 600, 750], 90);
    const sparse = scoreRouteCoverage(be6, 850, [140], 90); // shorter but a desert
    expect(dense.feasible).toBe(true);
    expect(sparse.feasible).toBe(false);
    const ranked = [
      { coverage: sparse, tieBreak: 800 }, // shorter drive time
      { coverage: dense, tieBreak: 900 },
    ].sort(compareCoverage);
    // Feasible dense route wins despite being longer.
    expect(ranked[0].coverage).toBe(dense);
  });

  it('among feasible routes, prefers the lower tie-break (faster)', () => {
    const a = scoreRouteCoverage(be6, 600, [150, 300, 450], 90);
    const b = scoreRouteCoverage(be6, 600, [150, 300, 450], 90);
    const ranked = [
      { coverage: b, tieBreak: 700 },
      { coverage: a, tieBreak: 650 },
    ].sort(compareCoverage);
    expect(ranked[0].tieBreak).toBe(650);
  });

  it('among infeasible routes, prefers the smaller deficit', () => {
    const bad = scoreRouteCoverage(be6, 600, [100], 90); // huge gap
    const lessBad = scoreRouteCoverage(be6, 600, [100, 320], 90); // smaller gap
    expect(bad.feasible).toBe(false);
    expect(lessBad.feasible).toBe(false);
    const ranked = [
      { coverage: bad, tieBreak: 500 },
      { coverage: lessBad, tieBreak: 520 },
    ].sort(compareCoverage);
    expect(ranked[0].coverage).toBe(lessBad);
  });

  it('ignores stations outside the route bounds', () => {
    const r = scoreRouteCoverage(be6, 400, [-10, 0, 200, 400, 999], 90);
    expect(r.compatibleStations).toBe(1); // only the 200 km one counts
  });
});
