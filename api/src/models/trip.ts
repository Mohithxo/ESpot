import mongoose, { Schema, type InferSchemaType } from 'mongoose';

const placeSchema = new Schema(
  {
    name: { type: String, required: true },
    lat: { type: Number, required: true },
    lng: { type: Number, required: true },
  },
  { _id: false },
);

const tripSchema = new Schema(
  {
    /** Stable slug reference — survives reseeding, unlike ObjectIds. */
    vehicleSlug: { type: String, required: true, index: true },
    start: { type: placeSchema, required: true },
    destination: { type: placeSchema, required: true },
    startBatteryPercent: { type: Number, required: true, min: 0, max: 100 },
    passengers: { type: Number, default: 4, min: 1, max: 9 },
    routeDistanceKm: { type: Number },
    /** Generated TripPlan[] — stored as-is for later retrieval/sharing. */
    plans: { type: [Schema.Types.Mixed], default: [] },
  },
  { timestamps: true },
);

export type TripDoc = InferSchemaType<typeof tripSchema>;
export const Trip = mongoose.model('Trip', tripSchema);
