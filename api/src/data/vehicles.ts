import type { ConnectorType } from '../core/types.js';

/**
 * Curated seed data for popular Indian-market EVs.
 *
 * Numbers are realistic real-world figures, not brochure claims:
 *  - batteryCapacityKwh is usable capacity where the split is known
 *  - efficiencyWhPerKm reflects mixed real-world driving (owner-reported /
 *    press long-term tests), not ARAI ratings
 *  - maxDcChargingKw is sustained peak on a suitably powerful charger
 */
export interface VehicleSeed {
  slug: string;
  make: string;
  model: string;
  variant?: string;
  batteryCapacityKwh: number;
  efficiencyWhPerKm: number;
  maxDcChargingKw: number;
  maxAcChargingKw: number;
  curbWeightKg: number;
  connectorTypes: ConnectorType[];
}

export const VEHICLE_SEEDS: VehicleSeed[] = [
  {
    slug: 'tata-nexon-ev-lr',
    make: 'Tata',
    model: 'Nexon EV',
    variant: 'Long Range (45 kWh)',
    batteryCapacityKwh: 40.5,
    efficiencyWhPerKm: 150,
    maxDcChargingKw: 60,
    maxAcChargingKw: 7.2,
    curbWeightKg: 1560,
    connectorTypes: ['CCS2', 'TYPE2_AC'],
  },
  {
    slug: 'tata-nexon-ev-mr',
    make: 'Tata',
    model: 'Nexon EV',
    variant: 'Medium Range (30 kWh)',
    batteryCapacityKwh: 27,
    efficiencyWhPerKm: 145,
    maxDcChargingKw: 50,
    maxAcChargingKw: 7.2,
    curbWeightKg: 1450,
    connectorTypes: ['CCS2', 'TYPE2_AC'],
  },
  {
    slug: 'tata-punch-ev-lr',
    make: 'Tata',
    model: 'Punch EV',
    variant: 'Long Range (35 kWh)',
    batteryCapacityKwh: 31.5,
    efficiencyWhPerKm: 135,
    maxDcChargingKw: 50,
    maxAcChargingKw: 7.2,
    curbWeightKg: 1350,
    connectorTypes: ['CCS2', 'TYPE2_AC'],
  },
  {
    slug: 'tata-tiago-ev',
    make: 'Tata',
    model: 'Tiago EV',
    variant: 'Long Range (24 kWh)',
    batteryCapacityKwh: 21.5,
    efficiencyWhPerKm: 125,
    maxDcChargingKw: 30,
    maxAcChargingKw: 7.2,
    curbWeightKg: 1235,
    connectorTypes: ['CCS2', 'TYPE2_AC'],
  },
  {
    slug: 'tata-curvv-ev',
    make: 'Tata',
    model: 'Curvv EV',
    variant: '55 kWh',
    batteryCapacityKwh: 50,
    efficiencyWhPerKm: 150,
    maxDcChargingKw: 70,
    maxAcChargingKw: 7.2,
    curbWeightKg: 1650,
    connectorTypes: ['CCS2', 'TYPE2_AC'],
  },
  {
    slug: 'mg-zs-ev',
    make: 'MG',
    model: 'ZS EV',
    variant: '50.3 kWh',
    batteryCapacityKwh: 47,
    efficiencyWhPerKm: 165,
    maxDcChargingKw: 76,
    maxAcChargingKw: 7.4,
    curbWeightKg: 1620,
    connectorTypes: ['CCS2', 'TYPE2_AC'],
  },
  {
    slug: 'mg-windsor-ev',
    make: 'MG',
    model: 'Windsor EV',
    variant: '38 kWh',
    batteryCapacityKwh: 35,
    efficiencyWhPerKm: 150,
    maxDcChargingKw: 45,
    maxAcChargingKw: 7.4,
    curbWeightKg: 1580,
    connectorTypes: ['CCS2', 'TYPE2_AC'],
  },
  {
    slug: 'mg-comet-ev',
    make: 'MG',
    model: 'Comet EV',
    variant: '17.3 kWh (city car — AC charging only)',
    batteryCapacityKwh: 16,
    efficiencyWhPerKm: 110,
    maxDcChargingKw: 0,
    maxAcChargingKw: 3.3,
    curbWeightKg: 815,
    connectorTypes: ['TYPE2_AC'],
  },
  {
    slug: 'hyundai-kona-electric',
    make: 'Hyundai',
    model: 'Kona Electric',
    variant: '39.2 kWh',
    batteryCapacityKwh: 39.2,
    efficiencyWhPerKm: 140,
    maxDcChargingKw: 50,
    maxAcChargingKw: 7.2,
    curbWeightKg: 1610,
    connectorTypes: ['CCS2', 'TYPE2_AC'],
  },
  {
    slug: 'hyundai-ioniq-5',
    make: 'Hyundai',
    model: 'Ioniq 5',
    variant: '72.6 kWh',
    batteryCapacityKwh: 70,
    efficiencyWhPerKm: 170,
    maxDcChargingKw: 220,
    maxAcChargingKw: 11,
    curbWeightKg: 2000,
    connectorTypes: ['CCS2', 'TYPE2_AC'],
  },
  {
    slug: 'mahindra-xuv400',
    make: 'Mahindra',
    model: 'XUV400',
    variant: 'EL (39.4 kWh)',
    batteryCapacityKwh: 37,
    efficiencyWhPerKm: 150,
    maxDcChargingKw: 50,
    maxAcChargingKw: 7.2,
    curbWeightKg: 1578,
    connectorTypes: ['CCS2', 'TYPE2_AC'],
  },
  {
    slug: 'mahindra-be6',
    make: 'Mahindra',
    model: 'BE 6',
    variant: '59 kWh',
    batteryCapacityKwh: 55,
    efficiencyWhPerKm: 150,
    maxDcChargingKw: 140,
    maxAcChargingKw: 11,
    curbWeightKg: 1900,
    connectorTypes: ['CCS2', 'TYPE2_AC'],
  },
  {
    slug: 'byd-atto-3',
    make: 'BYD',
    model: 'Atto 3',
    variant: '60.5 kWh',
    batteryCapacityKwh: 58,
    efficiencyWhPerKm: 155,
    maxDcChargingKw: 88,
    maxAcChargingKw: 7,
    curbWeightKg: 1750,
    connectorTypes: ['CCS2', 'TYPE2_AC'],
  },
  {
    slug: 'citroen-ec3',
    make: 'Citroen',
    model: 'eC3',
    variant: '29.2 kWh',
    batteryCapacityKwh: 26.5,
    efficiencyWhPerKm: 130,
    maxDcChargingKw: 27,
    maxAcChargingKw: 3.3,
    curbWeightKg: 1316,
    connectorTypes: ['CCS2', 'TYPE2_AC'],
  },
  {
    slug: 'tata-tigor-ev',
    make: 'Tata',
    model: 'Tigor EV',
    variant: '26 kWh',
    batteryCapacityKwh: 24,
    efficiencyWhPerKm: 130,
    maxDcChargingKw: 25,
    maxAcChargingKw: 3.3,
    curbWeightKg: 1235,
    connectorTypes: ['CCS2', 'TYPE2_AC'],
  },
];
