export interface LatLng {
  lat: number;
  lng: number;
}

export type RoadType = 'highway' | 'city' | 'mixed';

/** Connector families relevant to the Indian market. */
export type ConnectorType = 'CCS2' | 'TYPE2_AC' | 'CHADEMO' | 'GBT_DC';

/**
 * The minimal vehicle description the range/charging engines need.
 * Kept independent of the Mongoose model so the core stays pure.
 */
export interface VehicleSpec {
  /** Usable battery capacity in kWh (real-world, not gross). */
  batteryCapacityKwh: number;
  /** Real-world mixed-driving consumption in Wh/km. */
  efficiencyWhPerKm: number;
  /** Peak DC fast-charging power in kW. 0 means AC-only vehicle. */
  maxDcChargingKw: number;
  /** Onboard AC charger limit in kW. */
  maxAcChargingKw: number;
  /** Curb weight in kg — used for elevation energy adjustments. */
  curbWeightKg: number;
  connectorTypes: ConnectorType[];
}

/**
 * A stretch of road the vehicle will traverse. Elevation values are the
 * summed ascent/descent over the segment, not the net difference.
 */
export interface RouteSegment {
  distanceKm: number;
  elevationGainM: number;
  elevationLossM: number;
  /** Preferred when known — overrides roadType for the speed adjustment. */
  avgSpeedKmh?: number;
  roadType?: RoadType;
}

export interface StationConnector {
  type: ConnectorType | 'OTHER';
  title: string;
  powerKw: number;
  quantity: number;
  isDc: boolean;
}

export interface ChargingStation {
  /** Provider-scoped id, e.g. "ocm:12345". */
  id: string;
  name: string;
  address: string;
  operator?: string;
  location: LatLng;
  connectors: StationConnector[];
  /** Highest connector power at the site, before vehicle caps. */
  maxPowerKw: number;
  /**
   * 0–5 heuristic from community-maintained signals (operational status,
   * verification recency, number of points). Best-effort, NOT real-time.
   */
  communityScore: number;
  /** 0–1 heuristic for family-friendliness (food/restrooms nearby). */
  amenityScore: number;
  isOperational?: boolean;
  lastVerified?: string;
  /** Estimated tariff. Operator-based estimate, not a live price. */
  costPerKwhInr: number;
  source: 'ocm';
}

/** A station positioned along a specific route corridor. */
export interface StationCandidate extends ChargingStation {
  /** Distance from the route start, measured along the route. */
  distAlongKm: number;
  /** One-way distance off the route polyline. */
  detourKm: number;
  /** Best charging power this vehicle can actually pull here. */
  effectiveMaxPowerKw: number;
}

export type PlanObjective =
  | 'fastest'
  | 'cheapest'
  | 'fewest_stops'
  | 'highest_rated'
  | 'balanced';

export interface ChargingStopPlan {
  stationId: string;
  name: string;
  address: string;
  operator?: string;
  location: LatLng;
  /** Charging power used for time estimates (vehicle-capped). */
  powerKw: number;
  distAlongKm: number;
  detourKm: number;
  arrivalBatteryPercent: number;
  departBatteryPercent: number;
  energyAddedKwh: number;
  chargeTimeMin: number;
  costInr: number;
  communityScore: number;
  amenityScore: number;
}

export interface TripPlan {
  objective: PlanObjective;
  label: string;
  explanation: string;
  /** Other objectives this exact plan also won (after deduplication). */
  alsoOptimalFor: PlanObjective[];
  feasible: boolean;
  stops: ChargingStopPlan[];
  distanceKm: number;
  driveDurationMin: number;
  chargeDurationMin: number;
  /** Plug-in / payment / stretch-your-legs overhead per stop. */
  overheadDurationMin: number;
  totalDurationMin: number;
  totalCostInr: number;
  totalEnergyAddedKwh: number;
  arrivalBatteryPercent: number;
  warnings: string[];
}
