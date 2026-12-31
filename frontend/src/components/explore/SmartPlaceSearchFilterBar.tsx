import { ArrowUpDown, ChevronDown, Loader2, RotateCcw, SlidersHorizontal, X } from 'lucide-react';
import { EXPLORE_CATEGORIES } from '../../data/mockExploreData';
import type { CityItem, CountryItem, ExploreCategory } from '../../types/explore';
import {
  buildActiveFilterChips,
  getCascadingCityOptions,
  hasAnyActiveSmartFilter,
  type ActiveFilterChip,
  type PlaceSortOption,
  type PriceBudgetTier,
  type SmartPlaceFilterState,
} from '../../utils/smartSearch';
import { SearchBar } from './SearchBar';

interface SmartPlaceSearchFilterBarProps {
  idPrefix: string;
  filters: SmartPlaceFilterState;
  countries: CountryItem[];
  cities: CityItem[];
  totalCount: number;
  filteredCount: number;
  priceDataAvailable: boolean;
  isUpdating?: boolean;
  searchPlaceholder?: string;
  searchLabel?: string;
  onChange: (next: SmartPlaceFilterState) => void;
  onReset: () => void;
}

const SELECT_CLASSES =
  'min-h-[42px] w-full appearance-none rounded-full border border-[#9FD0F6] bg-white/94 pl-3.5 pr-9 text-xs font-medium text-[#17324D] shadow-[0_4px_14px_rgba(36,99,166,0.07)] transition-colors hover:border-[#3987D8] focus:border-[#2463A6] focus:ring-2 focus:ring-[#3987D8]/20 focus:outline-none dark:border-[#E9DED5]/[0.12] dark:bg-[#191316]/95 dark:text-[#E9DED5] dark:shadow-none dark:hover:border-[#C48650]/40 dark:focus:border-[#C48650]/60 dark:focus:ring-[#C48650]/20';

const OPTION_CLASSES =
  'bg-white text-[#17324D] dark:bg-[#191316] dark:text-[#E9DED5]';

export function SmartPlaceSearchFilterBar({
  idPrefix,
  filters,
  countries,
  cities,
  totalCount,
  filteredCount,
  priceDataAvailable,
  isUpdating = false,
  searchPlaceholder = 'Search restaurants, cafes, shopping, attractions, cities, or countries...',
  searchLabel = 'Search places by name, category, city, or country',
  onChange,
  onReset,
}: SmartPlaceSearchFilterBarProps) {
  const availableCities = getCascadingCityOptions(cities, filters.countrySlug);
  const activeChips = buildActiveFilterChips(filters, countries, cities, priceDataAvailable);
  const hasActive = hasAnyActiveSmartFilter(filters, true);

  const handleCountryChange = (nextCountrySlug: string) => {
    const nextCities = getCascadingCityOptions(cities, nextCountrySlug);
    const cityStillValid =
      filters.citySlug === 'all' || nextCities.some((city) => city.slug === filters.citySlug);

    onChange({
      ...filters,
      countrySlug: nextCountrySlug,
      citySlug: cityStillValid ? filters.citySlug : 'all',
    });
  };

  const handleDismissChip = (chipId: ActiveFilterChip['id']) => {
    if (chipId === 'query') {
      onChange({ ...filters, query: '' });
    } else if (chipId === 'country') {
      onChange({ ...filters, countrySlug: 'all', citySlug: 'all' });
    } else if (chipId === 'city') {
      onChange({ ...filters, citySlug: 'all' });
    } else if (chipId === 'category') {
      onChange({ ...filters, category: 'all' });
    } else if (chipId === 'budget') {
      onChange({ ...filters, budget: 'all' });
    } else if (chipId === 'sort') {
      onChange({ ...filters, sortBy: 'recent' });
    }
  };

  return (
    <div
      data-testid={`${idPrefix}-smart-filter-bar`}
      className="space-y-3.5 rounded-2xl border border-[#B8E0FA]/95 bg-white/84 p-3.5 shadow-[0_12px_30px_rgba(36,99,166,0.09)] backdrop-blur-md dark:border-[#E9DED5]/[0.10] dark:bg-[#191316]/82 dark:shadow-[0_14px_36px_rgba(0,0,0,0.42)] sm:p-4"
    >
      {/* Primary Search + Filter Row */}
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-12">
        {/* Search Input */}
        <div className={priceDataAvailable ? 'lg:col-span-4' : 'lg:col-span-4'}>
          <SearchBar
            id={`${idPrefix}-search-input`}
            value={filters.query}
            onChange={(query) => onChange({ ...filters, query })}
            label={searchLabel}
            placeholder={searchPlaceholder}
          />
        </div>

        {/* Cascading Country, City, Category, (optional Budget), and Sort controls */}
        <div
          className={`grid grid-cols-2 gap-2.5 lg:col-span-8 ${
            priceDataAvailable ? 'sm:grid-cols-5' : 'sm:grid-cols-4'
          }`}
        >
          {/* Country Filter */}
          <div className="relative">
            <label htmlFor={`${idPrefix}-country-filter`} className="sr-only">
              Filter by country
            </label>
            <select
              id={`${idPrefix}-country-filter`}
              aria-label="Filter by country"
              value={filters.countrySlug}
              onChange={(event) => handleCountryChange(event.target.value)}
              className={SELECT_CLASSES}
            >
              <option value="all" className={OPTION_CLASSES}>
                All Countries
              </option>
              {countries.map((country) => (
                <option key={country.slug} value={country.slug} className={OPTION_CLASSES}>
                  {country.name}
                </option>
              ))}
            </select>
            <ChevronDown
              className="pointer-events-none absolute right-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#3987D8] dark:text-[#A6978E]"
              aria-hidden="true"
            />
          </div>

          {/* City Filter */}
          <div className="relative">
            <label htmlFor={`${idPrefix}-city-filter`} className="sr-only">
              Filter by city
            </label>
            <select
              id={`${idPrefix}-city-filter`}
              aria-label="Filter by city"
              value={filters.citySlug}
              onChange={(event) => onChange({ ...filters, citySlug: event.target.value })}
              className={SELECT_CLASSES}
            >
              <option value="all" className={OPTION_CLASSES}>
                All Cities
              </option>
              {availableCities.map((city) => (
                <option key={city.slug} value={city.slug} className={OPTION_CLASSES}>
                  {city.name}
                </option>
              ))}
            </select>
            <ChevronDown
              className="pointer-events-none absolute right-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#3987D8] dark:text-[#A6978E]"
              aria-hidden="true"
            />
          </div>

          {/* Category Filter */}
          <div className="relative">
            <label htmlFor={`${idPrefix}-category-filter`} className="sr-only">
              Filter by category
            </label>
            <select
              id={`${idPrefix}-category-filter`}
              aria-label="Filter by category"
              value={filters.category}
              onChange={(event) =>
                onChange({ ...filters, category: event.target.value as 'all' | ExploreCategory })
              }
              className={SELECT_CLASSES}
            >
              <option value="all" className={OPTION_CLASSES}>
                All Categories
              </option>
              {EXPLORE_CATEGORIES.map((cat) => (
                <option key={cat.id} value={cat.id} className={OPTION_CLASSES}>
                  {cat.label}
                </option>
              ))}
              <option value="Other" className={OPTION_CLASSES}>
                Other / Uncategorized
              </option>
            </select>
            <ChevronDown
              className="pointer-events-none absolute right-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#3987D8] dark:text-[#A6978E]"
              aria-hidden="true"
            />
          </div>

          {/* Budget / Price Range Filter — shown ONLY when verified price data exists */}
          {priceDataAvailable && (
            <div className="relative">
              <label htmlFor={`${idPrefix}-budget-filter`} className="sr-only">
                Filter by budget
              </label>
              <select
                id={`${idPrefix}-budget-filter`}
                aria-label="Filter by budget"
                value={filters.budget}
                onChange={(event) =>
                  onChange({ ...filters, budget: event.target.value as PriceBudgetTier })
                }
                className={SELECT_CLASSES}
              >
                <option value="all" className={OPTION_CLASSES}>
                  All Budgets
                </option>
                <option value="budget" className={OPTION_CLASSES}>
                  Budget
                </option>
                <option value="moderate" className={OPTION_CLASSES}>
                  Mid-range
                </option>
                <option value="premium" className={OPTION_CLASSES}>
                  Premium
                </option>
              </select>
              <ChevronDown
                className="pointer-events-none absolute right-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#3987D8] dark:text-[#A6978E]"
                aria-hidden="true"
              />
            </div>
          )}

          {/* Sort Selector */}
          <div className="relative">
            <label htmlFor={`${idPrefix}-sort-select`} className="sr-only">
              Sort places
            </label>
            <ArrowUpDown
              className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#3987D8] dark:text-[#C48650]"
              aria-hidden="true"
            />
            <select
              id={`${idPrefix}-sort-select`}
              aria-label="Sort places"
              value={filters.sortBy}
              onChange={(event) =>
                onChange({ ...filters, sortBy: event.target.value as PlaceSortOption })
              }
              className={`${SELECT_CLASSES} pl-8`}
            >
              <option value="recent" className={OPTION_CLASSES}>
                Recently Added
              </option>
              <option value="name-asc" className={OPTION_CLASSES}>
                Alphabetical (A–Z)
              </option>
              <option value="name-desc" className={OPTION_CLASSES}>
                Alphabetical (Z–A)
              </option>
              {priceDataAvailable && (
                <>
                  <option value="price-asc" className={OPTION_CLASSES}>
                    Price: Low to High
                  </option>
                  <option value="price-desc" className={OPTION_CLASSES}>
                    Price: High to Low
                  </option>
                </>
              )}
            </select>
            <ChevronDown
              className="pointer-events-none absolute right-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#3987D8] dark:text-[#A6978E]"
              aria-hidden="true"
            />
          </div>
        </div>
      </div>

      {/* Results summary, active filter chips, and Clear All action */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 border-t border-[#D6ECFF]/90 pt-3 text-xs dark:border-[#E9DED5]/[0.08]">
        <div className="flex flex-wrap items-center gap-2">
          <span
            className="inline-flex items-center gap-1.5 text-[#24476B] tabular-nums dark:text-[#A6978E]"
            aria-live="polite"
          >
            {isUpdating ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin text-[#2463A6] dark:text-[#C48650]" aria-hidden="true" />
                <span>Updating results…</span>
              </>
            ) : (
              <>
                <SlidersHorizontal className="h-3.5 w-3.5 text-[#3987D8] dark:text-[#C48650]/85" aria-hidden="true" />
                <span>
                  Showing{' '}
                  <strong className="font-semibold text-[#17324D] dark:text-[#E9DED5]">
                    {filteredCount}
                  </strong>
                  {filteredCount !== totalCount && (
                    <>
                      {' '}
                      of{' '}
                      <strong className="font-semibold text-[#17324D] dark:text-[#E9DED5]">
                        {totalCount}
                      </strong>
                    </>
                  )}{' '}
                  {(filteredCount !== totalCount ? totalCount : filteredCount) === 1
                    ? 'place'
                    : 'places'}
                </span>
              </>
            )}
          </span>

          {activeChips.length > 0 && (
            <div
              role="list"
              aria-label="Active filters"
              className="flex flex-wrap items-center gap-1.5"
            >
              {activeChips.map((chip) => (
                <button
                  key={chip.id}
                  type="button"
                  role="listitem"
                  onClick={() => handleDismissChip(chip.id)}
                  aria-label={`Remove ${chip.label}`}
                  className="inline-flex items-center gap-1 rounded-full border border-[#9FD0F6] bg-[#EBF6FF] px-2.5 py-1 text-[11px] font-medium text-[#1D4E89] transition-colors hover:border-[#2463A6] hover:bg-[#DCEEFF] dark:border-[#C48650]/30 dark:bg-[#261419] dark:text-[#E9DED5] dark:hover:border-[#C48650]/55 dark:hover:bg-[#3A1D23]"
                >
                  <span>{chip.label}</span>
                  <X className="h-3 w-3 opacity-80" aria-hidden="true" />
                </button>
              ))}
            </div>
          )}
        </div>

        {hasActive && (
          <button
            type="button"
            onClick={onReset}
            className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold text-[#2463A6] transition-colors hover:bg-[#E5F4FF] hover:text-[#17324D] dark:font-medium dark:text-[#C48650] dark:hover:bg-[#261419] dark:hover:text-[#F4E6DA]"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Clear all filters</span>
          </button>
        )}
      </div>
    </div>
  );
}
