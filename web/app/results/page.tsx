'use client';

import { useEffect, useMemo, useState } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import Itinerary from '@/components/Itinerary';
import PlanCard from '@/components/PlanCard';
import { loadPlanResult } from '@/lib/api';
import { fmtDuration, fmtKm } from '@/lib/format';
import type { PlanTripResponse } from '@/lib/types';

// Leaflet touches `window` — must never render on the server.
const TripMap = dynamic(() => import('@/components/TripMap'), {
  ssr: false,
  loading: () => (
    <div className="flex h-full items-center justify-center text-sm text-slate-400">
      Loading map…
    </div>
  ),
});

export default function ResultsPage() {
  const [result, setResult] = useState<PlanTripResponse | null>(null);
  const [checked, setChecked] = useState(false);
  const [selectedIdx, setSelectedIdx] = useState(0);

  useEffect(() => {
    setResult(loadPlanResult());
    setChecked(true);
  }, []);

  const plan = useMemo(
    () => result?.plans[selectedIdx] ?? null,
    [result, selectedIdx],
  );

  if (!checked) return null;

  if (!result || result.plans.length === 0) {
    return (
      <main className="mx-auto flex min-h-screen max-w-xl flex-col items-center justify-center px-4 text-center">
        <p className="text-slate-600">
          No trip plan found — plan a trip first.
        </p>
        <Link
          href="/"
          className="mt-4 rounded-xl bg-emerald-600 px-5 py-2.5 font-semibold text-white"
        >
          Plan a trip
        </Link>
      </main>
    );
  }

  const { request, route, vehicle } = result;

  return (
    <main className="mx-auto max-w-5xl px-4 py-6">
      <header className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div>
          <Link href="/" className="text-sm text-emerald-700 hover:underline">
            ← New trip
          </Link>
          <h1 className="text-xl font-bold text-slate-900">
            {request.start.name.split(',')[0]} →{' '}
            {request.destination.name.split(',')[0]}
          </h1>
          <p className="text-sm text-slate-500">
            {vehicle.displayName} · starting at {request.startBatteryPercent}% ·{' '}
            {fmtKm(route.distanceKm)} · ~{fmtDuration(route.driveDurationMin)}{' '}
            driving
          </p>
        </div>
      </header>

      {result.routeNote && (
        <div className="mb-4 rounded-xl bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
          🧭 {result.routeNote}
        </div>
      )}

      {result.warnings.length > 0 && (
        <div className="mb-4 space-y-1 rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-800">
          {result.warnings.map((w, i) => (
            <p key={i}>⚠ {w}</p>
          ))}
        </div>
      )}

      {/* Plan cards: horizontal swipe on mobile, grid on desktop */}
      <div className="-mx-4 mb-5 flex snap-x gap-3 overflow-x-auto px-4 pb-2 sm:mx-0 sm:grid sm:grid-cols-3 sm:overflow-visible sm:px-0 lg:grid-cols-5">
        {result.plans.map((p, i) => (
          <PlanCard
            key={p.objective}
            plan={p}
            selected={i === selectedIdx}
            onSelect={() => setSelectedIdx(i)}
          />
        ))}
      </div>

      {plan && (
        <div className="grid gap-5 lg:grid-cols-5">
          <section className="lg:col-span-3">
            <div className="h-72 overflow-hidden rounded-2xl border border-slate-200 sm:h-96">
              <TripMap
                geometry={route.geometry}
                plan={plan}
                start={request.start}
                destination={request.destination}
              />
            </div>
            <p className="mt-3 rounded-xl bg-slate-100 px-4 py-3 text-sm text-slate-600">
              {plan.explanation}
              {plan.alsoOptimalFor.length > 0 && (
                <span className="mt-1 block text-xs text-slate-400">
                  This plan is also the best for:{' '}
                  {plan.alsoOptimalFor.join(', ').replaceAll('_', ' ')}
                </span>
              )}
            </p>
            {plan.warnings.map((w, i) => (
              <p
                key={i}
                className="mt-2 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700"
              >
                {w}
              </p>
            ))}
          </section>

          <section className="rounded-2xl border border-slate-200 bg-white p-5 lg:col-span-2">
            <div className="mb-4 grid grid-cols-2 gap-3 text-sm">
              <Stat label="Total time" value={fmtDuration(plan.totalDurationMin)} />
              <Stat label="Driving" value={fmtDuration(plan.driveDurationMin)} />
              <Stat
                label="Charging"
                value={fmtDuration(plan.chargeDurationMin)}
              />
              <Stat
                label="Charging cost"
                value={`₹${plan.totalCostInr.toLocaleString('en-IN')}`}
              />
            </div>
            <h2 className="mb-3 font-semibold text-slate-900">
              Stop-by-stop itinerary
            </h2>
            <Itinerary
              plan={plan}
              start={request.start}
              destination={request.destination}
            />
          </section>
        </div>
      )}

      <footer className="mt-6 text-xs text-slate-400">{result.disclaimer}</footer>
    </main>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl bg-slate-50 px-3 py-2">
      <p className="text-xs text-slate-500">{label}</p>
      <p className="font-semibold text-slate-900">{value}</p>
    </div>
  );
}
