import { Router } from 'express';
import { VEHICLE_SEEDS, type VehicleSeed } from '../data/vehicles.js';
import { isMongoConnected } from '../db.js';
import { Vehicle } from '../models/vehicle.js';
import { estimateRange } from '../core/range.js';

export interface VehicleView extends VehicleSeed {
  displayName: string;
  /** Indicative full-charge range (km) on flat mixed roads, to reserve. */
  indicativeRangeKm: number;
}

export function toVehicleView(v: VehicleSeed): VehicleView {
  return {
    ...v,
    displayName: [v.make, v.model, v.variant].filter(Boolean).join(' '),
    indicativeRangeKm: Math.round(
      estimateRange(
        { ...v, connectorTypes: v.connectorTypes },
        100,
      ),
    ),
  };
}

/** All vehicles, from Mongo when available, else the bundled seed data. */
export async function listVehicles(): Promise<VehicleView[]> {
  if (isMongoConnected()) {
    const docs = await Vehicle.find().sort({ make: 1, model: 1 }).lean();
    if (docs.length > 0) {
      return docs.map((d) => toVehicleView(d as unknown as VehicleSeed));
    }
  }
  return VEHICLE_SEEDS.map(toVehicleView);
}

export async function findVehicle(slug: string): Promise<VehicleView | null> {
  const all = await listVehicles();
  return all.find((v) => v.slug === slug) ?? null;
}

export function vehiclesRouter(): Router {
  const router = Router();
  router.get('/', async (_req, res, next) => {
    try {
      res.json({ vehicles: await listVehicles() });
    } catch (err) {
      next(err);
    }
  });
  return router;
}
