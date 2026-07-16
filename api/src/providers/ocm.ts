import { config } from '../config.js';
import type { Cache } from '../cache/cache.js';
import type { ChargingStation, ConnectorType, LatLng, StationConnector } from '../core/types.js';
import { isMongoConnected } from '../db.js';
import { Station } from '../models/station.js';
import type { ChargingStationProvider } from './types.js';

const OCM_TTL_SECONDS = 6 * 3600;

/**
 * Open Charge Map connection-type ids for connector families common in
 * India, with a title-regex fallback because community data is messy.
 * Reference: https://api.openchargemap.io/v3/referencedata
 */
const CONNECTOR_ID_MAP: Record<ConnectorType, number[]> = {
  CCS2: [33],
  TYPE2_AC: [25, 1036],
  CHADEMO: [2],
  GBT_DC: [1038],
};
const CONNECTOR_TITLE_PATTERNS: Record<ConnectorType, RegExp> = {
  CCS2: /ccs.*type\s*2|type\s*2.*ccs|combo.*type\s*2/i,
  TYPE2_AC: /type\s*2(?!.*(ccs|combo))/i,
  CHADEMO: /chademo/i,
  GBT_DC: /gb[\/\-\s]?t/i,
};

/** Estimated public tariffs (INR/kWh) by operator. Estimates, not live prices. */
const OPERATOR_RATES: [RegExp, number][] = [
  [/tata\s*power/i, 20],
  [/statiq/i, 18.5],
  [/charge\s*zone/i, 19.5],
  [/jio.?bp|jiobp/i, 19.5],
  [/zeon/i, 22],
  [/ather/i, 18],
  [/relux/i, 21],
  [/kazam/i, 19],
  [/glida|fortum/i, 21],
];

const AMENITY_KEYWORDS =
  /hotel|mall|restaurant|café|cafe|food|dhaba|plaza|resort|coffee|lounge|complex/i;
const HIGHWAY_OPERATORS = /tata\s*power|statiq|jio|charge\s*zone|zeon|glida/i;

interface OcmPoi {
  ID: number;
  AddressInfo?: {
    Title?: string;
    AddressLine1?: string;
    Town?: string;
    StateOrProvince?: string;
    Latitude?: number;
    Longitude?: number;
  };
  OperatorInfo?: { Title?: string } | null;
  StatusType?: { IsOperational?: boolean } | null;
  DateLastVerified?: string;
  NumberOfPoints?: number;
  Connections?: {
    ConnectionTypeID?: number;
    ConnectionType?: { Title?: string } | null;
    PowerKW?: number | null;
    Quantity?: number | null;
    CurrentTypeID?: number | null; // 30 = DC, 10/20 = AC
  }[];
}

export function classifyConnector(
  typeId: number | undefined,
  title: string,
): ConnectorType | 'OTHER' {
  for (const [family, ids] of Object.entries(CONNECTOR_ID_MAP)) {
    if (typeId !== undefined && ids.includes(typeId)) return family as ConnectorType;
  }
  for (const [family, pattern] of Object.entries(CONNECTOR_TITLE_PATTERNS)) {
    if (pattern.test(title)) return family as ConnectorType;
  }
  return 'OTHER';
}

export function operatorRateInrPerKwh(operator: string | undefined): number {
  if (operator) {
    for (const [pattern, rate] of OPERATOR_RATES) {
      if (pattern.test(operator)) return rate;
    }
  }
  return config.defaultRateInrPerKwh;
}

/**
 * 0–5 reliability heuristic from community-maintained signals. This is
 * explicitly best-effort — OCM has no live availability.
 */
export function communityScoreOf(poi: OcmPoi): number {
  let score = 2.5;
  if (poi.StatusType?.IsOperational === true) score += 1;
  if (poi.StatusType?.IsOperational === false) score -= 1.5;
  if (poi.DateLastVerified) {
    const ageDays = (Date.now() - Date.parse(poi.DateLastVerified)) / 86_400_000;
    if (ageDays <= 180) score += 0.8;
    else if (ageDays <= 365) score += 0.4;
  }
  const points = poi.NumberOfPoints ?? 0;
  if (points >= 4) score += 0.4;
  else if (points >= 2) score += 0.2;
  return Math.min(Math.max(score, 0), 5);
}

export function mapPoi(poi: OcmPoi): ChargingStation | null {
  const addr = poi.AddressInfo;
  if (!addr || addr.Latitude === undefined || addr.Longitude === undefined) return null;

  const connectors: StationConnector[] = (poi.Connections ?? []).map((c) => {
    const title = c.ConnectionType?.Title ?? '';
    const family = classifyConnector(c.ConnectionTypeID, title);
    const powerKw = c.PowerKW ?? 0;
    return {
      type: family,
      title,
      powerKw,
      quantity: c.Quantity ?? 1,
      isDc: c.CurrentTypeID === 30 || powerKw > 22,
    };
  });

  const operator = poi.OperatorInfo?.Title ?? undefined;
  const addressText = [addr.AddressLine1, addr.Town, addr.StateOrProvince]
    .filter(Boolean)
    .join(', ');

  let amenityScore = 0;
  if (AMENITY_KEYWORDS.test(`${addr.Title ?? ''} ${addressText}`)) amenityScore += 0.6;
  if (operator && HIGHWAY_OPERATORS.test(operator)) amenityScore += 0.3;
  if ((poi.NumberOfPoints ?? 0) >= 4) amenityScore += 0.1;

  return {
    id: `ocm:${poi.ID}`,
    name: addr.Title ?? `Charging station ${poi.ID}`,
    address: addressText,
    operator,
    location: { lat: addr.Latitude, lng: addr.Longitude },
    connectors,
    maxPowerKw: Math.max(0, ...connectors.map((c) => c.powerKw)),
    communityScore: Math.round(communityScoreOf(poi) * 10) / 10,
    amenityScore: Math.min(Math.round(amenityScore * 10) / 10, 1),
    isOperational: poi.StatusType?.IsOperational ?? undefined,
    lastVerified: poi.DateLastVerified,
    costPerKwhInr: operatorRateInrPerKwh(operator),
    source: 'ocm',
  };
}

export class OcmChargingStationProvider implements ChargingStationProvider {
  constructor(private cache: Cache) {}

  async findNear(point: LatLng, radiusKm: number): Promise<ChargingStation[]> {
    // Round the key so nearby route corridors share cache entries.
    const key = `ocm:v1:${point.lat.toFixed(2)},${point.lng.toFixed(2)}:${Math.round(radiusKm)}`;
    const cached = await this.cache.get<ChargingStation[]>(key);
    if (cached) return cached;

    let stations: ChargingStation[];
    try {
      stations = await this.fetchFromOcm(point, radiusKm);
      await this.cache.set(key, stations, OCM_TTL_SECONDS);
      this.persistToMongo(stations); // fire-and-forget write-through
    } catch (err) {
      console.warn(`[ocm] fetch failed (${(err as Error).message}) — trying Mongo fallback`);
      stations = await this.mongoFallback(point, radiusKm);
      if (stations.length === 0) throw err; // let the pipeline count the failure
    }
    return stations;
  }

  private async fetchFromOcm(point: LatLng, radiusKm: number): Promise<ChargingStation[]> {
    const params = new URLSearchParams({
      output: 'json',
      latitude: String(point.lat),
      longitude: String(point.lng),
      distance: String(radiusKm),
      distanceunit: 'km',
      maxresults: '200',
      compact: 'false',
      verbose: 'false',
    });
    if (config.ocmApiKey) params.set('key', config.ocmApiKey);
    const res = await fetch(`${config.ocmBaseUrl}/poi?${params}`, {
      headers: { 'User-Agent': config.nominatimUserAgent },
    });
    if (!res.ok) {
      const hint =
        res.status === 403 && !config.ocmApiKey
          ? ' — Open Charge Map requires a free API key; set OCM_API_KEY (register at https://openchargemap.org/site/develop/api)'
          : '';
      throw new Error(`OCM HTTP ${res.status}${hint}`);
    }
    const pois = (await res.json()) as OcmPoi[];
    return pois.map(mapPoi).filter((s): s is ChargingStation => s !== null);
  }

  private persistToMongo(stations: ChargingStation[]): void {
    if (!isMongoConnected() || stations.length === 0) return;
    const ops = stations.map((s) => ({
      updateOne: {
        filter: { stationId: s.id },
        update: {
          $set: {
            stationId: s.id,
            name: s.name,
            address: s.address,
            operator: s.operator,
            location: { type: 'Point', coordinates: [s.location.lng, s.location.lat] },
            connectors: s.connectors,
            maxPowerKw: s.maxPowerKw,
            communityScore: s.communityScore,
            amenityScore: s.amenityScore,
            isOperational: s.isOperational,
            lastVerified: s.lastVerified,
            costPerKwhInr: s.costPerKwhInr,
            source: s.source,
          },
        },
        upsert: true,
      },
    }));
    // Cast: mongoose's bulkWrite typing wants DocumentArray for subdocs,
    // but plain arrays are what the driver actually accepts here.
    Station.bulkWrite(ops as unknown as Parameters<typeof Station.bulkWrite>[0], {
      ordered: false,
    }).catch((err) =>
      console.warn('[ocm] mongo write-through failed:', err.message),
    );
  }

  private async mongoFallback(point: LatLng, radiusKm: number): Promise<ChargingStation[]> {
    if (!isMongoConnected()) return [];
    const docs = await Station.find({
      location: {
        $geoWithin: {
          $centerSphere: [[point.lng, point.lat], radiusKm / 6371],
        },
      },
    }).lean();
    return docs
      .filter((d) => d.location?.coordinates?.length === 2)
      .map((d) => ({
      id: d.stationId,
      name: d.name,
      address: d.address ?? '',
      operator: d.operator ?? undefined,
      location: { lat: d.location!.coordinates[1], lng: d.location!.coordinates[0] },
      connectors: (d.connectors ?? []) as ChargingStation['connectors'],
      maxPowerKw: d.maxPowerKw ?? 0,
      communityScore: d.communityScore ?? 2.5,
      amenityScore: d.amenityScore ?? 0,
      isOperational: d.isOperational ?? undefined,
      lastVerified: d.lastVerified ?? undefined,
      costPerKwhInr: d.costPerKwhInr,
      source: 'ocm' as const,
    }));
  }
}
