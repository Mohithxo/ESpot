import mongoose from 'mongoose';
import { config } from '../config.js';
import { VEHICLE_SEEDS } from '../data/vehicles.js';
import { Vehicle } from '../models/vehicle.js';

async function main() {
  await mongoose.connect(config.mongoUri, { serverSelectionTimeoutMS: 5000 });
  console.log(`[seed] connected to ${config.mongoUri}`);

  for (const seed of VEHICLE_SEEDS) {
    await Vehicle.updateOne(
      { slug: seed.slug },
      { $set: seed },
      { upsert: true },
    );
    console.log(`[seed] upserted ${seed.slug}`);
  }

  const count = await Vehicle.countDocuments();
  console.log(`[seed] done — ${count} vehicles in database`);
  await mongoose.disconnect();
}

main().catch((err) => {
  console.error('[seed] failed:', err.message);
  process.exit(1);
});
