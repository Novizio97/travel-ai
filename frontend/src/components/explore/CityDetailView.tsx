import { useMemo, useState } from 'react';
import { ArrowLeft, Sparkles } from 'lucide-react';
import type { CityFilterCategory, CityItem, ExplorePlace } from '../../types/explore';
import { countCollectedPlacesForCity, filterCityPlaces } from '../../utils/explore';
import { CategoryFilter } from './CategoryFilter';
import { PlaceCard } from './PlaceCard';
import { ScrollReveal } from './ScrollReveal';
import { SearchBar } from './SearchBar';
import { EmptyState } from './StateBlocks';

interface CityDetailViewProps {
  city: CityItem;
  places: ExplorePlace[];
  onBackToExplore: () => void;
  onSelectCountry: (countrySlug: string) => void;
  onOpenPlace: (place: ExplorePlace) => void;
  onToggleSavePlace: (place: ExplorePlace) => void;
  onAskNicoForCity: (city: CityItem) => void;
}

const CITY_CATEGORIES: readonly CityFilterCategory[] = [
  'All Places',
  'Restaurants',
  'Cafes',
  'Shopping',
  'Attractions',
  'Other',
];

export function CityDetailView({
  city,
  places,
  onBackToExplore,
  onSelectCountry,
  onOpenPlace,
  onToggleSavePlace,
  onAskNicoForCity,
}: CityDetailViewProps) {
  const [activeCategory, setActiveCategory] = useState<CityFilterCategory>('All Places');
  const [query, setQuery] = useState('');
  const [coverError, setCoverError] = useState(false);

  const totalCollectedInCity = useMemo(
    () => countCollectedPlacesForCity(places, city.slug),
    [places, city.slug],
  );

  const filteredPlaces = useMemo(
    () => filterCityPlaces(places, city.slug, activeCategory, query),
    [places, city.slug, activeCategory, query],
  );

  return (
    <div className="space-y-10 pb-16">
      {/* Breadcrumb Navigation */}
      <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
        <nav aria-label="Breadcrumb" className="flex items-center gap-2 text-xs text-[#4B6B8A] dark:text-[#A6978E]">
          <button
            type="button"
            onClick={onBackToExplore}
            className="inline-flex items-center gap-1.5 font-semibold text-[#17324D] transition-colors hover:text-[#2463A6] dark:font-medium dark:text-[#E9DED5] dark:hover:text-[#C48650]"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Explore</span>
          </button>
          <span aria-hidden="true" className="text-[#24476B] dark:text-[#8A7B73]">/</span>
          <button
            type="button"
            onClick={() => onSelectCountry(city.countrySlug)}
            className="font-medium text-[#24476B] transition-colors hover:text-[#17324D] dark:font-normal dark:text-[#A6978E] dark:hover:text-[#E9DED5]"
          >
            {city.countryName}
          </button>
          <span aria-hidden="true" className="text-[#24476B] dark:text-[#8A7B73]">/</span>
          <span className="font-semibold text-[#17324D] dark:font-medium dark:text-[#E9DED5]">
            {city.name}
          </span>
        </nav>

        <button
          type="button"
          onClick={() => onAskNicoForCity(city)}
          className="inline-flex min-h-[38px] items-center gap-2 rounded-full border border-[#9FD0F6] bg-white/92 px-4 py-1.5 text-xs font-semibold text-[#2463A6] shadow-[0_6px_16px_rgba(36,99,166,0.10)] transition-all duration-200 hover:-translate-y-0.5 hover:border-[#3987D8] hover:bg-white active:translate-y-0 active:scale-[0.97] dark:border-[#E9DED5]/[0.13] dark:bg-[#191316]/95 dark:text-[#E9DED5] dark:shadow-none dark:hover:border-[#C48650]/40 dark:hover:bg-[#261419] dark:hover:text-[#E9DED5] whitespace-nowrap"
        >
          <Sparkles className="h-3.5 w-3.5 text-[#3987D8] dark:text-[#C48650]" aria-hidden="true" />
          <span>Ask TRAVEL AI about {city.name}</span>
        </button>
      </div>

      {/* Large City Cover Hero */}
      <section className="relative overflow-hidden rounded-[28px] border-2 border-white/85 bg-[#123357] shadow-[0_20px_50px_rgba(36,99,166,0.22)] dark:border dark:border-[#E9DED5]/[0.10] dark:bg-[#191316] dark:shadow-[0_22px_54px_rgba(0,0,0,0.55)]">
        <div className="relative min-h-[300px] w-full sm:min-h-[340px]">
          {!coverError ? (
            <img
              src={city.coverImage}
              alt={`${city.name}, ${city.countryName}`}
              referrerPolicy="no-referrer"
              onError={() => setCoverError(true)}
              className="absolute inset-0 h-full w-full object-cover"
            />
          ) : (
            <div
              aria-hidden="true"
              className="absolute inset-0 bg-gradient-to-br from-[#2463A6] to-[#102942] dark:from-[#261419] dark:to-[#100D10]"
            />
          )}
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-gradient-to-t from-[#0D233B]/92 via-[#123050]/45 to-black/15 dark:from-[#100D10]/94 dark:via-[#191316]/50 dark:to-[#100D10]/25"
          />

          <div className="relative z-10 flex min-h-[300px] flex-col justify-end p-6 sm:min-h-[340px] sm:p-10">
            <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-[#D6ECFF] dark:text-[#D5C3B6]">
              <span>{city.countryName}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums text-white dark:text-[#E9DED5]">
                {totalCollectedInCity > 0
                  ? `${totalCollectedInCity} collected ${totalCollectedInCity === 1 ? 'place' : 'places'}`
                  : 'No places collected yet'}
              </span>
              {city.isPopularExample && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>Design example city</span>
                </>
              )}
            </div>

            <h1 className="mt-2 font-serif text-4xl font-semibold tracking-tight text-white dark:text-[#E9DED5] sm:text-5xl">
              {city.name}
            </h1>

            <p className="mt-3 max-w-2xl text-sm leading-relaxed text-[#E5F4FF]/90 dark:text-[#E9DED5]/80 sm:text-[15px]">
              {city.shortIntro}
            </p>
          </div>
        </div>
      </section>

      {/* Category Filter + Search Within City */}
      <section aria-label={`Filter places in ${city.name}`} className="space-y-4">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <CategoryFilter
            options={CITY_CATEGORIES}
            active={activeCategory}
            label={`Categories in ${city.name}`}
            onChange={setActiveCategory}
          />
          <div className="w-full lg:w-80">
            <SearchBar
              id="city-search-places"
              value={query}
              onChange={setQuery}
              label={`Search places in ${city.name}`}
              placeholder={`Search in ${city.name}...`}
            />
          </div>
        </div>

        <p className="text-xs text-[#4B6B8A] tabular-nums dark:text-[#A6978E]">
          Showing <span className="font-semibold text-[#17324D] dark:text-[#E9DED5]">{filteredPlaces.length}</span>{' '}
          {filteredPlaces.length === 1 ? 'place' : 'places'} in {city.name}
        </p>
      </section>

      {/* Place Card Grid or Empty State */}
      {filteredPlaces.length > 0 ? (
        <section
          aria-label={`Places in ${city.name}`}
          className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-5"
        >
          {filteredPlaces.map((place, index) => (
            <ScrollReveal key={place.id} staggerIndex={index % 3} staggerStepMs={85} className="h-full">
              <PlaceCard
                place={place}
                aspect="landscape"
                onOpenPlace={onOpenPlace}
                onToggleSave={onToggleSavePlace}
              />
            </ScrollReveal>
          ))}
        </section>
      ) : (
        <EmptyState
          title={
            totalCollectedInCity === 0
              ? `No places collected in ${city.name} yet`
              : `No ${activeCategory.toLowerCase()} match your search in ${city.name}`
          }
          description={
            totalCollectedInCity === 0
              ? `Ask TRAVEL AI to help discover restaurants, cafes, and neighborhoods in ${city.name}, or connect your local collection database.`
              : 'Try switching back to All Places or clearing your search query.'
          }
          actionLabel={`Ask TRAVEL AI about ${city.name}`}
          onAction={() => onAskNicoForCity(city)}
          secondaryActionLabel={
            activeCategory !== 'All Places' || query ? 'Show all places in city' : undefined
          }
          onSecondaryAction={
            activeCategory !== 'All Places' || query
              ? () => {
                  setActiveCategory('All Places');
                  setQuery('');
                }
              : undefined
          }
        />
      )}
    </div>
  );
}
