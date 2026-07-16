'use client';

import { fmtDuration, fmtInr, fmtKm } from '@/lib/format';
import type { Place, TripPlan } from '@/lib/types';

interface Props {
  plan: TripPlan;
  start: Place;
  destination: Place;
}

function BatteryBadge({ percent }: { percent: number }) {
  const tone =
    percent <= 20
      ? 'bg-red-100 text-red-700'
      : percent <= 40
        ? 'bg-amber-100 text-amber-700'
        : 'bg-emerald-100 text-emerald-700';
  return (
    <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${tone}`}>
      {Math.round(percent)}%
    </span>
  );
}

function Stars({ score }: { score: number }) {
  return (
    <span
      className="text-xs text-amber-500"
      title={`Community score ${score}/5 (best-effort, from Open Charge Map)`}
    >
      {'★'.repeat(Math.round(score))}
      <span className="text-slate-300">{'★'.repeat(5 - Math.round(score))}</span>
    </span>
  );
}

export default function Itinerary({ plan, start, destination }: Props) {
  return (
    <ol className="relative space-y-0">
      <li className="flex gap-3 pb-5">
        <div className="flex flex-col items-center">
          <span className="flex h-8 w-8 items-center justify-center rounded-full bg-slate-900 text-sm text-white">
            A
          </span>
          <span className="w-px flex-1 bg-slate-200" />
        </div>
        <div className="pt-1">
          <p className="font-medium text-slate-900">{start.name}</p>
          <p className="text-xs text-slate-500">
            Depart with {plan.stops.length > 0 ? '' : 'a full plan and '}your
            current charge
          </p>
        </div>
      </li>

      {plan.stops.map((stop, i) => (
        <li key={stop.stationId} className="flex gap-3 pb-5">
          <div className="flex flex-col items-center">
            <span className="flex h-8 w-8 items-center justify-center rounded-full bg-emerald-600 text-sm font-semibold text-white">
              {i + 1}
            </span>
            <span className="w-px flex-1 bg-slate-200" />
          </div>
          <div className="min-w-0 flex-1 pt-1">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <p className="font-medium break-words text-slate-900">{stop.name}</p>
              <Stars score={stop.communityScore} />
            </div>
            {stop.address && (
              <p className="mt-0.5 text-xs break-words text-slate-500">{stop.address}</p>
            )}
            <p className="mt-1 text-xs text-slate-500">
              {fmtKm(stop.distAlongKm)} in
              {stop.operator ? ` · ${stop.operator}` : ''} · {stop.powerKw} kW
              {stop.detourKm > 1.5 ? ` · ${stop.detourKm.toFixed(1)} km off route` : ''}
            </p>
            <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
              <BatteryBadge percent={stop.arrivalBatteryPercent} />
              <span className="text-slate-400">→</span>
              <BatteryBadge percent={stop.departBatteryPercent} />
              <span className="text-slate-600">
                · {fmtDuration(stop.chargeTimeMin)} · {stop.energyAddedKwh} kWh ·{' '}
                {fmtInr(stop.costInr)}
              </span>
            </div>
          </div>
        </li>
      ))}

      <li className="flex gap-3">
        <span className="flex h-8 w-8 items-center justify-center rounded-full bg-slate-900 text-sm text-white">
          B
        </span>
        <div className="pt-1">
          <p className="font-medium text-slate-900">{destination.name}</p>
          {plan.feasible && (
            <p className="text-xs text-slate-500">
              Arrive with ~{Math.round(plan.arrivalBatteryPercent)}% battery
            </p>
          )}
        </div>
      </li>
    </ol>
  );
}
