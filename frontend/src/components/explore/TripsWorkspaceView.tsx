import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  Calendar,
  Clock,
  ExternalLink,
  Hotel,
  Lock,
  MapPin,
  Plus,
  RefreshCw,
  Sparkles,
  Trash2,
  Unlock,
  Users,
  X,
} from 'lucide-react';
import { pollJobUntilDone, travelApi } from '../../services/travelApi';
import type { ExplorePlace, TripRecord } from '../../types/explore';

interface TripsWorkspaceViewProps {
  places: ExplorePlace[];
  onOpenPlaceById: (placeId: string) => void;
  onLaunchDiscovery: (query: string) => void;
  onToast: (msg: string) => void;
}

const INPUT_CLASS =
  'w-full rounded-xl border border-[#B8E0FA] bg-white px-3.5 py-2 text-sm text-[#17324D] placeholder:text-[#7A94AE] focus:border-[#2463A6] focus:outline-none dark:border-[#E9DED5]/[0.13] dark:bg-[#120E12] dark:text-[#E9DED5] dark:placeholder:text-[#7A6B64] dark:focus:border-[#C48650]';

export function TripsWorkspaceView({
  places,
  onOpenPlaceById,
  onLaunchDiscovery,
  onToast,
}: TripsWorkspaceViewProps) {
  const [trips, setTrips] = useState<TripRecord[]>([]);
  const [selectedTripId, setSelectedTripId] = useState<string | null>(null);
  const [selectedDayFilter, setSelectedDayFilter] = useState<number | 'all'>('all');
  const [loading, setLoading] = useState(true);
  const [showNewForm, setShowNewForm] = useState(false);

  // Create form state (supports single-city AND multi-city)
  const [name, setName] = useState('');
  const [countryName, setCountryName] = useState('Japan');
  const [selectedCities, setSelectedCities] = useState<string[]>(['Tokyo']);
  const [cityDraft, setCityDraft] = useState('');
  const [startDate, setStartDate] = useState(new Date().toISOString().slice(0, 10));
  const [endDate, setEndDate] = useState(
    new Date(Date.now() + 3 * 86400_000).toISOString().slice(0, 10),
  );
  const [hotelName, setHotelName] = useState('');
  const [travelersCount, setTravelersCount] = useState(2);
  const [preferences, setPreferences] = useState('');

  // Day planning state
  const [generatingDay, setGeneratingDay] = useState<number | null>(null);
  const [shortageBanner, setShortageBanner] = useState<{
    message: string;
    query: string;
  } | null>(null);
  const [manualPlaceDay, setManualPlaceDay] = useState<number | null>(null);
  const [manualPlaceQuery, setManualPlaceQuery] = useState('');
  const [manualPlaceId, setManualPlaceId] = useState('');
  const [manualStartTime, setManualStartTime] = useState('10:00');
  const [manualDuration, setManualDuration] = useState(90);
  const [manualNotes, setManualNotes] = useState('');

  // Suggest cities already present in the user's saved places
  const availablePlaceCities = useMemo(() => {
    const counts = new Map<string, number>();
    for (const p of places) {
      if (!p.cityName) continue;
      counts.set(p.cityName, (counts.get(p.cityName) || 0) + 1);
    }
    return Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1])
      .map(([city, count]) => ({ city, count }));
  }, [places]);

  const plannedDaysSpan = useMemo(() => {
    const s = new Date(startDate);
    const e = new Date(endDate);
    if (Number.isNaN(s.getTime()) || Number.isNaN(e.getTime()) || e < s) return 0;
    return Math.round((e.getTime() - s.getTime()) / 86400_000) + 1;
  }, [startDate, endDate]);

  const refreshTrips = async (focusId?: string) => {
    setLoading(true);
    try {
      const list = await travelApi.listTrips();
      setTrips(list);
      if (focusId) {
        setSelectedTripId(focusId);
      } else if (!selectedTripId && list.length > 0) {
        setSelectedTripId(list[0].id);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void refreshTrips();
  }, []);

  useEffect(() => {
    if (!showNewForm) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShowNewForm(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showNewForm]);

  const activeTrip = trips.find((t) => t.id === selectedTripId) ?? trips[0] ?? null;

  useEffect(() => {
    setSelectedDayFilter('all');
  }, [activeTrip?.id]);

  const activeTripCities = useMemo(() => {
    if (!activeTrip) return [];
    if (activeTrip.cities && activeTrip.cities.length > 0) return activeTrip.cities;
    return activeTrip.cityName
      .split(/[,/&]+/)
      .map((s) => s.trim())
      .filter(Boolean);
  }, [activeTrip]);

  const totalScheduledStops = useMemo(() => {
    if (!activeTrip) return 0;
    return activeTrip.days.reduce((sum, d) => sum + d.items.length, 0);
  }, [activeTrip]);

  const visibleDays = useMemo(() => {
    if (!activeTrip) return [];
    if (selectedDayFilter === 'all') return activeTrip.days;
    return activeTrip.days.filter((d) => d.dayNumber === selectedDayFilter);
  }, [activeTrip, selectedDayFilter]);

  const addCityToDraft = (rawCity: string) => {
    const clean = rawCity.trim();
    if (!clean) return;
    if (!selectedCities.some((c) => c.toLowerCase() === clean.toLowerCase())) {
      setSelectedCities((prev) => [...prev, clean]);
    }
    setCityDraft('');
  };

  const removeCityFromDraft = (cityToRemove: string) => {
    setSelectedCities((prev) => prev.filter((c) => c !== cityToRemove));
  };

  const getFilteredPickerPlaces = (dayCity?: string) => {
    const q = manualPlaceQuery.trim().toLowerCase();
    const targetCity = (dayCity || activeTripCities[0] || '').toLowerCase();
    return [...places]
      .filter((p) => {
        if (!q) return true;
        return (
          p.name.toLowerCase().includes(q) ||
          p.cityName.toLowerCase().includes(q) ||
          (p.district || '').toLowerCase().includes(q) ||
          (p.category || '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        const aMatch = a.cityName.toLowerCase() === targetCity ? 1 : 0;
        const bMatch = b.cityName.toLowerCase() === targetCity ? 1 : 0;
        if (aMatch !== bMatch) return bMatch - aMatch;
        return a.name.localeCompare(b.name);
      });
  };

  const handleCreateTrip = async (e: FormEvent) => {
    e.preventDefault();
    const finalCities = [...selectedCities];
    if (cityDraft.trim() && !finalCities.some((c) => c.toLowerCase() === cityDraft.trim().toLowerCase())) {
      finalCities.push(cityDraft.trim());
    }
    if (finalCities.length === 0) {
      onToast('Pilih minimal 1 kota tujuan terlebih dahulu.');
      return;
    }
    try {
      const created = await travelApi.createTrip({
        name: name.trim(),
        countryName: countryName.trim(),
        cityName: finalCities.join(', '),
        startDate,
        endDate,
        hotelName: hotelName.trim(),
        travelersCount: Math.max(1, travelersCount || 1),
        preferences: preferences.trim(),
      });
      setShowNewForm(false);
      setName('');
      setHotelName('');
      setPreferences('');
      setCityDraft('');
      await refreshTrips(created.id);
      onToast(
        `Plan Trip "${created.name}" (${finalCities.join(' → ')}) berhasil dibuat.`,
      );
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Gagal membuat plan trip.');
    }
  };

  const handleChangeDayCity = async (dayNumber: number, nextCity: string) => {
    if (!activeTrip || !nextCity.trim()) return;
    try {
      const updated = await travelApi.updateTripDayCity(activeTrip.id, dayNumber, nextCity);
      setTrips((prev) => prev.map((t) => (t.id === updated.id ? updated : t)));
      onToast(`Hari ${dayNumber} diatur ke kota ${nextCity}.`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Gagal mengubah kota hari.');
    }
  };

  const handleGenerateDay = async (tripId: string, dayNumber: number) => {
    setGeneratingDay(dayNumber);
    setShortageBanner(null);
    try {
      const { job } = await travelApi.generateTripDay(tripId, dayNumber, 4);
      const finished = await pollJobUntilDone(job.id);
      if (finished.status !== 'succeeded' || !finished.result) {
        onToast(finished.errorMessage || 'Gagal menyusun rencana hari ini.');
        return;
      }
      const res = finished.result as {
        trip?: TripRecord;
        dayCity?: string;
        insufficientPlaces?: boolean;
        shortageMessage?: string;
        suggestedDiscoveryQuery?: string;
        lockedPreserved?: number;
      };
      if (res.trip) {
        setTrips((prev) => prev.map((t) => (t.id === res.trip!.id ? res.trip! : t)));
      } else {
        await refreshTrips(tripId);
      }
      if (res.insufficientPlaces && res.shortageMessage) {
        setShortageBanner({
          message: res.shortageMessage,
          query:
            res.suggestedDiscoveryQuery ||
            `Rekomendasi tempat di ${res.dayCity || activeTrip?.cityName || ''}`,
        });
      }
      onToast(
        `Hari ${dayNumber} (${res.dayCity || activeTrip?.cityName}) disusun otomatis (${res.lockedPreserved ?? 0} item terkunci dipertahankan).`,
      );
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Gagal menjalankan planner lokal.');
    } finally {
      setGeneratingDay(null);
    }
  };

  const handleToggleLock = async (dayNumber: number, itemId: string, currentLocked: boolean) => {
    if (!activeTrip) return;
    const updated = await travelApi.updateItineraryItem(activeTrip.id, dayNumber, itemId, {
      locked: !currentLocked,
    });
    setTrips((prev) => prev.map((t) => (t.id === updated.id ? updated : t)));
  };

  const handleUpdateTime = async (
    dayNumber: number,
    itemId: string,
    startTime: string,
    durationMinutes: number,
  ) => {
    if (!activeTrip) return;
    const updated = await travelApi.updateItineraryItem(activeTrip.id, dayNumber, itemId, {
      startTime,
      durationMinutes,
    });
    setTrips((prev) => prev.map((t) => (t.id === updated.id ? updated : t)));
  };

  const handleShiftOrder = async (dayNumber: number, itemId: string, nextOrder: number) => {
    if (!activeTrip) return;
    const updated = await travelApi.updateItineraryItem(activeTrip.id, dayNumber, itemId, {
      sortOrder: Math.max(1, nextOrder),
    });
    setTrips((prev) => prev.map((t) => (t.id === updated.id ? updated : t)));
  };

  const handleAddManualStop = async (dayNumber: number) => {
    if (!activeTrip || !manualPlaceId) return;
    const updated = await travelApi.addItineraryItem(activeTrip.id, dayNumber, {
      placeId: manualPlaceId,
      startTime: manualStartTime,
      durationMinutes: manualDuration,
      notes: manualNotes.trim(),
    });
    setTrips((prev) => prev.map((t) => (t.id === updated.id ? updated : t)));
    setManualPlaceDay(null);
    setManualPlaceId('');
    setManualPlaceQuery('');
    setManualNotes('');
    onToast('Tempat ditambahkan ke Plan Trip.');
  };

  const handleRemoveStop = async (dayNumber: number, itemId: string) => {
    if (!activeTrip) return;
    const updated = await travelApi.deleteItineraryItem(activeTrip.id, dayNumber, itemId);
    setTrips((prev) => prev.map((t) => (t.id === updated.id ? updated : t)));
  };

  const handleDeleteTrip = async (tripId: string) => {
    await travelApi.deleteTrip(tripId);
    setSelectedTripId(null);
    await refreshTrips();
    onToast('Plan Trip dihapus.');
  };

  return (
    <div className="mx-auto max-w-6xl space-y-8 pb-16">
      <header className="flex flex-col gap-4 border-b border-[#B8E0FA]/90 pb-6 pt-2 dark:border-[#E9DED5]/[0.08] sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="flex items-center gap-2.5 text-xs font-medium text-[#2463A6] dark:text-[#C48650]">
            <Calendar className="h-3.5 w-3.5" />
            <span>Plan Trip · Single-City &amp; Multi-City Planner</span>
          </div>
          <h1 className="mt-2 font-serif text-3xl font-semibold tracking-tight text-[#17324D] dark:text-[#E9DED5] sm:text-4xl">
            Plan Trip
          </h1>
          <p className="mt-1.5 max-w-2xl text-sm text-[#24476B] dark:text-[#B4A49B]">
            Susun jadwal harian dari koleksi Recommendation Place — mendukung perjalanan <strong>1 kota</strong> maupun <strong>multi-kota</strong> (mis. Tokyo → Osaka) dengan pembagian kota per hari.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowNewForm(true)}
          className="inline-flex min-h-[42px] items-center gap-2 self-start rounded-full bg-[#2463A6] px-5 py-2 text-xs font-semibold text-white shadow-[0_8px_20px_rgba(36,99,166,0.22)] hover:bg-[#1D538E] dark:border dark:border-[#C48650]/30 dark:bg-[#682A30] dark:text-[#E9DED5] dark:hover:bg-[#7D343A] sm:self-auto"
        >
          <Plus className="h-4 w-4" />
          <span>Buat Plan Trip Baru</span>
        </button>
      </header>

      {/* Modal Popup with Blurred Backdrop for Creating Single/Multi-City Plan Trip */}
      {showNewForm && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="plan-trip-modal-title"
          onClick={() => setShowNewForm(false)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#17324D]/45 p-4 backdrop-blur-md dark:bg-[#080608]/72"
        >
          <form
            onClick={(e) => e.stopPropagation()}
            onSubmit={handleCreateTrip}
            className="animate-dropdown-enter max-h-[90vh] w-full max-w-2xl space-y-5 overflow-y-auto rounded-3xl border border-[#B8E0FA] bg-white/98 p-6 shadow-[0_24px_60px_rgba(16,41,66,0.28)] dark:border-[#E9DED5]/[0.12] dark:bg-[#191316]/98 dark:shadow-[0_24px_64px_rgba(0,0,0,0.75)] sm:p-7"
          >
            <div className="flex items-start justify-between gap-4 border-b border-[#D4ECFC] pb-3.5 dark:border-[#E9DED5]/[0.08]">
              <div>
                <h2
                  id="plan-trip-modal-title"
                  className="font-serif text-xl font-semibold text-[#17324D] dark:text-[#E9DED5]"
                >
                  Buat Plan Trip Baru
                </h2>
                <p className="mt-1 text-xs text-[#58738D] dark:text-[#A6978E]">
                  Pilih 1 kota atau beberapa kota sekaligus (multi-city). Jadwal harian akan otomatis disiapkan.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowNewForm(false)}
                aria-label="Tutup popup Plan Trip"
                className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-[#B8E0FA] bg-white text-[#4B6B8A] hover:border-[#3987D8] hover:text-[#17324D] dark:border-[#E9DED5]/[0.12] dark:bg-[#120E12] dark:text-[#A6978E]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <label className="space-y-1.5">
              <span className="block text-xs font-semibold text-[#17324D] dark:text-[#E9DED5]">
                Nama Plan Trip *
              </span>
              <input
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="cth. Liburan Jepang Okt 2026"
                className={INPUT_CLASS}
              />
            </label>

            <label className="space-y-1.5">
              <span className="block text-xs font-semibold text-[#17324D] dark:text-[#E9DED5]">
                Negara Tujuan *
              </span>
              <input
                required
                value={countryName}
                onChange={(e) => setCountryName(e.target.value)}
                placeholder="cth. Japan"
                className={INPUT_CLASS}
              />
            </label>
          </div>

          {/* Multi-City Selector */}
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[#17324D] dark:text-[#E9DED5]">
                Kota Tujuan (bisa 1 kota atau Multi-City) *
              </span>
              <span className="text-[11px] text-[#58738D] dark:text-[#A6978E]">
                {selectedCities.length > 1
                  ? `Mode Multi-City (${selectedCities.length} kota): hari dibagi otomatis & bisa diubah per hari`
                  : 'Tambah kota lain jika perjalanan lintas kota'}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-[#B8E0FA] bg-[#F8FCFF] p-3 dark:border-[#E9DED5]/[0.12] dark:bg-[#120E12]">
              {selectedCities.map((city, idx) => (
                <span
                  key={city}
                  className="inline-flex items-center gap-1.5 rounded-full bg-[#2463A6] px-3 py-1 text-xs font-semibold text-white dark:bg-[#682A30] dark:text-[#E9DED5]"
                >
                  <span>
                    {selectedCities.length > 1 ? `${idx + 1}. ` : ''}
                    {city}
                  </span>
                  <button
                    type="button"
                    onClick={() => removeCityFromDraft(city)}
                    aria-label={`Hapus ${city}`}
                    className="rounded-full p-0.5 hover:bg-black/20"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </span>
              ))}
              <div className="flex min-w-[180px] flex-1 items-center gap-1.5">
                <input
                  value={cityDraft}
                  onChange={(e) => setCityDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ',') {
                      e.preventDefault();
                      addCityToDraft(cityDraft);
                    }
                  }}
                  placeholder="Ketik kota lalu Enter (cth. Osaka)..."
                  className="w-full bg-transparent px-1 py-1 text-xs text-[#17324D] placeholder:text-[#7A94AE] focus:outline-none dark:text-[#E9DED5]"
                />
                {cityDraft.trim() && (
                  <button
                    type="button"
                    onClick={() => addCityToDraft(cityDraft)}
                    className="shrink-0 rounded-full border border-[#9FD0F6] px-2.5 py-0.5 text-[11px] font-semibold text-[#2463A6] dark:border-[#C48650]/40 dark:text-[#C48650]"
                  >
                    + Tambah
                  </button>
                )}
              </div>
            </div>

            {availablePlaceCities.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                <span className="text-[#58738D] dark:text-[#A6978E]">Kota di koleksi Anda:</span>
                {availablePlaceCities.slice(0, 7).map(({ city, count }) => {
                  const picked = selectedCities.some((c) => c.toLowerCase() === city.toLowerCase());
                  return (
                    <button
                      key={city}
                      type="button"
                      disabled={picked}
                      onClick={() => addCityToDraft(city)}
                      className="rounded-full border border-[#B8E0FA] bg-white px-2.5 py-0.5 text-[#2463A6] hover:bg-[#E5F4FF] disabled:opacity-40 dark:border-[#E9DED5]/[0.12] dark:bg-[#191316] dark:text-[#C48650]"
                    >
                      + {city} ({count})
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <label className="space-y-1.5">
              <span className="block text-xs font-semibold text-[#17324D] dark:text-[#E9DED5]">
                Tanggal Mulai *
              </span>
              <input
                required
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className={INPUT_CLASS}
              />
            </label>

            <label className="space-y-1.5">
              <span className="block text-xs font-semibold text-[#17324D] dark:text-[#E9DED5]">
                Tanggal Selesai *{' '}
                {plannedDaysSpan > 0 && (
                  <span className="font-normal text-[#58738D] dark:text-[#A6978E]">
                    ({plannedDaysSpan} hari)
                  </span>
                )}
              </span>
              <input
                required
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className={INPUT_CLASS}
              />
            </label>

            <label className="space-y-1.5">
              <span className="block text-xs font-semibold text-[#17324D] dark:text-[#E9DED5]">
                Jumlah Traveler (Orang) *
              </span>
              <input
                required
                type="number"
                min={1}
                max={20}
                value={travelersCount}
                onChange={(e) => setTravelersCount(Math.max(1, Number(e.target.value) || 1))}
                className={INPUT_CLASS}
              />
            </label>
          </div>

          <label className="block space-y-1.5">
            <span className="block text-xs font-semibold text-[#17324D] dark:text-[#E9DED5]">
              Hotel / Area Menginap (Opsional)
            </span>
            <input
              value={hotelName}
              onChange={(e) => setHotelName(e.target.value)}
              placeholder="cth. Solasia Residence Taito / Namba Osaka (dipakai sebagai titik awal rute)"
              className={INPUT_CLASS}
            />
          </label>

          <label className="block space-y-1.5">
            <span className="block text-xs font-semibold text-[#17324D] dark:text-[#E9DED5]">
              Preferensi &amp; Arahan Itinerary untuk AI Lokal (Opsional)
            </span>
            <textarea
              rows={2}
              value={preferences}
              onChange={(e) => setPreferences(e.target.value)}
              placeholder="cth. Fokus kuliner ramen & belanja santai, mulai jam 10:00, tidak terlalu padat..."
              className={INPUT_CLASS}
            />
          </label>

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => setShowNewForm(false)}
              className="rounded-full border border-[#B8E0FA] px-4 py-2 text-xs font-semibold text-[#4B6B8A] dark:border-[#E9DED5]/[0.14] dark:text-[#A6978E]"
            >
              Batal
            </button>
            <button
              type="submit"
              className="rounded-full bg-[#2463A6] px-5 py-2 text-xs font-semibold text-white hover:bg-[#1D538E] dark:bg-[#682A30] dark:text-[#E9DED5]"
            >
              Simpan Plan Trip
            </button>
          </div>
          </form>
        </div>
      )}

      {shortageBanner && (
        <div className="flex flex-col gap-3 rounded-2xl border border-amber-400/60 bg-amber-50/95 p-4 text-xs text-amber-950 dark:border-amber-500/35 dark:bg-amber-950/40 dark:text-amber-200 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <p className="leading-relaxed">{shortageBanner.message}</p>
          </div>
          <button
            type="button"
            onClick={() => onLaunchDiscovery(shortageBanner.query)}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-amber-700 px-3.5 py-1.5 font-semibold text-white hover:bg-amber-800"
          >
            <Sparkles className="h-3.5 w-3.5" />
            <span>Ask TRAVEL AI</span>
          </button>
        </div>
      )}

      {loading ? (
        <p className="text-sm text-[#4B6B8A] dark:text-[#A6978E]">Memuat Plan Trip...</p>
      ) : trips.length === 0 ? (
        <div className="rounded-3xl border border-dashed border-[#9FD0F6] bg-white/80 p-10 text-center dark:border-[#E9DED5]/[0.12] dark:bg-[#191316]/80">
          <p className="font-serif text-xl font-semibold">Belum ada Plan Trip</p>
          <p className="mt-2 text-xs text-[#4B6B8A] dark:text-[#A6978E]">
            Klik &ldquo;Buat Plan Trip Baru&rdquo; untuk mulai menyusun jadwal 1 kota atau multi-kota dari Recommendation Place Anda.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Trip List Sidebar */}
          <aside className="space-y-3 lg:col-span-4 xl:col-span-3">
            {trips.map((trip) => {
              const isSelected = activeTrip?.id === trip.id;
              const citiesList = trip.cities && trip.cities.length > 0 ? trip.cities : [trip.cityName];
              return (
                <div
                  key={trip.id}
                  onClick={() => setSelectedTripId(trip.id)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => e.key === 'Enter' && setSelectedTripId(trip.id)}
                  className={`cursor-pointer rounded-2xl border p-4 transition-all ${
                    isSelected
                      ? 'border-[#2463A6] bg-[#E5F4FF]/90 dark:border-[#C48650] dark:bg-[#261419]/90'
                      : 'border-[#B8E0FA] bg-white/90 hover:border-[#3987D8] dark:border-[#E9DED5]/[0.09] dark:bg-[#191316]/90'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h3 className="truncate font-serif text-lg font-semibold text-[#17324D] dark:text-[#E9DED5]">
                        {trip.name}
                      </h3>
                      <p className="mt-0.5 text-xs text-[#4B6B8A] dark:text-[#A6978E]">
                        {citiesList.join(' → ')} · {trip.countryName}
                      </p>
                      <p className="mt-1 font-mono text-[11px] text-[#58738D] dark:text-[#8A7B73]">
                        {trip.startDate} → {trip.endDate} ({trip.days.length} hari)
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        void handleDeleteTrip(trip.id);
                      }}
                      aria-label="Hapus plan trip"
                      className="rounded-full p-1.5 text-[#58738D] hover:bg-rose-100 hover:text-rose-600 dark:hover:bg-rose-950/50"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </aside>

          {/* Active Plan Trip Workspace */}
          {activeTrip && (
            <div className="space-y-5 lg:col-span-8 xl:col-span-9">
              {/* Trip Summary Strip */}
              <div className="grid grid-cols-2 gap-3 rounded-3xl border border-[#B8E0FA] bg-white/92 p-4 text-xs dark:border-[#E9DED5]/[0.09] dark:bg-[#191316]/90 sm:grid-cols-4">
                <div className="flex items-center gap-2.5">
                  <MapPin className="h-4 w-4 shrink-0 text-[#2463A6] dark:text-[#C48650]" />
                  <div className="min-w-0">
                    <p className="text-[11px] text-[#58738D] dark:text-[#A6978E]">
                      Destinasi ({activeTripCities.length > 1 ? 'Multi-City' : '1 Kota'})
                    </p>
                    <p className="truncate font-semibold">
                      {activeTripCities.join(' → ')}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2.5">
                  <Hotel className="h-4 w-4 shrink-0 text-[#2463A6] dark:text-[#C48650]" />
                  <div className="min-w-0">
                    <p className="text-[11px] text-[#58738D] dark:text-[#A6978E]">Hotel / Base</p>
                    <p className="truncate font-semibold">{activeTrip.hotelName || 'Belum dipilih'}</p>
                  </div>
                </div>
                <div className="flex items-center gap-2.5">
                  <Users className="h-4 w-4 shrink-0 text-[#2463A6] dark:text-[#C48650]" />
                  <div>
                    <p className="text-[11px] text-[#58738D] dark:text-[#A6978E]">Traveler</p>
                    <p className="font-semibold">{activeTrip.travelersCount} orang</p>
                  </div>
                </div>
                <div className="flex items-center gap-2.5">
                  <Clock className="h-4 w-4 shrink-0 text-[#2463A6] dark:text-[#C48650]" />
                  <div>
                    <p className="text-[11px] text-[#58738D] dark:text-[#A6978E]">Total Jadwal</p>
                    <p className="font-semibold">
                      {totalScheduledStops} tempat · {activeTrip.days.length} hari
                    </p>
                  </div>
                </div>
              </div>

              {/* Day Filter Pills */}
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setSelectedDayFilter('all')}
                  className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                    selectedDayFilter === 'all'
                      ? 'bg-[#2463A6] text-white dark:bg-[#682A30] dark:text-[#E9DED5]'
                      : 'border border-[#B8E0FA] bg-white/85 text-[#4B6B8A] dark:border-[#E9DED5]/[0.1] dark:bg-[#191316] dark:text-[#A6978E]'
                  }`}
                >
                  Semua Hari ({activeTrip.days.length})
                </button>
                {activeTrip.days.map((d) => (
                  <button
                    key={d.id}
                    type="button"
                    onClick={() => setSelectedDayFilter(d.dayNumber)}
                    className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                      selectedDayFilter === d.dayNumber
                        ? 'bg-[#2463A6] text-white dark:bg-[#682A30] dark:text-[#E9DED5]'
                        : 'border border-[#B8E0FA] bg-white/85 text-[#4B6B8A] dark:border-[#E9DED5]/[0.1] dark:bg-[#191316] dark:text-[#A6978E]'
                    }`}
                  >
                    Hari {d.dayNumber}
                    {d.dayCity ? ` · ${d.dayCity}` : ''} ({d.items.length})
                  </button>
                ))}
              </div>

              {/* Day Cards */}
              {visibleDays.map((day) => {
                const dayCity = day.dayCity || activeTripCities[0] || activeTrip.cityName;
                const cityChoices = Array.from(
                  new Set([
                    dayCity,
                    ...activeTripCities,
                    ...availablePlaceCities.map((c) => c.city),
                  ]),
                );
                const pickerPlaces = getFilteredPickerPlaces(dayCity);

                return (
                  <section
                    key={day.id}
                    className="rounded-3xl border border-[#B8E0FA] bg-white/92 p-5 shadow-xs dark:border-[#E9DED5]/[0.09] dark:bg-[#191316]/90 sm:p-6"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#D4ECFC] pb-4 dark:border-[#E9DED5]/[0.08]">
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2.5">
                          <h3 className="font-serif text-xl font-semibold text-[#17324D] dark:text-[#E9DED5]">
                            Hari {day.dayNumber} · {day.tripDate}
                          </h3>
                          <select
                            aria-label={`Kota untuk Hari ${day.dayNumber}`}
                            value={dayCity}
                            onChange={(e) => void handleChangeDayCity(day.dayNumber, e.target.value)}
                            className="rounded-full border border-[#9FD0F6] bg-[#E5F4FF] px-3 py-0.5 text-xs font-semibold text-[#2463A6] focus:outline-none dark:border-[#C48650]/40 dark:bg-[#261419] dark:text-[#C48650]"
                          >
                            {cityChoices.map((c) => (
                              <option
                                key={c}
                                value={c}
                                className="bg-white text-[#17324D] dark:bg-[#191316] dark:text-[#E9DED5]"
                              >
                                Kota: {c}
                              </option>
                            ))}
                          </select>
                        </div>
                        <p className="text-xs text-[#58738D] dark:text-[#A6978E]">
                          {day.items.length} tempat terjadwal di {dayCity}
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            setManualPlaceDay(manualPlaceDay === day.dayNumber ? null : day.dayNumber)
                          }
                          className="inline-flex items-center gap-1.5 rounded-full border border-[#9FD0F6] bg-[#F1F8FF] px-3.5 py-1.5 text-xs font-semibold text-[#17324D] hover:bg-white dark:border-[#E9DED5]/[0.12] dark:bg-[#261419] dark:text-[#E9DED5]"
                        >
                          <Plus className="h-3.5 w-3.5" />
                          <span>Tambah Tempat</span>
                        </button>
                        <button
                          type="button"
                          disabled={generatingDay === day.dayNumber}
                          onClick={() => void handleGenerateDay(activeTrip.id, day.dayNumber)}
                          className="inline-flex items-center gap-1.5 rounded-full bg-[#2463A6] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#1D538E] disabled:opacity-50 dark:bg-[#682A30] dark:text-[#E9DED5] dark:hover:bg-[#7D343A]"
                        >
                          <RefreshCw
                            className={`h-3.5 w-3.5 ${generatingDay === day.dayNumber ? 'animate-spin' : ''}`}
                          />
                          <span>
                            {generatingDay === day.dayNumber
                              ? 'Menyusun...'
                              : `Auto-Plan ${dayCity} (AI Lokal)`}
                          </span>
                        </button>
                      </div>
                    </div>

                    {manualPlaceDay === day.dayNumber && (
                      <div className="mt-4 space-y-2.5 rounded-2xl border border-[#B8E0FA] bg-[#F1F8FF] p-4 dark:border-[#E9DED5]/[0.09] dark:bg-[#140F13]">
                        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-4">
                          <input
                            value={manualPlaceQuery}
                            onChange={(e) => setManualPlaceQuery(e.target.value)}
                            placeholder="Filter nama / daerah / kategori..."
                            className="rounded-xl border border-[#B8E0FA] bg-white px-3 py-1.5 text-xs dark:border-[#E9DED5]/[0.12] dark:bg-[#120E12]"
                          />
                          <select
                            value={manualPlaceId}
                            onChange={(e) => setManualPlaceId(e.target.value)}
                            className="rounded-xl border border-[#B8E0FA] bg-white px-3 py-1.5 text-xs dark:border-[#E9DED5]/[0.12] dark:bg-[#120E12] sm:col-span-3"
                          >
                            <option value="">
                              Pilih dari Recommendation Place ({pickerPlaces.length} tersedia, prioritas {dayCity})...
                            </option>
                            {pickerPlaces.map((p) => (
                              <option key={p.id} value={p.id}>
                                [{p.cityName}] {p.name} {p.category ? `· ${p.category}` : ''}{' '}
                                {p.district ? `(${p.district})` : ''}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-4">
                          <input
                            type="time"
                            value={manualStartTime}
                            onChange={(e) => setManualStartTime(e.target.value)}
                            className="rounded-xl border border-[#B8E0FA] bg-white px-3 py-1.5 text-xs dark:border-[#E9DED5]/[0.12] dark:bg-[#120E12]"
                          />
                          <input
                            type="number"
                            min={15}
                            max={480}
                            step={15}
                            value={manualDuration}
                            onChange={(e) => setManualDuration(Number(e.target.value))}
                            placeholder="Durasi (menit)"
                            className="rounded-xl border border-[#B8E0FA] bg-white px-3 py-1.5 text-xs dark:border-[#E9DED5]/[0.12] dark:bg-[#120E12]"
                          />
                          <input
                            value={manualNotes}
                            onChange={(e) => setManualNotes(e.target.value)}
                            placeholder="Catatan singkat (opsional)..."
                            className="rounded-xl border border-[#B8E0FA] bg-white px-3 py-1.5 text-xs dark:border-[#E9DED5]/[0.12] dark:bg-[#120E12]"
                          />
                          <button
                            type="button"
                            disabled={!manualPlaceId}
                            onClick={() => void handleAddManualStop(day.dayNumber)}
                            className="rounded-full bg-[#2463A6] px-4 py-1.5 text-xs font-semibold text-white disabled:opacity-40 dark:bg-[#682A30]"
                          >
                            Tambahkan ke Hari {day.dayNumber}
                          </button>
                        </div>
                      </div>
                    )}

                    {day.items.length === 0 ? (
                      <p className="mt-4 text-xs italic text-[#58738D] dark:text-[#8A7B73]">
                        Belum ada tempat dijadwalkan untuk Hari {day.dayNumber} ({dayCity}). Klik &ldquo;Tambah Tempat&rdquo; atau &ldquo;Auto-Plan {dayCity} (AI Lokal)&rdquo;.
                      </p>
                    ) : (
                      <div className="mt-4 space-y-3">
                        {day.items.map((item, idx) => (
                          <div
                            key={item.id}
                            className="rounded-2xl border border-[#B8E0FA]/90 bg-[#F8FCFF] p-4 dark:border-[#E9DED5]/[0.09] dark:bg-[#140F13]"
                          >
                            <div className="flex flex-wrap items-start justify-between gap-2">
                              <div>
                                <div className="flex flex-wrap items-center gap-2 text-xs">
                                  <input
                                    type="time"
                                    value={item.startTime}
                                    onChange={(e) =>
                                      void handleUpdateTime(
                                        day.dayNumber,
                                        item.id,
                                        e.target.value,
                                        item.durationMinutes,
                                      )
                                    }
                                    aria-label={`Jam mulai ${item.placeName}`}
                                    className="rounded-lg border border-[#B8E0FA] bg-white px-2 py-0.5 font-mono text-xs font-semibold text-[#2463A6] dark:border-[#E9DED5]/[0.12] dark:bg-[#191316] dark:text-[#C48650]"
                                  />
                                  <span className="font-mono text-[#58738D] dark:text-[#A6978E]">
                                    → {item.endTime} ({item.durationMinutes} mnt)
                                  </span>
                                  {item.locked && (
                                    <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-semibold text-amber-800 dark:bg-amber-900/40 dark:text-amber-200">
                                      Terkunci
                                    </span>
                                  )}
                                </div>
                                <button
                                  type="button"
                                  onClick={() => onOpenPlaceById(item.placeId)}
                                  className="mt-1 text-left font-serif text-lg font-semibold text-[#17324D] underline-offset-4 hover:underline dark:text-[#E9DED5]"
                                >
                                  {idx + 1}. {item.placeName}
                                </button>
                                <p className="text-xs text-[#4B6B8A] dark:text-[#A6978E]">
                                  {item.placeCategory ?? 'Tempat'} ·{' '}
                                  {item.placeDistrict ? `${item.placeDistrict}, ` : ''}
                                  {item.placeCity}
                                </p>
                              </div>

                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() =>
                                    void handleToggleLock(day.dayNumber, item.id, item.locked)
                                  }
                                  title={item.locked ? 'Buka kunci' : 'Kunci item'}
                                  className="rounded-full border border-[#B8E0FA] p-1.5 text-[#2463A6] hover:bg-white dark:border-[#E9DED5]/[0.12] dark:text-[#C48650]"
                                >
                                  {item.locked ? (
                                    <Lock className="h-3.5 w-3.5" />
                                  ) : (
                                    <Unlock className="h-3.5 w-3.5" />
                                  )}
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    void handleShiftOrder(day.dayNumber, item.id, item.sortOrder - 1)
                                  }
                                  className="rounded-full border border-[#B8E0FA] px-2 py-1 text-[11px] font-semibold dark:border-[#E9DED5]/[0.12]"
                                >
                                  ↑
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    void handleShiftOrder(day.dayNumber, item.id, item.sortOrder + 1)
                                  }
                                  className="rounded-full border border-[#B8E0FA] px-2 py-1 text-[11px] font-semibold dark:border-[#E9DED5]/[0.12]"
                                >
                                  ↓
                                </button>
                                <button
                                  type="button"
                                  onClick={() => void handleRemoveStop(day.dayNumber, item.id)}
                                  aria-label="Hapus stop"
                                  className="rounded-full p-1.5 text-[#58738D] hover:text-rose-600"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            </div>

                            <div className="mt-2.5 space-y-1 text-[11px] text-[#4B6B8A] dark:text-[#B4A49B]">
                              <p>• {item.hoursNote}</p>
                              <p>• {item.travelTimeNote}</p>
                              {item.notes && <p>• Catatan: {item.notes}</p>}
                            </div>

                            {item.routeUrl && (
                              <a
                                href={item.routeUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="mt-2.5 inline-flex items-center gap-1.5 text-xs font-semibold text-[#2463A6] hover:underline dark:text-[#C48650]"
                              >
                                <MapPin className="h-3.5 w-3.5" />
                                <span>Buka Tautan Rute Segmen di Peta</span>
                                <ExternalLink className="h-3 w-3" />
                              </a>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </section>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
