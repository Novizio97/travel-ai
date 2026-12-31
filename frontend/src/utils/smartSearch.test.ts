import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MOCK_CITIES,
  MOCK_COUNTRIES,
  buildInitialLocalPlaces,
} from '../data/mockExploreData';
import type { ExplorePlace } from '../types/explore';
import {
  DEFAULT_SMART_FILTER_STATE,
  buildActiveFilterChips,
  extractVerifiedPriceScore,
  filterAndSortPlaces,
  getCascadingCityOptions,
  hasAnyActiveSmartFilter,
  hasAvailablePriceData,
  resolveVerifiedBudgetTier,
} from './smartSearch';

test('smart search finds places across restaurant, cafe, shopping, attraction, city, country, and multi-token queries', () => {
  const places = buildInitialLocalPlaces();

  // Restaurant name
  const menya = filterAndSortPlaces(places, { ...DEFAULT_SMART_FILTER_STATE, query: 'Menya Ishii' });
  assert.equal(menya.length, 1);
  assert.equal(menya[0].id, 'place-menya-ishii');

  // Cafe search
  const cafes = filterAndSortPlaces(places, { ...DEFAULT_SMART_FILTER_STATE, query: 'cafe' });
  assert.ok(cafes.some((p) => p.citySlug === 'seoul' && p.category === 'Cafes'));

  // Shopping destination
  const shopping = filterAndSortPlaces(places, { ...DEFAULT_SMART_FILTER_STATE, query: 'shopping' });
  assert.ok(shopping.some((p) => p.citySlug === 'singapore' && p.category === 'Shopping'));

  // Attraction
  const attractions = filterAndSortPlaces(places, {
    ...DEFAULT_SMART_FILTER_STATE,
    query: 'attractions',
  });
  assert.ok(attractions.some((p) => p.category === 'Attractions'));

  // City name
  const fukuoka = filterAndSortPlaces(places, { ...DEFAULT_SMART_FILTER_STATE, query: 'Fukuoka' });
  assert.equal(fukuoka.length, 1);
  assert.equal(fukuoka[0].citySlug, 'fukuoka');

  // Country name
  const japan = filterAndSortPlaces(places, { ...DEFAULT_SMART_FILTER_STATE, query: 'Japan' });
  assert.equal(japan.length, 4);

  // Multi-token search (country + keyword)
  const japanRamen = filterAndSortPlaces(places, {
    ...DEFAULT_SMART_FILTER_STATE,
    query: 'japan ramen',
  });
  assert.equal(japanRamen.length, 1);
  assert.equal(japanRamen[0].citySlug, 'tokyo');

  // Non-matching query returns empty array
  const none = filterAndSortPlaces(places, {
    ...DEFAULT_SMART_FILTER_STATE,
    query: 'nonexistent-destination-xyz',
  });
  assert.equal(none.length, 0);
});

test('combining country, city, category, and search filters narrows results accurately', () => {
  const places = buildInitialLocalPlaces();

  const japanTokyoRestaurants = filterAndSortPlaces(places, {
    ...DEFAULT_SMART_FILTER_STATE,
    countrySlug: 'japan',
    citySlug: 'tokyo',
    category: 'Restaurants',
    query: 'ramen',
  });
  assert.equal(japanTokyoRestaurants.length, 1);
  assert.equal(japanTokyoRestaurants[0].id, 'preview-tokyo-ramen-alley');

  // Mismatched city + category yields empty result
  const japanTokyoCafes = filterAndSortPlaces(places, {
    ...DEFAULT_SMART_FILTER_STATE,
    countrySlug: 'japan',
    citySlug: 'tokyo',
    category: 'Cafes',
  });
  assert.equal(japanTokyoCafes.length, 0);

  // Cascading city options narrow properly by country
  const japanCities = getCascadingCityOptions(MOCK_CITIES, 'japan');
  assert.ok(japanCities.every((c) => c.countrySlug === 'japan'));
  assert.equal(getCascadingCityOptions(MOCK_CITIES, 'all').length, MOCK_CITIES.length);
});

test('sorting supports recently added and alphabetical A-Z / Z-A without mutating original array', () => {
  const places = buildInitialLocalPlaces();
  const originalFirstId = places[0].id;

  const recent = filterAndSortPlaces(places, { ...DEFAULT_SMART_FILTER_STATE, sortBy: 'recent' });
  assert.ok(recent[0].addedOrder >= recent[recent.length - 1].addedOrder);

  const asc = filterAndSortPlaces(places, { ...DEFAULT_SMART_FILTER_STATE, sortBy: 'name-asc' });
  for (let i = 1; i < asc.length; i++) {
    assert.ok(asc[i - 1].name.localeCompare(asc[i].name) <= 0);
  }

  const desc = filterAndSortPlaces(places, { ...DEFAULT_SMART_FILTER_STATE, sortBy: 'name-desc' });
  for (let i = 1; i < desc.length; i++) {
    assert.ok(desc[i - 1].name.localeCompare(desc[i].name) >= 0);
  }

  assert.equal(places[0].id, originalFirstId);
});

test('honest price handling hides price controls when default data has no prices, and filters/sorts when real price data exists', () => {
  const defaultPlaces = buildInitialLocalPlaces();
  assert.equal(hasAvailablePriceData(defaultPlaces), false);
  assert.equal(extractVerifiedPriceScore(null), null);
  assert.equal(resolveVerifiedBudgetTier(null), null);

  // With verified price data supplied (e.g., from live backend)
  const pricedPlaces: ExplorePlace[] = [
    { ...defaultPlaces[0], id: 'p-mid', name: 'Mid Spot', menuPriceInfo: '¥2,400' },
    { ...defaultPlaces[1], id: 'p-budget', name: 'Budget Spot', menuPriceInfo: '¥950' },
    { ...defaultPlaces[2], id: 'p-premium', name: 'Premium Spot', menuPriceInfo: '¥8,500' },
    { ...defaultPlaces[3], id: 'p-unpriced', name: 'Unpriced Spot', menuPriceInfo: null },
  ];

  assert.equal(hasAvailablePriceData(pricedPlaces), true);
  assert.equal(resolveVerifiedBudgetTier('¥950'), 'budget');
  assert.equal(resolveVerifiedBudgetTier('¥2,400'), 'moderate');
  assert.equal(resolveVerifiedBudgetTier('¥8,500'), 'premium');

  const budgetOnly = filterAndSortPlaces(pricedPlaces, {
    ...DEFAULT_SMART_FILTER_STATE,
    budget: 'budget',
  });
  assert.deepEqual(
    budgetOnly.map((p) => p.id),
    ['p-budget'],
  );

  const sortedLowToHigh = filterAndSortPlaces(pricedPlaces, {
    ...DEFAULT_SMART_FILTER_STATE,
    sortBy: 'price-asc',
  });
  assert.deepEqual(
    sortedLowToHigh.map((p) => p.id),
    ['p-budget', 'p-mid', 'p-premium', 'p-unpriced'],
  );

  const sortedHighToLow = filterAndSortPlaces(pricedPlaces, {
    ...DEFAULT_SMART_FILTER_STATE,
    sortBy: 'price-desc',
  });
  assert.deepEqual(
    sortedHighToLow.map((p) => p.id),
    ['p-premium', 'p-mid', 'p-budget', 'p-unpriced'],
  );
});

test('active filter chips and active-state helper reflect applied filters cleanly', () => {
  assert.equal(hasAnyActiveSmartFilter(DEFAULT_SMART_FILTER_STATE, true), false);

  const activeState = {
    query: 'ramen',
    countrySlug: 'japan',
    citySlug: 'tokyo',
    category: 'Restaurants' as const,
    budget: 'all' as const,
    sortBy: 'name-asc' as const,
  };

  assert.equal(hasAnyActiveSmartFilter(activeState, true), true);

  const chips = buildActiveFilterChips(activeState, MOCK_COUNTRIES, MOCK_CITIES, false);
  assert.deepEqual(
    chips.map((c) => c.id),
    ['query', 'country', 'city', 'category', 'sort'],
  );
  assert.equal(chips[1].label, 'Country: Japan');
  assert.equal(chips[2].label, 'City: Tokyo');
});
