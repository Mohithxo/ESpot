'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import LocationAutocomplete from '@/components/LocationAutocomplete';
import VehicleSelect from '@/components/VehicleSelect';
import { fetchVehicles, planTrip, storePlanResult } from '@/lib/api';
import type { Place, VehicleView } from '@/lib/types';

const LOADING_STAGES = [
  'Fetching your route…',
  'Scanning the corridor for chargers…',
  'Checking elevation along the way…',
  'Crunching charging plans…',
];

export default function LandingPage() {
  const router = useRouter();
  const [vehicles, setVehicles] = useState<VehicleView[]>([]);
  const [vehicleSlug, setVehicleSlug] = useState('');
  const [start, setStart] = useState<Place | null>(null);
  const [destination, setDestination] = useState<Place | null>(null);
  const [battery, setBattery] = useState(90);
  const [passengers, setPassengers] = useState(4);
  const [loading, setLoading] = useState(false);
  const [stage, setStage] = useState(0);
  const [error, setError] = useState('');

  useEffect(() => {
    fetchVehicles()
      .then(setVehicles)
      .catch(() =>
        setError(
          'Could not reach the E spot API. Is it running on port 4000? (npm run dev:api)',
        ),
      );
  }, []);

  useEffect(() => {
    if (!loading) return;
    const t = setInterval(
      () => setStage((s) => Math.min(s + 1, LOADING_STAGES.length - 1)),
      3500,
    );
    return () => clearInterval(t);
  }, [loading]);

  const ready = vehicleSlug && start && destination && !loading;

  const submit = async () => {
    if (!ready || !start || !destination) return;
    setLoading(true);
    setStage(0);
    setError('');
    try {
      const result = await planTrip({
        vehicleSlug,
        start,
        destination,
        startBatteryPercent: battery,
        passengers,
      });
      storePlanResult(result);
      router.push('/results');
    } catch (err) {
      setError((err as Error).message);
      setLoading(false);
    }
  };

  return (
    <main className="mx-auto flex min-h-screen max-w-xl flex-col px-4 py-8 sm:py-14">
      <header className="mb-8 text-center">
        <h1 className="text-4xl font-bold tracking-tight text-slate-900">
          E <span className="text-emerald-600">spot</span>
        </h1>
        <p className="mt-2 text-slate-600">
          Plan your EV road trip — where to charge, how long, and what it costs.
        </p>
      </header>

      <div className="space-y-5 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7">
        <VehicleSelect
          vehicles={vehicles}
          value={vehicleSlug}
          onChange={setVehicleSlug}
        />
        <LocationAutocomplete
          label="Starting from"
          placeholder="e.g. Chennai"
          value={start}
          onChange={setStart}
        />
        <LocationAutocomplete
          label="Going to"
          placeholder="e.g. Mumbai"
          value={destination}
          onChange={setDestination}
        />

        <div>
          <label className="mb-1 flex items-center justify-between text-sm font-medium text-slate-700">
            <span>Battery right now</span>
            <span className="font-semibold text-emerald-600">{battery}%</span>
          </label>
          <input
            type="range"
            min={10}
            max={100}
            step={5}
            value={battery}
            onChange={(e) => setBattery(Number(e.target.value))}
            className="w-full accent-emerald-600"
          />
        </div>

        <div>
          <label className="mb-1 block text-sm font-medium text-slate-700">
            People on board
          </label>
          <select
            value={passengers}
            onChange={(e) => setPassengers(Number(e.target.value))}
            className="w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-base outline-none focus:ring-2 focus:ring-emerald-500"
          >
            {[1, 2, 3, 4, 5, 6, 7].map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
        </div>

        {error && (
          <p className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">
            {error}
          </p>
        )}

        <button
          onClick={submit}
          disabled={!ready}
          className="w-full rounded-xl bg-emerald-600 px-4 py-3.5 text-base font-semibold text-white transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:bg-slate-300"
        >
          {loading ? LOADING_STAGES[stage] : 'Plan my trip'}
        </button>
        {loading && (
          <p className="text-center text-xs text-slate-400">
            First plan for a route takes ~15–30 s while charger data is fetched;
            repeats are much faster.
          </p>
        )}
      </div>

      <footer className="mt-8 text-center text-xs text-slate-400">
        Charger data © Open Charge Map contributors · Routing © OSRM · Maps ©
        OpenStreetMap contributors
      </footer>
    </main>
  );
}
