'use client';

import { useEffect, useRef, useState } from 'react';
import { searchPlaces } from '@/lib/api';
import type { GeocodeResult, Place } from '@/lib/types';

interface Props {
  label: string;
  placeholder: string;
  value: Place | null;
  onChange: (place: Place | null) => void;
}

export default function LocationAutocomplete({
  label,
  placeholder,
  value,
  onChange,
}: Props) {
  const [query, setQuery] = useState(value?.name ?? '');
  const [results, setResults] = useState<GeocodeResult[]>([]);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const debounceRef = useRef<ReturnType<typeof setTimeout>>(undefined);

  useEffect(() => {
    const onClickOutside = (e: MouseEvent) => {
      if (!containerRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onClickOutside);
    return () => document.removeEventListener('mousedown', onClickOutside);
  }, []);

  const handleInput = (text: string) => {
    setQuery(text);
    onChange(null); // typing invalidates the previous selection
    clearTimeout(debounceRef.current);
    if (text.trim().length < 3) {
      setResults([]);
      setOpen(false);
      return;
    }
    // Debounce well above keystroke speed — Nominatim allows ~1 req/sec.
    debounceRef.current = setTimeout(async () => {
      setLoading(true);
      try {
        const found = await searchPlaces(text);
        setResults(found);
        setOpen(true);
      } catch {
        setResults([]);
      } finally {
        setLoading(false);
      }
    }, 450);
  };

  const select = (r: GeocodeResult) => {
    const shortName = r.name.split(',').slice(0, 3).join(',');
    onChange({ name: shortName, lat: r.lat, lng: r.lng });
    setQuery(shortName);
    setOpen(false);
  };

  return (
    <div ref={containerRef} className="relative">
      <label className="mb-1 block text-sm font-medium text-slate-700">
        {label}
      </label>
      <input
        type="text"
        value={query}
        onChange={(e) => handleInput(e.target.value)}
        onFocus={() => results.length > 0 && setOpen(true)}
        placeholder={placeholder}
        className={`w-full rounded-xl border bg-white px-4 py-3 text-base outline-none transition focus:ring-2 focus:ring-emerald-500 ${
          value ? 'border-emerald-400' : 'border-slate-300'
        }`}
      />
      {loading && (
        <span className="absolute top-10 right-4 text-xs text-slate-400">
          searching…
        </span>
      )}
      {open && results.length > 0 && (
        <ul className="absolute z-30 mt-1 max-h-64 w-full overflow-auto rounded-xl border border-slate-200 bg-white shadow-lg">
          {results.map((r, i) => (
            <li key={`${r.lat},${r.lng},${i}`}>
              <button
                type="button"
                onClick={() => select(r)}
                className="w-full px-4 py-2.5 text-left text-sm hover:bg-emerald-50"
              >
                {r.name}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
