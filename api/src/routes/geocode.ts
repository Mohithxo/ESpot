import { Router } from 'express';
import type { GeocodingProvider } from '../providers/types.js';

export function geocodeRouter(geocoder: GeocodingProvider): Router {
  const router = Router();
  router.get('/', async (req, res, next) => {
    try {
      const q = String(req.query.q ?? '').trim();
      if (q.length < 3) {
        res.json({ results: [] });
        return;
      }
      const results = await geocoder.search(q.slice(0, 120));
      res.json({ results });
    } catch (err) {
      next(err);
    }
  });
  return router;
}
