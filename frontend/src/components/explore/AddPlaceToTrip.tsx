import { useState } from 'react';
import { travelApi } from '../../services/travelApi';
import type { TripRecord } from '../../types/explore';

export function AddPlaceToTrip({ placeId, onToast }: { placeId: string; onToast: (message: string) => void }) {
  const [trips, setTrips] = useState<TripRecord[] | null>(null);
  const [tripId, setTripId] = useState('');
  const [dayNumber, setDayNumber] = useState(0);
  const [startTime, setStartTime] = useState('10:00');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const trip = trips?.find((item) => item.id === tripId);
  const scheduled = trip?.days.filter((day) => day.items.some((stop) => stop.placeId === placeId)) ?? [];

  const load = async () => {
    setBusy(true);
    setError('');
    try {
      setTrips(await travelApi.listTrips());
    } catch {
      setError('Daftar trip tidak bisa dimuat. Coba lagi.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mt-3 space-y-2 text-sm">
      {trips === null ? (
        <button type="button" disabled={busy} onClick={() => void load()}
          className="rounded-full border border-current px-4 py-2 disabled:opacity-50">
          {busy ? 'Memuat trip…' : 'Tambah ke Trip'}
        </button>
      ) : (
        <form className="grid gap-2" onSubmit={async (event) => {
          event.preventDefault();
          if (!trip || !dayNumber || busy || scheduled.length) return;
          setBusy(true);
          setError('');
          try {
            const updated = await travelApi.addItineraryItem(trip.id, dayNumber, { placeId, startTime, preventTripDuplicate: true });
            setTrips(trips.map((item) => item.id === updated.id ? updated : item));
            onToast(`Ditambahkan ke ${trip.name}, hari ke-${dayNumber}.`);
          } catch (cause) {
            setError(cause instanceof Error ? cause.message : 'Tidak bisa menambah tempat.');
          } finally {
            setBusy(false);
          }
        }}>
          {trips.length === 0 ? <p>Buat trip terlebih dahulu di Plan Trip.</p> : <>
            <label className="grid gap-1">Trip
              <select value={tripId} disabled={busy} onChange={(event) => {
                setTripId(event.target.value);
                setDayNumber(0);
                setError('');
              }} className="rounded-lg border border-current bg-transparent p-2">
                <option value="">Pilih trip</option>
                {trips.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
              </select>
            </label>
            {scheduled.length > 0 ? (
              <p role="status">Sudah dijadwalkan: {scheduled.map((day) => `hari ke-${day.dayNumber} (${day.tripDate})`).join(', ')}.</p>
            ) : trip && <>
              <label className="grid gap-1">Hari
                <select value={dayNumber} disabled={busy} onChange={(event) => {
                  const number = Number(event.target.value);
                  const stops = trip.days.find((day) => day.dayNumber === number)?.items ?? [];
                  const lastEnd = stops.map((stop) => stop.endTime).sort().at(-1);
                  setDayNumber(number);
                  setStartTime(lastEnd || '10:00');
                }}
                  className="rounded-lg border border-current bg-transparent p-2">
                  <option value={0}>Pilih hari</option>
                  {trip.days.map((day) => <option key={day.id} value={day.dayNumber}>{day.tripDate} · {day.dayCity || trip.cityName}</option>)}
                </select>
              </label>
              {dayNumber > 0 && (
                <label className="grid gap-1">Jam mulai
                  <input type="time" required disabled={busy} value={startTime} onChange={(event) => setStartTime(event.target.value)}
                    className="rounded-lg border border-current bg-transparent p-2" />
                </label>
              )}
              <button disabled={!dayNumber || busy} className="rounded-full bg-[#2463A6] px-4 py-2 text-white disabled:opacity-50">
                {busy ? 'Menyimpan…' : 'Tambah ke hari ini'}
              </button>
            </>}
          </>}
          <button type="button" disabled={busy} onClick={() => { setTrips(null); setTripId(''); setDayNumber(0); setError(''); }}
            className="justify-self-start underline">Tutup</button>
        </form>
      )}
      {error && <p role="alert">{error}</p>}
    </div>
  );
}
