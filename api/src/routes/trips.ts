import { Router } from 'express';
import { z } from 'zod';
import { isMongoConnected } from '../db.js';
import { Trip } from '../models/trip.js';
import { HttpError, type TripPlannerService } from '../services/tripPlanner.js';
import { findVehicle } from './vehicles.js';

const placeSchema = z.object({
  name: z.string().min(1).max(300),
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
});

const planRequestSchema = z.object({
  vehicleSlug: z.string().min(1),
  start: placeSchema,
  destination: placeSchema,
  startBatteryPercent: z.number().min(5).max(100),
  passengers: z.number().int().min(1).max(9).optional(),
});

export function tripsRouter(planner: TripPlannerService): Router {
  const router = Router();

  router.post('/plan', async (req, res, next) => {
    try {
      const parsed = planRequestSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new HttpError(400, `Invalid request: ${parsed.error.issues[0]?.message}`);
      }
      const body = parsed.data;

      const vehicle = await findVehicle(body.vehicleSlug);
      if (!vehicle) {
        throw new HttpError(404, `Unknown vehicle: ${body.vehicleSlug}`);
      }

      const result = await planner.planTrip({
        vehicle,
        start: body.start,
        destination: body.destination,
        startBatteryPercent: body.startBatteryPercent,
        passengers: body.passengers,
      });

      let tripId: string | undefined;
      if (isMongoConnected()) {
        try {
          const trip = await Trip.create({
            vehicleSlug: body.vehicleSlug,
            start: body.start,
            destination: body.destination,
            startBatteryPercent: body.startBatteryPercent,
            passengers: body.passengers ?? 4,
            routeDistanceKm: result.route.distanceKm,
            plans: result.plans,
          });
          tripId = String(trip._id);
        } catch (err) {
          console.warn('[trips] failed to persist trip:', (err as Error).message);
        }
      }

      res.json({ tripId, vehicle, request: body, ...result });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
