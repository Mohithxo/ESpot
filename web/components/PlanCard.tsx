'use client';

import { fmtDuration, fmtInr } from '@/lib/format';
import type { TripPlan } from '@/lib/types';

const OBJECTIVE_EMOJI: Record<string, string> = {
  fastest: '⚡',
  cheapest: '💸',
  fewest_stops: '🎯',
  highest_rated: '⭐',
  balanced: '👨‍👩‍👧‍👦',
};

interface Props {
  plan: TripPlan;
  selected: boolean;
  onSelect: () => void;
}

export default function PlanCard({ plan, selected, onSelect }: Props) {
  return (
    <button
      type="button"
      onClick={onSelect}
      className={`w-full min-w-56 shrink-0 snap-start rounded-2xl border p-4 text-left transition sm:min-w-0 ${
        selected
          ? 'border-emerald-500 bg-emerald-50 ring-2 ring-emerald-500'
          : 'border-slate-200 bg-white hover:border-emerald-300'
      } ${plan.feasible ? '' : 'opacity-60'}`}
    >
      <div className="mb-2 flex items-center gap-2">
        <span aria-hidden>{OBJECTIVE_EMOJI[plan.objective] ?? '🔌'}</span>
        <span className="font-semibold text-slate-900">{plan.label}</span>
      </div>
      {plan.feasible ? (
        <dl className="grid grid-cols-3 gap-2 text-sm">
          <div>
            <dt className="text-xs text-slate-500">Total</dt>
            <dd className="font-semibold">{fmtDuration(plan.totalDurationMin)}</dd>
          </div>
          <div>
            <dt className="text-xs text-slate-500">Stops</dt>
            <dd className="font-semibold">{plan.stops.length}</dd>
          </div>
          <div>
            <dt className="text-xs text-slate-500">Charging</dt>
            <dd className="font-semibold">{fmtInr(plan.totalCostInr)}</dd>
          </div>
        </dl>
      ) : (
        <p className="text-sm text-red-600">Not feasible for this vehicle</p>
      )}
    </button>
  );
}
