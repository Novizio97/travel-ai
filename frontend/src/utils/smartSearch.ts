import type { CityItem, CountryItem, ExploreCategory, ExplorePlace } from '../types/explore';

export type PlaceSortOption =
  | 'recent'
  | 'name-asc'
  | 'name-desc'
  | 'price-asc'
  | 'price-desc';

export type PriceBudgetTier = 'all' | 'budget' | 'moderate' | 'premium';

export interface SmartPlaceFilterState {
  query: string;
  countrySlug: string; // 'all' or country slug
  citySlug: string; // 'all' or city slug
  category: 'all' | ExploreCategory;
  budget: PriceBudgetTier;
  sortBy: PlaceSortOption;
}

export interface ActiveFilterChip {
  id: 'query' | 'country' | 'city' | 'category' | 'budget' | 'sort';
  label: string;
}

export const DEFAULT_SMART_FILTER_STATE: SmartPlaceFilterState = {
  query: '',
  countrySlug: 'all',
  citySlug: 'all',
  category: 'all',
  budget: 'all',
  sortBy: 'recent',
};

const CATEGORY_SYNONYMS: Record<ExploreCategory, string> = {
  Restaurants: 'restaurant dining food eat ramen izakaya dinner lunch',
  Cafes: 'cafe coffee roastery bakery tea matcha brunch',
  Shopping: 'shop shopping boutique market retail store mall',
  Attractions: 'attraction landmark temple shrine viewpoint heritage sightseeing',
  'Local Experiences': 'experience local walk teahouse night lane culture',
  Hotel: 'hotel stay ryokan hostel resort accommodation penginapan',
  Other: 'other spot place',
};

/**
 * Extracts a numeric price hint ONLY when actual `menuPriceInfo` text is present.
 * Never fabricates prices for places where `menuPriceInfo` is null or empty.
 */
export function extractVerifiedPriceScore(menuPriceInfo: string | null): number | null {
  if (!menuPriceInfo) return null;
  const trimmed = menuPriceInfo.trim();
  if (!trimmed) return null;

  // Check explicit currency tier symbols like "$", "$$", "$$$", "¥¥"
  const tierMatch = trimmed.match(/^([$¥€£₩฿])\1{0,3}$/);
  if (tierMatch) {
    return tierMatch[0].length * 1000;
  }

  // Extract first numeric amount (e.g. "¥1,200", "$18", "1500 JPY", "12.50")
  const numMatch = trimmed.match(/(\d[\d,]*(?:\.\d+)?)/);
  if (numMatch) {
    const parsed = Number.parseFloat(numMatch[1].replace(/,/g, ''));
    if (Number.isFinite(parsed) && parsed > 0) {
      return parsed;
    }
  }

  return null;
}

/**
 * Maps a verified price string to a budget tier without inventing missing values.
 */
export function resolveVerifiedBudgetTier(
  menuPriceInfo: string | null,
): Exclude<PriceBudgetTier, 'all'> | null {
  if (!menuPriceInfo) return null;
  const trimmed = menuPriceInfo.trim();
  if (!trimmed) return null;

  const lower = trimmed.toLowerCase();
  if (lower === '$' || lower === '¥' || lower.includes('budget') || lower.includes('affordable')) {
    return 'budget';
  }
  if (lower === '$$' || lower === '¥¥' || lower.includes('moderate') || lower.includes('mid')) {
    return 'moderate';
  }
  if (
    lower === '$$$' ||
    lower === '$$$$' ||
    lower === '¥¥¥' ||
    lower.includes('premium') ||
    lower.includes('fine')
  ) {
    return 'premium';
  }

  const score = extractVerifiedPriceScore(trimmed);
  if (score === null) return null;

  // Heuristic for JPY/KRW/THB vs USD/SGD numeric figures based on currency symbol
  const isHighDenomCurrency = /[¥₩]|jpy|yen|krw|won/i.test(trimmed);
  if (isHighDenomCurrency) {
    if (score <= 1500) return 'budget';
    if (score <= 4500) return 'moderate';
    return 'premium';
  }

  if (score <= 20) return 'budget';
  if (score <= 60) return 'moderate';
  return 'premium';
}

/**
 * Returns true only if at least one place in the provided list has actual, parseable price data.
 */
export function hasAvailablePriceData(places: ExplorePlace[]): boolean {
  return places.some((place) => extractVerifiedPriceScore(place.menuPriceInfo) !== null);
}

/**
 * Builds the normalized searchable text for a place, covering name, category,
 * city, country, district, descriptions, and source platforms.
 */
export function buildPlaceSearchHaystack(place: ExplorePlace): string {
  const categorySynonyms = place.category ? CATEGORY_SYNONYMS[place.category] ?? '' : '';
  return [
    place.name,
    place.category ?? '',
    categorySynonyms,
    place.cityName,
    place.countryName,
    place.district ?? '',
    place.shortDescription ?? '',
    place.description ?? '',
    ...place.sources.map((s) => `${s.platform} ${s.label}`),
  ]
    .join(' ')
    .toLowerCase();
}

/**
 * Multi-token smart search: every whitespace-separated term must match somewhere
 * in the place's searchable fields (e.g. "tokyo ramen", "seoul cafe", "japan").
 */
export function matchesPlaceSearchQuery(place: ExplorePlace, query: string): boolean {
  const normalized = query.trim().toLowerCase();
  if (!normalized) return true;
  const tokens = normalized.split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return true;

  const haystack = buildPlaceSearchHaystack(place);
  return tokens.every((token) => haystack.includes(token));
}

/**
 * Filters and sorts places cleanly using all active criteria.
 * Does not mutate the input array.
 */
export function filterAndSortPlaces(
  places: ExplorePlace[],
  filters: SmartPlaceFilterState,
): ExplorePlace[] {
  const priceDataAvailable = hasAvailablePriceData(places);

  const filtered = places.filter((place) => {
    if (filters.countrySlug !== 'all' && place.countrySlug !== filters.countrySlug) {
      return false;
    }
    if (filters.citySlug !== 'all' && place.citySlug !== filters.citySlug) {
      return false;
    }
    if (filters.category !== 'all') {
      if (filters.category === 'Other') {
        const isOtherBucket = place.category === null || place.category === 'Other';
        if (!isOtherBucket) return false;
      } else if (place.category !== filters.category) {
        return false;
      }
    }
    if (priceDataAvailable && filters.budget !== 'all') {
      const tier = resolveVerifiedBudgetTier(place.menuPriceInfo);
      if (tier !== filters.budget) return false;
    }
    if (!matchesPlaceSearchQuery(place, filters.query)) {
      return false;
    }
    return true;
  });

  const effectiveSort: PlaceSortOption =
    !priceDataAvailable && (filters.sortBy === 'price-asc' || filters.sortBy === 'price-desc')
      ? 'recent'
      : filters.sortBy;

  return [...filtered].sort((a, b) => {
    if (effectiveSort === 'name-asc') {
      return a.name.localeCompare(b.name, undefined, { sensitivity: 'base' });
    }
    if (effectiveSort === 'name-desc') {
      return b.name.localeCompare(a.name, undefined, { sensitivity: 'base' });
    }
    if (effectiveSort === 'price-asc' || effectiveSort === 'price-desc') {
      const priceA = extractVerifiedPriceScore(a.menuPriceInfo);
      const priceB = extractVerifiedPriceScore(b.menuPriceInfo);
      if (priceA === null && priceB === null) return b.addedOrder - a.addedOrder;
      if (priceA === null) return 1;
      if (priceB === null) return -1;
      return effectiveSort === 'price-asc' ? priceA - priceB : priceB - priceA;
    }
    return b.addedOrder - a.addedOrder;
  });
}

/**
 * Returns cities belonging to the selected country, or all cities when countrySlug is 'all'.
 */
export function getCascadingCityOptions(
  cities: CityItem[],
  countrySlug: string,
): CityItem[] {
  if (countrySlug === 'all') return cities;
  return cities.filter((city) => city.countrySlug === countrySlug);
}

/**
 * Counts how many active filters (excluding default sort) or search terms are applied.
 */
export function hasAnyActiveSmartFilter(
  filters: SmartPlaceFilterState,
  includeNonDefaultSort = false,
): boolean {
  return (
    filters.query.trim().length > 0 ||
    filters.countrySlug !== 'all' ||
    filters.citySlug !== 'all' ||
    filters.category !== 'all' ||
    filters.budget !== 'all' ||
    (includeNonDefaultSort && filters.sortBy !== 'recent')
  );
}

const BUDGET_LABELS: Record<Exclude<PriceBudgetTier, 'all'>, string> = {
  budget: 'Budget',
  moderate: 'Mid-range',
  premium: 'Premium',
};

const SORT_LABELS: Record<PlaceSortOption, string> = {
  recent: 'Recently Added',
  'name-asc': 'A–Z',
  'name-desc': 'Z–A',
  'price-asc': 'Price: Low to High',
  'price-desc': 'Price: High to Low',
};

/**
 * Builds user-facing active filter indicator chips so users can inspect or clear individual criteria.
 */
export function buildActiveFilterChips(
  filters: SmartPlaceFilterState,
  countries: CountryItem[],
  cities: CityItem[],
  priceDataAvailable: boolean,
): ActiveFilterChip[] {
  const chips: ActiveFilterChip[] = [];

  const trimmedQuery = filters.query.trim();
  if (trimmedQuery) {
    chips.push({ id: 'query', label: `Search: "${trimmedQuery}"` });
  }

  if (filters.countrySlug !== 'all') {
    const country = countries.find((c) => c.slug === filters.countrySlug);
    chips.push({ id: 'country', label: `Country: ${country?.name ?? filters.countrySlug}` });
  }

  if (filters.citySlug !== 'all') {
    const city = cities.find((c) => c.slug === filters.citySlug);
    chips.push({ id: 'city', label: `City: ${city?.name ?? filters.citySlug}` });
  }

  if (filters.category !== 'all') {
    chips.push({ id: 'category', label: `Category: ${filters.category}` });
  }

  if (priceDataAvailable && filters.budget !== 'all') {
    chips.push({ id: 'budget', label: `Budget: ${BUDGET_LABELS[filters.budget]}` });
  }

  if (filters.sortBy !== 'recent') {
    const isPriceSort = filters.sortBy === 'price-asc' || filters.sortBy === 'price-desc';
    if (!isPriceSort || priceDataAvailable) {
      chips.push({ id: 'sort', label: `Sort: ${SORT_LABELS[filters.sortBy]}` });
    }
  }

  return chips;
}
