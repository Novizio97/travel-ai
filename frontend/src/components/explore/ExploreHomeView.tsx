import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, ChevronDown, Sparkles, X } from 'lucide-react';
import {
  EXPLORE_CATEGORIES,
  EXPLORE_IMAGES,
  MOCK_CITIES,
  MOCK_COUNTRIES,
} from '../../data/mockExploreData';
import type {
  CityItem,
  CountryItem,
  ExploreCategory,
  ExplorePlace,
} from '../../types/explore';
import {
  countCollectedPlacesForCity,
  countCollectedPlacesForCountry,
  getCitiesForCountry,
  mergeDynamicCities,
  mergeDynamicCountries,
} from '../../utils/explore';
import {
  DEFAULT_SMART_FILTER_STATE,
  filterAndSortPlaces,
  getCascadingCityOptions,
  hasAvailablePriceData,
  type PlaceSortOption,
  type PriceBudgetTier,
  type SmartPlaceFilterState,
} from '../../utils/smartSearch';
import { CityCarousel } from './CityCarousel';
import { CountryCarousel } from './CountryCarousel';
import { PlaceCard } from './PlaceCard';
import { ScrollReveal } from './ScrollReveal';
import { SearchBar } from './SearchBar';
import { SmartPlaceSearchFilterBar } from './SmartPlaceSearchFilterBar';
import { EmptyState } from './StateBlocks';

interface ExploreHomeViewProps {
  places: ExplorePlace[];
  selectedCountrySlug: string | null;
  selectedCategory: ExploreCategory | null;
  onSelectCountry: (countrySlug: string | null) => void;
  onSelectCategory: (category: ExploreCategory | null) => void;
  onOpenCity: (city: CityItem) => void;
  onOpenPlace: (place: ExplorePlace) => void;
  onToggleSavePlace: (place: ExplorePlace) => void;
  onLaunchAiDiscovery: (query: string) => void;
  onOpenCollection: () => void;
}

export function ExploreHomeView({
  places,
  selectedCountrySlug,
  selectedCategory,
  onSelectCountry,
  onSelectCategory,
  onOpenCity,
  onOpenPlace,
  onToggleSavePlace,
  onLaunchAiDiscovery,
  onOpenCollection,
}: ExploreHomeViewProps) {
  const [heroQuery, setHeroQuery] = useState('');
  const [heroImgError, setHeroImgError] = useState(false);
  const heroTrackRef = useRef<HTMLDivElement | null>(null);
  const [placeQuery, setPlaceQuery] = useState('');
  const [placeCitySlug, setPlaceCitySlug] = useState<string>('all');
  const [placeBudget, setPlaceBudget] = useState<PriceBudgetTier>('all');
  const [placeSortBy, setPlaceSortBy] = useState<PlaceSortOption>('recent');

  const allCountries = useMemo(
    () => mergeDynamicCountries(MOCK_COUNTRIES, places),
    [places],
  );

  const allCities = useMemo(
    () => mergeDynamicCities(MOCK_CITIES, places),
    [places],
  );

  const selectedCountry = useMemo<CountryItem | null>(
    () => allCountries.find((c) => c.slug === selectedCountrySlug) ?? null,
    [allCountries, selectedCountrySlug],
  );

  // Keep city selection valid whenever country changes via CountryCarousel or filter dropdown
  useEffect(() => {
    if (placeCitySlug === 'all') return;
    const validCities = getCascadingCityOptions(allCities, selectedCountrySlug ?? 'all');
    if (!validCities.some((city) => city.slug === placeCitySlug)) {
      setPlaceCitySlug('all');
    }
  }, [allCities, selectedCountrySlug, placeCitySlug]);

  const displayedCities = useMemo(() => {
    if (selectedCountrySlug) {
      return getCitiesForCountry(allCities, selectedCountrySlug).sort(
        (a, b) =>
          countCollectedPlacesForCity(places, b.slug) -
          countCollectedPlacesForCity(places, a.slug),
      );
    }
    return allCities
      .filter((c) => c.isPopularExample || countCollectedPlacesForCity(places, c.slug) > 0)
      .sort(
        (a, b) =>
          countCollectedPlacesForCity(places, b.slug) -
          countCollectedPlacesForCity(places, a.slug),
      );
  }, [allCities, places, selectedCountrySlug]);

  const collectedPlaces = useMemo(
    () => places.filter((p) => p.inCollection),
    [places],
  );

  const priceDataAvailable = useMemo(
    () => hasAvailablePriceData(collectedPlaces),
    [collectedPlaces],
  );

  const smartFilters: SmartPlaceFilterState = useMemo(
    () => ({
      query: placeQuery,
      countrySlug: selectedCountrySlug ?? 'all',
      citySlug: placeCitySlug,
      category: selectedCategory ?? 'all',
      budget: placeBudget,
      sortBy: placeSortBy,
    }),
    [placeQuery, selectedCountrySlug, placeCitySlug, selectedCategory, placeBudget, placeSortBy],
  );

  const deferredSmartFilters = useDeferredValue(smartFilters);
  const isFilterUpdating = deferredSmartFilters !== smartFilters;

  const filteredPlaces = useMemo(
    () => filterAndSortPlaces(collectedPlaces, deferredSmartFilters),
    [collectedPlaces, deferredSmartFilters],
  );

  const handleSmartFilterChange = (next: SmartPlaceFilterState) => {
    setPlaceQuery(next.query);
    setPlaceCitySlug(next.citySlug);
    setPlaceBudget(next.budget);
    setPlaceSortBy(next.sortBy);

    const nextCountry = next.countrySlug === 'all' ? null : next.countrySlug;
    if (nextCountry !== selectedCountrySlug) {
      onSelectCountry(nextCountry);
    }
    const nextCategory = next.category === 'all' ? null : next.category;
    if (nextCategory !== selectedCategory) {
      onSelectCategory(nextCategory);
    }
  };

  const handleResetSmartFilters = () => {
    setPlaceQuery(DEFAULT_SMART_FILTER_STATE.query);
    setPlaceCitySlug(DEFAULT_SMART_FILTER_STATE.citySlug);
    setPlaceBudget(DEFAULT_SMART_FILTER_STATE.budget);
    setPlaceSortBy(DEFAULT_SMART_FILTER_STATE.sortBy);
    if (selectedCountrySlug !== null) onSelectCountry(null);
    if (selectedCategory !== null) onSelectCategory(null);
  };

  const handleCountryClick = (country: CountryItem) => {
    if (selectedCountrySlug === country.slug) {
      onSelectCountry(null);
      return;
    }
    onSelectCountry(country.slug);
    document
      .getElementById('popular-cities-section')
      ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const handleCategoryClick = (category: ExploreCategory) => {
    if (selectedCategory === category) {
      onSelectCategory(null);
      return;
    }
    onSelectCategory(category);
    document
      .getElementById('recently-added-section')
      ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  // Smooth GPU-only scroll-driven horizontal glide for Explore Hero:
  // Enters from left on open -> glides smoothly right & fades out on scroll down -> reverses smoothly on scroll up
  useEffect(() => {
    const node = heroTrackRef.current;
    if (!node || typeof window === 'undefined') return;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;

    let rafId: number | null = null;
    let currentProgress = 0;
    let targetProgress = Math.min(1, Math.max(0, window.scrollY / 520));

    const applyTransform = (p: number) => {
      const eased = p * (2 - p); // smooth ease-out curve
      const tx = eased * 130;
      const opacity = Math.max(0, 1 - eased * 1.05);
      const scale = 1 - eased * 0.025;
      node.style.transform = `translate3d(${tx.toFixed(2)}px, 0, 0) scale(${scale.toFixed(4)})`;
      node.style.opacity = opacity.toFixed(3);
    };

    const tick = () => {
      const diff = targetProgress - currentProgress;
      if (Math.abs(diff) < 0.002) {
        currentProgress = targetProgress;
        applyTransform(currentProgress);
        rafId = null;
        return;
      }
      currentProgress += diff * 0.18;
      applyTransform(currentProgress);
      rafId = window.requestAnimationFrame(tick);
    };

    const onScroll = () => {
      targetProgress = Math.min(1, Math.max(0, window.scrollY / 520));
      if (rafId === null) {
        rafId = window.requestAnimationFrame(tick);
      }
    };

    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      if (rafId !== null) window.cancelAnimationFrame(rafId);
    };
  }, []);

  return (
    <div className="space-y-16 overflow-x-clip pb-16">
      {/* A1. Cinematic Full-Width Editorial Hero (Mount Fuji Morning in Light Mode / Night in Dark Mode) */}
      <section aria-label="TRAVEL AI Explore Hero" className="pt-2">
        <div
          ref={heroTrackRef}
          className="hero-slide-in-left will-change-transform"
        >
          <div className="relative overflow-hidden rounded-[28px] border-2 border-white/85 bg-[#123357] shadow-[0_24px_56px_rgba(36,99,166,0.24)] dark:border dark:border-[#E9DED5]/[0.10] dark:bg-[#191316] dark:shadow-[0_26px_64px_rgba(0,0,0,0.6)]">
            <div className="relative min-h-[460px] w-full sm:min-h-[500px]">
              {!heroImgError ? (
                <>
                  {/* Morning Mount Fuji (Light Mode) */}
                  <img
                    src={EXPLORE_IMAGES.heroFujiDay}
                    alt="Mount Fuji in golden morning light representing TRAVEL AI Explore"
                    referrerPolicy="no-referrer"
                    decoding="async"
                    onError={() => setHeroImgError(true)}
                    className="absolute inset-0 h-full w-full object-cover object-center opacity-100 transition-opacity duration-700 dark:opacity-0"
                  />
                  {/* Starry Night Mount Fuji (Dark Mode) */}
                  <img
                    src={EXPLORE_IMAGES.heroFujiNight}
                    alt="Mount Fuji under starry night sky representing TRAVEL AI Explore"
                    referrerPolicy="no-referrer"
                    decoding="async"
                    onError={() => setHeroImgError(true)}
                    className="absolute inset-0 h-full w-full object-cover object-center opacity-0 transition-opacity duration-700 dark:opacity-100"
                  />
                </>
              ) : (
                <div
                  aria-hidden="true"
                  className="absolute inset-0 bg-gradient-to-br from-[#2463A6] via-[#1B4B7D] to-[#102A46] dark:from-[#261419] dark:via-[#191316] dark:to-[#100D10]"
                />
              )}

              {/* Measured contrast scrim — clear morning sky in light mode, moody night in dark mode */}
              <div
                aria-hidden="true"
                className="absolute inset-0 bg-gradient-to-r from-[#0F2C4C]/82 via-[#153C66]/46 to-transparent dark:from-[#0C0910]/86 dark:via-[#151018]/52 dark:to-transparent"
              />
              <div
                aria-hidden="true"
                className="absolute inset-0 bg-gradient-to-t from-[#0D2540]/72 via-transparent to-[#2463A6]/12 dark:from-[#0C0910]/80 dark:via-transparent dark:to-[#0C0910]/22"
              />

            <div className="relative z-10 flex min-h-[460px] flex-col justify-between p-6 sm:min-h-[500px] sm:p-10 lg:p-14">
              <div className="flex items-center gap-2.5 text-xs font-medium text-[#E5F4FF] dark:text-[#E9DED5]/80">
                <span
                  aria-hidden="true"
                  className="h-[2px] w-6 bg-[#75BDF2] dark:bg-[#A95635]"
                />
                <span>TRAVEL AI · Personal Collection &amp; Discovery</span>
              </div>

              <div className="my-auto max-w-2xl py-6">
                <h1 className="font-serif text-4xl font-semibold leading-[1.08] tracking-tight text-white text-balance dark:text-[#E9DED5] sm:text-5xl lg:text-[56px]">
                  Explore places worth discovering.
                </h1>
                <p className="mt-4 max-w-xl text-sm leading-relaxed text-[#E5F4FF]/92 dark:text-[#E9DED5]/80 sm:text-base">
                  Browse restaurants, cafes, shopping spots, and neighborhoods from your personal
                  collection — or ask TRAVEL AI to discover new places across Asia from TikTok,
                  Instagram, and local guides.
                </p>

                <div className="mt-7">
                  <SearchBar
                    id="explore-hero-ai-search"
                    variant="hero"
                    showAiIcon
                    value={heroQuery}
                    onChange={setHeroQuery}
                    onSubmit={(q) => onLaunchAiDiscovery(q)}
                    label="Ask TRAVEL AI to discover places"
                    placeholder="Find great ramen spots in Tokyo..."
                    submitLabel="Ask TRAVEL AI"
                  />
                </div>

                {/* Quick discovery prompt suggestions */}
                <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-white/85 dark:text-[#E9DED5]/75">
                  <span className="inline-flex items-center gap-1.5 text-[#B8E0FA] dark:text-[#B4A49B]">
                    <Sparkles className="h-3.5 w-3.5 text-[#75BDF2] dark:text-[#C48650]" aria-hidden="true" />
                    <span>Try asking:</span>
                  </span>
                  {[
                    'Aesthetic cafes in Seoul',
                    'Ramen spots in Tokyo',
                    'Night markets in Taipei',
                  ].map((prompt) => (
                    <button
                      key={prompt}
                      type="button"
                      onClick={() => onLaunchAiDiscovery(prompt)}
                      className="underline decoration-[#B8E0FA]/50 underline-offset-4 transition-colors hover:text-white hover:decoration-white dark:decoration-[#E9DED5]/30 dark:hover:text-[#E9DED5] dark:hover:decoration-[#C48650]"
                    >
                      {prompt}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/20 pt-4 text-xs text-[#E5F4FF]/90 dark:border-[#E9DED5]/15 dark:text-[#B4A49B]">
                <span className="tabular-nums">
                  {places.filter((p) => p.inCollection).length} places in workspace ·{' '}
                  {allCountries.length} destinations
                </span>
                <button
                  type="button"
                  onClick={onOpenCollection}
                  className="inline-flex items-center gap-1.5 font-medium text-white transition-colors hover:text-[#B8E0FA] dark:text-[#E9DED5] dark:hover:text-[#C48650]"
                >
                  <span>Open Recommendation Place</span>
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            </div>
          </div>
          </div>
        </div>
      </section>

      {/* A2. Explore Countries — Continuous Horizontal Carousel */}
      <section aria-labelledby="heading-explore-countries" className="min-w-0">
        <ScrollReveal>
          <CountryCarousel
            countries={allCountries}
            selectedCountrySlug={selectedCountrySlug}
            getCollectedCount={(slug) => countCollectedPlacesForCountry(places, slug)}
            onSelectCountry={handleCountryClick}
            headerAction={
              <div className="flex flex-wrap items-center gap-2">
                {/* Quick Country Filter Dropdown */}
                <div className="relative">
                  <label htmlFor="explore-top-country-filter" className="sr-only">
                    Filter explore list by country
                  </label>
                  <select
                    id="explore-top-country-filter"
                    aria-label="Filter explore list by country"
                    value={selectedCountrySlug ?? 'all'}
                    onChange={(event) => {
                      const next = event.target.value === 'all' ? null : event.target.value;
                      onSelectCountry(next);
                    }}
                    className="min-h-[38px] appearance-none rounded-full border border-[#9FD0F6] bg-white/90 pl-3.5 pr-8 text-xs font-medium text-[#17324D] shadow-[0_4px_14px_rgba(36,99,166,0.08)] backdrop-blur-md transition-colors hover:border-[#3987D8] focus:border-[#2463A6] focus:outline-none dark:border-[#E9DED5]/[0.14] dark:bg-[#191316]/90 dark:text-[#E9DED5] dark:shadow-none dark:hover:border-[#C48650]/45 dark:focus:border-[#C48650]/65"
                  >
                    <option value="all" className="bg-white text-[#17324D] dark:bg-[#191316] dark:text-[#E9DED5]">
                      All Countries
                    </option>
                    {allCountries.map((country) => (
                      <option
                        key={country.slug}
                        value={country.slug}
                        className="bg-white text-[#17324D] dark:bg-[#191316] dark:text-[#E9DED5]"
                      >
                        {country.name}
                      </option>
                    ))}
                  </select>
                  <ChevronDown
                    className="pointer-events-none absolute right-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#3987D8] dark:text-[#A6978E]"
                    aria-hidden="true"
                  />
                </div>

                {/* Quick Category Filter Dropdown */}
                <div className="relative">
                  <label htmlFor="explore-top-category-filter" className="sr-only">
                    Filter explore list by category
                  </label>
                  <select
                    id="explore-top-category-filter"
                    aria-label="Filter explore list by category"
                    value={selectedCategory ?? 'all'}
                    onChange={(event) => {
                      const next =
                        event.target.value === 'all'
                          ? null
                          : (event.target.value as ExploreCategory);
                      onSelectCategory(next);
                    }}
                    className="min-h-[38px] appearance-none rounded-full border border-[#9FD0F6] bg-white/90 pl-3.5 pr-8 text-xs font-medium text-[#17324D] shadow-[0_4px_14px_rgba(36,99,166,0.08)] backdrop-blur-md transition-colors hover:border-[#3987D8] focus:border-[#2463A6] focus:outline-none dark:border-[#E9DED5]/[0.14] dark:bg-[#191316]/90 dark:text-[#E9DED5] dark:shadow-none dark:hover:border-[#C48650]/45 dark:focus:border-[#C48650]/65"
                  >
                    <option value="all" className="bg-white text-[#17324D] dark:bg-[#191316] dark:text-[#E9DED5]">
                      All Categories
                    </option>
                    {EXPLORE_CATEGORIES.map((cat) => (
                      <option
                        key={cat.id}
                        value={cat.id}
                        className="bg-white text-[#17324D] dark:bg-[#191316] dark:text-[#E9DED5]"
                      >
                        {cat.label}
                      </option>
                    ))}
                    <option value="Other" className="bg-white text-[#17324D] dark:bg-[#191316] dark:text-[#E9DED5]">
                      Other / Uncategorized
                    </option>
                  </select>
                  <ChevronDown
                    className="pointer-events-none absolute right-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#3987D8] dark:text-[#A6978E]"
                    aria-hidden="true"
                  />
                </div>

                {(selectedCountry || selectedCategory) && (
                  <button
                    type="button"
                    onClick={() => {
                      onSelectCountry(null);
                      onSelectCategory(null);
                    }}
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-full border border-[#9FD0F6] bg-white/88 px-3 py-1.5 text-xs font-medium text-[#2463A6] transition-all duration-200 hover:bg-white active:scale-[0.97] dark:border-[#C48650]/35 dark:bg-[#261419] dark:text-[#E9DED5] dark:hover:border-[#C48650]/60 dark:hover:bg-[#3A1D23]"
                  >
                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Clear</span>
                  </button>
                )}
              </div>
            }
          />
        </ScrollReveal>
      </section>

      {/* A3. Popular Cities (or filtered Cities in selected Country) — Horizontal Carousel */}
      <section
        id="popular-cities-section"
        aria-labelledby="heading-popular-cities"
        className="min-w-0 border-t border-[#B8E0FA]/90 pt-12 dark:border-[#E9DED5]/[0.08]"
      >
        <ScrollReveal>
          <CityCarousel
            cities={displayedCities}
            eyebrow={
              selectedCountry
                ? `Cities in ${selectedCountry.name}`
                : 'Design Examples · Click any city to explore'
            }
            heading={
              selectedCountry ? `Destinations in ${selectedCountry.name}` : 'Popular Cities'
            }
            resetKey={selectedCountrySlug ?? 'popular'}
            getCollectedCount={(citySlug) => countCollectedPlacesForCity(places, citySlug)}
            onSelectCity={onOpenCity}
            headerAction={
              !selectedCountry ? (
                <button
                  type="button"
                  onClick={() => onSelectCountry('japan')}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#2463A6] transition-colors hover:text-[#17324D] dark:font-medium dark:text-[#B4A49B] dark:hover:text-[#C48650]"
                >
                  <span>See all Japan cities (Fukuoka, Kawasaki, Kyoto)</span>
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              ) : null
            }
          />
        </ScrollReveal>
      </section>

      {/* A4. Recently Added + Smart Search & Filter */}
      <section
        id="recently-added-section"
        aria-labelledby="heading-recently-added"
        className="space-y-6 border-t border-[#B8E0FA]/90 pt-12 dark:border-[#E9DED5]/[0.08]"
      >
        <ScrollReveal>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <p className="text-xs font-medium text-[#4B6B8A] dark:text-[#A6978E]">
                From TikTok, Instagram, Telegram &amp; Personal Notes
              </p>
              <h2
                id="heading-recently-added"
                className="mt-1 font-serif text-2xl font-semibold tracking-tight text-[#17324D] dark:text-[#E9DED5] sm:text-3xl"
              >
                Recently Added
              </h2>
            </div>

            <button
              type="button"
              onClick={onOpenCollection}
              className="inline-flex items-center gap-1.5 self-start text-xs font-semibold text-[#2463A6] transition-colors hover:text-[#17324D] dark:text-[#E9DED5] dark:hover:text-[#C48650] sm:self-auto"
            >
              <span>View all Recommendation Place</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        </ScrollReveal>

        <SmartPlaceSearchFilterBar
          idPrefix="explore"
          filters={smartFilters}
          countries={allCountries}
          cities={allCities}
          totalCount={collectedPlaces.length}
          filteredCount={filteredPlaces.length}
          priceDataAvailable={priceDataAvailable}
          isUpdating={isFilterUpdating}
          onChange={handleSmartFilterChange}
          onReset={handleResetSmartFilters}
        />

        {filteredPlaces.length > 0 ? (
          <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6">
            {filteredPlaces.slice(0, 12).map((place, idx) => (
              <ScrollReveal key={place.id} staggerIndex={idx % 6} staggerStepMs={55} className="h-full">
                <PlaceCard
                  place={place}
                  aspect="landscape"
                  onOpenPlace={onOpenPlace}
                  onToggleSave={onToggleSavePlace}
                />
              </ScrollReveal>
            ))}
          </div>
        ) : (
          <EmptyState
            title="No places match your search or filters"
            description="Try a different place name, city, or country — or clear your active filters to browse all collected places."
            actionLabel="Clear all filters"
            onAction={handleResetSmartFilters}
            secondaryActionLabel={
              placeQuery.trim() ? `Ask TRAVEL AI for "${placeQuery.trim()}"` : 'Ask TRAVEL AI'
            }
            onSecondaryAction={() => onLaunchAiDiscovery(placeQuery.trim())}
          />
        )}
      </section>

      {/* A5. Explore by Category */}
      <section
        aria-labelledby="heading-explore-categories"
        className="space-y-6 border-t border-[#B8E0FA]/90 pt-12 dark:border-[#E9DED5]/[0.08]"
      >
        <ScrollReveal>
          <div>
            <p className="text-xs font-medium text-[#4B6B8A] dark:text-[#A6978E]">
              Curated Themes
            </p>
            <h2
              id="heading-explore-categories"
              className="mt-1 font-serif text-2xl font-semibold tracking-tight text-[#17324D] dark:text-[#E9DED5] sm:text-3xl"
            >
              Explore by Category
            </h2>
          </div>
        </ScrollReveal>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-6">
          {EXPLORE_CATEGORIES.map((cat, index) => {
            const isActive = selectedCategory === cat.id;
            const count = places.filter(
              (p) => p.inCollection && p.category === cat.id,
            ).length;

            return (
              <ScrollReveal key={cat.id} staggerIndex={index} staggerStepMs={75} className="h-full">
                <button
                  type="button"
                  onClick={() => handleCategoryClick(cat.id)}
                  className={`group relative flex h-full w-full aspect-[4/5] flex-col justify-end overflow-hidden rounded-2xl border bg-white/90 p-4 text-left shadow-[0_12px_28px_rgba(36,99,166,0.13)] transition-all duration-300 ease-out hover:-translate-y-1.5 hover:shadow-[0_20px_40px_rgba(36,99,166,0.22)] active:translate-y-0 active:scale-[0.99] dark:bg-[#191316] dark:shadow-[0_14px_32px_rgba(0,0,0,0.45)] dark:hover:-translate-y-1 dark:hover:shadow-[0_20px_42px_rgba(0,0,0,0.62)] ${
                    isActive
                      ? 'border-[#2463A6] ring-2 ring-[#3987D8]/40 dark:border-[#A95635] dark:ring-[#A95635]/35'
                      : 'border-white/90 hover:border-[#75BDF2] dark:border-[#E9DED5]/[0.09] dark:hover:border-[#C48650]/40'
                  }`}
                >
                  <img
                    src={cat.image}
                    alt={cat.label}
                    referrerPolicy="no-referrer"
                    className="absolute inset-0 h-full w-full object-cover transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:scale-[1.06]"
                  />
                  <div
                    aria-hidden="true"
                    className="absolute inset-0 bg-gradient-to-t from-[#0D233B]/92 via-[#102A46]/38 to-transparent dark:from-[#100D10]/94 dark:via-[#191316]/44"
                  />
                  <div className="relative z-10">
                    <span className="font-mono text-[11px] text-[#D6ECFF] tabular-nums dark:text-[#C48650]">
                      {count > 0 ? `${count} collected` : 'Browse'}
                    </span>
                    <h3 className="mt-1 font-serif text-lg font-semibold text-white dark:text-[#E9DED5]">
                      {cat.label}
                    </h3>
                    <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-white/85 dark:text-[#E9DED5]/78">
                      {cat.subtitle}
                    </p>
                  </div>
                </button>
              </ScrollReveal>
            );
          })}
        </div>
      </section>
    </div>
  );
}
