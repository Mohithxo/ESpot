/** Mirrors of the API's response shapes (kept in sync manually for MVP). */

export interface VehicleView {
  slug: string;
  make: string;
  model: string;
  variant?: string;
  displayName: string;
  batteryCapacityKwh: number;
  efficiencyWhPerKm: number;
  maxDcChargingKw: number;
  maxAcChargingKw: number;
  indicativeRangeKm: number;
  connectorTypes: string[];
}

export interface GeocodeResult {
  name: string;
  lat: number;
  lng: number;
  type?: string;
}

export interface Place {
  name: string;
  lat: number;
  lng: number;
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
  location: { lat: number; lng: number };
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
  alsoOptimalFor: PlanObjective[];
  feasible: boolean;
  stops: ChargingStopPlan[];
  distanceKm: number;
  driveDurationMin: number;
  chargeDurationMin: number;
  overheadDurationMin: number;
  totalDurationMin: number;
  totalCostInr: number;
  totalEnergyAddedKwh: number;
  arrivalBatteryPercent: number;
  warnings: string[];
}

export interface PlanTripResponse {
  tripId?: string;
  vehicle: VehicleView;
  request: {
    vehicleSlug: string;
    start: Place;
    destination: Place;
    startBatteryPercent: number;
  };
  route: {
    geometry: [number, number][];
    distanceKm: number;
    driveDurationMin: number;
  };
  plans: TripPlan[];
  stationsConsidered: number;
  compatibleStations: number;
  routesEvaluated: number;
  routeNote?: string;
  warnings: string[];
  disclaimer: string;
}
