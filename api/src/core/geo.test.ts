import { describe, expect, it } from 'vitest';
import {
  boundingBox,
  cumulativeDistancesKm,
  downsamplePolyline,
  haversineKm,
  nearestOnPolyline,
  samplePolyline,
} from './geo.js';
import type { LatLng } from './types.js';

const chennai: LatLng = { lat: 13.0827, lng: 80.2707 };
const mumbai: LatLng = { lat: 19.076, lng: 72.8777 };
const bengaluru: LatLng = { lat: 12.9716, lng: 77.5946 };

describe('haversineKm', () => {
  it('measures Chennai-Mumbai great-circle distance (~1030 km)', () => {
    const d = haversineKm(chennai, mumbai);
    expect(d).toBeGreaterThan(1000);
    expect(d).toBeLessThan(1060);
  });

  it('is zero for identical points and symmetric', () => {
    expect(haversineKm(chennai, chennai)).toBe(0);
    expect(haversineKm(chennai, bengaluru)).toBeCloseTo(
      haversineKm(bengaluru, chennai),
      9,
    );
  });
});

describe('cumulativeDistancesKm', () => {
  it('accumulates leg distances', () => {
    const cum = cumulativeDistancesKm([chennai, bengaluru, mumbai]);
    expect(cum[0]).toBe(0);
    expect(cum[1]).toBeCloseTo(haversineKm(chennai, bengaluru), 9);
    expect(cum[2]).toBeCloseTo(
      haversineKm(chennai, bengaluru) + haversineKm(bengaluru, mumbai),
      9,
    );
  });
});

describe('samplePolyline', () => {
  it('samples at the requested interval including both endpoints', () => {
    const line = [chennai, bengaluru];
    const total = haversineKm(chennai, bengaluru); // ~290 km
    const samples = samplePolyline(line, 50);
    expect(samples[0].distKm).toBe(0);
    expect(samples[samples.length - 1].distKm).toBeCloseTo(total, 6);
    // 0, 50, 100, ..., 250, end
    expect(samples.length).toBe(Math.floor(total / 50) + 2);
    expect(samples[1].distKm).toBe(50);
  });

  it('interval spacing between interior samples is uniform', () => {
    const samples = samplePolyline([chennai, bengaluru, mumbai], 25);
    for (let i = 2; i < samples.length - 1; i++) {
      expect(samples[i].distKm - samples[i - 1].distKm).toBeCloseTo(25, 6);
    }
  });

  it('rejects a non-positive interval', () => {
    expect(() => samplePolyline([chennai, mumbai], 0)).toThrow();
  });
});

describe('nearestOnPolyline', () => {
  it('finds the along-route position of an off-route point', () => {
    const dense = samplePolyline([chennai, bengaluru], 1);
    // A point slightly off the midpoint of the line
    const mid = dense[Math.floor(dense.length / 2)];
    const off: LatLng = { lat: mid.lat + 0.05, lng: mid.lng };
    const { distAlongKm, offsetKm } = nearestOnPolyline(off, dense);
    expect(Math.abs(distAlongKm - mid.distKm)).toBeLessThan(3);
    expect(offsetKm).toBeGreaterThan(4);
    expect(offsetKm).toBeLessThan(7); // 0.05 deg lat ≈ 5.5 km
  });
});

describe('boundingBox', () => {
  it('contains all points and grows with padding', () => {
    const bare = boundingBox([chennai, mumbai, bengaluru]);
    expect(bare.minLat).toBe(bengaluru.lat);
    expect(bare.maxLat).toBe(mumbai.lat);
    const padded = boundingBox([chennai, mumbai, bengaluru], 10);
    expect(padded.minLat).toBeLessThan(bare.minLat);
    expect(padded.maxLng).toBeGreaterThan(bare.maxLng);
  });
});

describe('downsamplePolyline', () => {
  it('keeps endpoints and respects the cap', () => {
    const dense = samplePolyline([chennai, mumbai], 1);
    const thin = downsamplePolyline(dense, 100);
    expect(thin.length).toBe(100);
    expect(thin[0]).toEqual(dense[0]);
    expect(thin[thin.length - 1]).toEqual(dense[dense.length - 1]);
  });

  it('returns short polylines untouched', () => {
    const line = [chennai, mumbai];
    expect(downsamplePolyline(line, 100)).toBe(line);
  });
});
