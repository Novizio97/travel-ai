import type {
  AuthSession,
  ExplorePlace,
  JobRecord,
  KnowledgeItem,
  ReviewItem,
  ShoppingItem,
  SystemStatus,
  TripRecord,
} from '../types/explore';

export interface ImportXlsxResult {
  ok: boolean;
  totalRows: number;
  createdCount: number;
  mergedCount: number;
  reviewCount: number;
  shoppingCreatedCount?: number;
  shoppingMergedCount?: number;
  categoryBreakdown?: Record<string, number>;
  skippedCount: number;
  skippedRows: Array<{ row: number; sheet?: string; name: string; reason: string }>;
  sheetSummaries?: Array<{ sheet: string; kind?: string; created: number; merged: number; skipped: number }>;
  importedPlaceIds: string[];
  detectedColumns: string[];
}

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const headers = new Headers(init?.headers || {});
  if (!(init?.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  const resp = await fetch(path, {
    credentials: 'same-origin',
    ...init,
    headers,
  });
  const text = await resp.text();
  let data: Record<string, unknown> = {};
  if (text) {
    try {
      data = JSON.parse(text) as Record<string, unknown>;
    } catch {
      data = { detail: text };
    }
  }
  if (!resp.ok) {
    const detail =
      typeof data.detail === 'string'
        ? data.detail
        : `Request gagal (${resp.status})`;
    throw new ApiError(resp.status, detail);
  }
  return data as T;
}

export const travelApi = {
  // Auth
  getSession: () => apiFetch<AuthSession>('/api/auth/session'),
  login: (pin: string, actorLabel: string) =>
    apiFetch<{ authenticated: boolean; actorLabel: string; expiresAt: string }>(
      '/api/auth/login',
      {
        method: 'POST',
        body: JSON.stringify({ pin, actorLabel }),
      },
    ),
  logout: () => apiFetch<{ authenticated: boolean }>('/api/auth/logout', { method: 'POST' }),

  // System & Backup
  getSystemStatus: () => apiFetch<SystemStatus>('/api/system/status'),
  updateAutoEnrich: (payload: {
    enabled?: boolean;
    intervalMinutes?: number;
    batchSize?: number;
  }) =>
    apiFetch<NonNullable<SystemStatus['autoEnrich']>>('/api/system/auto-enrich', {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  runAutoEnrichNow: () =>
    apiFetch<{ job: JobRecord }>('/api/system/auto-enrich/run-now', { method: 'POST' }),
  triggerBackup: () =>
    apiFetch<{ ok: boolean; backupFile: string; sizeBytes: number; prunedCount: number }>(
      '/api/system/backup',
      { method: 'POST' },
    ),

  // Places
  listPlaces: async (): Promise<ExplorePlace[]> => {
    const res = await apiFetch<{ places: ExplorePlace[] }>('/api/places');
    return res.places;
  },
  getPlace: async (id: string): Promise<ExplorePlace> => {
    const res = await apiFetch<{ place: ExplorePlace }>(`/api/places/${encodeURIComponent(id)}`);
    return res.place;
  },
  createPlace: (payload: Record<string, unknown>) =>
    apiFetch<{ action: string; place: ExplorePlace; reviewItemId?: string | null }>('/api/places', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updatePlace: async (id: string, payload: Record<string, unknown>): Promise<ExplorePlace> => {
    const res = await apiFetch<{ place: ExplorePlace }>(`/api/places/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
    return res.place;
  },
  toggleSavePlace: async (id: string): Promise<ExplorePlace> => {
    const res = await apiFetch<{ place: ExplorePlace }>(
      `/api/places/${encodeURIComponent(id)}/save`,
      { method: 'PATCH' },
    );
    return res.place;
  },
  addPlaceSource: async (
    id: string,
    payload: { platform?: string; label: string; url?: string | null; note?: string | null },
  ): Promise<ExplorePlace> => {
    const res = await apiFetch<{ place: ExplorePlace }>(
      `/api/places/${encodeURIComponent(id)}/sources`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
    );
    return res.place;
  },
  geocodePlace: (id: string) =>
    apiFetch<{ found: boolean; message?: string; attribution?: string; place: ExplorePlace }>(
      `/api/places/${encodeURIComponent(id)}/geocode`,
      { method: 'POST' },
    ),
  fetchPlaceImage: (id: string) =>
    apiFetch<{ found: boolean; message?: string; sourceNote?: string; place: ExplorePlace }>(
      `/api/places/${encodeURIComponent(id)}/fetch-image`,
      { method: 'POST' },
    ),
  uploadPlaceImage: async (id: string, file: File): Promise<ExplorePlace> => {
    const fd = new FormData();
    fd.append('file', file);
    const res = await apiFetch<{ place: ExplorePlace }>(
      `/api/places/${encodeURIComponent(id)}/upload-image`,
      {
        method: 'POST',
        body: fd,
      },
    );
    return res.place;
  },
  fetchPlaceImagesBatch: (limit = 12) =>
    apiFetch<{ job: JobRecord }>('/api/places/fetch-images-batch', {
      method: 'POST',
      body: JSON.stringify({ limit }),
    }),
  enrichPlace: (id: string) =>
    apiFetch<{ updatedFields: string[]; sourcesUsed: string[]; place: ExplorePlace }>(
      `/api/places/${encodeURIComponent(id)}/enrich`,
      { method: 'POST' },
    ),
  enrichPlacesBatch: (limit = 6) =>
    apiFetch<{ job: JobRecord }>('/api/places/enrich-batch', {
      method: 'POST',
      body: JSON.stringify({ limit }),
    }),
  deletePlace: (id: string, confirmName: string) =>
    apiFetch<{ deleted: boolean; name: string }>(`/api/places/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      body: JSON.stringify({ confirmName }),
    }),

  // AI & Jobs
  startDiscovery: (query: string) =>
    apiFetch<{ job: JobRecord }>('/api/ai/discover', {
      method: 'POST',
      body: JSON.stringify({ query }),
    }),
  startExtract: (text: string, url: string) =>
    apiFetch<{ job: JobRecord }>('/api/ai/extract', {
      method: 'POST',
      body: JSON.stringify({ text, url }),
    }),
  uploadImage: (file: File, caption: string) => {
    const fd = new FormData();
    fd.append('file', file);
    fd.append('caption', caption);
    return apiFetch<{ job: JobRecord }>('/api/ai/upload/image', {
      method: 'POST',
      body: fd,
    });
  },
  uploadAudio: (file: File) => {
    const fd = new FormData();
    fd.append('file', file);
    return apiFetch<{ job: JobRecord }>('/api/ai/upload/audio', {
      method: 'POST',
      body: fd,
    });
  },
  getJob: async (jobId: string): Promise<JobRecord> => {
    const res = await apiFetch<{ job: JobRecord }>(`/api/jobs/${encodeURIComponent(jobId)}`);
    return res.job;
  },
  listJobs: async (): Promise<{ jobs: JobRecord[]; activeJobId: string | null }> =>
    apiFetch<{ jobs: JobRecord[]; activeJobId: string | null }>('/api/jobs'),
  cancelJob: (jobId: string) =>
    apiFetch<{ job: JobRecord }>(`/api/jobs/${encodeURIComponent(jobId)}/cancel`, {
      method: 'POST',
    }),

  // Trips & Itinerary
  listTrips: async (): Promise<TripRecord[]> => {
    const res = await apiFetch<{ trips: TripRecord[] }>('/api/trips');
    return res.trips;
  },
  createTrip: async (payload: Record<string, unknown>): Promise<TripRecord> => {
    const res = await apiFetch<{ trip: TripRecord }>('/api/trips', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    return res.trip;
  },
  deleteTrip: (tripId: string) =>
    apiFetch<{ deleted: boolean }>(`/api/trips/${encodeURIComponent(tripId)}`, {
      method: 'DELETE',
    }),
  updateTripDayCity: async (
    tripId: string,
    dayNumber: number,
    dayCity: string,
  ): Promise<TripRecord> => {
    const res = await apiFetch<{ trip: TripRecord }>(
      `/api/trips/${encodeURIComponent(tripId)}/days/${dayNumber}`,
      {
        method: 'PATCH',
        body: JSON.stringify({ dayCity }),
      },
    );
    return res.trip;
  },
  generateTripDay: (tripId: string, dayNumber: number, targetStops = 4) =>
    apiFetch<{ job: JobRecord }>(
      `/api/trips/${encodeURIComponent(tripId)}/days/${dayNumber}/generate`,
      {
        method: 'POST',
        body: JSON.stringify({ targetStops }),
      },
    ),
  addItineraryItem: async (
    tripId: string,
    dayNumber: number,
    payload: { placeId: string; startTime?: string; durationMinutes?: number; notes?: string; preventTripDuplicate?: boolean },
  ): Promise<TripRecord> => {
    const res = await apiFetch<{ trip: TripRecord }>(
      `/api/trips/${encodeURIComponent(tripId)}/days/${dayNumber}/items`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
    );
    return res.trip;
  },
  updateItineraryItem: async (
    tripId: string,
    dayNumber: number,
    itemId: string,
    payload: Record<string, unknown>,
  ): Promise<TripRecord> => {
    const res = await apiFetch<{ trip: TripRecord }>(
      `/api/trips/${encodeURIComponent(tripId)}/days/${dayNumber}/items/${encodeURIComponent(itemId)}`,
      {
        method: 'PATCH',
        body: JSON.stringify(payload),
      },
    );
    return res.trip;
  },
  deleteItineraryItem: async (
    tripId: string,
    dayNumber: number,
    itemId: string,
  ): Promise<TripRecord> => {
    const res = await apiFetch<{ trip: TripRecord }>(
      `/api/trips/${encodeURIComponent(tripId)}/days/${dayNumber}/items/${encodeURIComponent(itemId)}`,
      { method: 'DELETE' },
    );
    return res.trip;
  },

  // Shopping
  listShopping: async (): Promise<ShoppingItem[]> => {
    const res = await apiFetch<{ items: ShoppingItem[] }>('/api/shopping');
    return res.items;
  },
  createShoppingItem: async (payload: Record<string, unknown>): Promise<ShoppingItem> => {
    const res = await apiFetch<{ item: ShoppingItem }>('/api/shopping', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    return res.item;
  },
  updateShoppingItem: async (
    id: string,
    payload: Record<string, unknown>,
  ): Promise<ShoppingItem> => {
    const res = await apiFetch<{ item: ShoppingItem }>(`/api/shopping/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
    return res.item;
  },
  deleteShoppingItem: (id: string) =>
    apiFetch<{ deleted: boolean }>(`/api/shopping/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),
  enrichShoppingItem: (id: string) =>
    apiFetch<{
      updatedFields: string[];
      sourcesUsed: string[];
      modelUsed?: string;
      item: ShoppingItem;
    }>(`/api/shopping/${encodeURIComponent(id)}/enrich`, { method: 'POST' }),
  extractShoppingFromLink: (url: string, text = '') =>
    apiFetch<{
      ok: boolean;
      needsClarification?: boolean;
      message?: string;
      modelUsed?: string;
      draft: {
        itemName: string;
        countryName: string;
        storeName: string;
        estimatedPrice: string;
        notes: string;
      } | null;
    }>('/api/shopping/extract-link', {
      method: 'POST',
      body: JSON.stringify({ url, text }),
    }),
  importShoppingXlsx: (file: File, defaultCountry = 'Japan') => {
    const fd = new FormData();
    fd.append('file', file);
    fd.append('defaultCountry', defaultCountry);
    return apiFetch<{
      ok: boolean;
      sheets: string[];
      createdCount: number;
      mergedCount: number;
      skippedCount: number;
    }>('/api/shopping/import-xlsx', {
      method: 'POST',
      body: fd,
    });
  },
  getCurrencyRates: (refresh = false) =>
    apiFetch<{
      live: boolean;
      source: string;
      updatedAt: string;
      idrPerUnit: Record<string, number>;
    }>(`/api/currency/rates?refresh=${refresh ? 'true' : 'false'}`),

  // Knowledge & Reviews & Telegram Drafts
  listKnowledge: async (): Promise<KnowledgeItem[]> => {
    const res = await apiFetch<{ items: KnowledgeItem[] }>('/api/knowledge');
    return res.items;
  },
  createKnowledge: async (payload: Record<string, unknown>): Promise<KnowledgeItem> => {
    const res = await apiFetch<{ item: KnowledgeItem }>('/api/knowledge', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    return res.item;
  },
  updateKnowledge: async (id: string, payload: Record<string, unknown>): Promise<KnowledgeItem> => {
    const res = await apiFetch<{ item: KnowledgeItem }>(
      `/api/knowledge/${encodeURIComponent(id)}`,
      {
        method: 'PATCH',
        body: JSON.stringify(payload),
      },
    );
    return res.item;
  },
  decideKnowledge: async (id: string, decision: 'approved' | 'rejected'): Promise<KnowledgeItem> => {
    const res = await apiFetch<{ item: KnowledgeItem }>(
      `/api/knowledge/${encodeURIComponent(id)}/decide`,
      {
        method: 'POST',
        body: JSON.stringify({ decision }),
      },
    );
    return res.item;
  },
  listReviews: async (status = 'pending'): Promise<ReviewItem[]> => {
    const res = await apiFetch<{ reviews: ReviewItem[] }>(
      `/api/reviews?status=${encodeURIComponent(status)}`,
    );
    return res.reviews;
  },
  resolveReview: (id: string, action: 'approve' | 'reject' | 'merge', note = '') =>
    apiFetch<{ id: string; status: string }>(`/api/reviews/${encodeURIComponent(id)}/resolve`, {
      method: 'POST',
      body: JSON.stringify({ action, note }),
    }),
  listTelegramDrafts: async () => {
    const res = await apiFetch<{ drafts: Array<Record<string, unknown>> }>('/api/telegram/drafts');
    return res.drafts;
  },

  exportExcelUrl: '/api/export/places.xlsx',
  importPlacesXlsx: (
    file: File,
    opts?: { markSaved?: boolean; defaultCountry?: string; defaultCity?: string },
  ) => {
    const fd = new FormData();
    fd.append('file', file);
    fd.append('markSaved', String(Boolean(opts?.markSaved)));
    if (opts?.defaultCountry) fd.append('defaultCountry', opts.defaultCountry);
    if (opts?.defaultCity) fd.append('defaultCity', opts.defaultCity);
    return apiFetch<ImportXlsxResult>('/api/places/import-xlsx', {
      method: 'POST',
      body: fd,
    });
  },
};

export async function pollJobUntilDone(
  jobId: string,
  onTick?: (job: JobRecord) => void,
  timeoutMs = 140_000,
): Promise<JobRecord> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const job = await travelApi.getJob(jobId);
    onTick?.(job);
    if (job.status === 'succeeded' || job.status === 'failed' || job.status === 'cancelled') {
      return job;
    }
    await new Promise((r) => window.setTimeout(r, 900));
  }
  throw new Error('Timeout menunggu antrean AI lokal selesai.');
}
