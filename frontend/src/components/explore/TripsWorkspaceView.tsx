import { useEffect, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  Calendar,
  ExternalLink,
  Lock,
  MapPin,
  Plus,
  RefreshCw,
  Sparkles,
  Trash2,
  Unlock,
} from 'lucide-react';
import { pollJobUntilDone, travelApi } from '../../services/travelApi';
import type { ExplorePlace, TripRecord } from '../../types/explore';

interface TripsWorkspaceViewProps {
  places: ExplorePlace[];
  onOpenPlaceById: (placeId: string) => void;
  onLaunchDiscovery: (query: string) => void;
  onToast: (msg: string) => void;
}

export function TripsWorkspaceView({
  places,
  onOpenPlaceById,
  onLaunchDiscovery,
  onToast,
}: TripsWorkspaceViewProps) {
  const [trips, setTrips] = useState<TripRecord[]>([]);
  const [selectedTripId, setSelectedTripId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [showNewForm, setShowNewForm] = useState(false);

  // Create form state
  const [name, setName] = useState('');
  const [countryName, setCountryName] = useState('Japan');
  const [cityName, setCityName] = useState('Fukuoka');
  const [startDate, setStartDate] = useState(new Date().toISOString().slice(0, 10));
  const [endDate, setEndDate] = useState(
    new Date(Date.now() + 2 * 86400_000).toISOString().slice(0, 10),
  );
  const [hotelName, setHotelName] = useState('');
  const [travelersCount, setTravelersCount] = useState(2);
  const [preferences, setPreferences] = useState('');

  // Generation state
  const [generatingDay, setGeneratingDay] = useState<number | null>(null);
  const [shortageBanner, setShortageBanner] = useState<{
    message: string;
    query: string;
  } | null>(null);
  const [manualPlaceDay, setManualPlaceDay] = useState<number | null>(null);
  const [manualPlaceId, setManualPlaceId] = useState('');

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

  const activeTrip = trips.find((t) => t.id === selectedTripId) ?? trips[0] ?? null;

  const handleCreateTrip = async (e: FormEvent) => {
    e.preventDefault();
    try {
      const created = await travelApi.createTrip({
        name,
        countryName,
        cityName,
        startDate,
        endDate,
        hotelName,
        travelersCount,
        preferences,
      });
      setShowNewForm(false);
      setName('');
      setHotelName('');
      setPreferences('');
      await refreshTrips(created.id);
      onToast(`Trip "${created.name}" berhasil dibuat.`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Gagal membuat trip.');
    }
  };

  const handleGenerateDay = async (tripId: string, dayNumber: number) => {
    setGeneratingDay(dayNumber);
    setShortageBanner(null);
    try {
      const { job } = await travelApi.generateTripDay(tripId, dayNumber, 4);
      const finished = await pollJobUntilDone(job.id);
      if (finished.status !== 'succeeded' || !finished.result) {
        onToast(finished.errorMessage || 'Gagal menyusun itinerary hari ini.');
        return;
      }
      const res = finished.result as {
        trip?: TripRecord;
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
          query: res.suggestedDiscoveryQuery || `Rekomendasi tempat di ${activeTrip?.cityName || ''}`,
        });
      }
      onToast(
        `Hari ${dayNumber} diperbarui dari database lokal (${res.lockedPreserved ?? 0} item terkunci dipertahankan).`,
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
    });
    setTrips((prev) => prev.map((t) => (t.id === updated.id ? updated : t)));
    setManualPlaceDay(null);
    setManualPlaceId('');
    onToast('Tempat dari database ditambahkan ke jadwal.');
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
    onToast('Trip dihapus.');
  };

  return (
    <div className="space-y-8 pb-16">
      <header className="flex flex-col gap-4 border-b border-[#B8E0FA]/90 pb-8 pt-2 dark:border-[#E9DED5]/[0.08] sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="flex items-center gap-2.5 text-xs font-medium text-[#2463A6] dark:text-[#C48650]">
            <Calendar className="h-3.5 w-3.5" />
            <span>Database-Grounded Itinerary · Zero Hallucinated Places</span>
          </div>
          <h1 className="mt-2 font-serif text-3xl font-semibold tracking-tight text-[#17324D] dark:text-[#E9DED5] sm:text-4xl">
            Trip &amp; Itinerary Planner
          </h1>
          <p className="mt-2 max-w-2xl text-sm text-[#24476B] dark:text-[#B4A49B]">
            Susun rencana harian hanya dari tempat valid dalam SQLite lokal. Kunci item favorit, geser urutan, atau regenerate satu hari tanpa menimpa bagian terkunci.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowNewForm((p) => !p)}
          className="inline-flex min-h-[42px] items-center gap-2 self-start rounded-full bg-[#2463A6] px-5 py-2 text-xs font-semibold text-white shadow-[0_8px_20px_rgba(36,99,166,0.22)] hover:bg-[#1D538E] dark:border dark:border-[#C48650]/30 dark:bg-[#682A30] dark:text-[#E9DED5] dark:hover:bg-[#7D343A] sm:self-auto"
        >
          <Plus className="h-4 w-4" />
          <span>{showNewForm ? 'Tutup Form Trip' : 'Buat Trip Baru'}</span>
        </button>
      </header>

      {showNewForm && (
        <form
          onSubmit={handleCreateTrip}
          className="space-y-4 rounded-3xl border border-[#B8E0FA] bg-white/92 p-6 shadow-sm dark:border-[#E9DED5]/[0.09] dark:bg-[#191316]/92"
        >
          <h2 className="font-serif text-xl font-semibold text-[#17324D] dark:text-[#E9DED5]">
            Rencana Trip Baru
          </h2>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <input
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Nama Trip (cth. Kyushu Food Trip)"
              className="rounded-xl border border-[#B8E0FA] bg-white px-3.5 py-2 text-sm dark:border-[#E9DED5]/[0.12] dark:bg-[#120E12]"
            />
            <input
              required
              value={countryName}
              onChange={(e) => setCountryName(e.target.value)}
              placeholder="Negara (cth. Japan)"
              className="rounded-xl border border-[#B8E0FA] bg-white px-3.5 py-2 text-sm dark:border-[#E9DED5]/[0.12] dark:bg-[#120E12]"
            />
            <input
              required
              value={cityName}
              onChange={(e) => setCityName(e.target.value)}
              placeholder="Kota (cth. Fukuoka)"
              className="rounded-xl border border-[#B8E0FA] bg-white px-3.5 py-2 text-sm dark:border-[#E9DED5]/[0.12] dark:bg-[#120E12]"
            />
            <input
              required
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="rounded-xl border border-[#B8E0FA] bg-white px-3.5 py-2 text-sm dark:border-[#E9DED5]/[0.12] dark:bg-[#120E12]"
            />
            <input
              required
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="rounded-xl border border-[#B8E0FA] bg-white px-3.5 py-2 text-sm dark:border-[#E9DED5]/[0.12] dark:bg-[#120E12]"
            />
            <input
              type="number"
              min={1}
              max={20}
              value={travelersCount}
              onChange={(e) => setTravelersCount(Number(e.target.value))}
              placeholder="Jumlah orang"
              className="rounded-xl border border-[#B8E0FA] bg-white px-3.5 py-2 text-sm dark:border-[#E9DED5]/[0.12] dark:bg-[#120E12]"
            />
            <input
              value={hotelName}
              onChange={(e) => setHotelName(e.target.value)}
              placeholder="Hotel / area menginap (opsional)"
              className="rounded-xl border border-[#B8E0FA] bg-white px-3.5 py-2 text-sm dark:border-[#E9DED5]/[0.12] dark:bg-[#120E12] sm:col-span-3"
            />
            <textarea
              rows={2}
              value={preferences}
              onChange={(e) => setPreferences(e.target.value)}
              placeholder="Arahan bebas: misal fokus kuliner ramen sekitar Hakata, santai di sore hari..."
              className="rounded-xl border border-[#B8E0FA] bg-white px-3.5 py-2 text-sm dark:border-[#E9DED5]/[0.12] dark:bg-[#120E12] sm:col-span-3"
            />
          </div>
          <div className="flex justify-end">
            <button
              type="submit"
              className="rounded-full bg-[#2463A6] px-5 py-2 text-xs font-semibold text-white hover:bg-[#1D538E] dark:bg-[#682A30] dark:text-[#E9DED5]"
            >
              Simpan Trip
            </button>
          </div>
        </form>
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
            <span>Cari Tempat dengan AI Discovery</span>
          </button>
        </div>
      )}

      {loading ? (
        <p className="text-sm text-[#4B6B8A] dark:text-[#A6978E]">Memuat daftar trip...</p>
      ) : trips.length === 0 ? (
        <div className="rounded-3xl border border-dashed border-[#9FD0F6] bg-white/80 p-10 text-center dark:border-[#E9DED5]/[0.12] dark:bg-[#191316]/80">
          <p className="font-serif text-xl font-semibold">Belum ada rencana trip</p>
          <p className="mt-2 text-xs text-[#4B6B8A] dark:text-[#A6978E]">
            Buat trip pertama Anda untuk menyusun itinerary harian dari koleksi tempat lokal.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Trip Selector Sidebar */}
          <aside className="space-y-3 lg:col-span-4">
            {trips.map((trip) => {
              const isSelected = activeTrip?.id === trip.id;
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
                    <div>
                      <h3 className="font-serif text-lg font-semibold text-[#17324D] dark:text-[#E9DED5]">
                        {trip.name}
                      </h3>
                      <p className="mt-0.5 text-xs text-[#4B6B8A] dark:text-[#A6978E]">
                        {trip.cityName}, {trip.countryName} · {trip.travelersCount} orang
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
                      aria-label="Hapus trip"
                      className="rounded-full p-1.5 text-[#58738D] hover:bg-rose-100 hover:text-rose-600 dark:hover:bg-rose-950/50"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  {trip.hotelName && (
                    <p className="mt-2 text-[11px] text-[#4B6B8A] dark:text-[#B4A49B]">
                      Hotel: {trip.hotelName}
                    </p>
                  )}
                </div>
              );
            })}
          </aside>

          {/* Active Trip Days */}
          {activeTrip && (
            <div className="space-y-5 lg:col-span-8">
              {activeTrip.days.map((day) => (
                <section
                  key={day.id}
                  className="rounded-3xl border border-[#B8E0FA] bg-white/92 p-5 shadow-xs dark:border-[#E9DED5]/[0.09] dark:bg-[#191316]/90 sm:p-6"
                >
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#D4ECFC] pb-4 dark:border-[#E9DED5]/[0.08]">
                    <div>
                      <h3 className="font-serif text-xl font-semibold text-[#17324D] dark:text-[#E9DED5]">
                        Hari {day.dayNumber} · {day.tripDate}
                      </h3>
                      <p className="text-xs text-[#58738D] dark:text-[#A6978E]">
                        {day.items.length} tempat terjadwal (semua terverifikasi dari SQLite)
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
                            : 'Generate / Regenerate Hari'}
                        </span>
                      </button>
                    </div>
                  </div>

                  {manualPlaceDay === day.dayNumber && (
                    <div className="mt-4 flex flex-wrap items-center gap-2 rounded-2xl border border-[#B8E0FA] bg-[#F1F8FF] p-3 dark:border-[#E9DED5]/[0.09] dark:bg-[#140F13]">
                      <select
                        value={manualPlaceId}
                        onChange={(e) => setManualPlaceId(e.target.value)}
                        className="min-w-[220px] flex-1 rounded-xl border border-[#B8E0FA] bg-white px-3 py-1.5 text-xs dark:border-[#E9DED5]/[0.12] dark:bg-[#120E12]"
                      >
                        <option value="">Pilih tempat dari database lokal...</option>
                        {places.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name} ({p.cityName}, {p.countryName})
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        disabled={!manualPlaceId}
                        onClick={() => void handleAddManualStop(day.dayNumber)}
                        className="rounded-full bg-[#2463A6] px-4 py-1.5 text-xs font-semibold text-white disabled:opacity-40 dark:bg-[#682A30]"
                      >
                        Tambahkan
                      </button>
                    </div>
                  )}

                  {day.items.length === 0 ? (
                    <p className="mt-4 text-xs italic text-[#58738D] dark:text-[#8A7B73]">
                      Belum ada stop untuk hari ini. Klik &ldquo;Generate / Regenerate Hari&rdquo; atau tambah tempat manual dari koleksi.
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
                                <span className="font-mono font-semibold text-[#2463A6] dark:text-[#C48650]">
                                  {item.startTime}–{item.endTime}
                                </span>
                                <span className="text-[#58738D] dark:text-[#A6978E]">
                                  ({item.durationMinutes} mnt)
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
                                onClick={() => void handleToggleLock(day.dayNumber, item.id, item.locked)}
                                title={item.locked ? 'Buka kunci' : 'Kunci item agar tidak tertimpa regenerate'}
                                className="rounded-full border border-[#B8E0FA] p-1.5 text-[#2463A6] hover:bg-white dark:border-[#E9DED5]/[0.12] dark:text-[#C48650]"
                              >
                                {item.locked ? <Lock className="h-3.5 w-3.5" /> : <Unlock className="h-3.5 w-3.5" />}
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleShiftOrder(day.dayNumber, item.id, item.sortOrder - 1)}
                                className="rounded-full border border-[#B8E0FA] px-2 py-1 text-[11px] font-semibold dark:border-[#E9DED5]/[0.12]"
                              >
                                ↑
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleShiftOrder(day.dayNumber, item.id, item.sortOrder + 1)}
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
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
