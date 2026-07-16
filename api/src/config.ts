import 'dotenv/config';

const num = (v: string | undefined, fallback: number): number => {
  const n = v === undefined || v === '' ? NaN : Number(v);
  return Number.isFinite(n) ? n : fallback;
};

export const config = {
  port: num(process.env.PORT, 4000),
  mongoUri: process.env.MONGODB_URI ?? 'mongodb://127.0.0.1:27017/espot',
  redisUrl: process.env.REDIS_URL ?? '',

  ocmBaseUrl: process.env.OCM_BASE_URL ?? 'https://api.openchargemap.io/v3',
  ocmApiKey: process.env.OCM_API_KEY ?? '',
  osrmBaseUrl: process.env.OSRM_BASE_URL ?? 'https://router.project-osrm.org',
  nominatimBaseUrl: process.env.NOMINATIM_BASE_URL ?? 'https://nominatim.openstreetmap.org',
  nominatimUserAgent:
    process.env.NOMINATIM_USER_AGENT ?? 'espot-ev-trip-planner/0.1 (dev)',
  openElevationBaseUrl:
    process.env.OPEN_ELEVATION_BASE_URL ?? 'https://api.open-elevation.com',

  defaultRateInrPerKwh: num(process.env.RATE_INR_PER_KWH, 21),
  corridorBufferKm: num(process.env.CORRIDOR_BUFFER_KM, 20),
  reserveBatteryPercent: num(process.env.RESERVE_BATTERY_PERCENT, 15),
};
