import { useCallback, useEffect, useMemo, useState } from 'react';
import { X } from 'lucide-react';
import { AiDiscoveryView } from './components/explore/AiDiscoveryView';
import { CityDetailView } from './components/explore/CityDetailView';
import { ExploreHomeView } from './components/explore/ExploreHomeView';
import { ExploreNavbar } from './components/explore/ExploreNavbar';
import { ImportXlsxModal } from './components/explore/ImportXlsxModal';
import { IntegrationDrawer } from './components/explore/IntegrationDrawer';
import { KnowledgeReviewView } from './components/explore/KnowledgeReviewView';
import { MyCollectionView } from './components/explore/MyCollectionView';
import { NightFestivalBackgroundLayer } from './components/explore/NightFestivalBackgroundLayer';
import { PinGateScreen } from './components/explore/PinGateScreen';
import { PlaceDetailView } from './components/explore/PlaceDetailView';
import { DeletePlaceDialog, PlaceEditorModal } from './components/explore/PlaceEditorModal';
import { ShoppingListView } from './components/explore/ShoppingListView';
import { SkyBackgroundLayer } from './components/explore/SkyBackgroundLayer';
import { TripsWorkspaceView } from './components/explore/TripsWorkspaceView';
import { MOCK_CITIES } from './data/mockExploreData';
import { ApiError, travelApi } from './services/travelApi';
import type {
  AuthSession,
  CityItem,
  ExploreCategory,
  ExploreNavTab,
  ExplorePlace,
  ExploreRoute,
  ThemeMode,
} from './types/explore';
import { getCityBySlug, getSavedPlaces } from './utils/explore';
import { buildRouteTransitionKey } from './utils/motion';

const THEME_STORAGE_KEY = 'nico_ai_theme_v1';

function resolveInitialTheme(): ThemeMode {
  if (typeof window === 'undefined') return 'dark';
  try {
    const saved = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (saved === 'light' || saved === 'dark') return saved;
  } catch {
    // Fallback to dark primary theme
  }
  return 'dark';
}

export function App() {
  const [theme, setTheme] = useState<ThemeMode>(resolveInitialTheme);
  const [session, setSession] = useState<AuthSession | null>(null);
  const [authLoading, setAuthLoading] = useState(true);

  const [places, setPlaces] = useState<ExplorePlace[]>([]);
  const [pendingReviewsCount, setPendingReviewsCount] = useState(0);
  const [route, setRoute] = useState<ExploreRoute>({
    view: 'explore',
    countrySlug: null,
    category: null,
  });
  const [integrationOpen, setIntegrationOpen] = useState(false);
  const [importModalState, setImportModalState] = useState<{ open: boolean; markSaved: boolean }>({
    open: false,
    markSaved: true,
  });
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingPlace, setEditingPlace] = useState<ExplorePlace | null>(null);
  const [deletingPlace, setDeletingPlace] = useState<ExplorePlace | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // Ignore storage errors
    }
  }, [theme]);

  const loadWorkspaceData = useCallback(async () => {
    try {
      const [fetchedPlaces, status] = await Promise.all([
        travelApi.listPlaces(),
        travelApi.getSystemStatus(),
      ]);
      setPlaces(fetchedPlaces);
      setPendingReviewsCount(status.counts.pendingReviews);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        setSession({ authenticated: false, pinConfigured: true, actorLabel: null });
      }
    }
  }, []);

  useEffect(() => {
    let active = true;
    travelApi
      .getSession()
      .then((sess) => {
        if (!active) return;
        setSession(sess);
        setAuthLoading(false);
        if (sess.authenticated) {
          void loadWorkspaceData();
        }
      })
      .catch(() => {
        if (!active) return;
        setSession({ authenticated: false, pinConfigured: true, actorLabel: null });
        setAuthLoading(false);
      });
    return () => {
      active = false;
    };
  }, [loadWorkspaceData]);

  useEffect(() => {
    if (!toastMessage) return;
    const timer = window.setTimeout(() => setToastMessage(null), 4500);
    return () => window.clearTimeout(timer);
  }, [toastMessage]);

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  }, [
    route.view,
    route.view === 'city' ? route.citySlug : '',
    route.view === 'place' ? route.placeId : '',
  ]);

  const savedCount = useMemo(() => getSavedPlaces(places).length, [places]);
  const routeTransitionKey = useMemo(() => buildRouteTransitionKey(route), [route]);

  const activeNavTab: ExploreNavTab = useMemo(() => {
    if (route.view === 'collection') return 'collection';
    if (route.view === 'discovery') return 'discovery';
    if (route.view === 'saved') return 'saved';
    if (route.view === 'trips') return 'trips';
    if (route.view === 'shopping') return 'shopping';
    if (route.view === 'knowledge') return 'knowledge';
    return 'explore';
  }, [route.view]);

  const activeCity = useMemo<CityItem | null>(() => {
    if (route.view !== 'city') return null;
    const known = getCityBySlug(MOCK_CITIES, route.citySlug);
    if (known) return known;
    const fromPlace = places.find((p) => p.citySlug === route.citySlug);
    if (fromPlace) {
      return {
        slug: fromPlace.citySlug,
        name: fromPlace.cityName,
        countrySlug: fromPlace.countrySlug,
        countryName: fromPlace.countryName,
        shortIntro: `Koleksi tempat tersimpan di ${fromPlace.cityName}, ${fromPlace.countryName}.`,
        coverImage: fromPlace.coverImage,
        isPopularExample: false,
      };
    }
    return MOCK_CITIES[0];
  }, [route, places]);

  const activePlace = useMemo<ExplorePlace | null>(() => {
    if (route.view !== 'place') return null;
    return places.find((p) => p.id === route.placeId) ?? null;
  }, [route, places]);

  const handleNavigateTab = (tab: ExploreNavTab) => {
    if (tab === 'explore') {
      setRoute({ view: 'explore', countrySlug: null, category: null });
    } else if (tab === 'collection') {
      setRoute({ view: 'collection' });
    } else if (tab === 'discovery') {
      setRoute({ view: 'discovery', initialQuery: '' });
    } else if (tab === 'saved') {
      setRoute({ view: 'saved' });
    } else if (tab === 'trips') {
      setRoute({ view: 'trips' });
    } else if (tab === 'shopping') {
      setRoute({ view: 'shopping' });
    } else {
      setRoute({ view: 'knowledge' });
    }
  };

  const handleToggleSavePlace = async (place: ExplorePlace) => {
    const existsInDb = places.some((p) => p.id === place.id);
    try {
      if (!existsInDb) {
        const res = await travelApi.createPlace({ ...place, isSaved: true, sourceType: 'ai_discovery' });
        await loadWorkspaceData();
        setToastMessage(`"${res.place.name}" disimpan ke SQLite & Saved Places.`);
        return;
      }
      const updated = await travelApi.toggleSavePlace(place.id);
      setPlaces((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
      setToastMessage(
        updated.isSaved
          ? `Saved "${updated.name}" to Saved Places.`
          : `Removed "${updated.name}" from Saved Places.`,
      );
    } catch (err) {
      setToastMessage(err instanceof Error ? err.message : 'Gagal memperbarui status simpan.');
    }
  };

  const handleSaveToCollection = async (place: ExplorePlace) => {
    if (place.inCollection && places.some((p) => p.id === place.id)) {
      setToastMessage(`"${place.name}" sudah ada di My Collection.`);
      return;
    }
    try {
      const res = await travelApi.createPlace({
        ...place,
        inCollection: true,
        sourceType: 'ai_discovery',
      });
      await loadWorkspaceData();
      setToastMessage(
        res.action === 'merged_source'
          ? `Sumber ditambahkan ke tempat yang sudah ada: "${res.place.name}".`
          : `Added "${res.place.name}" to My Collection (SQLite).`,
      );
    } catch (err) {
      setToastMessage(err instanceof Error ? err.message : 'Gagal menyimpan ke koleksi.');
    }
  };

  const handleSavePlaceForm = async (payload: Record<string, unknown>, existingId?: string) => {
    if (existingId) {
      const updated = await travelApi.updatePlace(existingId, payload);
      setPlaces((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
      setToastMessage(`Perubahan "${updated.name}" tersimpan.`);
    } else {
      const res = await travelApi.createPlace(payload);
      await loadWorkspaceData();
      setToastMessage(
        res.reviewItemId
          ? `"${res.place.name}" disimpan + kandidat duplikat masuk antrean tinjauan.`
          : `"${res.place.name}" berhasil disimpan ke SQLite lokal.`,
      );
    }
  };

  const handleConfirmDeletePlace = async (placeId: string, confirmName: string) => {
    const res = await travelApi.deletePlace(placeId, confirmName);
    await loadWorkspaceData();
    setRoute({ view: 'collection' });
    setToastMessage(`"${res.name}" dihapus permanen dari database aktif.`);
  };

  const handleLogout = async () => {
    await travelApi.logout();
    setSession({ authenticated: false, pinConfigured: true, actorLabel: null });
    setPlaces([]);
  };

  const handleBackFromPlace = () => {
    if (route.view !== 'place') return;
    if (route.returnTo === 'city' && route.returnCitySlug) {
      setRoute({ view: 'city', citySlug: route.returnCitySlug });
    } else if (route.returnTo === 'collection') {
      setRoute({ view: 'collection' });
    } else if (route.returnTo === 'saved') {
      setRoute({ view: 'saved' });
    } else if (route.returnTo === 'discovery') {
      setRoute({ view: 'discovery', initialQuery: '' });
    } else if (route.returnTo === 'trips') {
      setRoute({ view: 'trips' });
    } else {
      setRoute({ view: 'explore', countrySlug: null, category: null });
    }
  };

  const placeBackLabel = useMemo(() => {
    if (route.view !== 'place') return 'Back to Explore';
    if (route.returnTo === 'city' && route.returnCitySlug) {
      const c = getCityBySlug(MOCK_CITIES, route.returnCitySlug);
      return c ? `Back to ${c.name}` : 'Back to City';
    }
    if (route.returnTo === 'collection') return 'Back to My Collection';
    if (route.returnTo === 'saved') return 'Back to Saved Places';
    if (route.returnTo === 'discovery') return 'Back to AI Discovery';
    if (route.returnTo === 'trips') return 'Back to Trips';
    return 'Back to Explore';
  }, [route]);

  if (authLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#140E13] text-sm text-[#E9DED5]">
        Memeriksa sesi lokal TRAVEL AI...
      </div>
    );
  }

  if (!session?.authenticated) {
    return (
      <PinGateScreen
        theme={theme}
        pinConfigured={session?.pinConfigured ?? true}
        onToggleTheme={() => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))}
        onAuthenticated={(actorLabel) => {
          setSession({ authenticated: true, pinConfigured: true, actorLabel });
          void loadWorkspaceData();
        }}
      />
    );
  }

  return (
    <div className="relative min-h-screen text-[#17324D] transition-colors duration-300 dark:text-[#E9DED5]">
      <SkyBackgroundLayer />
      <NightFestivalBackgroundLayer />

      <ExploreNavbar
        activeTab={activeNavTab}
        savedCount={savedCount}
        pendingReviewCount={pendingReviewsCount}
        actorLabel={session.actorLabel || 'Private Space'}
        theme={theme}
        onNavigateTab={handleNavigateTab}
        onToggleTheme={() => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))}
        onOpenIntegrationDrawer={() => setIntegrationOpen(true)}
        onOpenAddPlace={() => {
          setEditingPlace(null);
          setEditorOpen(true);
        }}
        onLogout={() => void handleLogout()}
      />

      <main className="relative z-10 mx-auto max-w-[1360px] px-4 py-6 sm:px-6 lg:px-10">
        {toastMessage && (
          <div
            role="status"
            aria-live="polite"
            className="animate-toast-enter mb-6 flex items-center justify-between gap-3 rounded-2xl border border-[#9FD0F6] bg-white/95 px-4 py-3 text-xs font-medium text-[#17324D] shadow-[0_8px_24px_rgba(36,99,166,0.12)] backdrop-blur-md dark:border-[#E9DED5]/[0.11] dark:bg-[#191316]/95 dark:text-[#E9DED5]"
          >
            <span>{toastMessage}</span>
            <button
              type="button"
              onClick={() => setToastMessage(null)}
              aria-label="Dismiss notification"
              className="inline-flex h-7 w-7 items-center justify-center rounded-full text-[#58738D] hover:bg-[#E5F4FF] dark:text-[#A6978E] dark:hover:bg-[#261419]"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        )}

        <div key={routeTransitionKey} className="page-transition-enter">
          {route.view === 'explore' && (
            <ExploreHomeView
              places={places}
              selectedCountrySlug={route.countrySlug ?? null}
              selectedCategory={route.category ?? null}
              onSelectCountry={(countrySlug) =>
                setRoute((prev) =>
                  prev.view === 'explore'
                    ? { ...prev, countrySlug }
                    : { view: 'explore', countrySlug, category: null },
                )
              }
              onSelectCategory={(category: ExploreCategory | null) =>
                setRoute((prev) =>
                  prev.view === 'explore'
                    ? { ...prev, category }
                    : { view: 'explore', countrySlug: null, category },
                )
              }
              onOpenCity={(city) => setRoute({ view: 'city', citySlug: city.slug })}
              onOpenPlace={(place) =>
                setRoute({ view: 'place', placeId: place.id, returnTo: 'explore' })
              }
              onToggleSavePlace={(p) => void handleToggleSavePlace(p)}
              onLaunchAiDiscovery={(query) =>
                setRoute({ view: 'discovery', initialQuery: query })
              }
              onOpenCollection={() => setRoute({ view: 'collection' })}
            />
          )}

          {route.view === 'city' && activeCity && (
            <CityDetailView
              city={activeCity}
              places={places}
              onBackToExplore={() =>
                setRoute({ view: 'explore', countrySlug: null, category: null })
              }
              onSelectCountry={(countrySlug) =>
                setRoute({ view: 'explore', countrySlug, category: null })
              }
              onOpenPlace={(place) =>
                setRoute({
                  view: 'place',
                  placeId: place.id,
                  returnTo: 'city',
                  returnCitySlug: activeCity.slug,
                })
              }
              onToggleSavePlace={(p) => void handleToggleSavePlace(p)}
              onAskNicoForCity={(city) =>
                setRoute({
                  view: 'discovery',
                  initialQuery: `Recommend great places to eat and explore in ${city.name}`,
                })
              }
            />
          )}

          {route.view === 'place' && activePlace && (
            <PlaceDetailView
              place={activePlace}
              backLabel={placeBackLabel}
              onBack={handleBackFromPlace}
              onOpenCity={(citySlug) => setRoute({ view: 'city', citySlug })}
              onToggleSave={(p) => void handleToggleSavePlace(p)}
              onSaveToCollection={(p) => void handleSaveToCollection(p)}
              onAskNicoSimilar={(place) =>
                setRoute({
                  view: 'discovery',
                  initialQuery: `Find places similar to ${place.name} in ${place.cityName}`,
                })
              }
              onEditPlace={(place) => {
                setEditingPlace(place);
                setEditorOpen(true);
              }}
              onRequestDeletePlace={(place) => setDeletingPlace(place)}
              onPlaceUpdated={(updated) =>
                setPlaces((prev) => prev.map((p) => (p.id === updated.id ? updated : p)))
              }
              onToast={setToastMessage}
            />
          )}

          {(route.view === 'collection' || route.view === 'saved') && (
            <MyCollectionView
              mode={route.view}
              places={places}
              onOpenPlace={(place) =>
                setRoute({ view: 'place', placeId: place.id, returnTo: route.view })
              }
              onToggleSavePlace={(p) => void handleToggleSavePlace(p)}
              onNavigateExplore={() =>
                setRoute({ view: 'explore', countrySlug: null, category: null })
              }
              onNavigateDiscovery={() => setRoute({ view: 'discovery', initialQuery: '' })}
              onOpenAddPlace={() => {
                setEditingPlace(null);
                setEditorOpen(true);
              }}
              onOpenImportXlsx={(defaultMarkSaved) =>
                setImportModalState({ open: true, markSaved: defaultMarkSaved })
              }
            />
          )}

          {route.view === 'discovery' && (
            <AiDiscoveryView
              key={route.initialQuery ?? ''}
              initialQuery={route.initialQuery}
              collectionPlaces={places}
              onOpenPlace={(place) => {
                if (places.some((p) => p.id === place.id)) {
                  setRoute({ view: 'place', placeId: place.id, returnTo: 'discovery' });
                } else {
                  void handleSaveToCollection(place);
                }
              }}
              onToggleSavePlace={(p) => void handleToggleSavePlace(p)}
              onSaveCandidateToCollection={(p) => void handleSaveToCollection(p)}
              onOpenIntegrationDrawer={() => setIntegrationOpen(true)}
              onToast={setToastMessage}
            />
          )}

          {route.view === 'trips' && (
            <TripsWorkspaceView
              places={places}
              onOpenPlaceById={(placeId) =>
                setRoute({ view: 'place', placeId, returnTo: 'trips' })
              }
              onLaunchDiscovery={(query) =>
                setRoute({ view: 'discovery', initialQuery: query })
              }
              onToast={setToastMessage}
            />
          )}

          {route.view === 'shopping' && <ShoppingListView onToast={setToastMessage} />}

          {route.view === 'knowledge' && (
            <KnowledgeReviewView
              onToast={setToastMessage}
              onPlacesChanged={loadWorkspaceData}
            />
          )}
        </div>

        <footer className="mt-8 flex flex-col gap-3 border-t border-[#B8E0FA] pt-6 pb-8 text-xs text-[#4B6B8A] dark:border-[#E9DED5]/[0.09] dark:text-[#8A7B73] sm:flex-row sm:items-center sm:justify-between">
          <p>
            <span className="font-serif font-semibold text-[#17324D] dark:text-[#E9DED5]">
              TRAVEL AI
            </span>{' '}
            · Local-first travel discovery, SQLite catalog &amp; itinerary workspace.
          </p>
          <div className="flex flex-wrap items-center gap-5">
            <button
              type="button"
              onClick={() => setIntegrationOpen(true)}
              className="font-medium text-[#2463A6] transition-colors hover:text-[#17324D] dark:text-[#B4A49B] dark:hover:text-[#C48650]"
            >
              System &amp; API Status
            </button>
            <button
              type="button"
              onClick={() => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))}
              className="font-medium text-[#2463A6] transition-colors hover:text-[#17324D] dark:text-[#B4A49B] dark:hover:text-[#C48650]"
            >
              {theme === 'dark' ? 'Light Mode' : 'Dark Mode'}
            </button>
          </div>
        </footer>
      </main>

      <IntegrationDrawer
        isOpen={integrationOpen}
        onClose={() => setIntegrationOpen(false)}
        onToast={setToastMessage}
      />

      <PlaceEditorModal
        key={editingPlace?.id ?? 'new-place'}
        isOpen={editorOpen}
        initialPlace={editingPlace}
        onClose={() => setEditorOpen(false)}
        onSubmit={handleSavePlaceForm}
      />

      <DeletePlaceDialog
        place={deletingPlace}
        onClose={() => setDeletingPlace(null)}
        onConfirmDelete={handleConfirmDeletePlace}
      />

      <ImportXlsxModal
        key={importModalState.open ? `open-${importModalState.markSaved}` : 'closed'}
        isOpen={importModalState.open}
        defaultMarkSaved={importModalState.markSaved}
        onClose={() => setImportModalState((prev) => ({ ...prev, open: false }))}
        onImported={async (summary) => {
          await loadWorkspaceData();
          setToastMessage(
            `Import .xlsx selesai: ${summary.createdCount} baru, ${summary.mergedCount} digabung, ${summary.skippedCount} dilewati.`,
          );
        }}
      />
    </div>
  );
}

export default App;
