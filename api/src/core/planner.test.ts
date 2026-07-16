import { describe, expect, it } from 'vitest';
import {
  DEFAULT_PLANNER_OPTIONS,
  energyBetweenKm,
  generatePlans,
  type EnergyProfilePoint,
  type PlannerRoute,
} from './planner.js';
import type { StationCandidate, VehicleSpec } from './types.js';

const vehicle: VehicleSpec = {
  batteryCapacityKwh: 40,
  efficiencyWhPerKm: 150,
  maxDcChargingKw: 60,
  maxAcChargingKw: 7.2,
  curbWeightKg: 1560,
  connectorTypes: ['CCS2'],
};

/** Flat-ground profile at rated consumption: 0.15 kWh/km. */
function flatProfile(totalKm: number, stepKm = 10): EnergyProfilePoint[] {
  const points: EnergyProfilePoint[] = [];
  for (let d = 0; d <= totalKm; d += stepKm) {
    points.push({ distKm: d, cumEnergyKwh: d * 0.15 });
  }
  if (points[points.length - 1].distKm !== totalKm) {
    points.push({ distKm: totalKm, cumEnergyKwh: totalKm * 0.15 });
  }
  return points;
}

function route(totalKm: number): PlannerRoute {
  return {
    totalDistanceKm: totalKm,
    driveDurationMin: (totalKm / 60) * 60,
    energyProfile: flatProfile(totalKm),
  };
}

let nextId = 0;
function station(
  distAlongKm: number,
  over: Partial<StationCandidate> = {},
): StationCandidate {
  nextId += 1;
  return {
    id: `ocm:${nextId}`,
    name: `Station ${nextId} @ ${distAlongKm}km`,
    address: 'NH48',
    operator: 'Test Charge Co',
    location: { lat: 13, lng: 78 },
    connectors: [
      { type: 'CCS2', title: 'CCS2', powerKw: 50, quantity: 2, isDc: true },
    ],
    maxPowerKw: 50,
    communityScore: 3,
    amenityScore: 0.3,
    costPerKwhInr: 21,
    source: 'ocm',
    distAlongKm,
    detourKm: 1,
    effectiveMaxPowerKw: 50,
    ...over,
  };
}

describe('energyBetweenKm', () => {
  const profile = flatProfile(100);

  it('interpolates linearly between profile points', () => {
    expect(energyBetweenKm(profile, 0, 100)).toBeCloseTo(15, 6);
    expect(energyBetweenKm(profile, 25, 75)).toBeCloseTo(7.5, 6);
    expect(energyBetweenKm(profile, 12, 13)).toBeCloseTo(0.15, 6);
  });

  it('clamps beyond the profile ends', () => {
    expect(energyBetweenKm(profile, -50, 0)).toBe(0);
    expect(energyBetweenKm(profile, 100, 999)).toBe(0);
  });
});

describe('generatePlans — trivial cases', () => {
  it('collapses to a single no-stop plan when the trip fits in the battery', () => {
    // 150 km needs 22.5 kWh; from 100% we have 34 kWh above reserve.
    const plans = generatePlans(vehicle, route(150), [station(75)], 100);
    expect(plans).toHaveLength(1);
    expect(plans[0].stops).toHaveLength(0);
    expect(plans[0].feasible).toBe(true);
    // All five objectives merged into one identical plan.
    expect(plans[0].alsoOptimalFor).toHaveLength(4);
    expect(plans[0].arrivalBatteryPercent).toBeCloseTo(100 - 56.25, 0);
  });

  it('reports infeasible plans with a useful warning when there are no chargers', () => {
    const plans = generatePlans(vehicle, route(600), [], 100);
    expect(plans.every((p) => !p.feasible)).toBe(true);
    expect(plans[0].warnings[0]).toMatch(/no compatible charger/i);
  });

  it('reports infeasible when the gap between chargers exceeds usable range', () => {
    // Full usable range to reserve = 34 kWh / 0.15 = ~226 km.
    // Charger at 100 km, then nothing until destination at 600 km.
    const plans = generatePlans(vehicle, route(600), [station(100)], 100);
    expect(plans.every((p) => !p.feasible)).toBe(true);
  });
});

describe('generatePlans — objectives', () => {
  // 600 km trip, chargers every ~90 km with varying power/price/rating.
  function corridor(): StationCandidate[] {
    nextId = 0;
    const out: StationCandidate[] = [];
    for (let d = 90; d <= 540; d += 90) {
      out.push(
        station(d, {
          maxPowerKw: 30,
          effectiveMaxPowerKw: 30,
          costPerKwhInr: 15,
          communityScore: 2,
          amenityScore: 0.1,
        }),
        station(d + 10, {
          maxPowerKw: 60,
          effectiveMaxPowerKw: 60,
          costPerKwhInr: 24,
          communityScore: 4.5,
          amenityScore: 0.9,
        }),
      );
    }
    return out;
  }

  it('produces feasible, distinct plans for a realistic corridor', () => {
    const plans = generatePlans(vehicle, route(600), corridor(), 90);
    expect(plans.length).toBeGreaterThanOrEqual(2);
    expect(plans.length).toBeLessThanOrEqual(5);
    for (const p of plans) {
      expect(p.feasible).toBe(true);
      expect(p.stops.length).toBeGreaterThan(0);
      // Stops strictly ordered along the route.
      const dists = p.stops.map((s) => s.distAlongKm);
      expect([...dists].sort((a, b) => a - b)).toEqual(dists);
      // Never below reserve at any stop; never above 100%.
      for (const s of p.stops) {
        expect(s.arrivalBatteryPercent).toBeGreaterThanOrEqual(
          DEFAULT_PLANNER_OPTIONS.reserveBatteryPercent - 0.11,
        );
        expect(s.departBatteryPercent).toBeLessThanOrEqual(100);
        expect(s.chargeTimeMin).toBeGreaterThan(0);
        expect(s.costInr).toBeGreaterThan(0);
      }
      // Arrives at destination at or above the reserve.
      expect(p.arrivalBatteryPercent).toBeGreaterThanOrEqual(
        DEFAULT_PLANNER_OPTIONS.reserveBatteryPercent - 0.11,
      );
      expect(p.totalDurationMin).toBeGreaterThan(p.driveDurationMin);
      expect(p.totalCostInr).toBe(p.stops.reduce((s, x) => s + x.costInr, 0));
    }
  });

  it('fastest plan prefers high-power stations', () => {
    const plans = generatePlans(vehicle, route(600), corridor(), 90);
    const fastest = plans.find(
      (p) => p.objective === 'fastest' || p.alsoOptimalFor.includes('fastest'),
    )!;
    expect(fastest.stops.every((s) => s.powerKw === 60)).toBe(true);
  });

  it('cheapest plan prefers low-tariff stations and costs the least', () => {
    const plans = generatePlans(vehicle, route(600), corridor(), 90);
    const cheapest = plans.find(
      (p) => p.objective === 'cheapest' || p.alsoOptimalFor.includes('cheapest'),
    )!;
    expect(cheapest.stops.every((s) => s.costInr > 0)).toBe(true);
    for (const p of plans) {
      expect(cheapest.totalCostInr).toBeLessThanOrEqual(p.totalCostInr);
    }
  });

  it('fewest-stops plan never has more stops than the others', () => {
    const plans = generatePlans(vehicle, route(600), corridor(), 90);
    const fewest = plans.find(
      (p) =>
        p.objective === 'fewest_stops' || p.alsoOptimalFor.includes('fewest_stops'),
    )!;
    for (const p of plans) {
      expect(fewest.stops.length).toBeLessThanOrEqual(p.stops.length);
    }
  });

  it('highest-rated plan picks better community scores than the cheapest', () => {
    const plans = generatePlans(vehicle, route(600), corridor(), 90);
    const rated = plans.find(
      (p) =>
        p.objective === 'highest_rated' ||
        p.alsoOptimalFor.includes('highest_rated'),
    )!;
    const avg =
      rated.stops.reduce((s, x) => s + x.communityScore, 0) / rated.stops.length;
    expect(avg).toBeGreaterThanOrEqual(4);
  });

  it('every plan carries a human-readable explanation', () => {
    const plans = generatePlans(vehicle, route(600), corridor(), 90);
    for (const p of plans) {
      expect(p.explanation.length).toBeGreaterThan(20);
    }
  });

  it('ignores stations the vehicle cannot meaningfully use', () => {
    const acOnly = [station(300, { effectiveMaxPowerKw: 0 })];
    const plans = generatePlans(vehicle, route(600), acOnly, 100);
    expect(plans.every((p) => !p.feasible)).toBe(true);
  });
});

describe('generatePlans — starting battery matters', () => {
  it('needs an earlier first stop when starting low', () => {
    nextId = 0;
    const stations = [50, 150, 250, 350, 450].map((d) => station(d));
    const fromFull = generatePlans(vehicle, route(500), stations, 100);
    const fromLow = generatePlans(vehicle, route(500), stations, 40);
    const firstFull = Math.min(...fromFull.flatMap((p) => p.stops.map((s) => s.distAlongKm)));
    const firstLow = Math.min(...fromLow.flatMap((p) => p.stops.map((s) => s.distAlongKm)));
    expect(firstLow).toBeLessThanOrEqual(firstFull);
    // From 40% (10 kWh above reserve ≈ 66 km) the 150 km station is out of reach.
    expect(firstLow).toBe(50);
  });
});
