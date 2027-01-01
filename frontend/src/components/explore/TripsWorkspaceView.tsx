import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { createPortal } from 'react-dom';
import { TodayItinerary } from './TodayItinerary';
import {
  AlertTriangle,
  Calendar,
  ChevronLeft,
  ChevronRight,
  Clock,
  ExternalLink,
  Footprints,
  Hotel,
  Lock,
  MapPin,
  Navigation,
  Plus,
  RefreshCw,
  Sparkles,
  TrainFront,
  Trash2,
  Unlock,
  Users,
  X,
} from 'lucide-react';
import { pollJobUntilDone, travelApi } from '../../services/travelApi';
import type { ExplorePlace, ItineraryStop, TripDay, TripRecord } from '../../types/explore';

interface TripsWorkspaceViewProps {
  places: ExplorePlace[];
  onOpenPlaceById: (placeId: string) => void;
  onLaunchDiscovery: (query: string) => void;
  onToast: (msg: string) => void;
}

const INPUT_CLASS =
  'w-full rounded-xl border border-[#B8E0FA] bg-white px-3.5 py-2 text-sm text-[#17324D] placeholder:text-[#7A94AE] focus:border-[#2463A6] focus:outline-none dark:border-[#E9DED5]/[0.13] dark:bg-[#120E12] dark:text-[#E9DED5] dark:placeholder:text-[#7A6B64] dark:focus:border-[#C48650]';

const WEEKDAY_SHORT = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'];
const WEEKDAY_FULL = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
const MONTH_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];

function parseIsoDateLocal(iso: string): Date {
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  return new Date(y || 2027, (m || 1) - 1, d || 1);
}

function toIsoDateLocal(dt: Date): string {
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, '0');
  const d = String(dt.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function formatShortDate(iso: string): string {
  const dt = parseIsoDateLocal(iso);
  return `${dt.getDate()} ${MONTH_SHORT[dt.getMonth()]}`;
}

function formatFullDate(iso: string): string {
  const dt = parseIsoDateLocal(iso);
  return `${WEEKDAY_FULL[dt.getDay()]}, ${dt.getDate()} ${MONTH_SHORT[dt.getMonth()]} ${dt.getFullYear()}`;
}

function stopToMapQuery(stop: ItineraryStop): string {
  if (stop.coordinates) {
    return `${stop.coordinates.lat},${stop.coordinates.lng}`;
  }
  return [stop.placeName, stop.placeDistrict, stop.placeCity, stop.placeCountry]
    .filter(Boolean)
    .join(', ');
}

function buildDirectionsUrl(
  originQuery: string,
  destQuery: string,
  mode: 'transit' | 'walking',
): string {
  return `https://www.google.com/maps/dir/?api=1&origin=${encodeURIComponent(originQuery)}&destination=${encodeURIComponent(destQuery)}&travelmode=${mode}`;
}

function buildFullDayDirectionsUrl(
  stops: ItineraryStop[],
  hotelOrigin: string | null,
  mode: 'transit' | 'walking',
): string | null {
  if (stops.length === 0) return null;
  const points = [
    ...(hotelOrigin ? [hotelOrigin] : []),
    ...stops.map((s) => stopToMapQuery(s)),
  ];
  if (points.length === 1) {
    return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(points[0])}`;
  }
  const origin = points[0];
  const destination = points[points.length - 1];
  const waypoints = points.slice(1, -1);
  const wpParam =
    waypoints.length > 0 ? `&waypoints=${encodeURIComponent(waypoints.join('|'))}` : '';
  return `https://www.google.com/maps/dir/?api=1&origin=${encodeURIComponent(origin)}&destination=${encodeURIComponent(destination)}${wpParam}&travelmode=${mode}`;
}

function buildEmbeddedRouteUrl(
  originQuery: string | null,
  destQuery: string | null,
  fallbackLabel: string,
  mode: 'transit' | 'walking',
): string {
  if (originQuery && destQuery) {
    const dirflg = mode === 'transit' ? 'r' : 'w';
    return `https://maps.google.com/maps?saddr=${encodeURIComponent(originQuery)}&daddr=${encodeURIComponent(destQuery)}&dirflg=${dirflg}&output=embed`;
  }
  const q = destQuery || originQuery || fallbackLabel;
  return `https://maps.google.com/maps?q=${encodeURIComponent(q)}&z=13&output=embed`;
}

function haversineKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const R = 6371;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLng = ((b.lng - a.lng) * Math.PI) / 180;
  const s1 = Math.sin(dLat / 2);
  const s2 = Math.sin(dLng / 2);
  const val =
    s1 * s1 +
    Math.cos((a.lat * Math.PI) / 180) * Math.cos((b.lat * Math.PI) / 180) * s2 * s2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(val)));
}

interface CalendarWeekCell {
  isoDate: string;
  dayOfMonth: number;
  monthShort: string;
  tripDay: TripDay | null;
}

interface CalendarWeekRow {
  weekIndex: number;
  label: string;
  cells: CalendarWeekCell[];
}

function buildTripCalendarWeeks(trip: TripRecord): CalendarWeekRow[] {
  if (!trip.days.length) return [];
  const dayByIso = new Map<string, TripDay>();
  for (const d of trip.days) {
    dayByIso.set(d.tripDate.slice(0, 10), d);
  }

  const firstDate = parseIsoDateLocal(trip.days[0].tripDate);
  const lastDate = parseIsoDateLocal(trip.days[trip.days.length - 1].tripDate);

  // Align start to Monday of the first trip day's week
  const startMon = new Date(firstDate);
  const offsetToMon = (startMon.getDay() + 6) % 7;
  startMon.setDate(startMon.getDate() - offsetToMon);

  // Align end to Sunday of the last trip day's week
  const endSun = new Date(lastDate);
  const offsetToSun = (7 - endSun.getDay()) % 7;
  endSun.setDate(endSun.getDate() + offsetToSun);

  const weeks: CalendarWeekRow[] = [];
  const cursor = new Date(startMon);
  let weekIdx = 0;

  while (cursor <= endSun) {
    const cells: CalendarWeekCell[] = [];
    const weekStartIso = toIsoDateLocal(cursor);
    for (let i = 0; i < 7; i++) {
      const iso = toIsoDateLocal(cursor);
      cells.push({
        isoDate: iso,
        dayOfMonth: cursor.getDate(),
        monthShort: MONTH_SHORT[cursor.getMonth()],
        tripDay: dayByIso.get(iso) ?? null,
      });
      cursor.setDate(cursor.getDate() + 1);
    }
    const weekEndIso = cells[6].isoDate;
    weeks.push({
      weekIndex: weekIdx,
      label: `${formatShortDate(weekStartIso)} – ${formatShortDate(weekEndIso)}`,
      cells,
    });
    weekIdx++;
  }

  return weeks;
}

export function TripsWorkspaceView({
  places,
  onOpenPlaceById,
  onLaunchDiscovery,
  onToast,
}: TripsWorkspaceViewProps) {
  const [trips, setTrips] = useState<TripRecord[]>([]);
  const [selectedTripId, setSelectedTripId] = useState<string | null>(null);
  const [activeWeekIndex, setActiveWeekIndex] = useState(0);
  const [routeDayNumber, setRouteDayNumber] = useState(1);
  const [routeTravelMode, setRouteTravelMode] = useState<'transit' | 'walking'>('transit');
  const [selectedSegmentIdx, setSelectedSegmentIdx] = useState(0);
  const [openDayNumber, setOpenDayNumber] = useState<number | null>(null);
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

  // Day modal state
  const [generatingDay, setGeneratingDay] = useState<number | null>(null);
  const [shortageBanner, setShortageBanner] = useState<{
    message: string;
    query: string;
  } | null>(null);
  const [showManualAdd, setShowManualAdd] = useState(false);
  const [manualPlaceQuery, setManualPlaceQuery] = useState('');
  const [manualPlaceId, setManualPlaceId] = useState('');
  const [manualStartTime, setManualStartTime] = useState('10:00');
  const [manualDuration, setManualDuration] = useState(90);
  const [manualNotes, setManualNotes] = useState('');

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
    if (!showNewForm && openDayNumber === null) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (openDayNumber !== null) setOpenDayNumber(null);
        else if (showNewForm) setShowNewForm(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showNewForm, openDayNumber]);

  const activeTrip = trips.find((t) => t.id === selectedTripId) ?? trips[0] ?? null;

  useEffect(() => {
    setActiveWeekIndex(0);
    setRouteDayNumber(1);
    setSelectedSegmentIdx(0);
    setOpenDayNumber(null);
    setShowManualAdd(false);
  }, [activeTrip?.id]);

  useEffect(() => {
    setSelectedSegmentIdx(0);
  }, [routeDayNumber]);

  useEffect(() => {
    setShowManualAdd(false);
    setManualPlaceId('');
    setManualPlaceQuery('');
    setManualNotes('');
  }, [openDayNumber]);

  const activeTripCities = useMemo(() => {
    if (!activeTrip) return [];
    if (activeTrip.cities && activeTrip.cities.length > 0) return activeTrip.cities;
    return activeTrip.cityName
      .split(/[,/&]+/)
      .map((s) => s.trim())
      .filter(Boolean);
  }, [activeTrip]);

  const calendarWeeks = useMemo(
    () => (activeTrip ? buildTripCalendarWeeks(activeTrip) : []),
    [activeTrip],
  );

  const currentWeek = calendarWeeks[activeWeekIndex] ?? calendarWeeks[0] ?? null;

  const openDay = useMemo(
    () =>
      activeTrip && openDayNumber !== null
        ? activeTrip.days.find((d) => d.dayNumber === openDayNumber) ?? null
        : null,
    [activeTrip, openDayNumber],
  );

  const routeDay = useMemo(
    () =>
      activeTrip
        ? activeTrip.days.find((d) => d.dayNumber === routeDayNumber) ?? activeTrip.days[0] ?? null
        : null,
    [activeTrip, routeDayNumber],
  );

  const routeSegments = useMemo(() => {
    if (!activeTrip || !routeDay || routeDay.items.length === 0) return [];
    const dayCity = routeDay.dayCity || activeTripCities[0] || activeTrip.cityName;
    const hotelQuery = activeTrip.hotelName
      ? `${activeTrip.hotelName}, ${dayCity}, ${activeTrip.countryName}`
      : null;

    const segs: Array<{
      index: number;
      fromLabel: string;
      toLabel: string;
      originQuery: string;
      destQuery: string;
      timeRange: string;
      distanceNote: string;
      transitUrl: string;
      walkingUrl: string;
      stop: ItineraryStop;
    }> = [];

    routeDay.items.forEach((stop, idx) => {
      const destQuery = stopToMapQuery(stop);
      if (idx === 0 && hotelQuery) {
        segs.push({
          index: segs.length,
          fromLabel: `Hotel: ${activeTrip.hotelName}`,
          toLabel: `1. ${stop.placeName}`,
          originQuery: hotelQuery,
          destQuery,
          timeRange: `Tiba ${stop.startTime}`,
          distanceNote: 'Cek rute kereta / jalan dari hotel di peta',
          transitUrl: buildDirectionsUrl(hotelQuery, destQuery, 'transit'),
          walkingUrl: buildDirectionsUrl(hotelQuery, destQuery, 'walking'),
          stop,
        });
      } else if (idx > 0) {
        const prev = routeDay.items[idx - 1];
        const originQuery = stopToMapQuery(prev);
        let distanceNote = 'Buka rute untuk estimasi kereta & jalan kaki';
        if (prev.coordinates && stop.coordinates) {
          const km = haversineKm(prev.coordinates, stop.coordinates);
          const walkMin = Math.max(2, Math.round((km * 1.25 / 4.5) * 60));
          const transitMin = Math.max(4, Math.round(km * 2.8 + 5));
          distanceNote = `~${km.toFixed(1)} km · est. 🚆 ${transitMin} mnt / 🚶 ${walkMin} mnt`;
        }
        segs.push({
          index: segs.length,
          fromLabel: `${idx}. ${prev.placeName}`,
          toLabel: `${idx + 1}. ${stop.placeName}`,
          originQuery,
          destQuery,
          timeRange: `${prev.endTime} → ${stop.startTime}`,
          distanceNote,
          transitUrl: buildDirectionsUrl(originQuery, destQuery, 'transit'),
          walkingUrl: buildDirectionsUrl(originQuery, destQuery, 'walking'),
          stop,
        });
      }
    });

    return segs;
  }, [activeTrip, routeDay, activeTripCities]);

  const totalScheduledStops = useMemo(() => {
    if (!activeTrip) return 0;
    return activeTrip.days.reduce((sum, d) => sum + d.items.length, 0);
  }, [activeTrip]);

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
    if (
      cityDraft.trim() &&
      !finalCities.some((c) => c.toLowerCase() === cityDraft.trim().toLowerCase())
    ) {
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
      onToast(`Plan Trip "${created.name}" (${finalCities.join(' → ')}) berhasil dibuat.`);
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
    setShowManualAdd(false);
    setManualPlaceId('');
    setManualPlaceQuery('');
    setManualNotes('');
    onToast('Tempat ditambahkan ke jadwal hari ini.');
  };

  const handleRemoveStop = async (dayNumber: number, itemId: string) => {
    if (!activeTrip) return;
    const updated = await travelApi.deleteItineraryItem(activeTrip.id, dayNumber, itemId);
    setTrips((prev) => prev.map((t) => (t.id === updated.id ? updated : t)));
  };

  const handleDeleteTrip = async (tripId: string) => {
    await travelApi.deleteTrip(tripId);
    setSelectedTripId(null);
    setOpenDayNumber(null);
    await refreshTrips();
    onToast('Plan Trip dihapus.');
  };

  // Portal 1: Create Plan Trip Modal (strictly viewport-centered on document.body with blurred backdrop)
  const createTripModal =
    showNewForm && typeof document !== 'undefined'
      ? createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="plan-trip-modal-title"
            onClick={() => setShowNewForm(false)}
            className="fixed inset-0 z-[100] flex items-center justify-center bg-[#17324D]/45 p-4 backdrop-blur-md transition-opacity dark:bg-[#080608]/72"
          >
            <form
              onClick={(e) => e.stopPropagation()}
              onSubmit={handleCreateTrip}
              className="animate-dropdown-enter max-h-[86vh] w-full max-w-2xl space-y-5 overflow-y-auto rounded-3xl border border-[#B8E0FA] bg-white/98 p-6 shadow-[0_24px_60px_rgba(16,41,66,0.28)] dark:border-[#E9DED5]/[0.12] dark:bg-[#191316]/98 dark:shadow-[0_24px_64px_rgba(0,0,0,0.78)] sm:p-7"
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
                    Pilih 1 kota atau beberapa kota sekaligus (multi-city). Kalender mingguan otomatis disiapkan.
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

              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[#17324D] dark:text-[#E9DED5]">
                    Kota Tujuan (1 Kota atau Multi-City) *
                  </span>
                  <span className="text-[11px] text-[#58738D] dark:text-[#A6978E]">
                    {selectedCities.length > 1
                      ? `Mode Multi-City (${selectedCities.length} kota)`
                      : 'Tambah kota lain untuk multi-city'}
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
                  <div className="flex min-w-[160px] flex-1 items-center gap-1.5">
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
                    <span className="text-[#58738D] dark:text-[#A6978E]">Kota di koleksi:</span>
                    {availablePlaceCities.slice(0, 7).map(({ city, count }) => {
                      const picked = selectedCities.some(
                        (c) => c.toLowerCase() === city.toLowerCase(),
                      );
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
                    Jumlah Traveler *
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
                  placeholder="cth. Solasia Residence Taito / Namba Osaka"
                  className={INPUT_CLASS}
                />
              </label>

              <label className="block space-y-1.5">
                <span className="block text-xs font-semibold text-[#17324D] dark:text-[#E9DED5]">
                  Preferensi &amp; Arahan AI Lokal (Opsional)
                </span>
                <textarea
                  rows={2}
                  value={preferences}
                  onChange={(e) => setPreferences(e.target.value)}
                  placeholder="cth. Fokus kuliner ramen & belanja santai, berangkat jam 10:00..."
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
          </div>,
          document.body,
        )
      : null;

  // Portal 2: Day Detail Modal Popup (viewport-centered, compact max-w-2xl, blurred backdrop)
  const dayDetailModal =
    activeTrip && openDay && typeof document !== 'undefined'
      ? createPortal(
          (() => {
            const dayCity = openDay.dayCity || activeTripCities[0] || activeTrip.cityName;
            const cityChoices = Array.from(
              new Set([dayCity, ...activeTripCities, ...availablePlaceCities.map((c) => c.city)]),
            );
            const pickerPlaces = getFilteredPickerPlaces(dayCity);

            return (
              <div
                role="dialog"
                aria-modal="true"
                aria-labelledby="day-detail-modal-title"
                onClick={() => setOpenDayNumber(null)}
                className="fixed inset-0 z-[100] flex items-center justify-center bg-[#17324D]/45 p-4 backdrop-blur-md transition-opacity dark:bg-[#080608]/72"
              >
                <div
                  onClick={(e) => e.stopPropagation()}
                  className="animate-dropdown-enter flex max-h-[86vh] w-full max-w-2xl flex-col overflow-hidden rounded-3xl border border-[#B8E0FA] bg-white/98 shadow-[0_24px_60px_rgba(16,41,66,0.28)] dark:border-[#E9DED5]/[0.12] dark:bg-[#191316]/98 dark:shadow-[0_24px_64px_rgba(0,0,0,0.78)]"
                >
                  {/* Sticky Modal Header */}
                  <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#D4ECFC] px-6 py-4 dark:border-[#E9DED5]/[0.08]">
                    <div>
                      <div className="flex flex-wrap items-center gap-2.5">
                        <h2
                          id="day-detail-modal-title"
                          className="font-serif text-xl font-semibold text-[#17324D] dark:text-[#E9DED5]"
                        >
                          Hari {openDay.dayNumber} · {formatFullDate(openDay.tripDate)}
                        </h2>
                        <select
                          aria-label={`Kota untuk Hari ${openDay.dayNumber}`}
                          value={dayCity}
                          onChange={(e) => void handleChangeDayCity(openDay.dayNumber, e.target.value)}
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
                      <p className="mt-1 text-xs text-[#58738D] dark:text-[#A6978E]">
                        {openDay.items.length} tempat terjadwal di {dayCity}
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={() => setOpenDayNumber(null)}
                      aria-label="Tutup detail hari"
                      className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-[#B8E0FA] bg-white text-[#4B6B8A] hover:border-[#3987D8] hover:text-[#17324D] dark:border-[#E9DED5]/[0.12] dark:bg-[#120E12] dark:text-[#A6978E]"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>

                  {/* Action Controls */}
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#D4ECFC]/70 bg-[#F8FCFF] px-6 py-3 dark:border-[#E9DED5]/[0.07] dark:bg-[#140F13]">
                    <button
                      type="button"
                      onClick={() => setShowManualAdd((p) => !p)}
                      className="inline-flex items-center gap-1.5 rounded-full border border-[#9FD0F6] bg-white px-3.5 py-1.5 text-xs font-semibold text-[#17324D] hover:bg-[#E5F4FF] dark:border-[#E9DED5]/[0.12] dark:bg-[#261419] dark:text-[#E9DED5]"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      <span>{showManualAdd ? 'Tutup Form Tambah' : 'Tambah Tempat'}</span>
                    </button>

                    <button
                      type="button"
                      disabled={generatingDay === openDay.dayNumber}
                      onClick={() => void handleGenerateDay(activeTrip.id, openDay.dayNumber)}
                      className="inline-flex items-center gap-1.5 rounded-full bg-[#2463A6] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#1D538E] disabled:opacity-50 dark:bg-[#682A30] dark:text-[#E9DED5] dark:hover:bg-[#7D343A]"
                    >
                      <RefreshCw
                        className={`h-3.5 w-3.5 ${
                          generatingDay === openDay.dayNumber ? 'animate-spin' : ''
                        }`}
                      />
                      <span>
                        {generatingDay === openDay.dayNumber
                          ? 'AI Lokal menyusun...'
                          : `Auto-Plan ${dayCity} (AI Lokal)`}
                      </span>
                    </button>
                  </div>

                  {/* Scrollable Day Timeline Body */}
                  <div className="flex-1 space-y-4 overflow-y-auto px-6 py-5">
                    {showManualAdd && (
                      <div className="space-y-2.5 rounded-2xl border border-[#B8E0FA] bg-[#F1F8FF] p-4 dark:border-[#E9DED5]/[0.09] dark:bg-[#140F13]">
                        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                          <input
                            value={manualPlaceQuery}
                            onChange={(e) => setManualPlaceQuery(e.target.value)}
                            placeholder="Filter nama / daerah..."
                            className="rounded-xl border border-[#B8E0FA] bg-white px-3 py-1.5 text-xs dark:border-[#E9DED5]/[0.12] dark:bg-[#120E12]"
                          />
                          <select
                            value={manualPlaceId}
                            onChange={(e) => setManualPlaceId(e.target.value)}
                            className="rounded-xl border border-[#B8E0FA] bg-white px-3 py-1.5 text-xs dark:border-[#E9DED5]/[0.12] dark:bg-[#120E12] sm:col-span-2"
                          >
                            <option value="">
                              Pilih tempat ({pickerPlaces.length} tersedia, prioritas {dayCity})...
                            </option>
                            {pickerPlaces.map((p) => (
                              <option key={p.id} value={p.id}>
                                [{p.cityName}] {p.name} {p.category ? `· ${p.category}` : ''}{' '}
                                {p.district ? `(${p.district})` : ''}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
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
                          <button
                            type="button"
                            disabled={!manualPlaceId}
                            onClick={() => void handleAddManualStop(openDay.dayNumber)}
                            className="rounded-full bg-[#2463A6] px-4 py-1.5 text-xs font-semibold text-white disabled:opacity-40 dark:bg-[#682A30]"
                          >
                            Tambahkan
                          </button>
                        </div>
                        <input
                          value={manualNotes}
                          onChange={(e) => setManualNotes(e.target.value)}
                          placeholder="Catatan singkat (opsional)..."
                          className="w-full rounded-xl border border-[#B8E0FA] bg-white px-3 py-1.5 text-xs dark:border-[#E9DED5]/[0.12] dark:bg-[#120E12]"
                        />
                      </div>
                    )}

                    {openDay.items.length === 0 ? (
                      <div className="rounded-2xl border border-dashed border-[#9FD0F6] p-8 text-center dark:border-[#E9DED5]/[0.12]">
                        <p className="font-serif text-base font-semibold text-[#17324D] dark:text-[#E9DED5]">
                          Belum ada tujuan di Hari {openDay.dayNumber}
                        </p>
                        <p className="mt-1 text-xs text-[#58738D] dark:text-[#A6978E]">
                          Klik &ldquo;Auto-Plan {dayCity} (AI Lokal)&rdquo; atau &ldquo;Tambah Tempat&rdquo; untuk mulai menyusun rute hari ini.
                        </p>
                      </div>
                    ) : (
                      <div className="space-y-3">
                        {openDay.items.map((item, idx) => (
                          <div
                            key={item.id}
                            className="rounded-2xl border border-[#B8E0FA]/90 bg-[#F8FCFF] p-4 dark:border-[#E9DED5]/[0.09] dark:bg-[#140F13]"
                          >
                            <div className="flex flex-wrap items-start justify-between gap-2">
                              <div className="min-w-0 flex-1">
                                <div className="flex flex-wrap items-center gap-2 text-xs">
                                  <input
                                    type="time"
                                    value={item.startTime}
                                    onChange={(e) =>
                                      void handleUpdateTime(
                                        openDay.dayNumber,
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
                                  onClick={() => {
                                    setOpenDayNumber(null);
                                    onOpenPlaceById(item.placeId);
                                  }}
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

                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() =>
                                    void handleToggleLock(openDay.dayNumber, item.id, item.locked)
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
                                    void handleShiftOrder(
                                      openDay.dayNumber,
                                      item.id,
                                      item.sortOrder - 1,
                                    )
                                  }
                                  className="rounded-full border border-[#B8E0FA] px-2 py-1 text-[11px] font-semibold dark:border-[#E9DED5]/[0.12]"
                                >
                                  ↑
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    void handleShiftOrder(
                                      openDay.dayNumber,
                                      item.id,
                                      item.sortOrder + 1,
                                    )
                                  }
                                  className="rounded-full border border-[#B8E0FA] px-2 py-1 text-[11px] font-semibold dark:border-[#E9DED5]/[0.12]"
                                >
                                  ↓
                                </button>
                                <button
                                  type="button"
                                  onClick={() => void handleRemoveStop(openDay.dayNumber, item.id)}
                                  aria-label="Hapus stop"
                                  className="rounded-full p-1.5 text-[#58738D] hover:text-rose-600"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            </div>

                            <div className="mt-2 space-y-1 text-[11px] text-[#4B6B8A] dark:text-[#B4A49B]">
                              <p>• {item.hoursNote}</p>
                              <p>• {item.travelTimeNote}</p>
                              {item.notes && <p>• Catatan: {item.notes}</p>}
                            </div>

                            <div className="mt-2.5 flex flex-wrap items-center gap-3 text-xs">
                              {(() => {
                                const prevStop = idx > 0 ? openDay.items[idx - 1] : null;
                                const originQ = prevStop
                                  ? stopToMapQuery(prevStop)
                                  : activeTrip.hotelName
                                    ? `${activeTrip.hotelName}, ${dayCity}, ${activeTrip.countryName}`
                                    : null;
                                const destQ = stopToMapQuery(item);
                                if (originQ) {
                                  return (
                                    <>
                                      <a
                                        href={buildDirectionsUrl(originQ, destQ, 'transit')}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="inline-flex items-center gap-1 font-semibold text-[#2463A6] hover:underline dark:text-[#C48650]"
                                      >
                                        <TrainFront className="h-3.5 w-3.5" />
                                        <span>Rute Kereta</span>
                                        <ExternalLink className="h-3 w-3" />
                                      </a>
                                      <a
                                        href={buildDirectionsUrl(originQ, destQ, 'walking')}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="inline-flex items-center gap-1 font-semibold text-[#355370] hover:underline dark:text-[#B4A49B]"
                                      >
                                        <Footprints className="h-3.5 w-3.5" />
                                        <span>Rute Jalan Kaki</span>
                                        <ExternalLink className="h-3 w-3" />
                                      </a>
                                    </>
                                  );
                                }
                                return item.routeUrl ? (
                                  <a
                                    href={item.routeUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center gap-1.5 font-semibold text-[#2463A6] hover:underline dark:text-[#C48650]"
                                  >
                                    <MapPin className="h-3.5 w-3.5" />
                                    <span>Buka Lokasi di Google Maps</span>
                                    <ExternalLink className="h-3 w-3" />
                                  </a>
                                ) : null;
                              })()}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            );
          })(),
          document.body,
        )
      : null;

  return (
    <div className="mx-auto max-w-6xl space-y-7 pb-16">
      <header className="flex flex-col gap-4 border-b border-[#B8E0FA]/90 pb-6 pt-2 dark:border-[#E9DED5]/[0.08] sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="flex items-center gap-2.5 text-xs font-medium text-[#2463A6] dark:text-[#C48650]">
            <Calendar className="h-3.5 w-3.5" />
            <span>Plan Trip · Kalender Mingguan (1 Kota &amp; Multi-City)</span>
          </div>
          <h1 className="mt-2 font-serif text-3xl font-semibold tracking-tight text-[#17324D] dark:text-[#E9DED5] sm:text-4xl">
            Plan Trip
          </h1>
          <p className="mt-1.5 max-w-2xl text-sm text-[#24476B] dark:text-[#B4A49B]">
            Lihat jadwal perjalanan per minggu dalam bentuk kalender. Klik hari mana saja untuk membuka pop-up detail kunjungan, ubah kota, atau susun rute dengan AI lokal.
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

      {!loading && <TodayItinerary trips={trips} />}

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
            Klik &ldquo;Buat Plan Trip Baru&rdquo; untuk membuat kalender perjalanan 1 kota atau multi-kota.
          </p>
        </div>
      ) : (
        <div className="space-y-6">
          {/* Trip Selector Strip */}
          <div className="flex flex-wrap items-center gap-2.5">
            {trips.map((trip) => {
              const isSelected = activeTrip?.id === trip.id;
              const citiesList =
                trip.cities && trip.cities.length > 0 ? trip.cities : [trip.cityName];
              return (
                <div
                  key={trip.id}
                  onClick={() => setSelectedTripId(trip.id)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => e.key === 'Enter' && setSelectedTripId(trip.id)}
                  className={`flex cursor-pointer items-center gap-3 rounded-2xl border px-4 py-2.5 transition-all ${
                    isSelected
                      ? 'border-[#2463A6] bg-[#E5F4FF]/95 shadow-xs dark:border-[#C48650] dark:bg-[#261419]/95'
                      : 'border-[#B8E0FA] bg-white/90 hover:border-[#3987D8] dark:border-[#E9DED5]/[0.09] dark:bg-[#191316]/90'
                  }`}
                >
                  <div>
                    <p className="font-serif text-sm font-semibold text-[#17324D] dark:text-[#E9DED5]">
                      {trip.name}
                    </p>
                    <p className="text-[11px] text-[#58738D] dark:text-[#A6978E]">
                      {citiesList.join(' → ')} · {trip.days.length} hari
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      void handleDeleteTrip(trip.id);
                    }}
                    aria-label="Hapus plan trip"
                    className="rounded-full p-1 text-[#58738D] hover:bg-rose-100 hover:text-rose-600 dark:hover:bg-rose-950/50"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              );
            })}
          </div>

          {activeTrip && (
            <div className="space-y-5">
              {/* Trip Summary Strip */}
              <div className="grid grid-cols-2 gap-3 rounded-3xl border border-[#B8E0FA] bg-white/92 p-4 text-xs dark:border-[#E9DED5]/[0.09] dark:bg-[#191316]/90 sm:grid-cols-4">
                <div className="flex items-center gap-2.5">
                  <MapPin className="h-4 w-4 shrink-0 text-[#2463A6] dark:text-[#C48650]" />
                  <div className="min-w-0">
                    <p className="text-[11px] text-[#58738D] dark:text-[#A6978E]">
                      Destinasi ({activeTripCities.length > 1 ? 'Multi-City' : '1 Kota'})
                    </p>
                    <p className="truncate font-semibold">{activeTripCities.join(' → ')}</p>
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

              {/* Weekly Calendar Container */}
              {currentWeek && (
                <section className="rounded-3xl border border-[#B8E0FA] bg-white/94 p-5 shadow-xs dark:border-[#E9DED5]/[0.10] dark:bg-[#191316]/94 sm:p-6">
                  {/* Week Switcher Header */}
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#D4ECFC] pb-4 dark:border-[#E9DED5]/[0.08]">
                    <div>
                      <p className="text-[11px] font-semibold uppercase tracking-wide text-[#2463A6] dark:text-[#C48650]">
                        Kalender Mingguan · Minggu {currentWeek.weekIndex + 1} dari{' '}
                        {calendarWeeks.length}
                      </p>
                      <h2 className="mt-0.5 font-serif text-xl font-semibold text-[#17324D] dark:text-[#E9DED5]">
                        {currentWeek.label}
                      </h2>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={activeWeekIndex <= 0}
                        onClick={() => setActiveWeekIndex((w) => Math.max(0, w - 1))}
                        aria-label="Minggu sebelumnya"
                        className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-[#B8E0FA] bg-white text-[#2463A6] disabled:opacity-35 dark:border-[#E9DED5]/[0.12] dark:bg-[#120E12] dark:text-[#E9DED5]"
                      >
                        <ChevronLeft className="h-4 w-4" />
                      </button>
                      {calendarWeeks.length > 1 && (
                        <div className="hidden items-center gap-1 sm:flex">
                          {calendarWeeks.map((wk) => (
                            <button
                              key={wk.weekIndex}
                              type="button"
                              onClick={() => setActiveWeekIndex(wk.weekIndex)}
                              className={`rounded-full px-3 py-1 text-xs font-semibold transition-colors ${
                                wk.weekIndex === activeWeekIndex
                                  ? 'bg-[#2463A6] text-white dark:bg-[#682A30] dark:text-[#E9DED5]'
                                  : 'border border-[#B8E0FA] text-[#4B6B8A] dark:border-[#E9DED5]/[0.1] dark:text-[#A6978E]'
                              }`}
                            >
                              M{wk.weekIndex + 1}
                            </button>
                          ))}
                        </div>
                      )}
                      <button
                        type="button"
                        disabled={activeWeekIndex >= calendarWeeks.length - 1}
                        onClick={() =>
                          setActiveWeekIndex((w) => Math.min(calendarWeeks.length - 1, w + 1))
                        }
                        aria-label="Minggu berikutnya"
                        className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-[#B8E0FA] bg-white text-[#2463A6] disabled:opacity-35 dark:border-[#E9DED5]/[0.12] dark:bg-[#120E12] dark:text-[#E9DED5]"
                      >
                        <ChevronRight className="h-4 w-4" />
                      </button>
                    </div>
                  </div>

                  {/* Weekday Column Headers (Desktop) */}
                  <div className="mt-4 hidden grid-cols-7 gap-2.5 text-center text-[11px] font-semibold uppercase tracking-wide text-[#58738D] dark:text-[#A6978E] lg:grid">
                    {WEEKDAY_SHORT.map((dayName) => (
                      <div key={dayName} className="py-1">
                        {dayName}
                      </div>
                    ))}
                  </div>

                  {/* 7-Day Weekly Grid */}
                  <div className="mt-2 grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-7">
                    {currentWeek.cells.map((cell, colIdx) => {
                      const td = cell.tripDay;
                      if (!td) {
                        return (
                          <div
                            key={cell.isoDate}
                            className="hidden min-h-[156px] flex-col justify-between rounded-2xl border border-dashed border-[#D4ECFC]/70 bg-[#F8FCFF]/45 p-3 opacity-50 dark:border-[#E9DED5]/[0.06] dark:bg-[#120E12]/40 lg:flex"
                          >
                            <span className="font-mono text-xs text-[#7A94AE] dark:text-[#7A6B64]">
                              {cell.dayOfMonth} {cell.monthShort}
                            </span>
                            <span className="text-[10px] text-[#7A94AE] dark:text-[#6E5F58]">
                              Di luar trip
                            </span>
                          </div>
                        );
                      }

                      const dayCity = td.dayCity || activeTripCities[0] || activeTrip.cityName;

                      return (
                        <button
                          key={cell.isoDate}
                          type="button"
                          onClick={() => {
                            setRouteDayNumber(td.dayNumber);
                            setOpenDayNumber(td.dayNumber);
                          }}
                          className="group flex min-h-[168px] flex-col justify-between rounded-2xl border border-[#9FD0F6] bg-[#F4FAFF] p-3.5 text-left transition-all duration-200 hover:-translate-y-0.5 hover:border-[#2463A6] hover:bg-white hover:shadow-[0_12px_26px_rgba(36,99,166,0.16)] dark:border-[#C48650]/30 dark:bg-[#1E1418] dark:hover:border-[#C48650] dark:hover:bg-[#26161B]"
                        >
                          <div className="space-y-2">
                            <div className="flex items-center justify-between gap-1.5">
                              <span className="font-mono text-xs font-semibold text-[#17324D] dark:text-[#E9DED5]">
                                <span className="mr-1 text-[10px] font-normal text-[#58738D] lg:hidden dark:text-[#A6978E]">
                                  {WEEKDAY_SHORT[colIdx]}
                                </span>
                                {cell.dayOfMonth} {cell.monthShort}
                              </span>
                              <span className="rounded-full bg-[#2463A6] px-2 py-0.5 text-[10px] font-semibold text-white dark:bg-[#682A30] dark:text-[#E9DED5]">
                                H{td.dayNumber}
                              </span>
                            </div>

                            <span className="inline-block rounded-full bg-[#DCEEFF] px-2.5 py-0.5 text-[10px] font-semibold text-[#1D4E89] dark:bg-[#2C181E] dark:text-[#C48650]">
                              {dayCity}
                            </span>

                            {td.items.length > 0 ? (
                              <ul className="space-y-1 pt-1">
                                {td.items.slice(0, 3).map((item) => (
                                  <li
                                    key={item.id}
                                    className="truncate text-[11px] leading-snug text-[#24476B] dark:text-[#D5C3B6]"
                                  >
                                    <span className="font-mono text-[10px] text-[#3987D8] dark:text-[#C48650]">
                                      {item.startTime}
                                    </span>{' '}
                                    {item.placeName}
                                  </li>
                                ))}
                                {td.items.length > 3 && (
                                  <li className="text-[10px] font-medium text-[#58738D] dark:text-[#A6978E]">
                                    +{td.items.length - 3} tempat lagi
                                  </li>
                                )}
                              </ul>
                            ) : (
                              <p className="pt-2 text-[11px] italic text-[#58738D] dark:text-[#8A7B73]">
                                Belum ada jadwal
                              </p>
                            )}
                          </div>

                          <div className="mt-3 flex items-center justify-between border-t border-[#D4ECFC]/80 pt-2 text-[10px] font-semibold text-[#2463A6] group-hover:text-[#17324D] dark:border-[#E9DED5]/[0.08] dark:text-[#C48650] dark:group-hover:text-[#F4E6DA]">
                            <span>{td.items.length} tempat</span>
                            <span>Lihat detail →</span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </section>
              )}

              {/* Daily Route Map & Step-by-Step Train / Walking Flow */}
              {routeDay && (
                <section className="rounded-3xl border border-[#B8E0FA] bg-white/94 p-5 shadow-xs dark:border-[#E9DED5]/[0.10] dark:bg-[#191316]/94 sm:p-6">
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#D4ECFC] pb-4 dark:border-[#E9DED5]/[0.08]">
                    <div>
                      <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wide text-[#2463A6] dark:text-[#C48650]">
                        <Navigation className="h-3.5 w-3.5" />
                        <span>Peta &amp; Alur Rute Harian</span>
                      </div>
                      <h2 className="mt-0.5 font-serif text-xl font-semibold text-[#17324D] dark:text-[#E9DED5]">
                        Rute Hari {routeDay.dayNumber} ·{' '}
                        {routeDay.dayCity || activeTripCities[0] || activeTrip.cityName}
                      </h2>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {/* Transport mode toggle: Train/Transit vs Walking */}
                      <div className="inline-flex rounded-full border border-[#B8E0FA] bg-[#F1F8FF] p-0.5 text-xs dark:border-[#E9DED5]/[0.12] dark:bg-[#120E12]">
                        <button
                          type="button"
                          onClick={() => setRouteTravelMode('transit')}
                          className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 font-semibold transition-colors ${
                            routeTravelMode === 'transit'
                              ? 'bg-[#2463A6] text-white dark:bg-[#682A30] dark:text-[#E9DED5]'
                              : 'text-[#4B6B8A] dark:text-[#A6978E]'
                          }`}
                        >
                          <TrainFront className="h-3.5 w-3.5" />
                          <span>Kereta / Transit</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setRouteTravelMode('walking')}
                          className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 font-semibold transition-colors ${
                            routeTravelMode === 'walking'
                              ? 'bg-[#2463A6] text-white dark:bg-[#682A30] dark:text-[#E9DED5]'
                              : 'text-[#4B6B8A] dark:text-[#A6978E]'
                          }`}
                        >
                          <Footprints className="h-3.5 w-3.5" />
                          <span>Jalan Kaki</span>
                        </button>
                      </div>

                      {(() => {
                        const dayCity =
                          routeDay.dayCity || activeTripCities[0] || activeTrip.cityName;
                        const hotelOrigin = activeTrip.hotelName
                          ? `${activeTrip.hotelName}, ${dayCity}, ${activeTrip.countryName}`
                          : null;
                        const fullUrl = buildFullDayDirectionsUrl(
                          routeDay.items,
                          hotelOrigin,
                          routeTravelMode,
                        );
                        return fullUrl ? (
                          <a
                            href={fullUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 rounded-full bg-[#2463A6] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#1D538E] dark:bg-[#682A30] dark:text-[#E9DED5] dark:hover:bg-[#7D343A]"
                          >
                            <span>Buka Full Rute di Maps</span>
                            <ExternalLink className="h-3 w-3" />
                          </a>
                        ) : null;
                      })()}
                    </div>
                  </div>

                  {/* Quick Day Switcher Pills for Route Preview */}
                  <div className="mt-4 flex flex-wrap items-center gap-1.5">
                    {activeTrip.days.map((d) => (
                      <button
                        key={d.id}
                        type="button"
                        onClick={() => setRouteDayNumber(d.dayNumber)}
                        className={`rounded-full px-3 py-1 text-xs font-semibold transition-colors ${
                          d.dayNumber === routeDay.dayNumber
                            ? 'bg-[#2463A6] text-white dark:bg-[#682A30] dark:text-[#E9DED5]'
                            : 'border border-[#B8E0FA] bg-white text-[#4B6B8A] hover:border-[#3987D8] dark:border-[#E9DED5]/[0.1] dark:bg-[#120E12] dark:text-[#A6978E]'
                        }`}
                      >
                        Hari {d.dayNumber} · {d.dayCity || activeTrip.cityName} ({d.items.length})
                      </button>
                    ))}
                  </div>

                  {routeDay.items.length === 0 ? (
                    <div className="mt-4 rounded-2xl border border-dashed border-[#9FD0F6] p-8 text-center dark:border-[#E9DED5]/[0.12]">
                      <p className="text-sm font-medium text-[#17324D] dark:text-[#E9DED5]">
                        Belum ada titik rute di Hari {routeDay.dayNumber}
                      </p>
                      <p className="mt-1 text-xs text-[#58738D] dark:text-[#A6978E]">
                        Klik kartu Hari {routeDay.dayNumber} di kalender atas lalu pilih &ldquo;Auto-Plan&rdquo; atau &ldquo;Tambah Tempat&rdquo; untuk membangun rute peta.
                      </p>
                    </div>
                  ) : (
                    <div className="mt-5 grid grid-cols-1 gap-5 lg:grid-cols-12">
                      {/* Left: Step-by-step Dari -> Ke Flow */}
                      <div className="space-y-2.5 lg:col-span-5">
                        <p className="text-[11px] font-medium text-[#58738D] dark:text-[#A6978E]">
                          Klik segmen perjalanan di bawah untuk melihat jalur{' '}
                          {routeTravelMode === 'transit' ? 'kereta/transit' : 'jalan kaki'} di peta:
                        </p>

                        {routeSegments.length > 0 ? (
                          <div className="space-y-2.5">
                            {routeSegments.map((seg) => {
                              const isActive = seg.index === selectedSegmentIdx;
                              return (
                                <div
                                  key={`${seg.index}-${seg.toLabel}`}
                                  onClick={() => setSelectedSegmentIdx(seg.index)}
                                  role="button"
                                  tabIndex={0}
                                  onKeyDown={(e) =>
                                    e.key === 'Enter' && setSelectedSegmentIdx(seg.index)
                                  }
                                  className={`cursor-pointer rounded-2xl border p-3.5 transition-all ${
                                    isActive
                                      ? 'border-[#2463A6] bg-[#E5F4FF]/90 shadow-xs dark:border-[#C48650] dark:bg-[#261419]/95'
                                      : 'border-[#D4ECFC] bg-[#F8FCFF] hover:border-[#3987D8] dark:border-[#E9DED5]/[0.08] dark:bg-[#140F13]'
                                  }`}
                                >
                                  <div className="flex items-center justify-between gap-2 text-[11px]">
                                    <span className="font-mono font-semibold text-[#2463A6] dark:text-[#C48650]">
                                      Segmen {seg.index + 1} · {seg.timeRange}
                                    </span>
                                  </div>
                                  <p className="mt-1 text-xs font-semibold text-[#17324D] dark:text-[#E9DED5]">
                                    {seg.fromLabel}{' '}
                                    <span className="text-[#3987D8] dark:text-[#C48650]">→</span>{' '}
                                    {seg.toLabel}
                                  </p>
                                  <p className="mt-1 text-[11px] text-[#4B6B8A] dark:text-[#B4A49B]">
                                    {seg.distanceNote}
                                  </p>
                                  <div className="mt-2 flex flex-wrap items-center gap-3 text-[11px]">
                                    <a
                                      href={seg.transitUrl}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      onClick={(e) => e.stopPropagation()}
                                      className="inline-flex items-center gap-1 font-semibold text-[#2463A6] hover:underline dark:text-[#C48650]"
                                    >
                                      <TrainFront className="h-3 w-3" />
                                      <span>Kereta</span>
                                    </a>
                                    <a
                                      href={seg.walkingUrl}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      onClick={(e) => e.stopPropagation()}
                                      className="inline-flex items-center gap-1 font-semibold text-[#355370] hover:underline dark:text-[#B4A49B]"
                                    >
                                      <Footprints className="h-3 w-3" />
                                      <span>Jalan Kaki</span>
                                    </a>
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        setOpenDayNumber(routeDay.dayNumber);
                                      }}
                                      className="ml-auto text-[11px] font-medium text-[#58738D] hover:text-[#17324D] dark:text-[#A6978E]"
                                    >
                                      Edit jadwal →
                                    </button>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        ) : (
                          <div className="rounded-2xl border border-[#D4ECFC] bg-[#F8FCFF] p-4 text-xs dark:border-[#E9DED5]/[0.08] dark:bg-[#140F13]">
                            <p className="font-semibold text-[#17324D] dark:text-[#E9DED5]">
                              1. {routeDay.items[0].placeName}
                            </p>
                            <p className="mt-1 text-[11px] text-[#58738D] dark:text-[#A6978E]">
                              Tambahkan 1 tempat lagi atau isi Hotel untuk melihat rute antar-titik.
                            </p>
                          </div>
                        )}
                      </div>

                      {/* Right: Interactive Embedded Route Map */}
                      <div className="flex flex-col justify-between lg:col-span-7">
                        {(() => {
                          const activeSeg =
                            routeSegments[selectedSegmentIdx] ?? routeSegments[0] ?? null;
                          const dayCity =
                            routeDay.dayCity || activeTripCities[0] || activeTrip.cityName;
                          const embedUrl = buildEmbeddedRouteUrl(
                            activeSeg ? activeSeg.originQuery : null,
                            activeSeg
                              ? activeSeg.destQuery
                              : stopToMapQuery(routeDay.items[0]),
                            `${dayCity}, ${activeTrip.countryName}`,
                            routeTravelMode,
                          );

                          return (
                            <div className="overflow-hidden rounded-2xl border border-[#B8E0FA] bg-[#F1F8FF] dark:border-[#E9DED5]/[0.10] dark:bg-[#120E12]">
                              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#D4ECFC] bg-white/90 px-4 py-2.5 text-xs dark:border-[#E9DED5]/[0.08] dark:bg-[#140F13]">
                                <span className="font-medium text-[#17324D] dark:text-[#E9DED5]">
                                  {activeSeg
                                    ? `${activeSeg.fromLabel} → ${activeSeg.toLabel}`
                                    : routeDay.items[0].placeName}
                                </span>
                                <span className="rounded-full bg-[#E5F4FF] px-2.5 py-0.5 text-[11px] font-semibold text-[#2463A6] dark:bg-[#261419] dark:text-[#C48650]">
                                  {routeTravelMode === 'transit'
                                    ? '🚆 Mode Kereta / Transit'
                                    : '🚶 Mode Jalan Kaki'}
                                </span>
                              </div>
                              <iframe
                                key={embedUrl}
                                title={`Peta rute Hari ${routeDay.dayNumber}`}
                                src={embedUrl}
                                loading="lazy"
                                referrerPolicy="no-referrer-when-downgrade"
                                className="h-[360px] w-full border-0 sm:h-[400px]"
                              />
                            </div>
                          );
                        })()}
                      </div>
                    </div>
                  )}
                </section>
              )}
            </div>
          )}
        </div>
      )}

      {createTripModal}
      {dayDetailModal}
    </div>
  );
}
