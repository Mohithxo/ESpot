import cors from 'cors';
import express from 'express';
import { getCache } from './cache/cache.js';
import { config } from './config.js';
import { connectMongo } from './db.js';
import { NominatimGeocodingProvider } from './providers/nominatim.js';
import { OcmChargingStationProvider } from './providers/ocm.js';
import { OpenElevationProvider } from './providers/openElevation.js';
import { OsrmRoutingProvider } from './providers/osrm.js';
import { geocodeRouter } from './routes/geocode.js';
import { tripsRouter } from './routes/trips.js';
import { vehiclesRouter } from './routes/vehicles.js';
import { HttpError, TripPlannerService } from './services/tripPlanner.js';

async function main() {
  if (!config.ocmApiKey) {
    console.warn(
      '[api] OCM_API_KEY is not set — Open Charge Map requires a free API key ' +
        '(no credit card): https://openchargemap.org/site/develop/api. ' +
        'Charging-station lookups will fail until it is configured.',
    );
  }
  await connectMongo();
  const cache = await getCache();

  const planner = new TripPlannerService(
    new OsrmRoutingProvider(cache),
    new OcmChargingStationProvider(cache),
    new OpenElevationProvider(cache),
  );
  const geocoder = new NominatimGeocodingProvider(cache);

  const app = express();
  app.use(cors());
  app.use(express.json({ limit: '1mb' }));

  app.get('/health', (_req, res) => res.json({ ok: true, service: 'espot-api' }));
  app.use('/api/vehicles', vehiclesRouter());
  app.use('/api/geocode', geocodeRouter(geocoder));
  app.use('/api/trips', tripsRouter(planner));

  // Central error handler — HttpError carries an intended status code.
  app.use(
    (err: Error, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
      const status = err instanceof HttpError ? err.status : 500;
      if (status >= 500) console.error('[api]', err);
      res.status(status).json({ error: err.message || 'Internal server error' });
    },
  );

  app.listen(config.port, () => {
    console.log(`[api] E spot API listening on http://localhost:${config.port}`);
  });
}

main().catch((err) => {
  console.error('[api] fatal startup error:', err);
  process.exit(1);
});
