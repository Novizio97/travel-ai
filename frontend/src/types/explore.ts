export type ExploreNavTab =
  | 'explore'
  | 'collection'
  | 'discovery'
  | 'saved'
  | 'trips'
  | 'shopping'
  | 'knowledge';

export type ExploreRoute =
  | { view: 'explore'; countrySlug?: string | null; category?: ExploreCategory | null }
  | { view: 'city'; citySlug: string }
  | {
      view: 'place';
      placeId: string;
      returnTo?: 'explore' | 'city' | 'collection' | 'saved' | 'discovery' | 'trips';
      returnCitySlug?: string;
    }
  | { view: 'collection' }
  | { view: 'discovery'; initialQuery?: string }
  | { view: 'saved' }
  | { view: 'trips' }
  | { view: 'shopping' }
  | { view: 'knowledge' };

export type ExploreCategory =
  | 'Restaurants'
  | 'Cafes'
  | 'Shopping'
  | 'Attractions'
  | 'Local Experiences'
  | 'Hotel'
  | 'Other';

export type CityFilterCategory =
  | 'All Places'
  | 'Restaurants'
  | 'Cafes'
  | 'Shopping'
  | 'Attractions'
  | 'Hotel'
  | 'Other';

export type SourcePlatform = 'TikTok' | 'Instagram' | 'Telegram' | 'Website' | 'Manual';

export interface SourceReference {
  id: string;
  platform: SourcePlatform;
  label: string;
  url: string | null;
  canonicalUrl?: string | null;
  note?: string | null;
  strength?: 'strong' | 'clue' | 'manual';
  fetchedAt?: string | null;
}

export interface FieldProvenance {
  id: string;
  fieldName: string;
  valueSnapshot: string | null;
  sourceType: string;
  sourceUrl: string | null;
  confidence: number;
  verified: boolean;
  checkedAt: string;
  updatedBy: string;
}

export interface PlaceCoordinates {
  lat: number;
  lng: number;
}

export interface ExplorePlace {
  id: string;
  name: string;
  category: ExploreCategory | null;
  foodType?: string | null;
  countrySlug: string;
  countryName: string;
  citySlug: string;
  cityName: string;
  district: string | null;
  shortDescription: string | null;
  description: string | null;
  address: string | null;
  openingHours: string | null;
  menuPriceInfo: string | null;
  priceRange?: string | null;
  reservationRequired?: 'unknown' | 'yes' | 'no';
  coordinates: PlaceCoordinates | null;
  mapsUrl: string | null;
  coverImage: string;
  galleryImages: string[];
  sources: SourceReference[];
  provenance?: FieldProvenance[];
  inCollection: boolean;
  isSaved: boolean;
  verificationStatus?: 'verified' | 'needs_clarification' | 'needs_review';
  lastCheckedAt?: string | null;
  addedAtLabel: string;
  addedOrder: number;
  dataOrigin: 'local-collection' | 'design-preview';
}

export interface CountryItem {
  slug: string;
  name: string;
  regionLabel: string;
  shortDescription: string;
  coverImage: string;
  featuredCitySlugs: string[];
}

export interface CityItem {
  slug: string;
  name: string;
  countrySlug: string;
  countryName: string;
  shortIntro: string;
  coverImage: string;
  isPopularExample: boolean;
}

export interface DiscoveryPromptItem {
  id: string;
  query: string;
  cityHint: string;
  categoryHint: ExploreCategory;
}

export interface NicoEndpointSpec {
  id: string;
  method: 'GET' | 'POST' | 'PATCH' | 'DELETE';
  path: string;
  purpose: string;
  status: 'ready-for-backend' | 'local-fallback' | 'connected';
  consumer: string;
}

export type ThemeMode = 'dark' | 'light';

export interface AuthSession {
  authenticated: boolean;
  pinConfigured: boolean;
  actorLabel: string | null;
  expiresAt?: string | null;
}

export interface ItineraryStop {
  id: string;
  tripDayId: string;
  placeId: string;
  placeName: string;
  placeCategory: string | null;
  placeCity: string;
  placeCountry: string;
  placeDistrict: string | null;
  placeAddress: string | null;
  placeOpeningHours: string | null;
  coordinates: PlaceCoordinates | null;
  sortOrder: number;
  startTime: string;
  endTime: string;
  durationMinutes: number;
  locked: boolean;
  notes: string;
  routeUrl: string | null;
  travelTimeNote: string;
  hoursNote: string;
}

export interface TripDay {
  id: string;
  dayNumber: number;
  tripDate: string;
  themeNote: string;
  dayCity?: string;
  items: ItineraryStop[];
}

export interface TripRecord {
  id: string;
  name: string;
  countryName: string;
  cityName: string;
  cities?: string[];
  startDate: string;
  endDate: string;
  hotelName: string | null;
  hotelAddress: string | null;
  travelersCount: number;
  preferences: string;
  notes: string;
  days: TripDay[];
  createdBy: string;
  createdAt: string;
}

export interface ShoppingItem {
  id: string;
  tripId: string | null;
  itemName: string;
  countryName: string;
  storeName: string;
  estimatedPrice: string;
  forWhom: string;
  status: 'planned' | 'bought' | 'skipped';
  notes: string;
  createdBy: string;
  createdAt: string;
}

export interface KnowledgeVersion {
  id: string;
  versionNum: number;
  title: string;
  content: string;
  sourceLabel: string;
  sourceUrl: string | null;
  sourceType: string;
  changeReason: string | null;
  changedBy: string;
  createdAt: string;
}

export interface KnowledgeItem {
  id: string;
  topic: string;
  title: string;
  content: string;
  sourceLabel: string;
  sourceUrl: string | null;
  sourceType: 'web' | 'user' | 'ai_proposal';
  status: 'proposed' | 'approved' | 'rejected' | 'conflict';
  confidence: number;
  activeVersion: number;
  lastCheckedAt: string;
  createdBy: string;
  approvedBy: string | null;
  approvedAt: string | null;
  linkedPlaces: Array<{ id: string; name: string; cityName: string; countryName: string }>;
  versions: KnowledgeVersion[];
}

interface ReviewBranch {
  id: string;
  name: string;
  address: string | null;
  city_name: string;
  country_name: string;
  maps_url: string | null;
}

export interface ReviewItem {
  id: string;
  itemType: string;
  status: string;
  targetPlaceId: string | null;
  candidatePlaceId: string | null;
  knowledgeId: string | null;
  title: string;
  summary: string;
  payload: Record<string, unknown>;
  branchComparison?: { existing: ReviewBranch | null; candidate: ReviewBranch | null } | null;
  createdAt: string;
}

export interface JobRecord {
  id: string;
  jobType: string;
  status: 'pending' | 'running' | 'succeeded' | 'failed' | 'cancelled';
  priority: number;
  payload: Record<string, unknown>;
  result: Record<string, unknown> | null;
  errorMessage: string | null;
  modelUsed: string | null;
  fallbackUsed: boolean;
  attempts: number;
  maxAttempts: number;
  createdBy: string;
  createdAt: string;
  startedAt: string | null;
  finishedAt: string | null;
}

export interface SystemStatus {
  connected: boolean;
  localOnly: boolean;
  actorLabel: string;
  counts: {
    places: number;
    savedPlaces: number;
    pendingReviews: number;
    knowledgeApproved: number;
    trips: number;
    shoppingPlanned: number;
    pendingJobs: number;
  };
  ollama: {
    reachable: boolean;
    models: string[];
    routing: Record<string, string>;
  };
  webResearch: {
    enabled: boolean;
    policy: string;
  };
  autoEnrich?: {
    enabled: boolean;
    intervalMinutes: number;
    batchSize: number;
    nextRunInSeconds?: number | null;
    lastRunAt: string | null;
    totalRuns: number;
    totalEnriched: number;
  };
  telegram: {
    configured: boolean;
    status: string;
  };
  backup: {
    dir: string;
    count: number;
    latest: string | null;
    retentionDays: number;
  };
}
