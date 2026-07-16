import mongoose, { Schema, type InferSchemaType } from 'mongoose';

/**
 * Durable store of charging stations discovered via Open Charge Map.
 * Written through on every OCM fetch; queried geospatially ($geoWithin)
 * as a fallback when OCM is unreachable or rate-limited.
 */
const stationSchema = new Schema(
  {
    stationId: { type: String, required: true, unique: true, index: true },
    name: { type: String, required: true },
    address: { type: String, default: '' },
    operator: { type: String },
    location: {
      type: { type: String, enum: ['Point'], default: 'Point' },
      coordinates: { type: [Number], required: true }, // [lng, lat]
    },
    connectors: {
      type: [
        new Schema(
          {
            type: { type: String, required: true },
            title: { type: String, default: '' },
            powerKw: { type: Number, default: 0 },
            quantity: { type: Number, default: 1 },
            isDc: { type: Boolean, default: false },
          },
          { _id: false },
        ),
      ],
      default: [],
    },
    maxPowerKw: { type: Number, default: 0 },
    communityScore: { type: Number, default: 2.5 },
    amenityScore: { type: Number, default: 0 },
    isOperational: { type: Boolean },
    lastVerified: { type: String },
    costPerKwhInr: { type: Number, required: true },
    source: { type: String, default: 'ocm' },
  },
  { timestamps: true },
);

stationSchema.index({ location: '2dsphere' });

export type StationDoc = InferSchemaType<typeof stationSchema>;
export const Station = mongoose.model('Station', stationSchema);
