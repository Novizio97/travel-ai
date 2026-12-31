import { useDeferredValue, useEffect, useMemo, useState } from 'react';
import { Download, Plus, Sparkles, Upload } from 'lucide-react';
import { MOCK_CITIES, MOCK_COUNTRIES } from '../../data/mockExploreData';
import { travelApi } from '../../services/travelApi';
import type { ExplorePlace } from '../../types/explore';
import { getRecentlyAddedPlaces, getSavedPlaces } from '../../utils/explore';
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

interface MyCollectionViewProps {
  mode: 'collection' | 'saved';
  places: ExplorePlace[];
  onOpenPlace: (place: ExplorePlace) => void;
  onToggleSavePlace: (place: ExplorePlace) => void;
  onNavigateExplore: () => void;
  onNavigateDiscovery: () => void;
  onOpenAddPlace: () => void;
  onOpenImportXlsx: (defaultMarkSaved: boolean) => void;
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
}: MyCollectionViewProps) {
  const [filters, setFilters] = useState<SmartPlaceFilterState>(DEFAULT_SMART_FILTER_STATE);

  useEffect(() => {
    setFilters(DEFAULT_SMART_FILTER_STATE);
  }, [mode]);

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

  const recentlyAdded = useMemo(() => getRecentlyAddedPlaces(places, 4), [places]);
  const hasActiveFilters = hasAnyActiveSmartFilter(filters, true);

  const resetFilters = () => {
    setFilters(DEFAULT_SMART_FILTER_STATE);
  };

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
              : 'Every restaurant, cafe, hotel, shopping spot, and place saved from Telegram, manual entry, and local AI Discovery.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={onOpenAddPlace}
            className="inline-flex min-h-[42px] shrink-0 items-center gap-2 rounded-full border border-[#9FD0F6] bg-white/92 px-4 py-2 text-xs font-semibold text-[#17324D] shadow-xs transition-all hover:border-[#3987D8] dark:border-[#E9DED5]/[0.12] dark:bg-[#191316] dark:text-[#E9DED5] whitespace-nowrap"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>Add Place</span>
          </button>

          <button
            type="button"
            onClick={() => onOpenImportXlsx(mode === 'saved')}
            className="inline-flex min-h-[42px] shrink-0 items-center gap-2 rounded-full border border-[#9FD0F6] bg-white/92 px-4 py-2 text-xs font-semibold text-[#17324D] shadow-xs transition-all hover:border-[#3987D8] dark:border-[#E9DED5]/[0.12] dark:bg-[#191316] dark:text-[#E9DED5] whitespace-nowrap"
          >
            <Upload className="h-4 w-4" aria-hidden="true" />
            <span>Import .xlsx</span>
          </button>

          <a
            href={travelApi.exportExcelUrl}
            download="travel-ai-places.xlsx"
            className="inline-flex min-h-[42px] shrink-0 items-center gap-2 rounded-full border border-[#9FD0F6] bg-white/92 px-4 py-2 text-xs font-semibold text-[#17324D] shadow-xs transition-all hover:border-[#3987D8] dark:border-[#E9DED5]/[0.12] dark:bg-[#191316] dark:text-[#E9DED5] whitespace-nowrap"
          >
            <Download className="h-4 w-4" aria-hidden="true" />
            <span>Export .xlsx</span>
          </a>

          <button
            type="button"
            onClick={onNavigateDiscovery}
            className="inline-flex min-h-[42px] shrink-0 items-center gap-2 rounded-full bg-[#2463A6] px-5 py-2 text-xs font-semibold text-white shadow-[0_8px_20px_rgba(36,99,166,0.22)] transition-all duration-200 hover:-translate-y-0.5 hover:bg-[#1D538E] active:translate-y-0 active:scale-[0.97] dark:border dark:border-[#C48650]/30 dark:bg-[#682A30] dark:text-[#E9DED5] dark:shadow-none dark:hover:bg-[#7D343A] whitespace-nowrap"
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
          countries={MOCK_COUNTRIES}
          cities={MOCK_CITIES}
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

      <section aria-label="Places grid" className="space-y-4">
        {mode === 'collection' && !hasActiveFilters && (
          <ScrollReveal>
            <h2 className="border-t border-[#B8E0FA]/90 pt-8 font-serif text-xl font-semibold text-[#17324D] dark:border-[#E9DED5]/[0.08] dark:text-[#E9DED5]">
              All Collected Places
            </h2>
          </ScrollReveal>
        )}

        {displayedPlaces.length > 0 ? (
          <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {displayedPlaces.map((place, index) => (
              <div key={place.id} className="h-full">
                <PlaceCard
                  place={place}
                  aspect={index % 4 === 2 ? 'square' : 'portrait'}
                  onOpenPlace={onOpenPlace}
                  onToggleSave={onToggleSavePlace}
                />
              </div>
            ))}
          </div>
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
                  ? 'Tap the bookmark icon on any destination card across Explore or AI Discovery to keep it on your shortlist.'
                  : 'Start exploring destinations across Asia, add a place manually, or ask TRAVEL AI to discover new spots.'
            }
            actionLabel={hasActiveFilters ? 'Clear all filters' : 'Add Place Manually'}
            onAction={hasActiveFilters ? resetFilters : onOpenAddPlace}
            secondaryActionLabel="Explore Asia"
            onSecondaryAction={onNavigateExplore}
          />
        )}
      </section>
    </div>
  );
}
