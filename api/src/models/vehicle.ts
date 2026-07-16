import mongoose, { Schema, type InferSchemaType } from 'mongoose';

const vehicleSchema = new Schema(
  {
    slug: { type: String, required: true, unique: true, index: true },
    make: { type: String, required: true },
    model: { type: String, required: true },
    variant: { type: String },
    /** Usable capacity, kWh. */
    batteryCapacityKwh: { type: Number, required: true, min: 5 },
    /** Real-world mixed consumption, Wh/km. */
    efficiencyWhPerKm: { type: Number, required: true, min: 50 },
    /** Peak DC power, kW. 0 = AC-only vehicle. */
    maxDcChargingKw: { type: Number, required: true, min: 0 },
    maxAcChargingKw: { type: Number, required: true, min: 1 },
    curbWeightKg: { type: Number, required: true, min: 400 },
    connectorTypes: {
      type: [String],
      enum: ['CCS2', 'TYPE2_AC', 'CHADEMO', 'GBT_DC'],
      default: ['CCS2'],
    },
  },
  { timestamps: true },
);

export type VehicleDoc = InferSchemaType<typeof vehicleSchema>;
export const Vehicle = mongoose.model('Vehicle', vehicleSchema);
