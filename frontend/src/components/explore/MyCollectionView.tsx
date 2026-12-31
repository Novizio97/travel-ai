import { useDeferredValue, useEffect, useMemo, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Download,
  Image as ImageIcon,
  Plus,
  Sparkles,
  Upload,
} from 'lucide-react';
import { MOCK_CITIES, MOCK_COUNTRIES } from '../../data/mockExploreData';
import { pollJobUntilDone, travelApi } from '../../services/travelApi';
import type { ExplorePlace } from '../../types/explore';
import {
  getRecentlyAddedPlaces,
  getSavedPlaces,
  mergeDynamicCities,
  mergeDynamicCountries,
} from '../../utils/explore';
import {
  DEFAULT_SMART_FILTER_STATE,
  filterAndSortPlaces,
  hasAnyActiveSmartFilter,
  hasAvailablePriceData,
  type SmartPlaceFilterState,
} from '../../utils/smartSearch';
import { PlaceCard } from './PlaceCard';
import { ScrollReveal } from './ScrollReveal';
import { SmartPlaceSearchFilterBar } from './SmartPlaceSearchFilterBar';
import { EmptyState } from './StateBlocks';

const PAGE_SIZE_OPTIONS = [10, 20, 50, 75, 100] as const;

interface MyCollectionViewProps {
  mode: 'collection' | 'saved';
  places: ExplorePlace[];
  onOpenPlace: (place: ExplorePlace) => void;
  onToggleSavePlace: (place: ExplorePlace) => void;
  onNavigateExplore: () => void;
  onNavigateDiscovery: () => void;
  onOpenAddPlace: () => void;
  onOpenImportXlsx: (defaultMarkSaved: boolean) => void;
  onRefreshPlaces: () => Promise<void>;
  onToast: (msg: string) => void;
}

export function MyCollectionView({
  mode,
  places,
  onOpenPlace,
  onToggleSavePlace,
  onNavigateExplore,
  onNavigateDiscovery,
  onOpenAddPlace,
  onOpenImportXlsx,
  onRefreshPlaces,
  onToast,
}: MyCollectionViewProps) {
  const [filters, setFilters] = useState<SmartPlaceFilterState>(DEFAULT_SMART_FILTER_STATE);
  const [pageSize, setPageSize] = useState<number>(20);
  const [page, setPage] = useState<number>(1);
  const [fetchingImages, setFetchingImages] = useState(false);

  useEffect(() => {
    setFilters(DEFAULT_SMART_FILTER_STATE);
    setPage(1);
  }, [mode]);

  const allCountries = useMemo(
    () => mergeDynamicCountries(MOCK_COUNTRIES, places),
    [places],
  );
  const allCities = useMemo(() => mergeDynamicCities(MOCK_CITIES, places), [places]);

  const basePlaces = useMemo(
    () => (mode === 'saved' ? getSavedPlaces(places) : places.filter((p) => p.inCollection)),
    [mode, places],
  );

  const priceDataAvailable = useMemo(() => hasAvailablePriceData(basePlaces), [basePlaces]);

  const deferredFilters = useDeferredValue(filters);
  const isUpdating = deferredFilters !== filters;

  const displayedPlaces = useMemo(
    () => filterAndSortPlaces(basePlaces, deferredFilters),
    [basePlaces, deferredFilters],
  );

  const totalPages = Math.max(1, Math.ceil(displayedPlaces.length / pageSize));
  const safePage = Math.min(page, totalPages);

  useEffect(() => {
    setPage(1);
  }, [deferredFilters, pageSize]);

  const pagedPlaces = useMemo(() => {
    const start = (safePage - 1) * pageSize;
    return displayedPlaces.slice(start, start + pageSize);
  }, [displayedPlaces, safePage, pageSize]);

  const recentlyAdded = useMemo(() => getRecentlyAddedPlaces(places, 4), [places]);
  const hasActiveFilters = hasAnyActiveSmartFilter(filters, true);

  const resetFilters = () => {
    setFilters(DEFAULT_SMART_FILTER_STATE);
    setPage(1);
  };

  const handleBatchFetchImages = async () => {
    setFetchingImages(true);
    try {
      const { job } = await travelApi.fetchPlaceImagesBatch(12);
      onToast('Mencari foto publik untuk 12 toko secara bertahap...');
      const done = await pollJobUntilDone(job.id, undefined, 160_000);
      if (done.status === 'succeeded' && done.result) {
        const r = done.result as { checkedCount?: number; updatedCount?: number };
        await onRefreshPlaces();
        onToast(
          `Pencarian foto selesai: ${r.updatedCount ?? 0} dari ${r.checkedCount ?? 0} tempat diperbarui fotonya.`,
        );
      } else {
        onToast(done.errorMessage || 'Pencarian foto batch gagal.');
      }
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Gagal menjalankan pencarian foto.');
    } finally {
      setFetchingImages(false);
    }
  };

  const rangeStart = displayedPlaces.length === 0 ? 0 : (safePage - 1) * pageSize + 1;
  const rangeEnd = Math.min(displayedPlaces.length, safePage * pageSize);

  return (
    <div className="space-y-10 pb-16">
      <header className="flex flex-col gap-4 border-b border-[#B8E0FA]/90 pb-8 pt-2 dark:border-[#E9DED5]/[0.08] sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="flex items-center gap-2.5 text-xs font-medium text-[#2463A6] dark:text-[#C48650]">
            <span aria-hidden="true" className="h-[2px] w-6 bg-current" />
            <span>
              {mode === 'saved' ? 'Bookmarked Highlights' : 'Personal Archive · SQLite Local'}
            </span>
          </div>
          <h1 className="mt-2 font-serif text-3xl font-semibold tracking-tight text-[#17324D] dark:text-[#E9DED5] sm:text-4xl">
            {mode === 'saved' ? 'Saved Places' : 'My Collection'}
          </h1>
          <p className="mt-2 max-w-xl text-sm leading-relaxed text-[#24476B] dark:text-[#B4A49B]">
            {mode === 'saved'
              ? 'Your starred shortlist synced via local SQLite across devices on Tailscale.'
              : 'Every restaurant, cafe, hotel, shopping spot, and place saved from Telegram, Excel import, manual entry, and local AI Discovery.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={onOpenAddPlace}
            className="inline-flex min-h-[40px] shrink-0 items-center gap-2 rounded-full border border-[#9FD0F6] bg-white/92 px-4 py-2 text-xs font-semibold text-[#17324D] shadow-xs transition-all hover:border-[#3987D8] dark:border-[#E9DED5]/[0.12] dark:bg-[#191316] dark:text-[#E9DED5] whitespace-nowrap"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>Add Place</span>
          </button>

          <button
            type="button"
            onClick={() => onOpenImportXlsx(mode === 'saved')}
            className="inline-flex min-h-[40px] shrink-0 items-center gap-2 rounded-full border border-[#9FD0F6] bg-white/92 px-4 py-2 text-xs font-semibold text-[#17324D] shadow-xs transition-all hover:border-[#3987D8] dark:border-[#E9DED5]/[0.12] dark:bg-[#191316] dark:text-[#E9DED5] whitespace-nowrap"
          >
            <Upload className="h-4 w-4" aria-hidden="true" />
            <span>Import .xlsx</span>
          </button>

          <a
            href={travelApi.exportExcelUrl}
            download="travel-ai-places.xlsx"
            className="inline-flex min-h-[40px] shrink-0 items-center gap-2 rounded-full border border-[#9FD0F6] bg-white/92 px-4 py-2 text-xs font-semibold text-[#17324D] shadow-xs transition-all hover:border-[#3987D8] dark:border-[#E9DED5]/[0.12] dark:bg-[#191316] dark:text-[#E9DED5] whitespace-nowrap"
          >
            <Download className="h-4 w-4" aria-hidden="true" />
            <span>Export .xlsx</span>
          </a>

          <button
            type="button"
            disabled={fetchingImages}
            onClick={() => void handleBatchFetchImages()}
            className="inline-flex min-h-[40px] shrink-0 items-center gap-2 rounded-full border border-[#9FD0F6] bg-white/92 px-4 py-2 text-xs font-semibold text-[#2463A6] shadow-xs transition-all hover:border-[#3987D8] disabled:opacity-50 dark:border-[#C48650]/35 dark:bg-[#261419] dark:text-[#C48650] whitespace-nowrap"
          >
            <ImageIcon className="h-4 w-4" aria-hidden="true" />
            <span>{fetchingImages ? 'Mencari Foto...' : 'Cari Foto Toko (Auto)'}</span>
          </button>

          <button
            type="button"
            onClick={onNavigateDiscovery}
            className="inline-flex min-h-[40px] shrink-0 items-center gap-2 rounded-full bg-[#2463A6] px-5 py-2 text-xs font-semibold text-white shadow-[0_8px_20px_rgba(36,99,166,0.22)] transition-all duration-200 hover:-translate-y-0.5 hover:bg-[#1D538E] active:translate-y-0 active:scale-[0.97] dark:border dark:border-[#C48650]/30 dark:bg-[#682A30] dark:text-[#E9DED5] dark:shadow-none dark:hover:bg-[#7D343A] whitespace-nowrap"
          >
            <Sparkles className="h-4 w-4" aria-hidden="true" />
            <span>Discover New Places</span>
          </button>
        </div>
      </header>

      <section aria-label={mode === 'saved' ? 'Filter saved places' : 'Filter collection'}>
        <SmartPlaceSearchFilterBar
          idPrefix={mode === 'saved' ? 'saved' : 'collection'}
          filters={filters}
          countries={allCountries}
          cities={allCities}
          totalCount={basePlaces.length}
          filteredCount={displayedPlaces.length}
          priceDataAvailable={priceDataAvailable}
          isUpdating={isUpdating}
          searchPlaceholder={
            mode === 'saved'
              ? 'Search saved restaurants, cafes, cities, or countries...'
              : 'Search collection by place, category, city, or country...'
          }
          searchLabel={mode === 'saved' ? 'Search saved places' : 'Search your collection'}
          onChange={setFilters}
          onReset={resetFilters}
        />
      </section>

      {mode === 'collection' && !hasActiveFilters && recentlyAdded.length > 0 && (
        <section aria-labelledby="collection-recent-heading" className="space-y-4">
          <ScrollReveal>
            <h2
              id="collection-recent-heading"
              className="font-serif text-xl font-semibold text-[#17324D] dark:text-[#E9DED5]"
            >
              Recently Added
            </h2>
          </ScrollReveal>
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {recentlyAdded.map((place, index) => (
              <ScrollReveal
                key={`recent-${place.id}`}
                staggerIndex={index % 4}
                staggerStepMs={80}
                className="h-full"
              >
                <PlaceCard
                  place={place}
                  aspect="landscape"
                  onOpenPlace={onOpenPlace}
                  onToggleSave={onToggleSavePlace}
                />
              </ScrollReveal>
            ))}
          </div>
        </section>
      )}

      {/* Full Grid with Page Size Selector (10, 20, 50, 75, 100) + Pagination */}
      <section aria-label="Places grid" className="space-y-5">
        <div className="flex flex-col gap-3 border-t border-[#B8E0FA]/90 pt-6 dark:border-[#E9DED5]/[0.08] sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="font-serif text-xl font-semibold text-[#17324D] dark:text-[#E9DED5]">
              {mode === 'saved' ? 'Saved Places List' : 'All Collected Places'}
            </h2>
            <p className="mt-0.5 text-xs text-[#4B6B8A] tabular-nums dark:text-[#A6978E]">
              Menampilkan {rangeStart}–{rangeEnd} dari {displayedPlaces.length} tempat
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="font-medium text-[#4B6B8A] dark:text-[#A6978E]">Tampilkan:</span>
            <div
              role="group"
              aria-label="Jumlah tempat per halaman"
              className="inline-flex items-center rounded-full border border-[#9FD0F6] bg-white/92 p-0.5 dark:border-[#E9DED5]/[0.11] dark:bg-[#191316]"
            >
              {PAGE_SIZE_OPTIONS.map((size) => (
                <button
                  key={size}
                  type="button"
                  onClick={() => setPageSize(size)}
                  aria-pressed={pageSize === size}
                  className={`rounded-full px-3 py-1 font-mono text-xs font-semibold transition-colors ${
                    pageSize === size
                      ? 'bg-[#2463A6] text-white dark:bg-[#682A30] dark:text-[#E9DED5]'
                      : 'text-[#4B6B8A] hover:text-[#17324D] dark:text-[#A6978E] dark:hover:text-[#E9DED5]'
                  }`}
                >
                  {size}
                </button>
              ))}
            </div>
          </div>
        </div>

        {pagedPlaces.length > 0 ? (
          <>
            <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4">
              {pagedPlaces.map((place) => (
                <div key={place.id} className="h-full">
                  <PlaceCard
                    place={place}
                    aspect="landscape"
                    onOpenPlace={onOpenPlace}
                    onToggleSave={onToggleSavePlace}
                  />
                </div>
              ))}
            </div>

            {totalPages > 1 && (
              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#B8E0FA]/70 pt-5 text-xs dark:border-[#E9DED5]/[0.08]">
                <span className="text-[#4B6B8A] tabular-nums dark:text-[#A6978E]">
                  Halaman {safePage} dari {totalPages}
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={safePage <= 1}
                    onClick={() => {
                      setPage((p) => Math.max(1, p - 1));
                      window.scrollTo({ top: 0, behavior: 'smooth' });
                    }}
                    className="inline-flex items-center gap-1 rounded-full border border-[#9FD0F6] bg-white/92 px-3.5 py-1.5 font-semibold text-[#17324D] disabled:opacity-40 dark:border-[#E9DED5]/[0.12] dark:bg-[#191316] dark:text-[#E9DED5]"
                  >
                    <ChevronLeft className="h-3.5 w-3.5" />
                    <span>Sebelumnya</span>
                  </button>
                  <button
                    type="button"
                    disabled={safePage >= totalPages}
                    onClick={() => {
                      setPage((p) => Math.min(totalPages, p + 1));
                      window.scrollTo({ top: 0, behavior: 'smooth' });
                    }}
                    className="inline-flex items-center gap-1 rounded-full border border-[#9FD0F6] bg-white/92 px-3.5 py-1.5 font-semibold text-[#17324D] disabled:opacity-40 dark:border-[#E9DED5]/[0.12] dark:bg-[#191316] dark:text-[#E9DED5]"
                  >
                    <span>Berikutnya</span>
                    <ChevronRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            )}
          </>
        ) : (
          <EmptyState
            title={
              hasActiveFilters
                ? 'No places match your current filters'
                : mode === 'saved'
                  ? 'No saved places yet'
                  : 'Your collection is empty'
            }
            description={
              hasActiveFilters
                ? 'Adjust your search term, country, city, or category filter — or explore new places with TRAVEL AI.'
                : mode === 'saved'
                  ? 'Tap the bookmark icon on any destination card or import an Excel (.xlsx) file.'
                  : 'Start exploring destinations across Asia, add a place manually, import Excel, or ask TRAVEL AI.'
            }
            actionLabel={hasActiveFilters ? 'Clear all filters' : 'Import .xlsx'}
            onAction={hasActiveFilters ? resetFilters : () => onOpenImportXlsx(mode === 'saved')}
            secondaryActionLabel="Explore Asia"
            onSecondaryAction={onNavigateExplore}
          />
        )}
      </section>
    </div>
  );
}
