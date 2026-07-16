import mongoose from 'mongoose';
import { config } from './config.js';

let connected = false;

/**
 * Connect to MongoDB, but never crash the API if it's unavailable:
 * vehicles fall back to seed data and trips simply aren't persisted.
 */
export async function connectMongo(): Promise<boolean> {
  try {
    await mongoose.connect(config.mongoUri, { serverSelectionTimeoutMS: 3000 });
    connected = true;
    console.log(`[db] connected to ${config.mongoUri}`);
  } catch (err) {
    connected = false;
    console.warn(
      `[db] MongoDB unavailable (${(err as Error).message}) — running with seed-data fallback, trips will not be persisted`,
    );
  }
  return connected;
}

export const isMongoConnected = (): boolean =>
  connected && mongoose.connection.readyState === 1;
