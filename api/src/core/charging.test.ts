import { describe, expect, it } from 'vitest';
import {
  chargeCostInr,
  chargePowerAtSoc,
  chargeTimeMinutes,
  energyAddedKwh,
} from './charging.js';

describe('chargePowerAtSoc', () => {
  it('holds peak power below the taper knee', () => {
    expect(chargePowerAtSoc(50, 20)).toBe(50);
    expect(chargePowerAtSoc(50, 79)).toBe(50);
  });

  it('tapers linearly above 80% down to a trickle at 100%', () => {
    expect(chargePowerAtSoc(50, 90)).toBeLessThan(50);
    expect(chargePowerAtSoc(50, 100)).toBeCloseTo(50 * 0.18, 5);
  });

  it('returns 0 for a dead charger', () => {
    expect(chargePowerAtSoc(0, 50)).toBe(0);
  });
});

describe('chargeTimeMinutes', () => {
  it('is simple kWh/kW arithmetic below the taper', () => {
    // 40 kWh battery, 20% -> 70% = 20 kWh at 50 kW = 24 min
    expect(chargeTimeMinutes(40, 20, 70, 50)).toBeCloseTo(24, 1);
  });

  it('makes 80->100% much slower than 60->80%', () => {
    const bottom = chargeTimeMinutes(40, 60, 80, 50);
    const top = chargeTimeMinutes(40, 80, 100, 50);
    expect(top).toBeGreaterThan(bottom * 1.8);
  });

  it('returns 0 when no charge is needed', () => {
    expect(chargeTimeMinutes(40, 80, 80, 50)).toBe(0);
    expect(chargeTimeMinutes(40, 80, 60, 50)).toBe(0);
  });

  it('returns Infinity when there is no power', () => {
    expect(chargeTimeMinutes(40, 20, 80, 0)).toBe(Number.POSITIVE_INFINITY);
  });

  it('slower chargers take proportionally longer', () => {
    const fast = chargeTimeMinutes(40, 20, 80, 60);
    const slow = chargeTimeMinutes(40, 20, 80, 30);
    expect(slow).toBeCloseTo(fast * 2, 1);
  });
});

describe('energyAddedKwh / chargeCostInr', () => {
  it('computes stored energy from the SoC delta', () => {
    expect(energyAddedKwh(40, 20, 70)).toBeCloseTo(20, 5);
    expect(energyAddedKwh(40, 70, 20)).toBe(0);
  });

  it('bills wall energy (stored / efficiency) at the given tariff', () => {
    // 20 kWh stored / 0.94 ≈ 21.28 kWh billed * ₹20 ≈ ₹425.5
    expect(chargeCostInr(40, 20, 70, 20)).toBeCloseTo(425.5, 0);
  });
});
