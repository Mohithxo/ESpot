import type { GeocodeResult, Place, PlanTripResponse, VehicleView } from './types';

export const API_URL =
  process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000';

async function getJson<T>(path: string): Promise<T> {
  const res = await fetch(`${API_URL}${path}`);
  if (!res.ok) {
    const body = await res.json().catch(() => ({ error: `HTTP ${res.status}` }));
    throw new Error(body.error ?? `HTTP ${res.status}`);
  }
  return res.json() as Promise<T>;
}

export async function fetchVehicles(): Promise<VehicleView[]> {
  const data = await getJson<{ vehicles: VehicleView[] }>('/api/vehicles');
  return data.vehicles;
}

export async function searchPlaces(query: string): Promise<GeocodeResult[]> {
  const data = await getJson<{ results: GeocodeResult[] }>(
    `/api/geocode?q=${encodeURIComponent(query)}`,
  );
  return data.results;
}

export async function planTrip(input: {
  vehicleSlug: string;
  start: Place;
  destination: Place;
  startBatteryPercent: number;
  passengers?: number;
}): Promise<PlanTripResponse> {
  const res = await fetch(`${API_URL}/api/trips/plan`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({ error: `HTTP ${res.status}` }));
    throw new Error(body.error ?? `HTTP ${res.status}`);
  }
  return res.json() as Promise<PlanTripResponse>;
}

const RESULT_KEY = 'espot:lastPlanResult';

export function storePlanResult(result: PlanTripResponse): void {
  sessionStorage.setItem(RESULT_KEY, JSON.stringify(result));
}

export function loadPlanResult(): PlanTripResponse | null {
  try {
    const raw = sessionStorage.getItem(RESULT_KEY);
    return raw ? (JSON.parse(raw) as PlanTripResponse) : null;
  } catch {
    return null;
  }
}
