'use client';

import { useEffect } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import {
  MapContainer,
  Marker,
  Polyline,
  Popup,
  TileLayer,
  useMap,
} from 'react-leaflet';
import type { Place, TripPlan } from '@/lib/types';

interface Props {
  geometry: [number, number][];
  plan: TripPlan;
  start: Place;
  destination: Place;
}

const endpointIcon = (label: string) =>
  L.divIcon({
    className: '',
    html: `<div style="background:#0f172a;color:#fff;border-radius:9999px;width:28px;height:28px;display:flex;align-items:center;justify-content:center;font-size:13px;font-weight:600;border:2px solid #fff;box-shadow:0 1px 4px rgba(0,0,0,.4)">${label}</div>`,
    iconSize: [28, 28],
    iconAnchor: [14, 14],
  });

const stopIcon = (index: number) =>
  L.divIcon({
    className: '',
    html: `<div style="background:#059669;color:#fff;border-radius:9999px;width:26px;height:26px;display:flex;align-items:center;justify-content:center;font-size:12px;font-weight:700;border:2px solid #fff;box-shadow:0 1px 4px rgba(0,0,0,.4)">${index}</div>`,
    iconSize: [26, 26],
    iconAnchor: [13, 13],
  });

function FitBounds({ geometry }: { geometry: [number, number][] }) {
  const map = useMap();
  useEffect(() => {
    if (geometry.length > 1) {
      map.fitBounds(L.latLngBounds(geometry), { padding: [24, 24] });
    }
  }, [map, geometry]);
  return null;
}

export default function TripMap({ geometry, plan, start, destination }: Props) {
  return (
    <MapContainer
      center={geometry[0] ?? [20.5, 78.9]}
      zoom={6}
      scrollWheelZoom={false}
      className="z-0"
    >
      <TileLayer
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
        url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
      />
      <FitBounds geometry={geometry} />
      <Polyline positions={geometry} pathOptions={{ color: '#059669', weight: 4 }} />
      <Marker position={[start.lat, start.lng]} icon={endpointIcon('A')}>
        <Popup>{start.name}</Popup>
      </Marker>
      <Marker position={[destination.lat, destination.lng]} icon={endpointIcon('B')}>
        <Popup>{destination.name}</Popup>
      </Marker>
      {plan.stops.map((stop, i) => (
        <Marker
          key={stop.stationId}
          position={[stop.location.lat, stop.location.lng]}
          icon={stopIcon(i + 1)}
        >
          <Popup>
            <strong>{stop.name}</strong>
            <br />
            {stop.powerKw} kW · charge {stop.chargeTimeMin} min
            <br />
            {Math.round(stop.arrivalBatteryPercent)}% →{' '}
            {Math.round(stop.departBatteryPercent)}%
          </Popup>
        </Marker>
      ))}
    </MapContainer>
  );
}
