'use client';

import type { VehicleView } from '@/lib/types';

interface Props {
  vehicles: VehicleView[];
  value: string;
  onChange: (slug: string) => void;
}

export default function VehicleSelect({ vehicles, value, onChange }: Props) {
  const makes = [...new Set(vehicles.map((v) => v.make))];
  const selected = vehicles.find((v) => v.slug === value);

  return (
    <div>
      <label className="mb-1 block text-sm font-medium text-slate-700">
        Your EV
      </label>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="w-full appearance-none rounded-xl border border-slate-300 bg-white px-4 py-3 text-base outline-none focus:ring-2 focus:ring-emerald-500"
      >
        <option value="">Select your vehicle…</option>
        {makes.map((make) => (
          <optgroup key={make} label={make}>
            {vehicles
              .filter((v) => v.make === make)
              .map((v) => (
                <option key={v.slug} value={v.slug}>
                  {v.displayName}
                </option>
              ))}
          </optgroup>
        ))}
      </select>
      {selected && (
        <p className="mt-1.5 text-xs text-slate-500">
          {selected.batteryCapacityKwh} kWh usable · ~{selected.indicativeRangeKm} km
          real-world range to 15% ·{' '}
          {selected.maxDcChargingKw > 0
            ? `DC up to ${selected.maxDcChargingKw} kW`
            : 'AC charging only — not ideal for intercity trips'}
        </p>
      )}
    </div>
  );
}
