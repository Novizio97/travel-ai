import { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  Compass,
  ExternalLink,
  Landmark,
  MapPin,
  Plus,
  RotateCcw,
  Route,
  Star,
  Utensils,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type { PlaceCategory, PlaceItem } from '../types/place';
import {
  ALL_CITIES_KEY,
  computeMapPins,
  filterPlacesForMapCity,
  getCitySummaries,
  resolveActiveMapCity,
} from '../utils/cityMap';
import { getMissingFields } from '../utils/places';

interface CityMapViewProps {
  places: PlaceItem[];
  totalCount: number;
  globalFilterCity: string;
  selectedPlaceId: string | null;
  tripPlaceIds: Set<string>;
  onSelectPlaceDetail: (place: PlaceItem) => void;
  onOpenMaps: (place: PlaceItem) => void;
  onAddToTrip: (place: PlaceItem) => void;
  onSyncGlobalCityFilter: (city: string) => void;
  onResetFilters: () => void;
  onOpenAddForm: () => void;
  onRestoreSeedData: () => void;
}

function getCategoryPinStyle(kategori: PlaceCategory): {
  bg: string;
  ring: string;
  text: string;
  label: string;
} {
  if (kategori === 'Tempat Makan') {
    return {
      bg: 'bg-[#EA580C]',
      ring: 'ring-[#FDBA74]/45',
      text: 'text-[#FDBA74]',
      label: 'Tempat Makan',
    };
  }
  if (kategori === 'Tempat Menarik') {
    return {
      bg: 'bg-[#0284C7]',
      ring: 'ring-[#7DD3FC]/45',
      text: 'text-[#7DD3FC]',
      label: 'Tempat Menarik',
    };
  }
  return {
    bg: 'bg-[#14B8A6]',
    ring: 'ring-[#5EEAD4]/45',
    text: 'text-[#5EEAD4]',
    label: 'Belum berkategori',
  };
}

function CategoryPinIcon({
  kategori,
  className,
}: {
  kategori: PlaceCategory;
  className?: string;
}) {
  if (kategori === 'Tempat Makan') {
    return <Utensils className={className} aria-hidden="true" />;
  }
  if (kategori === 'Tempat Menarik') {
    return <Landmark className={className} aria-hidden="true" />;
  }
  return <MapPin className={className} aria-hidden="true" />;
}

export function CityMapView({
  places,
  totalCount,
  globalFilterCity,
  selectedPlaceId,
  tripPlaceIds,
  onSelectPlaceDetail,
  onOpenMaps,
  onAddToTrip,
  onSyncGlobalCityFilter,
  onResetFilters,
  onOpenAddForm,
  onRestoreSeedData,
}: CityMapViewProps) {
  const [selectedCityKey, setSelectedCityKey] = useState<string>(ALL_CITIES_KEY);
  const [focusedPinId, setFocusedPinId] = useState<string | null>(null);
  const [isZoomed, setIsZoomed] = useState(false);

  const citySummaries = useMemo(() => getCitySummaries(places), [places]);

  const activeCityKey = useMemo(
    () => resolveActiveMapCity(citySummaries, selectedCityKey, globalFilterCity),
    [citySummaries, selectedCityKey, globalFilterCity],
  );

  const activeCitySummary = useMemo(
    () => citySummaries.find((c) => c.key === activeCityKey) ?? null,
    [citySummaries, activeCityKey],
  );

  const visiblePlaces = useMemo(
    () => filterPlacesForMapCity(places, activeCityKey),
    [places, activeCityKey],
  );

  const { pins, zones } = useMemo(
    () => computeMapPins(visiblePlaces, activeCityKey),
    [visiblePlaces, activeCityKey],
  );

  // Sinkronkan fokus pin bila daftar berubah atau detail dibuka dari luar
  useEffect(() => {
    if (selectedPlaceId && pins.some((pin) => pin.place.id === selectedPlaceId)) {
      setFocusedPinId(selectedPlaceId);
      return;
    }
    if (focusedPinId && !pins.some((pin) => pin.place.id === focusedPinId)) {
      setFocusedPinId(null);
    }
  }, [pins, focusedPinId, selectedPlaceId]);

  const activePin = useMemo(
    () => pins.find((pin) => pin.place.id === focusedPinId) ?? null,
    [pins, focusedPinId],
  );

  const handleSelectCity = (nextCityKey: string) => {
    setSelectedCityKey(nextCityKey);
    setFocusedPinId(null);
    setIsZoomed(false);
    // Jika sebelumnya filter City global aktif lalu user memilih Semua Kota, buka filternya
    if (nextCityKey === ALL_CITIES_KEY && globalFilterCity !== 'semua') {
      onSyncGlobalCityFilter('semua');
    }
  };

  // Empty state: total dataset kosong
  if (totalCount === 0) {
    return (
      <section
        aria-label="Tampilan peta ringkas kosong"
        className="border-y border-white/[0.1] px-6 py-14 text-center"
      >
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl border border-[#245753] bg-[#103633] text-[#5EEAD4]">
          <MapPin className="h-5 w-5" aria-hidden="true" />
        </div>
        <h2 className="mt-4 text-base font-semibold text-white">
          Belum ada titik lokasi untuk ditampilkan di peta
        </h2>
        <p className="mx-auto mt-1.5 max-w-md text-sm text-[#A8CCC6]">
          Tambahkan rekomendasi tempat baru atau muat ulang data contoh untuk melihat sebaran titik
          lokasi pada peta ringkas.
        </p>
        <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            onClick={onOpenAddForm}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-gradient-to-r from-[#2DD4BF] to-[#14B8A6] px-4 py-2 text-sm font-semibold text-[#042320] hover:from-[#5EEAD4] hover:to-[#2DD4BF] whitespace-nowrap"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>Tambah Tempat</span>
          </button>
          <button
            type="button"
            onClick={onRestoreSeedData}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[#245753] bg-[#0E2F2D] px-4 py-2 text-sm font-medium text-[#DCEFED] hover:bg-[#143D39] whitespace-nowrap"
          >
            <RotateCcw className="h-4 w-4" aria-hidden="true" />
            <span>Muat Data Contoh</span>
          </button>
        </div>
      </section>
    );
  }

  // Empty state: filter tidak menghasilkan data
  if (places.length === 0) {
    return (
      <section
        aria-label="Tidak ada titik yang cocok dengan filter"
        className="rounded-2xl border border-[#1E4B47] bg-[#0B2624]/92 px-6 py-14 text-center shadow-[0_12px_36px_rgba(0,0,0,0.28)]"
      >
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl border border-[#245753] bg-[#103633] text-[#5EEAD4]">
          <Compass className="h-5 w-5" aria-hidden="true" />
        </div>
        <h2 className="mt-4 text-base font-semibold text-white">
          Tidak ada titik lokasi yang cocok dengan filter
        </h2>
        <p className="mx-auto mt-1.5 max-w-md text-sm text-[#A8CCC6]">
          Ubah kata pencarian atau atur ulang filter negara, kota, kategori, dan status untuk
          melihat kembali sebaran titik di peta ringkas.
        </p>
        <div className="mt-6">
          <button
            type="button"
            onClick={onResetFilters}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-gradient-to-r from-[#2DD4BF] to-[#14B8A6] px-4 py-2 text-sm font-semibold text-[#042320] hover:from-[#5EEAD4] hover:to-[#2DD4BF] whitespace-nowrap"
          >
            <RotateCcw className="h-4 w-4" aria-hidden="true" />
            <span>Reset Filter</span>
          </button>
        </div>
      </section>
    );
  }

  const mapsLinkedCount = pins.filter((pin) => pin.hasMapsLink).length;
  const headerTitle =
    activeCityKey === ALL_CITIES_KEY
      ? 'Sebaran Lokasi — Semua Kota'
      : `Sebaran Lokasi — ${activeCitySummary?.label ?? activeCityKey}`;
  const headerSubtitle =
    activeCityKey === ALL_CITIES_KEY
      ? `${pins.length} titik dari ${citySummaries.length} kota · Peta visual placeholder (posisi titik ilustratif, bukan GPS asli)`
      : `${pins.length} titik di ${activeCitySummary?.label ?? activeCityKey}${
          activeCitySummary?.negaraWilayah ? `, ${activeCitySummary.negaraWilayah}` : ''
        } · Peta visual placeholder (posisi titik ilustratif)`;

  return (
    <section
      aria-label="Tampilan peta ringkas sebaran tempat"
      className="overflow-hidden rounded-3xl border border-white/[0.1] bg-[#071D1C]/70"
    >
      {/* Map Workspace Top Bar: Title + City Selector */}
      <div className="flex flex-col gap-3 border-b border-white/[0.08] bg-white/[0.02] px-5 py-4 sm:px-6">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-base font-semibold text-white">{headerTitle}</h2>
            <p className="mt-0.5 text-xs text-[#A3C8C2]">{headerSubtitle}</p>
          </div>

          <div className="flex items-center gap-2 self-start sm:self-auto">
            <button
              type="button"
              onClick={() => setIsZoomed((prev) => !prev)}
              aria-pressed={isZoomed}
              aria-label={isZoomed ? 'Kembalikan skala peta normal' : 'Perbesar kanvas peta'}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-[#255A55] bg-[#081F1E] px-3 py-1.5 text-xs font-medium text-[#DCEFED] transition-colors hover:border-[#2DD4BF]/50 hover:bg-[#133A36] whitespace-nowrap"
            >
              {isZoomed ? (
                <>
                  <ZoomOut className="h-3.5 w-3.5 text-[#5EEAD4]" aria-hidden="true" />
                  <span className="tabular-nums">125% · Reset</span>
                </>
              ) : (
                <>
                  <ZoomIn className="h-3.5 w-3.5 text-[#5EEAD4]" aria-hidden="true" />
                  <span>Perbesar</span>
                </>
              )}
            </button>
          </div>
        </div>

        {/* City Selector: Dropdown on mobile, single-line buttons on sm+ */}
        <div className="sm:hidden">
          <label htmlFor="map-city-select-mobile" className="sr-only">
            Pilih kota pada peta
          </label>
          <div className="relative">
            <select
              id="map-city-select-mobile"
              value={activeCityKey}
              onChange={(event) => handleSelectCity(event.target.value)}
              className="block min-h-[42px] w-full appearance-none rounded-lg border border-[#245753] bg-[#081F1E] py-2 pl-3.5 pr-9 text-sm text-white focus:border-[#2DD4BF] focus:outline-none"
            >
              <option value={ALL_CITIES_KEY} className="bg-[#0B2725] text-white">
                Semua Kota ({places.length})
              </option>
              {citySummaries.map((city) => (
                <option key={city.key} value={city.key} className="bg-[#0B2725] text-white">
                  {city.label} ({city.count})
                </option>
              ))}
            </select>
            <ChevronDown
              className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#78ABA4]"
              aria-hidden="true"
            />
          </div>
        </div>

        <div
          role="group"
          aria-label="Pilih kota fokus peta"
          className="hidden flex-wrap items-center gap-1.5 sm:flex"
        >
          <button
            type="button"
            onClick={() => handleSelectCity(ALL_CITIES_KEY)}
            aria-pressed={activeCityKey === ALL_CITIES_KEY}
            className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border px-3 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
              activeCityKey === ALL_CITIES_KEY
                ? 'border-[#2DD4BF] bg-[#2DD4BF] font-semibold text-[#042320] shadow-xs'
                : 'border-[#255A55] bg-[#081F1E]/90 text-[#CBE8E3] hover:border-[#2DD4BF]/50 hover:bg-[#133A36] hover:text-white'
            }`}
          >
            <span>Semua Kota</span>
            <span className="tabular-nums opacity-80">({places.length})</span>
          </button>

          {citySummaries.map((city) => {
            const isSelected = activeCityKey === city.key;
            return (
              <button
                key={city.key}
                type="button"
                onClick={() => handleSelectCity(city.key)}
                aria-pressed={isSelected}
                className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border px-3 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                  isSelected
                    ? 'border-[#2DD4BF] bg-[#2DD4BF] font-semibold text-[#042320] shadow-xs'
                    : 'border-[#255A55] bg-[#081F1E]/90 text-[#CBE8E3] hover:border-[#2DD4BF]/50 hover:bg-[#133A36] hover:text-white'
                }`}
              >
                <span>{city.label}</span>
                <span className="tabular-nums opacity-80">({city.count})</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Main 2-Column Map + Synchronized Compact List */}
      <div className="grid grid-cols-1 divide-y divide-[#1C4642] lg:grid-cols-12 lg:divide-x lg:divide-y-0">
        {/* Left 8 Cols: Stylized Placeholder City Map Canvas */}
        <div className="flex flex-col lg:col-span-8">
          <div
            data-testid="city-map-canvas"
            className="relative h-[380px] w-full overflow-hidden bg-[#08201F] sm:h-[440px] lg:h-[500px]"
          >
            {/* Zoomable schematic vector layer + pins */}
            <div
              className={`relative h-full w-full transition-transform duration-200 ease-out ${
                isZoomed ? 'scale-125' : 'scale-100'
              }`}
            >
              {/* Atmospheric Emerald Nocturnal Schematic Map SVG */}
              <svg
                viewBox="0 0 800 500"
                preserveAspectRatio="xMidYMid slice"
                aria-hidden="true"
                className="h-full w-full select-none"
              >
                {/* Deep forest-emerald ground */}
                <rect width="800" height="500" fill="#08201F" />

                {/* Subtle atmospheric district quarters */}
                <path
                  d="M 210 74 L 386 64 L 398 168 L 222 178 Z"
                  fill="#0F302E"
                  opacity="0.95"
                />
                <path
                  d="M 454 274 L 584 268 L 594 374 L 462 384 Z"
                  fill="#11323A"
                  opacity="0.9"
                />
                <path
                  d="M 474 44 L 688 32 L 704 128 L 490 142 Z"
                  fill="#152E35"
                  opacity="0.88"
                />

                {/* Subtle urban block grid */}
                <g stroke="#153C39" strokeWidth="1">
                  <line x1="0" y1="80" x2="800" y2="80" />
                  <line x1="0" y1="160" x2="800" y2="160" />
                  <line x1="0" y1="240" x2="800" y2="240" />
                  <line x1="0" y1="320" x2="800" y2="320" />
                  <line x1="0" y1="400" x2="800" y2="400" />
                  <line x1="100" y1="0" x2="100" y2="500" />
                  <line x1="200" y1="0" x2="200" y2="500" />
                  <line x1="300" y1="0" x2="300" y2="500" />
                  <line x1="400" y1="0" x2="400" y2="500" />
                  <line x1="500" y1="0" x2="500" y2="500" />
                  <line x1="600" y1="0" x2="600" y2="500" />
                  <line x1="700" y1="0" x2="700" y2="500" />
                </g>

                {/* Deep emerald botanical park patches */}
                <path
                  d="M 48 64 L 178 52 L 194 134 L 74 152 Z"
                  fill="#103E35"
                  stroke="#1B594D"
                  strokeWidth="1"
                />
                <path
                  d="M 596 292 L 732 278 L 754 388 L 620 402 Z"
                  fill="#103E35"
                  stroke="#1B594D"
                  strokeWidth="1"
                />
                <path
                  d="M 294 352 L 388 344 L 402 426 L 308 438 Z"
                  fill="#12453B"
                  stroke="#1D6053"
                  strokeWidth="1"
                />

                {/* Ocean-teal twilight river curve */}
                <path
                  d="M -20 356 C 140 318, 250 286, 396 254 C 538 222, 650 162, 824 128"
                  fill="none"
                  stroke="#114A57"
                  strokeWidth="38"
                  strokeLinecap="round"
                />
                <path
                  d="M -20 356 C 140 318, 250 286, 396 254 C 538 222, 650 162, 824 128"
                  fill="none"
                  stroke="#2DD4BF"
                  strokeOpacity="0.45"
                  strokeWidth="1.5"
                  strokeDasharray="6 6"
                />

                {/* Secondary streets */}
                <g stroke="#1D4B47" strokeWidth="4" strokeLinecap="round" opacity="0.9">
                  <path d="M 132 0 L 162 500" />
                  <path d="M 326 0 L 304 500" />
                  <path d="M 516 0 L 548 500" />
                  <path d="M 678 0 L 642 500" />
                  <path d="M 0 132 L 800 112" />
                  <path d="M 0 282 L 800 302" />
                  <path d="M 0 426 L 800 412" />
                </g>

                {/* Primary arterial avenues */}
                <g fill="none" strokeLinecap="round">
                  <path
                    d="M 0 206 C 210 198, 430 184, 800 218"
                    stroke="#173F3C"
                    strokeWidth="10"
                  />
                  <path
                    d="M 0 206 C 210 198, 430 184, 800 218"
                    stroke="#27605B"
                    strokeWidth="6.5"
                  />
                  <path
                    d="M 418 0 C 424 170, 444 330, 464 500"
                    stroke="#173F3C"
                    strokeWidth="9.5"
                  />
                  <path
                    d="M 418 0 C 424 170, 444 330, 464 500"
                    stroke="#27605B"
                    strokeWidth="6"
                  />
                </g>

                {/* Subtle transit ring arc */}
                <ellipse
                  cx="422"
                  cy="242"
                  rx="236"
                  ry="146"
                  fill="none"
                  stroke="#2B6762"
                  strokeWidth="1.25"
                  strokeDasharray="4 6"
                />
              </svg>

              {/* Soft Zone Labels (Real daerah or city labels from current data only) */}
              {zones.map((zone) => (
                <div
                  key={zone.id}
                  style={{ left: `${zone.x}%`, top: `${zone.y}%` }}
                  aria-hidden="true"
                  className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 select-none text-[11px] font-medium tracking-wide text-[#9FD0C9]"
                >
                  <span className="rounded border border-[#21524E]/70 bg-[#071D1C]/85 px-1.5 py-0.5 backdrop-blur-[1px]">
                    {zone.label}
                  </span>
                </div>
              ))}

              {/* Interactive Pin Markers */}
              {pins.map((pin) => {
                const isSelected = activePin?.place.id === pin.place.id;
                const pinStyle = getCategoryPinStyle(pin.place.kategori);
                const locationSuffix = [pin.place.daerah, pin.place.city]
                  .filter(Boolean)
                  .join(', ');

                return (
                  <button
                    key={pin.place.id}
                    type="button"
                    onClick={() => setFocusedPinId(pin.place.id)}
                    aria-pressed={isSelected}
                    aria-label={`Pin ${pin.index}: ${pin.place.nama}${
                      locationSuffix ? `, ${locationSuffix}` : ''
                    }`}
                    style={{ left: `${pin.x}%`, top: `${pin.y}%` }}
                    className={`group absolute -translate-x-1/2 -translate-y-1/2 rounded-full transition-transform duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#5EEAD4] focus-visible:ring-offset-2 focus-visible:ring-offset-[#08201F] ${
                      isSelected ? 'z-20 scale-110' : 'z-10 hover:z-20 hover:scale-105'
                    }`}
                  >
                    <span
                      className={`flex h-9 min-w-[36px] items-center justify-center gap-1 rounded-full border-2 border-[#E6FFFA] px-2 text-white shadow-[0_6px_18px_rgba(0,0,0,0.45)] ${
                        pinStyle.bg
                      } ${isSelected ? `ring-4 ${pinStyle.ring}` : ''}`}
                    >
                      <CategoryPinIcon kategori={pin.place.kategori} className="h-3.5 w-3.5" />
                      <span className="text-[11px] font-semibold tabular-nums">{pin.index}</span>
                    </span>

                    {/* Short floating pin label when selected or hovered */}
                    <span
                      className={`pointer-events-none absolute left-1/2 top-full mt-1.5 -translate-x-1/2 whitespace-nowrap rounded-md border border-[#2B645F] bg-[#092321]/95 px-2 py-0.5 text-[11px] font-medium text-white shadow-md transition-opacity ${
                        isSelected
                          ? 'opacity-100'
                          : 'opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100'
                      }`}
                    >
                      {pin.place.nama}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Compass Indicator (Top-Right) */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute right-3 top-3 flex h-9 w-9 flex-col items-center justify-center rounded-lg border border-[#255A55] bg-[#092221]/90 text-[10px] font-semibold text-[#CBE8E3] shadow-sm backdrop-blur-[2px]"
            >
              <span>U</span>
              <span className="h-2.5 w-0.5 rounded-full bg-[#2DD4BF]" />
            </div>

            {/* Illustrative Scale Marker (Top-Left) */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute left-3 top-3 rounded-lg border border-[#255A55] bg-[#092221]/90 px-2.5 py-1 text-[11px] text-[#B8DCD7] backdrop-blur-[2px]"
            >
              <span>Peta Placeholder · Posisi ilustratif</span>
            </div>

            {/* Compact Active Pin Summary Card (Anchored cleanly at bottom of map) */}
            {activePin && (
              <div
                role="region"
                aria-label={`Ringkasan titik ${activePin.place.nama}`}
                className="absolute inset-x-3 bottom-3 z-30 rounded-xl border border-[#2A625D] bg-[#0B2725]/96 p-3.5 shadow-[0_14px_34px_rgba(0,0,0,0.48)] backdrop-blur-md sm:inset-x-4 sm:bottom-4 sm:max-w-md"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="text-xs font-semibold tabular-nums text-[#5EEAD4]">
                        #{activePin.index}
                      </span>
                      <h3 className="truncate text-sm font-semibold text-white">
                        {activePin.place.nama}
                      </h3>
                      {activePin.place.favorit && (
                        <Star
                          className="h-3.5 w-3.5 shrink-0 fill-[#FBBF24] text-[#FBBF24]"
                          aria-label="Favorit"
                        />
                      )}
                      {activePin.place.sudahDikunjungi && (
                        <CheckCircle2
                          className="h-3.5 w-3.5 shrink-0 text-[#5EEAD4]"
                          aria-label="Sudah dikunjungi"
                        />
                      )}
                    </div>

                    <p className="mt-1 truncate text-xs text-[#A8CCC6]">
                      {[
                        activePin.place.kategori || 'Belum berkategori',
                        activePin.place.daerah,
                        activePin.place.city,
                        activePin.place.negaraWilayah,
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => setFocusedPinId(null)}
                    aria-label="Tutup ringkasan titik peta"
                    className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-[#8BB7B1] hover:bg-[#143D39] hover:text-white"
                  >
                    <X className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>

                <div className="mt-2 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-[#B8DCD7]">
                  <span
                    className={
                      activePin.place.status === 'Terverifikasi'
                        ? 'font-medium text-[#4ADE80]'
                        : 'font-medium text-[#FBBF24]'
                    }
                  >
                    {activePin.place.status}
                  </span>
                  <span aria-hidden="true" className="text-[#3C6C66]">
                    ·
                  </span>
                  {getMissingFields(activePin.place).length > 0 ? (
                    <span className="tabular-nums text-[#9AC2BC]">
                      {getMissingFields(activePin.place).length} kolom belum diisi
                    </span>
                  ) : (
                    <span className="text-[#9AC2BC]">Data lengkap</span>
                  )}
                </div>

                <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-[#1D4844] pt-2.5">
                  <button
                    type="button"
                    onClick={() => onSelectPlaceDetail(activePin.place)}
                    className="inline-flex min-h-[34px] items-center rounded-lg bg-[#2DD4BF] px-3 py-1 text-xs font-semibold text-[#042320] hover:bg-[#5EEAD4] whitespace-nowrap"
                  >
                    Lihat Detail
                  </button>

                  {activePin.hasMapsLink ? (
                    <button
                      type="button"
                      onClick={() => onOpenMaps(activePin.place)}
                      className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-[#255A55] bg-[#081F1E] px-2.5 py-1 text-xs font-medium text-[#DCEFED] hover:bg-[#143D39] whitespace-nowrap"
                    >
                      <ExternalLink className="h-3.5 w-3.5 text-[#5EEAD4]" aria-hidden="true" />
                      <span>Buka Maps</span>
                    </button>
                  ) : (
                    <span className="text-xs italic text-[#739F99]">Link Maps belum ada</span>
                  )}

                  <button
                    type="button"
                    onClick={() => onAddToTrip(activePin.place)}
                    className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-[#255A55] bg-[#081F1E] px-2.5 py-1 text-xs font-medium text-[#DCEFED] hover:bg-[#143D39] whitespace-nowrap"
                  >
                    <Route className="h-3.5 w-3.5 text-[#5EEAD4]" aria-hidden="true" />
                    <span>
                      {tripPlaceIds.has(activePin.place.id) ? 'Di Rencana Trip' : 'Ke Trip'}
                    </span>
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Quiet Map Legend Footer */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#1E4B47] bg-[#0D2D2B] px-4 py-2.5 text-xs text-[#C8E6E1] sm:px-5">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
              <span className="inline-flex items-center gap-1.5">
                <span className="inline-flex h-4 w-4 items-center justify-center rounded-full bg-[#EA580C] text-white">
                  <Utensils className="h-2.5 w-2.5" aria-hidden="true" />
                </span>
                <span>Tempat Makan</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="inline-flex h-4 w-4 items-center justify-center rounded-full bg-[#0284C7] text-white">
                  <Landmark className="h-2.5 w-2.5" aria-hidden="true" />
                </span>
                <span>Tempat Menarik</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="inline-flex h-4 w-4 items-center justify-center rounded-full bg-[#14B8A6] text-white">
                  <MapPin className="h-2.5 w-2.5" aria-hidden="true" />
                </span>
                <span>Belum berkategori</span>
              </span>
            </div>

            <span className="tabular-nums text-[#9EC7C1]">
              {mapsLinkedCount} dari {pins.length} punya tautan Google Maps
            </span>
          </div>
        </div>

        {/* Right 4 Cols: Synchronized Compact Place List */}
        <aside
          aria-label="Daftar titik lokasi pada peta"
          className="flex flex-col bg-[#092221] lg:col-span-4 lg:max-h-[545px]"
        >
          <div className="flex items-center justify-between border-b border-[#1D4844] bg-[#0F3230] px-4 py-3 sm:px-5">
            <h3 className="text-xs font-semibold text-[#9FD0C9]">Daftar Titik di Peta</h3>
            <span className="text-xs tabular-nums text-[#9AC2BC]">{pins.length} titik</span>
          </div>

          <ul className="divide-y divide-[#183E3B] overflow-y-auto">
            {pins.map((pin) => {
              const isSelected = activePin?.place.id === pin.place.id;
              const pinStyle = getCategoryPinStyle(pin.place.kategori);
              const metaLine = [
                pin.place.daerah || null,
                pin.place.city || null,
                pin.place.kategori || 'Belum berkategori',
              ]
                .filter(Boolean)
                .join(' · ');

              return (
                <li
                  key={pin.place.id}
                  className={`transition-colors ${
                    isSelected
                      ? 'bg-[#14443F]'
                      : 'odd:bg-[#0A2422] even:bg-[#0D2B29]/80 hover:bg-[#133A36]'
                  }`}
                >
                  <div className="flex items-center gap-3 px-4 py-3 sm:px-5">
                    <button
                      type="button"
                      onClick={() => setFocusedPinId(pin.place.id)}
                      className="flex min-w-0 flex-1 items-start gap-3 text-left"
                    >
                      <span
                        className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold tabular-nums text-white ${pinStyle.bg}`}
                      >
                        {pin.index}
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <span className="truncate text-sm font-medium text-white">
                            {pin.place.nama}
                          </span>
                          {pin.place.favorit && (
                            <Star
                              className="h-3.5 w-3.5 shrink-0 fill-[#FBBF24] text-[#FBBF24]"
                              aria-hidden="true"
                            />
                          )}
                          {pin.place.sudahDikunjungi && (
                            <CheckCircle2
                              className="h-3.5 w-3.5 shrink-0 text-[#5EEAD4]"
                              aria-hidden="true"
                            />
                          )}
                        </div>
                        <p className="mt-0.5 truncate text-xs text-[#A8CCC6]">{metaLine}</p>
                        <p className="mt-0.5 text-[11px] text-[#78A6A0]">
                          {pin.hasMapsLink ? 'Tautan Google Maps tersedia' : 'Link Maps belum diisi'}
                        </p>
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => onSelectPlaceDetail(pin.place)}
                      aria-label={`Lihat detail ${pin.place.nama}`}
                      className="inline-flex min-h-[34px] shrink-0 items-center rounded-lg border border-[#245753] bg-[#081F1E] px-2.5 py-1 text-xs font-medium text-[#DCEFED] hover:border-[#2DD4BF]/50 hover:bg-[#143D39] hover:text-white whitespace-nowrap"
                    >
                      Detail
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        </aside>
      </div>
    </section>
  );
}
