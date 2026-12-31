import type {
  CityFilterCategory,
  CityItem,
  CountryItem,
  ExploreCategory,
  ExplorePlace,
} from '../types/explore';

export function normalizeQuery(value: string): string {
  return value.trim().toLowerCase();
}

export function countCollectedPlacesForCountry(
  places: ExplorePlace[],
  countrySlug: string,
): number {
  return places.filter((p) => p.inCollection && p.countrySlug === countrySlug).length;
}

export function countCollectedPlacesForCity(
  places: ExplorePlace[],
  citySlug: string,
): number {
  return places.filter((p) => p.inCollection && p.citySlug === citySlug).length;
}

export function getCitiesForCountry(
  cities: CityItem[],
  countrySlug: string,
): CityItem[] {
  return cities.filter((city) => city.countrySlug === countrySlug);
}

export function getCountryBySlug(
  countries: CountryItem[],
  countrySlug: string,
): CountryItem | null {
  return countries.find((c) => c.slug === countrySlug) ?? null;
}

export function getCityBySlug(cities: CityItem[], citySlug: string): CityItem | null {
  return cities.find((c) => c.slug === citySlug) ?? null;
}

export function getRecentlyAddedPlaces(
  places: ExplorePlace[],
  limit = 6,
): ExplorePlace[] {
  return places
    .filter((p) => p.inCollection)
    .sort((a, b) => b.addedOrder - a.addedOrder)
    .slice(0, limit);
}

export function getSavedPlaces(places: ExplorePlace[]): ExplorePlace[] {
  return places
    .filter((p) => p.isSaved)
    .sort((a, b) => b.addedOrder - a.addedOrder);
}

export function filterCityPlaces(
  places: ExplorePlace[],
  citySlug: string,
  category: CityFilterCategory,
  query: string,
): ExplorePlace[] {
  const q = normalizeQuery(query);
  return places.filter((place) => {
    if (!place.inCollection) return false;
    if (place.citySlug !== citySlug) return false;

    if (category !== 'All Places') {
      if (category === 'Other') {
        const isOther =
          place.category === null ||
          place.category === 'Other' ||
          place.category === 'Local Experiences';
        if (!isOther) return false;
      } else if (place.category !== category) {
        return false;
      }
    }

    if (q.length > 0) {
      const haystack = [
        place.name,
        place.category ?? '',
        place.district ?? '',
        place.shortDescription ?? '',
        place.description ?? '',
        ...place.sources.map((s) => s.platform),
      ]
        .join(' ')
        .toLowerCase();
      if (!haystack.includes(q)) return false;
    }

    return true;
  });
}

export function filterCollectionPlaces(
  places: ExplorePlace[],
  filters: {
    countrySlug: string;
    citySlug: string;
    category: 'all' | ExploreCategory;
    query: string;
  },
): ExplorePlace[] {
  const q = normalizeQuery(filters.query);
  return places
    .filter((place) => {
      if (!place.inCollection) return false;
      if (filters.countrySlug !== 'all' && place.countrySlug !== filters.countrySlug) {
        return false;
      }
      if (filters.citySlug !== 'all' && place.citySlug !== filters.citySlug) {
        return false;
      }
      if (filters.category !== 'all' && place.category !== filters.category) {
        return false;
      }
      if (q.length > 0) {
        const haystack = [
          place.name,
          place.countryName,
          place.cityName,
          place.district ?? '',
          place.category ?? '',
          place.shortDescription ?? '',
        ]
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    })
    .sort((a, b) => b.addedOrder - a.addedOrder);
}

export function togglePlaceSavedState(
  places: ExplorePlace[],
  placeId: string,
): ExplorePlace[] {
  return places.map((place) =>
    place.id === placeId ? { ...place, isSaved: !place.isSaved } : place,
  );
}

export function saveCandidateToCollection(
  places: ExplorePlace[],
  candidate: ExplorePlace,
): ExplorePlace[] {
  const existing = places.find((p) => p.id === candidate.id);
  const nextOrder = places.reduce((max, p) => Math.max(max, p.addedOrder), 100) + 1;
  if (existing) {
    return places.map((p) =>
      p.id === candidate.id
        ? { ...p, inCollection: true, isSaved: true }
        : p,
    );
  }
  return [
    {
      ...candidate,
      inCollection: true,
      isSaved: true,
      addedAtLabel: 'Saved from AI Discovery Preview',
      addedOrder: nextOrder,
    },
    ...places,
  ];
}

export function filterDiscoveryPreviewCandidates(
  candidates: ExplorePlace[],
  query: string,
): ExplorePlace[] {
  const q = normalizeQuery(query);
  if (!q) return candidates;
  const matched = candidates.filter((item) => {
    const haystack = [
      item.name,
      item.cityName,
      item.countryName,
      item.category ?? '',
      item.shortDescription ?? '',
    ]
      .join(' ')
      .toLowerCase();
    return q.split(/\s+/).some((word) => word.length > 2 && haystack.includes(word));
  });
  return matched.length > 0 ? matched : candidates;
}
