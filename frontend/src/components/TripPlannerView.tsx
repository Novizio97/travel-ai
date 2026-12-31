import { useMemo, useState, type FormEvent } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  CalendarDays,
  ChevronDown,
  MapPinCheck,
  Plus,
  Search,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import type { PlaceItem, TripPlan } from '../types/place';
import { normalizeText } from '../utils/places';

interface TripPlannerViewProps {
  trips: TripPlan[];
  activeTripId: string | null;
  places: PlaceItem[];
  onSelectTrip: (tripId: string) => void;
  onCreateTrip: (nama: string, jumlahHari: number, deskripsi: string) => void;
  onDeleteTrip: (tripId: string) => void;
  onAddDay: (tripId: string) => void;
  onAddPlaceToTrip: (tripId: string, placeId: string, day: number) => void;
  onRemoveStop: (tripId: string, stopId: string) => void;
  onMoveStopToDay: (tripId: string, stopId: string, targetDay: number) => void;
  onReorderStop: (tripId: string, stopId: string, direction: 'up' | 'down') => void;
  onUpdateStopNote: (tripId: string, stopId: string, note: string) => void;
  onSelectPlaceDetail: (place: PlaceItem) => void;
  onToggleVisited: (place: PlaceItem) => void;
  onBackToDirectory: () => void;
}

export function TripPlannerView({
  trips,
  activeTripId,
  places,
  onSelectTrip,
  onCreateTrip,
  onDeleteTrip,
  onAddDay,
  onAddPlaceToTrip,
  onRemoveStop,
  onMoveStopToDay,
  onReorderStop,
  onUpdateStopNote,
  onSelectPlaceDetail,
  onToggleVisited,
  onBackToDirectory,
}: TripPlannerViewProps) {
  const [showNewTripForm, setShowNewTripForm] = useState(false);
  const [newTripName, setNewTripName] = useState('');
  const [newTripDays, setNewTripDays] = useState('3');
  const [newTripDesc, setNewTripDesc] = useState('');
  const [newTripError, setNewTripError] = useState<string | null>(null);

  const [pickerQuery, setPickerQuery] = useState('');
  const [pickerFavoritesOnly, setPickerFavoritesOnly] = useState(false);
  const [pickerTargetDay, setPickerTargetDay] = useState<number>(1);
  const [confirmDeleteTripId, setConfirmDeleteTripId] = useState<string | null>(null);

  const placesById = useMemo(() => {
    const map = new Map<string, PlaceItem>();
    for (const item of places) {
      map.set(item.id, item);
    }
    return map;
  }, [places]);

  const activeTrip = useMemo(
    () => trips.find((t) => t.id === activeTripId) ?? trips[0] ?? null,
    [trips, activeTripId],
  );

  const assignedPlaceIds = useMemo(() => {
    return new Set(activeTrip ? activeTrip.stops.map((s) => s.placeId) : []);
  }, [activeTrip]);

  const availablePlaces = useMemo(() => {
    const q = normalizeText(pickerQuery);
    return places.filter((place) => {
      if (assignedPlaceIds.has(place.id)) {
        return false;
      }
      if (pickerFavoritesOnly && !place.favorit) {
        return false;
      }
      if (q.length > 0) {
        const match = [
          place.nama,
          place.kategori,
          place.negaraWilayah,
          place.daerah,
          place.city,
        ].some((field) => normalizeText(field).includes(q));
        if (!match) {
          return false;
        }
      }
      return true;
    });
  }, [places, assignedPlaceIds, pickerQuery, pickerFavoritesOnly]);

  const activeTripCountries = useMemo(() => {
    if (!activeTrip) return 0;
    const set = new Set<string>();
    for (const stop of activeTrip.stops) {
      const p = placesById.get(stop.placeId);
      if (p?.negaraWilayah.trim()) {
        set.add(p.negaraWilayah.trim());
      }
    }
    return set.size;
  }, [activeTrip, placesById]);

  const handleCreateTripSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!newTripName.trim()) {
      setNewTripError('Nama rencana trip wajib diisi.');
      return;
    }
    const days = Number.parseInt(newTripDays, 10) || 1;
    onCreateTrip(newTripName, days, newTripDesc);
    setNewTripName('');
    setNewTripDays('3');
    setNewTripDesc('');
    setNewTripError(null);
    setShowNewTripForm(false);
  };

  const dayList = useMemo(() => {
    if (!activeTrip) return [];
    const days = Array.from({ length: activeTrip.jumlahHari }, (_, idx) => idx + 1);
    const hasUnscheduled = activeTrip.stops.some((s) => s.day === 0);
    return hasUnscheduled ? [...days, 0] : days;
  }, [activeTrip]);

  return (
    <div className="space-y-6">
      {/* Open Editorial Page Heading */}
      <div className="flex flex-col gap-4 border-b border-white/[0.1] pb-6 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <button
            type="button"
            onClick={onBackToDirectory}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[#5EEAD4] hover:text-[#99F6E4]"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Kembali ke Semua Tempat</span>
          </button>
          <div className="mt-3 flex items-center gap-2.5 text-xs font-medium tracking-wide text-[#97C4BD]">
            <span aria-hidden="true" className="h-[2px] w-6 bg-[#EA6A47]" />
            <span>Jadwal Perjalanan · Simulasi Lokal</span>
          </div>
          <h1 className="mt-2 text-3xl font-bold tracking-tight text-white sm:text-[38px] sm:leading-tight">
            Rencana <span className="text-[#5EEAD4]">Trip.</span>
          </h1>
          <p className="mt-2 max-w-xl text-sm leading-relaxed text-[#A8CAC5]">
            Susun jadwal kunjungan harian langsung dari koleksi tempat makan dan tempat menarik.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowNewTripForm((prev) => !prev)}
          className="inline-flex min-h-[42px] self-start items-center gap-1.5 rounded-full bg-[#2DD4BF] px-5 py-2 text-xs font-semibold text-[#052320] transition-colors hover:bg-[#5EEAD4] sm:self-auto sm:text-sm whitespace-nowrap"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          <span>Buat Trip Baru</span>
        </button>
      </div>

      {/* Create Trip Form (Collapsible) */}
      {showNewTripForm && (
        <form
          onSubmit={handleCreateTripSubmit}
          noValidate
          className="rounded-2xl border border-[#22524E] bg-[#0B2624]/95 p-5 shadow-[0_10px_30px_rgba(0,0,0,0.28)]"
        >
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-white">Buat Rencana Trip Baru</h2>
            <button
              type="button"
              onClick={() => {
                setShowNewTripForm(false);
                setNewTripError(null);
              }}
              aria-label="Tutup form buat trip"
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[#8BB7B1] hover:bg-[#143D39] hover:text-white"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-12">
            <div className="sm:col-span-5">
              <label htmlFor="new-trip-name" className="block text-xs font-medium text-[#CBE8E3]">
                Nama Trip <span className="text-red-400">*</span>
              </label>
              <input
                id="new-trip-name"
                type="text"
                value={newTripName}
                onChange={(e) => {
                  setNewTripName(e.target.value);
                  if (newTripError) setNewTripError(null);
                }}
                placeholder="Contoh: Liburan Musim Gugur"
                className="mt-1.5 block w-full rounded-lg border border-[#245753] bg-[#071C1B] px-3 py-2 text-sm text-white placeholder:text-[#66918B] focus:border-[#2DD4BF] focus:outline-none"
              />
              {newTripError && (
                <p role="alert" className="mt-1 text-xs text-red-300">
                  {newTripError}
                </p>
              )}
            </div>

            <div className="sm:col-span-2">
              <label htmlFor="new-trip-days" className="block text-xs font-medium text-[#CBE8E3]">
                Jumlah Hari
              </label>
              <input
                id="new-trip-days"
                type="number"
                min={1}
                max={30}
                value={newTripDays}
                onChange={(e) => setNewTripDays(e.target.value)}
                className="mt-1.5 block w-full rounded-lg border border-[#245753] bg-[#071C1B] px-3 py-2 font-mono text-sm text-white tabular-nums focus:border-[#2DD4BF] focus:outline-none"
              />
            </div>

            <div className="sm:col-span-5">
              <label htmlFor="new-trip-desc" className="block text-xs font-medium text-[#CBE8E3]">
                Catatan Singkat (Opsional)
              </label>
              <input
                id="new-trip-desc"
                type="text"
                value={newTripDesc}
                onChange={(e) => setNewTripDesc(e.target.value)}
                placeholder="Opsional"
                className="mt-1.5 block w-full rounded-lg border border-[#245753] bg-[#071C1B] px-3 py-2 text-sm text-white placeholder:text-[#66918B] focus:border-[#2DD4BF] focus:outline-none"
              />
            </div>
          </div>

          <div className="mt-4 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowNewTripForm(false)}
              className="inline-flex min-h-[38px] items-center rounded-lg border border-[#245753] bg-[#081F1E] px-3.5 py-1.5 text-xs font-medium text-[#DCEFED] hover:bg-[#143D39]"
            >
              Batal
            </button>
            <button
              type="submit"
              className="inline-flex min-h-[38px] items-center rounded-lg bg-[#2DD4BF] px-4 py-1.5 text-xs font-semibold text-[#042320] hover:bg-[#5EEAD4]"
            >
              Simpan Trip
            </button>
          </div>
        </form>
      )}

      {/* Main Split Workspace */}
      {!activeTrip ? (
        <section className="rounded-2xl border border-[#1E4B47] bg-[#0B2624]/92 px-6 py-16 text-center shadow-[0_12px_36px_rgba(0,0,0,0.28)]">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl border border-[#245753] bg-[#103633] text-[#5EEAD4]">
            <CalendarDays className="h-6 w-6" aria-hidden="true" />
          </div>
          <h2 className="mt-4 text-lg font-semibold text-white">Belum ada rencana trip</h2>
          <p className="mx-auto mt-2 max-w-md text-sm text-[#A8CCC6]">
            Buat rencana trip baru lalu pilih tempat makan atau tempat menarik dari daftar utama.
          </p>
          <button
            type="button"
            onClick={() => setShowNewTripForm(true)}
            className="mt-6 inline-flex min-h-[42px] items-center gap-2 rounded-lg bg-gradient-to-r from-[#2DD4BF] to-[#14B8A6] px-4 py-2 text-sm font-semibold text-[#042320] hover:from-[#5EEAD4] hover:to-[#2DD4BF]"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>Buat Trip Baru</span>
          </button>
        </section>
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Left Column: Trip Selector & Place Picker */}
          <div className="space-y-5 lg:col-span-4">
            {/* Trip List */}
            <section
              aria-label="Daftar rencana trip"
              className="rounded-2xl border border-[#1E4B47] bg-[#0C2927]/90 p-4 shadow-[0_10px_28px_rgba(0,0,0,0.24)]"
            >
              <h2 className="text-xs font-semibold text-[#9FD0C9]">Pilih Rencana Trip</h2>
              <div className="mt-3 space-y-1.5">
                {trips.map((trip) => {
                  const isActive = trip.id === activeTrip.id;
                  return (
                    <div
                      key={trip.id}
                      className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2.5 transition-colors ${
                        isActive
                          ? 'border-[#2DD4BF]/55 bg-[#14443F]'
                          : 'border-transparent hover:bg-[#123734]'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          onSelectTrip(trip.id);
                          setPickerTargetDay(1);
                          setConfirmDeleteTripId(null);
                        }}
                        className="min-w-0 flex-1 text-left"
                      >
                        <p
                          className={`truncate text-sm font-semibold ${
                            isActive ? 'text-[#5EEAD4]' : 'text-white'
                          }`}
                        >
                          {trip.nama}
                        </p>
                        <p className="mt-0.5 text-xs text-[#9AC2BC] tabular-nums">
                          {trip.stops.length} tempat · {trip.jumlahHari} hari
                        </p>
                      </button>

                      <button
                        type="button"
                        onClick={() => setConfirmDeleteTripId(trip.id)}
                        aria-label={`Hapus rencana trip ${trip.nama}`}
                        className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-[#7FA9A3] hover:bg-red-950/70 hover:text-red-300"
                      >
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </div>
                  );
                })}
              </div>

              {confirmDeleteTripId && (
                <div
                  role="alert"
                  className="mt-3 rounded-lg border border-red-400/35 bg-red-950/60 p-3 text-xs text-red-100"
                >
                  <p className="font-medium">Hapus rencana trip ini?</p>
                  <p className="mt-0.5 text-red-200/80">
                    Data tempat pada tabel utama tidak ikut terhapus.
                  </p>
                  <div className="mt-2.5 flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        onDeleteTrip(confirmDeleteTripId);
                        setConfirmDeleteTripId(null);
                      }}
                      className="rounded-md bg-red-600 px-3 py-1 font-medium text-white hover:bg-red-500"
                    >
                      Ya, Hapus
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteTripId(null)}
                      className="rounded-md border border-red-400/35 bg-[#0A2321] px-3 py-1 font-medium text-[#DCEFED] hover:bg-[#133A36]"
                    >
                      Batal
                    </button>
                  </div>
                </div>
              )}
            </section>

            {/* Quick Place Picker */}
            <section
              aria-label="Tambah tempat dari daftar utama"
              className="rounded-2xl border border-[#1E4B47] bg-[#0C2927]/90 p-4 shadow-[0_10px_28px_rgba(0,0,0,0.24)]"
            >
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-xs font-semibold text-[#9FD0C9]">
                  Tambah dari Daftar Tempat
                </h2>
                <button
                  type="button"
                  onClick={() => setPickerFavoritesOnly((prev) => !prev)}
                  aria-pressed={pickerFavoritesOnly}
                  className={`inline-flex items-center gap-1 text-xs font-medium ${
                    pickerFavoritesOnly ? 'text-[#FBBF24]' : 'text-[#8BB7B1] hover:text-white'
                  }`}
                >
                  <Star
                    className={`h-3.5 w-3.5 ${
                      pickerFavoritesOnly ? 'fill-[#FBBF24] text-[#FBBF24]' : ''
                    }`}
                    aria-hidden="true"
                  />
                  <span>Favorit</span>
                </button>
              </div>

              <div className="mt-3 space-y-2.5">
                <div className="relative">
                  <label htmlFor="trip-place-search" className="sr-only">
                    Cari tempat untuk ditambahkan ke trip
                  </label>
                  <Search
                    className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#78ABA4]"
                    aria-hidden="true"
                  />
                  <input
                    id="trip-place-search"
                    type="search"
                    value={pickerQuery}
                    onChange={(e) => setPickerQuery(e.target.value)}
                    placeholder="Cari tempat atau kota..."
                    className="block w-full rounded-lg border border-[#245753] bg-[#071C1B] py-2 pl-8 pr-3 text-xs text-white placeholder:text-[#66918B] focus:border-[#2DD4BF] focus:outline-none"
                  />
                </div>

                <div className="flex items-center justify-between gap-2 text-xs">
                  <label htmlFor="picker-day-select" className="text-[#A8CCC6]">
                    Masukkan ke:
                  </label>
                  <div className="relative">
                    <select
                      id="picker-day-select"
                      value={pickerTargetDay}
                      onChange={(e) => setPickerTargetDay(Number(e.target.value))}
                      className="appearance-none rounded-md border border-[#245753] bg-[#071C1B] py-1 pl-2.5 pr-7 text-xs font-medium text-white focus:border-[#2DD4BF] focus:outline-none"
                    >
                      {Array.from({ length: activeTrip.jumlahHari }, (_, idx) => idx + 1).map(
                        (d) => (
                          <option key={d} value={d} className="bg-[#0B2725] text-white">
                            Hari {d}
                          </option>
                        ),
                      )}
                      <option value={0} className="bg-[#0B2725] text-white">
                        Belum dijadwalkan
                      </option>
                    </select>
                    <ChevronDown
                      className="pointer-events-none absolute right-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#78ABA4]"
                      aria-hidden="true"
                    />
                  </div>
                </div>
              </div>

              <div className="mt-3 max-h-[360px] divide-y divide-[#1A433F] overflow-y-auto border-t border-[#1A433F]">
                {availablePlaces.length === 0 ? (
                  <p className="py-6 text-center text-xs text-[#8BB7B1]">
                    Semua tempat yang cocok sudah masuk ke rencana trip ini.
                  </p>
                ) : (
                  availablePlaces.map((place) => (
                    <div
                      key={place.id}
                      className="flex items-center justify-between gap-2 py-2.5"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-xs font-semibold text-white">
                          {place.nama}
                        </p>
                        <p className="truncate text-[11px] text-[#9AC2BC]">
                          {[place.city || place.daerah, place.negaraWilayah, place.kategori]
                            .filter(Boolean)
                            .join(' · ')}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          onAddPlaceToTrip(activeTrip.id, place.id, pickerTargetDay)
                        }
                        aria-label={`Tambahkan ${place.nama} ke ${
                          pickerTargetDay === 0 ? 'Belum dijadwalkan' : `Hari ${pickerTargetDay}`
                        }`}
                        className="inline-flex min-h-[34px] shrink-0 items-center gap-1 rounded-md border border-[#2DD4BF]/40 bg-[#0D3230] px-2.5 py-1 text-xs font-medium text-[#5EEAD4] hover:bg-[#144641] whitespace-nowrap"
                      >
                        <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Tambah</span>
                      </button>
                    </div>
                  ))
                )}
              </div>
            </section>
          </div>

          {/* Right Column: Day-by-Day Itinerary */}
          <div className="space-y-4 lg:col-span-8">
            {/* Active Trip Summary Header */}
            <section className="rounded-2xl border border-[#225450] bg-gradient-to-r from-[#103633] via-[#0E2F2D] to-[#13323B] p-5 shadow-[0_10px_28px_rgba(0,0,0,0.24)]">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                <div>
                  <h2 className="text-lg font-semibold text-white">{activeTrip.nama}</h2>
                  {activeTrip.deskripsi && (
                    <p className="mt-1 text-sm text-[#B8DCD7]">{activeTrip.deskripsi}</p>
                  )}
                  <p className="mt-2 text-xs text-[#9AC2BC] tabular-nums">
                    {activeTrip.stops.length} tempat terjadwal · {activeTrip.jumlahHari} hari ·{' '}
                    {activeTripCountries} negara/wilayah
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => onAddDay(activeTrip.id)}
                  className="inline-flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-lg border border-[#2DD4BF]/45 bg-[#081F1E] px-3.5 py-1.5 text-xs font-medium text-[#5EEAD4] hover:bg-[#143D39] whitespace-nowrap"
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Tambah Hari</span>
                </button>
              </div>
            </section>

            {/* Day Sections */}
            {dayList.map((dayNumber) => {
              const stopsInDay = activeTrip.stops.filter((stop) => stop.day === dayNumber);
              const dayTitle = dayNumber === 0 ? 'Belum dijadwalkan' : `Hari ${dayNumber}`;
              const dayThemes = [
                {
                  border: 'border-[#225450]',
                  body: 'bg-[#0B2624]/92',
                  header: 'border-[#225450] bg-[#123E3A]',
                  title: 'text-[#5EEAD4]',
                },
                {
                  border: 'border-[#1E4B63]',
                  body: 'bg-[#0B2624]/92',
                  header: 'border-[#1E4B63] bg-[#103445]',
                  title: 'text-[#7DD3FC]',
                },
                {
                  border: 'border-[#573C23]',
                  body: 'bg-[#0B2624]/92',
                  header: 'border-[#573C23] bg-[#362618]',
                  title: 'text-[#FDBA74]',
                },
                {
                  border: 'border-[#3C3563]',
                  body: 'bg-[#0B2624]/92',
                  header: 'border-[#3C3563] bg-[#242140]',
                  title: 'text-[#C4B5FD]',
                },
              ];
              const theme =
                dayNumber === 0
                  ? {
                      border: 'border-[#1E4B47]',
                      body: 'bg-[#0B2624]/92',
                      header: 'border-[#1E4B47] bg-[#0F302E]',
                      title: 'text-[#CBE8E3]',
                    }
                  : dayThemes[(dayNumber - 1) % dayThemes.length];

              return (
                <section
                  key={dayNumber}
                  aria-label={`Jadwal ${dayTitle}`}
                  className={`overflow-hidden rounded-2xl border shadow-[0_8px_24px_rgba(0,0,0,0.22)] ${theme.border} ${theme.body}`}
                >
                  <div
                    className={`flex items-center justify-between border-b px-5 py-3 ${theme.header}`}
                  >
                    <h3 className={`text-sm font-semibold ${theme.title}`}>{dayTitle}</h3>
                    <span className="font-mono text-xs text-[#C8E6E1] tabular-nums">
                      {stopsInDay.length} tempat
                    </span>
                  </div>

                  {stopsInDay.length === 0 ? (
                    <p className="px-5 py-6 text-xs text-[#8BB7B1]">
                      Belum ada tempat pada {dayTitle}. Pilih tempat dari panel kiri atau pindahkan
                      dari hari lain.
                    </p>
                  ) : (
                    <div className="divide-y divide-[#183E3B]">
                      {stopsInDay.map((stop, stopIdx) => {
                        const place = placesById.get(stop.placeId);
                        if (!place) {
                          return null;
                        }
                        const locationSummary = [
                          place.daerah,
                          place.city,
                          place.negaraWilayah,
                        ]
                          .filter(Boolean)
                          .join(' · ');

                        return (
                          <div key={stop.id} className="px-5 py-4">
                            <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                              <div className="flex items-start gap-3 min-w-0">
                                <span className="mt-0.5 font-mono text-xs font-medium text-[#73A09A] tabular-nums">
                                  {String(stopIdx + 1).padStart(2, '0')}
                                </span>
                                <div className="min-w-0">
                                  <div className="flex flex-wrap items-center gap-x-2">
                                    <button
                                      type="button"
                                      onClick={() => onSelectPlaceDetail(place)}
                                      className="text-left text-sm font-semibold text-white hover:text-[#5EEAD4]"
                                    >
                                      {place.nama}
                                    </button>
                                    {place.kategori && (
                                      <span
                                        className={`text-xs font-medium ${
                                          place.kategori === 'Tempat Makan'
                                            ? 'text-[#FDBA74]'
                                            : 'text-[#7DD3FC]'
                                        }`}
                                      >
                                        · {place.kategori}
                                      </span>
                                    )}
                                  </div>
                                  <p className="mt-0.5 text-xs text-[#A8CCC6]">{locationSummary}</p>
                                </div>
                              </div>

                              {/* Stop Controls */}
                              <div className="flex flex-wrap items-center gap-1.5 sm:shrink-0">
                                <button
                                  type="button"
                                  onClick={() => onToggleVisited(place)}
                                  aria-pressed={place.sudahDikunjungi}
                                  title={
                                    place.sudahDikunjungi
                                      ? 'Sudah dikunjungi'
                                      : 'Tandai sudah dikunjungi'
                                  }
                                  aria-label={
                                    place.sudahDikunjungi
                                      ? `Tandai ${place.nama} belum dikunjungi`
                                      : `Tandai ${place.nama} sudah dikunjungi`
                                  }
                                  className={`inline-flex h-8 w-8 items-center justify-center rounded-md border ${
                                    place.sudahDikunjungi
                                      ? 'border-[#2DD4BF]/50 bg-[#14443F] text-[#5EEAD4]'
                                      : 'border-[#245753] bg-[#081F1E] text-[#89B6B0] hover:bg-[#143D39] hover:text-white'
                                  }`}
                                >
                                  <MapPinCheck className="h-3.5 w-3.5" aria-hidden="true" />
                                </button>

                                <div className="relative">
                                  <select
                                    aria-label={`Pindahkan hari untuk ${place.nama}`}
                                    value={stop.day}
                                    onChange={(e) =>
                                      onMoveStopToDay(
                                        activeTrip.id,
                                        stop.id,
                                        Number(e.target.value),
                                      )
                                    }
                                    className="h-8 appearance-none rounded-md border border-[#245753] bg-[#081F1E] pl-2.5 pr-7 text-xs text-[#E6F7F4] focus:border-[#2DD4BF] focus:outline-none"
                                  >
                                    {Array.from(
                                      { length: activeTrip.jumlahHari },
                                      (_, i) => i + 1,
                                    ).map((d) => (
                                      <option key={d} value={d} className="bg-[#0B2725] text-white">
                                        Hari {d}
                                      </option>
                                    ))}
                                    <option value={0} className="bg-[#0B2725] text-white">
                                      Belum dijadwalkan
                                    </option>
                                  </select>
                                  <ChevronDown
                                    className="pointer-events-none absolute right-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#78ABA4]"
                                    aria-hidden="true"
                                  />
                                </div>

                                <button
                                  type="button"
                                  disabled={stopIdx === 0}
                                  onClick={() => onReorderStop(activeTrip.id, stop.id, 'up')}
                                  aria-label={`Naikkan urutan ${place.nama}`}
                                  className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-[#245753] bg-[#081F1E] text-[#9BC4BE] hover:bg-[#143D39] hover:text-white disabled:opacity-35"
                                >
                                  <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
                                </button>

                                <button
                                  type="button"
                                  disabled={stopIdx === stopsInDay.length - 1}
                                  onClick={() => onReorderStop(activeTrip.id, stop.id, 'down')}
                                  aria-label={`Turunkan urutan ${place.nama}`}
                                  className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-[#245753] bg-[#081F1E] text-[#9BC4BE] hover:bg-[#143D39] hover:text-white disabled:opacity-35"
                                >
                                  <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />
                                </button>

                                <button
                                  type="button"
                                  onClick={() => onRemoveStop(activeTrip.id, stop.id)}
                                  aria-label={`Keluarkan ${place.nama} dari trip`}
                                  className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-[#245753] bg-[#081F1E] text-[#9BC4BE] hover:border-red-400/40 hover:bg-red-950/70 hover:text-red-300"
                                >
                                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                                </button>
                              </div>
                            </div>

                            {/* Optional personal itinerary note */}
                            <div className="mt-2.5 pl-6">
                              <input
                                type="text"
                                aria-label={`Catatan rencana untuk ${place.nama}`}
                                value={stop.catatan}
                                onChange={(e) =>
                                  onUpdateStopNote(activeTrip.id, stop.id, e.target.value)
                                }
                                placeholder="Tambah catatan singkat untuk jadwal hari ini (opsional)..."
                                className="block w-full rounded-md border border-[#1E4B47] bg-[#081F1E] px-2.5 py-1.5 text-xs text-[#E6F7F4] placeholder:text-[#66918B] transition-colors hover:border-[#2B645F] focus:border-[#2DD4BF] focus:outline-none"
                              />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </section>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
