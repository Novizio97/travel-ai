import type { PlaceItem } from '../types/place';
import { resolveGoogleMapsUrl } from './places';

export const ALL_CITIES_KEY = '__semua__';
export const UNKNOWN_CITY_KEY = '__tanpa_kota__';

export interface CitySummary {
  key: string;
  label: string;
  negaraWilayah: string;
  count: number;
  makanCount: number;
  menarikCount: number;
  tanpaKategoriCount: number;
  withMapsCount: number;
}

export interface MapPinPlacement {
  place: PlaceItem;
  index: number;
  x: number; // Persentase 0..100 pada kanvas peta placeholder
  y: number; // Persentase 0..100 pada kanvas peta placeholder
  zoneLabel: string;
  hasMapsLink: boolean;
}

export interface MapZoneLabel {
  id: string;
  label: string;
  x: number;
  y: number;
  count: number;
}

function hashString(input: string): number {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

export function getPlaceCityKey(place: PlaceItem): string {
  const trimmed = place.city.trim();
  return trimmed.length > 0 ? trimmed : UNKNOWN_CITY_KEY;
}

/**
 * Merangkum jumlah titik tempat per kota dari daftar yang sudah difilter.
 */
export function getCitySummaries(places: PlaceItem[]): CitySummary[] {
  const map = new Map<string, CitySummary>();

  for (const place of places) {
    const key = getPlaceCityKey(place);
    const existing = map.get(key);
    const hasMaps = Boolean(resolveGoogleMapsUrl(place.lokasi));

    if (existing) {
      existing.count += 1;
      if (place.kategori === 'Tempat Makan') existing.makanCount += 1;
      else if (place.kategori === 'Tempat Menarik') existing.menarikCount += 1;
      else existing.tanpaKategoriCount += 1;
      if (hasMaps) existing.withMapsCount += 1;
    } else {
      map.set(key, {
        key,
        label: key === UNKNOWN_CITY_KEY ? 'Kota belum diisi' : key,
        negaraWilayah: place.negaraWilayah.trim(),
        count: 1,
        makanCount: place.kategori === 'Tempat Makan' ? 1 : 0,
        menarikCount: place.kategori === 'Tempat Menarik' ? 1 : 0,
        tanpaKategoriCount: place.kategori === '' ? 1 : 0,
        withMapsCount: hasMaps ? 1 : 0,
      });
    }
  }

  return Array.from(map.values()).sort((a, b) => {
    if (a.key === UNKNOWN_CITY_KEY) return 1;
    if (b.key === UNKNOWN_CITY_KEY) return -1;
    if (b.count !== a.count) return b.count - a.count;
    return a.label.localeCompare(b.label, 'id-ID');
  });
}

/**
 * Menentukan kota aktif pada peta ringkas, tetap selaras dengan filter City global.
 */
export function resolveActiveMapCity(
  summaries: CitySummary[],
  selectedCityKey: string,
  globalFilterCity: string,
): string {
  if (globalFilterCity !== 'semua') {
    const matchedGlobal = summaries.find((s) => s.key === globalFilterCity);
    if (matchedGlobal) {
      return matchedGlobal.key;
    }
  }

  if (selectedCityKey === ALL_CITIES_KEY) {
    return ALL_CITIES_KEY;
  }

  if (summaries.some((s) => s.key === selectedCityKey)) {
    return selectedCityKey;
  }

  return ALL_CITIES_KEY;
}

export function filterPlacesForMapCity(
  places: PlaceItem[],
  activeCityKey: string,
): PlaceItem[] {
  if (activeCityKey === ALL_CITIES_KEY) {
    return places;
  }
  return places.filter((place) => getPlaceCityKey(place) === activeCityKey);
}

/**
 * Menghasilkan koordinat ilustratif (persentase x, y) yang deterministik
 * dan tidak saling bertumpuk untuk kanvas peta placeholder.
 * Tidak menggunakan koordinat GPS asli.
 */
export function computeMapPins(
  places: PlaceItem[],
  activeCityKey: string,
): { pins: MapPinPlacement[]; zones: MapZoneLabel[] } {
  if (places.length === 0) {
    return { pins: [], zones: [] };
  }

  const isSingleCity = activeCityKey !== ALL_CITIES_KEY;

  // Kelompokkan berdasarkan daerah (mode 1 kota) atau kota (mode semua kota)
  const groupKeys: string[] = [];
  const groupBuckets = new Map<string, PlaceItem[]>();

  for (const place of places) {
    const rawGroup = isSingleCity
      ? place.daerah.trim() || 'Area Umum'
      : place.city.trim() || place.negaraWilayah.trim() || 'Area Umum';

    if (!groupBuckets.has(rawGroup)) {
      groupBuckets.set(rawGroup, []);
      groupKeys.push(rawGroup);
    }
    groupBuckets.get(rawGroup)!.push(place);
  }

  // Titik jangkar sektor yang rapi dan tersebar merata di area peta (hindari tepi)
  const sectorAnchors: Array<{ x: number; y: number }> = [
    { x: 26, y: 34 },
    { x: 70, y: 30 },
    { x: 48, y: 52 },
    { x: 24, y: 66 },
    { x: 74, y: 64 },
    { x: 50, y: 24 },
    { x: 35, y: 46 },
    { x: 62, y: 46 },
  ];

  const groupAnchorMap = new Map<string, { x: number; y: number }>();
  const singleGroupCenter = { x: 50, y: 46 };

  groupKeys.forEach((groupName, idx) => {
    if (groupKeys.length === 1) {
      groupAnchorMap.set(groupName, singleGroupCenter);
      return;
    }
    if (idx < sectorAnchors.length) {
      const base = sectorAnchors[idx];
      const h = hashString(groupName);
      const jitterX = ((h % 7) - 3) * 1.1;
      const jitterY = (((h >> 4) % 7) - 3) * 1.1;
      groupAnchorMap.set(groupName, {
        x: clamp(base.x + jitterX, 18, 82),
        y: clamp(base.y + jitterY, 22, 74),
      });
    } else {
      const angle = idx * 2.39996; // Golden angle
      const radius = 18 + (idx % 3) * 7;
      groupAnchorMap.set(groupName, {
        x: clamp(50 + Math.cos(angle) * radius * 1.25, 16, 84),
        y: clamp(48 + Math.sin(angle) * radius * 0.85, 20, 76),
      });
    }
  });

  const placedCoords: Array<{ x: number; y: number }> = [];
  const pins: MapPinPlacement[] = [];
  const MIN_DIST = 10.5;

  places.forEach((place, idx) => {
    const groupName = isSingleCity
      ? place.daerah.trim() || 'Area Umum'
      : place.city.trim() || place.negaraWilayah.trim() || 'Area Umum';

    const anchor = groupAnchorMap.get(groupName) ?? singleGroupCenter;
    const h = hashString(`${place.id}:${place.nama}:${groupName}`);

    // Offset awal deterministik di sekitar jangkar sektor
    const initialAngle = ((h % 360) * Math.PI) / 180;
    const bucketSize = groupBuckets.get(groupName)?.length ?? 1;
    const baseRadius = bucketSize === 1 ? 0 : 6 + ((h >> 8) % 5);

    let candidateX = clamp(anchor.x + Math.cos(initialAngle) * baseRadius, 12, 88);
    let candidateY = clamp(anchor.y + Math.sin(initialAngle) * baseRadius * 0.78, 16, 78);

    // Anti-overlap spiral deterministik agar pin tidak bertumpuk
    let step = 0;
    while (
      step < 48 &&
      placedCoords.some((pt) => {
        const dx = pt.x - candidateX;
        const dy = (pt.y - candidateY) * 1.25; // Kompensasi rasio aspek kanvas 16:10
        return Math.hypot(dx, dy) < MIN_DIST;
      })
    ) {
      step += 1;
      const spiralAngle = initialAngle + step * 0.78;
      const spiralRadius = 7 + step * 1.55;
      candidateX = clamp(anchor.x + Math.cos(spiralAngle) * spiralRadius, 12, 88);
      candidateY = clamp(anchor.y + Math.sin(spiralAngle) * spiralRadius * 0.78, 16, 78);
    }

    const finalX = Number(candidateX.toFixed(1));
    const finalY = Number(candidateY.toFixed(1));
    placedCoords.push({ x: finalX, y: finalY });

    pins.push({
      place,
      index: idx + 1,
      x: finalX,
      y: finalY,
      zoneLabel: isSingleCity
        ? place.daerah.trim() || place.city.trim() || 'Area Umum'
        : place.city.trim() || place.negaraWilayah.trim() || 'Area Umum',
      hasMapsLink: Boolean(resolveGoogleMapsUrl(place.lokasi)),
    });
  });

  // Label sektor halus di peta (maksimal 6 agar visual tetap tenang dan bersih)
  const zones: MapZoneLabel[] = groupKeys.slice(0, 6).map((groupName) => {
    const groupPins = pins.filter((pin) => {
      const key = isSingleCity
        ? pin.place.daerah.trim() || 'Area Umum'
        : pin.place.city.trim() || pin.place.negaraWilayah.trim() || 'Area Umum';
      return key === groupName;
    });

    const avgX =
      groupPins.reduce((sum, pin) => sum + pin.x, 0) / Math.max(groupPins.length, 1);
    const minY = Math.min(...groupPins.map((pin) => pin.y));

    return {
      id: `zone-${hashString(groupName)}`,
      label: groupName,
      x: clamp(Number(avgX.toFixed(1)), 15, 85),
      y: clamp(Number((minY - 9).toFixed(1)), 8, 86),
      count: groupPins.length,
    };
  });

  return { pins, zones };
}
