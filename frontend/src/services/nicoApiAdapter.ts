import { buildInitialLocalPlaces } from '../data/mockExploreData';
import type { ExplorePlace, NicoEndpointSpec } from '../types/explore';

const STORAGE_KEY_PLACES = 'nico_ai_explore_places_v1';

/**
 * Phase 4 Integration Blueprint:
 * Explicit contract mapping frontend views to the future local NICO AI backend.
 * No API keys or external secrets are stored or requested in the frontend.
 */
export const NICO_API_ENDPOINTS: NicoEndpointSpec[] = [
  {
    id: 'ep-places-list',
    method: 'GET',
    path: '/api/places',
    purpose: 'Fetch personal collection places with country, city, category, and search params.',
    status: 'local-fallback',
    consumer: 'Explore, My Collection, City Detail',
  },
  {
    id: 'ep-place-detail',
    method: 'GET',
    path: '/api/places/:id',
    purpose: 'Hydrate full place gallery, opening hours, menu/price notes, coordinates, and sources.',
    status: 'local-fallback',
    consumer: 'Place Detail',
  },
  {
    id: 'ep-collection-save',
    method: 'POST',
    path: '/api/collection/places',
    purpose: 'Persist a newly discovered or favorited place into the local TRAVEL AI database.',
    status: 'local-fallback',
    consumer: 'Place Card, Place Detail, AI Discovery',
  },
  {
    id: 'ep-collection-toggle-save',
    method: 'PATCH',
    path: '/api/places/:id/save',
    purpose: 'Toggle Saved Places bookmark state across devices on the local network.',
    status: 'local-fallback',
    consumer: 'Saved Places, Place Card',
  },
  {
    id: 'ep-ai-discover',
    method: 'POST',
    path: '/api/ai/discover',
    purpose: 'Run local-first TRAVEL AI place discovery with grounded source citations.',
    status: 'ready-for-backend',
    consumer: 'AI Discovery, Explore Hero Search',
  },
];

export const NICO_BACKEND_STATUS = {
  connected: false,
  modeLabel: 'Frontend UI Preview + Local Storage',
  discoveryEndpoint: 'POST /api/ai/discover',
  summary:
    'No live TRAVEL AI backend server is attached in this workspace yet. Collection saves persist locally in browser storage; AI Discovery displays integration status and optional static layout preview.',
} as const;

export function loadPersistedExplorePlaces(): ExplorePlace[] {
  const fallback = buildInitialLocalPlaces();
  if (typeof window === 'undefined') {
    return fallback;
  }
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY_PLACES);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed) || parsed.length === 0) {
      return fallback;
    }
    return (parsed as ExplorePlace[]).map((place) =>
      place.dataOrigin === 'design-preview'
        ? {
            ...place,
            shortDescription: place.shortDescription
              ? place.shortDescription.replace(/NICO AI/g, 'TRAVEL AI')
              : null,
            description: place.description
              ? place.description.replace(/NICO AI/g, 'TRAVEL AI')
              : null,
          }
        : place,
    );
  } catch {
    return fallback;
  }
}

export function persistExplorePlaces(places: ExplorePlace[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY_PLACES, JSON.stringify(places));
  } catch {
    // Ignore quota/storage errors in restricted preview sandboxes
  }
}

export function resetPersistedExplorePlaces(): ExplorePlace[] {
  const fresh = buildInitialLocalPlaces();
  persistExplorePlaces(fresh);
  return fresh;
}
