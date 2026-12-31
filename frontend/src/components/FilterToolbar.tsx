import { ChevronDown, Map as MapIcon, RotateCcw, Star, Table2, Upload } from 'lucide-react';
import type {
  CategoryFilterValue,
  PlaceFilters,
  StatusFilterValue,
  TableDensity,
  VisitedFilterValue,
} from '../types/place';
import { hasActiveFilters } from '../utils/places';

interface FilterToolbarProps {
  filters: PlaceFilters;
  cityOptions: string[];
  resultCount: number;
  totalCount: number;
  favoriteCount: number;
  incompleteCount: number;
  displayMode: 'table' | 'map';
  tableDensity?: TableDensity;
  showDensityToggle?: boolean;
  onDisplayModeChange: (mode: 'table' | 'map') => void;
  onOpenImport: () => void;
  onDensityChange?: (density: TableDensity) => void;
  onCityChange: (city: string) => void;
  onCategoryChange: (kategori: CategoryFilterValue) => void;
  onStatusChange: (status: StatusFilterValue) => void;
  onVisitedChange: (kunjungan: VisitedFilterValue) => void;
  onToggleFavoritesOnly: () => void;
  onToggleIncompleteOnly: () => void;
  onResetFilters: () => void;
}

export function FilterToolbar({
  filters,
  cityOptions,
  resultCount,
  totalCount,
  favoriteCount,
  incompleteCount,
  displayMode,
  tableDensity = 'comfortable',
  showDensityToggle = false,
  onDisplayModeChange,
  onOpenImport,
  onDensityChange,
  onCityChange,
  onCategoryChange,
  onStatusChange,
  onVisitedChange,
  onToggleFavoritesOnly,
  onToggleIncompleteOnly,
  onResetFilters,
}: FilterToolbarProps) {
  const filtersActive = hasActiveFilters(filters);

  return (
    <section
      id="katalog-tempat"
      aria-label="Navigasi tampilan dan filter daftar tempat"
      className="space-y-4 border-t border-white/[0.1] pt-6"
    >
      {/* Top Editorial Bar: View Tabs + Inline Refinement Selectors */}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        {/* Left: Editorial Mode Switcher + Impor */}
        <div className="flex flex-wrap items-center gap-5">
          <div
            role="tablist"
            aria-label="Mode tampilan daftar tempat"
            className="inline-flex items-center gap-5"
          >
            <button
              type="button"
              role="tab"
              aria-selected={displayMode === 'table'}
              onClick={() => onDisplayModeChange('table')}
              className={`relative inline-flex min-h-[38px] items-center gap-2 pb-1.5 text-sm font-semibold transition-colors whitespace-nowrap ${
                displayMode === 'table'
                  ? 'text-white'
                  : 'text-[#89B3AD] hover:text-white'
              }`}
            >
              <Table2 className="h-4 w-4 text-[#5EEAD4]" aria-hidden="true" />
              <span>Daftar Tempat</span>
              {displayMode === 'table' && (
                <span
                  aria-hidden="true"
                  className="absolute inset-x-0 bottom-0 h-[2px] bg-[#5EEAD4]"
                />
              )}
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={displayMode === 'map'}
              onClick={() => onDisplayModeChange('map')}
              className={`relative inline-flex min-h-[38px] items-center gap-2 pb-1.5 text-sm font-semibold transition-colors whitespace-nowrap ${
                displayMode === 'map'
                  ? 'text-white'
                  : 'text-[#89B3AD] hover:text-white'
              }`}
            >
              <MapIcon className="h-4 w-4 text-[#5EEAD4]" aria-hidden="true" />
              <span>Peta Ringkas</span>
              {displayMode === 'map' && (
                <span
                  aria-hidden="true"
                  className="absolute inset-x-0 bottom-0 h-[2px] bg-[#5EEAD4]"
                />
              )}
            </button>
          </div>

          <span aria-hidden="true" className="hidden h-4 w-px bg-white/15 sm:inline-block" />

          <button
            type="button"
            onClick={onOpenImport}
            className="inline-flex min-h-[36px] items-center gap-1.5 text-xs font-medium text-[#A8D0CA] transition-colors hover:text-[#5EEAD4] whitespace-nowrap"
          >
            <Upload className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Impor CSV / Sheets</span>
          </button>
        </div>

        {/* Right: Lightweight Inline Dropdowns (No heavy boxed container) */}
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3 lg:flex lg:items-center">
          {/* City Filter */}
          <div className="relative">
            <label htmlFor="filter-city" className="sr-only">
              Filter City
            </label>
            <select
              id="filter-city"
              value={filters.city}
              onChange={(event) => onCityChange(event.target.value)}
              className="block min-h-[38px] w-full appearance-none rounded-full border border-white/[0.14] bg-white/[0.04] py-1.5 pl-4 pr-9 text-xs font-medium text-[#E5F7F4] transition-colors hover:border-white/25 focus:border-[#2DD4BF] focus:outline-none lg:w-auto lg:min-w-[144px]"
            >
              <option value="semua" className="bg-[#081F1E] text-white">
                Semua City
              </option>
              {cityOptions.map((city) => (
                <option key={city} value={city} className="bg-[#081F1E] text-white">
                  {city}
                </option>
              ))}
            </select>
            <ChevronDown
              className="pointer-events-none absolute right-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#88B5AF]"
              aria-hidden="true"
            />
          </div>

          {/* Kategori Filter */}
          <div className="relative">
            <label htmlFor="filter-category" className="sr-only">
              Filter Kategori
            </label>
            <select
              id="filter-category"
              value={filters.kategori}
              onChange={(event) => onCategoryChange(event.target.value as CategoryFilterValue)}
              className="block min-h-[38px] w-full appearance-none rounded-full border border-white/[0.14] bg-white/[0.04] py-1.5 pl-4 pr-9 text-xs font-medium text-[#E5F7F4] transition-colors hover:border-white/25 focus:border-[#2DD4BF] focus:outline-none lg:w-auto lg:min-w-[154px]"
            >
              <option value="semua" className="bg-[#081F1E] text-white">
                Semua Kategori
              </option>
              <option value="Tempat Makan" className="bg-[#081F1E] text-white">
                Tempat Makan
              </option>
              <option value="Tempat Menarik" className="bg-[#081F1E] text-white">
                Tempat Menarik
              </option>
              <option value="kosong" className="bg-[#081F1E] text-white">
                Belum berkategori
              </option>
            </select>
            <ChevronDown
              className="pointer-events-none absolute right-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#88B5AF]"
              aria-hidden="true"
            />
          </div>

          {/* Status Filter */}
          <div className="relative">
            <label htmlFor="filter-status" className="sr-only">
              Filter Status
            </label>
            <select
              id="filter-status"
              value={filters.status}
              onChange={(event) => onStatusChange(event.target.value as StatusFilterValue)}
              className="block min-h-[38px] w-full appearance-none rounded-full border border-white/[0.14] bg-white/[0.04] py-1.5 pl-4 pr-9 text-xs font-medium text-[#E5F7F4] transition-colors hover:border-white/25 focus:border-[#2DD4BF] focus:outline-none lg:w-auto lg:min-w-[144px]"
            >
              <option value="semua" className="bg-[#081F1E] text-white">
                Semua Status
              </option>
              <option value="Terverifikasi" className="bg-[#081F1E] text-white">
                Terverifikasi
              </option>
              <option value="Perlu ditinjau" className="bg-[#081F1E] text-white">
                Perlu ditinjau
              </option>
              <option value="Baru ditambahkan" className="bg-[#081F1E] text-white">
                Baru ditambahkan
              </option>
            </select>
            <ChevronDown
              className="pointer-events-none absolute right-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#88B5AF]"
              aria-hidden="true"
            />
          </div>
        </div>
      </div>

      {/* Subtle Secondary Row: Quick Curations + Result Count + Density */}
      <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onToggleFavoritesOnly}
            aria-pressed={filters.hanyaFavorit}
            className={`inline-flex min-h-[32px] items-center gap-1.5 rounded-full border px-3 py-1 font-medium transition-colors whitespace-nowrap ${
              filters.hanyaFavorit
                ? 'border-[#FBBF24]/70 bg-[#FBBF24]/15 text-[#FDE68A]'
                : 'border-white/[0.12] bg-transparent text-[#A9CDC7] hover:border-white/25 hover:text-white'
            }`}
          >
            <Star
              className={`h-3.5 w-3.5 ${
                filters.hanyaFavorit ? 'fill-[#FBBF24] text-[#FBBF24]' : 'text-[#FBBF24]'
              }`}
              aria-hidden="true"
            />
            <span>Favorit ({favoriteCount})</span>
          </button>

          <button
            type="button"
            onClick={onToggleIncompleteOnly}
            aria-pressed={filters.hanyaBelumLengkap}
            className={`inline-flex min-h-[32px] items-center gap-1.5 rounded-full border px-3 py-1 font-medium transition-colors whitespace-nowrap ${
              filters.hanyaBelumLengkap
                ? 'border-[#EA6A47]/80 bg-[#EA6A47]/15 text-[#FDE2D2]'
                : 'border-white/[0.12] bg-transparent text-[#A9CDC7] hover:border-white/25 hover:text-white'
            }`}
          >
            <span>Belum lengkap ({incompleteCount})</span>
          </button>

          <div
            role="group"
            aria-label="Filter status kunjungan"
            className="inline-flex items-center rounded-full border border-white/[0.12] p-0.5"
          >
            {(
              [
                { value: 'semua', label: 'Semua' },
                { value: 'belum', label: 'Belum dikunjungi' },
                { value: 'sudah', label: 'Sudah dikunjungi' },
              ] as Array<{ value: VisitedFilterValue; label: string }>
            ).map((option) => {
              const active = filters.kunjungan === option.value;
              return (
                <button
                  key={option.value}
                  type="button"
                  onClick={() => onVisitedChange(option.value)}
                  aria-pressed={active}
                  className={`rounded-full px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-white/[0.12] text-white'
                      : 'text-[#88B2AC] hover:text-white'
                  }`}
                >
                  {option.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3.5 text-xs text-[#89B3AD]">
          {showDensityToggle && onDensityChange && (
            <div
              role="group"
              aria-label="Kepadatan baris tabel"
              className="hidden items-center gap-0.5 rounded-full border border-white/[0.12] p-0.5 md:inline-flex"
            >
              <button
                type="button"
                onClick={() => onDensityChange('comfortable')}
                aria-pressed={tableDensity === 'comfortable'}
                className={`rounded-full px-2.5 py-0.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  tableDensity === 'comfortable'
                    ? 'bg-white/[0.12] text-white'
                    : 'text-[#88B2AC] hover:text-white'
                }`}
              >
                Nyaman
              </button>
              <button
                type="button"
                onClick={() => onDensityChange('compact')}
                aria-pressed={tableDensity === 'compact'}
                className={`rounded-full px-2.5 py-0.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  tableDensity === 'compact'
                    ? 'bg-white/[0.12] text-[#5EEAD4]'
                    : 'text-[#88B2AC] hover:text-white'
                }`}
              >
                Rapat
              </button>
            </div>
          )}

          <p className="tabular-nums">
            <span className="font-semibold text-white">{resultCount}</span> dari{' '}
            <span className="font-semibold text-white">{totalCount}</span> tempat
          </p>

          {filtersActive && (
            <button
              type="button"
              onClick={onResetFilters}
              className="inline-flex items-center gap-1.5 font-medium text-[#5EEAD4] hover:text-[#99F6E4] whitespace-nowrap"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Reset</span>
            </button>
          )}
        </div>
      </div>
    </section>
  );
}
