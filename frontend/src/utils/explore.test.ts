import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MOCK_AI_DISCOVERY_LAYOUT_CANDIDATES,
  MOCK_CITIES,
  buildInitialLocalPlaces,
} from '../data/mockExploreData';
import {
  countCollectedPlacesForCity,
  countCollectedPlacesForCountry,
  filterCityPlaces,
  filterCollectionPlaces,
  filterDiscoveryPreviewCandidates,
  getCitiesForCountry,
  getRecentlyAddedPlaces,
  getSavedPlaces,
  saveCandidateToCollection,
  togglePlaceSavedState,
} from './explore';

test('initial local places preserve exact factual honesty for Menya Ishii and Machi-Chuka Agattei', () => {
  const places = buildInitialLocalPlaces();
  const menya = places.find((p) => p.id === 'place-menya-ishii');
  const agattei = places.find((p) => p.id === 'place-machi-chuka-agattei');

  assert.ok(menya);
  assert.equal(menya.name, 'Menya Ishii');
  assert.equal(menya.countryName, 'Japan');
  assert.equal(menya.cityName, 'Fukuoka');
  assert.equal(menya.district, 'Hakata');
  assert.equal(menya.address, null);
  assert.equal(menya.openingHours, null);
  assert.equal(menya.menuPriceInfo, null);
  assert.equal(menya.dataOrigin, 'local-collection');

  assert.ok(agattei);
  assert.equal(agattei.name, 'Machi-Chuka Agattei');
  assert.equal(agattei.cityName, 'Kawasaki');
  assert.equal(agattei.district, 'Yako');
  assert.equal(agattei.address, null);
  assert.equal(agattei.dataOrigin, 'local-collection');
});

test('country and city collection counts and city lookup work accurately', () => {
  const places = buildInitialLocalPlaces();
  const japanCities = getCitiesForCountry(MOCK_CITIES, 'japan');
  assert.ok(japanCities.some((c) => c.slug === 'tokyo'));
  assert.ok(japanCities.some((c) => c.slug === 'fukuoka'));
  assert.equal(countCollectedPlacesForCity(places, 'fukuoka'), 1);
  assert.ok(countCollectedPlacesForCountry(places, 'japan') >= 3);
});

test('filterCityPlaces filters by city, category, Other bucket, and query', () => {
  const places = buildInitialLocalPlaces();

  const fukuokaAll = filterCityPlaces(places, 'fukuoka', 'All Places', '');
  assert.equal(fukuokaAll.length, 1);
  assert.equal(fukuokaAll[0].id, 'place-menya-ishii');

  const fukuokaOther = filterCityPlaces(places, 'fukuoka', 'Other', '');
  assert.equal(fukuokaOther.length, 1);

  const tokyoRestaurants = filterCityPlaces(places, 'tokyo', 'Restaurants', 'ramen');
  assert.equal(tokyoRestaurants.length, 1);

  const tokyoCafes = filterCityPlaces(places, 'tokyo', 'Cafes', '');
  assert.equal(tokyoCafes.length, 0);
});

test('filterCollectionPlaces supports country, city, category, and text search', () => {
  const places = buildInitialLocalPlaces();
  const seoulCafes = filterCollectionPlaces(places, {
    countrySlug: 'south-korea',
    citySlug: 'seoul',
    category: 'Cafes',
    query: 'courtyard',
  });
  assert.equal(seoulCafes.length, 1);
  assert.equal(seoulCafes[0].citySlug, 'seoul');
});

test('togglePlaceSavedState and saveCandidateToCollection update state immutably', () => {
  const places = buildInitialLocalPlaces();
  const initialSavedCount = getSavedPlaces(places).length;

  const toggled = togglePlaceSavedState(places, 'place-machi-chuka-agattei');
  assert.equal(getSavedPlaces(toggled).length, initialSavedCount + 1);

  const candidate = MOCK_AI_DISCOVERY_LAYOUT_CANDIDATES[0];
  const withCandidate = saveCandidateToCollection(toggled, candidate);
  assert.ok(withCandidate.some((p) => p.id === candidate.id && p.inCollection && p.isSaved));

  const recent = getRecentlyAddedPlaces(withCandidate, 1);
  assert.equal(recent[0].id, candidate.id);
});

test('filterDiscoveryPreviewCandidates matches keywords gracefully with fallback', () => {
  const seoulMatch = filterDiscoveryPreviewCandidates(
    MOCK_AI_DISCOVERY_LAYOUT_CANDIDATES,
    'aesthetic cafes in Seoul',
  );
  assert.equal(seoulMatch[0].citySlug, 'seoul');

  const fallbackAll = filterDiscoveryPreviewCandidates(
    MOCK_AI_DISCOVERY_LAYOUT_CANDIDATES,
    'completely unrelated zebra query',
  );
  assert.equal(fallbackAll.length, MOCK_AI_DISCOVERY_LAYOUT_CANDIDATES.length);
});
