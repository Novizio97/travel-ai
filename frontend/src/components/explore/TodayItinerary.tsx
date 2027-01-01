import { useEffect, useState } from 'react';
import { Download, MapPin } from 'lucide-react';
import type { ItineraryStop, TripRecord } from '../../types/explore';

function mapLink(stop: ItineraryStop) {
  const query = stop.coordinates
    ? `${stop.coordinates.lat},${stop.coordinates.lng}`
    : [stop.placeName, stop.placeAddress, stop.placeCity, stop.placeCountry].filter(Boolean).join(', ');
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
}

export function TodayItinerary({ trips }: { trips: TripRecord[] }) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  const date = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  const time = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  const scheduled = trips.flatMap((trip) => trip.days.filter((day) => day.tripDate === date).map((day) => ({
    trip, day, stops: [...day.items].sort((a, b) => a.startTime.localeCompare(b.startTime) || a.sortOrder - b.sortOrder),
  })));

  return (
    <section aria-labelledby="today-itinerary" className="space-y-3 rounded-2xl border border-[#B8E0FA] p-4 dark:border-white/15">
      <div className="flex items-baseline justify-between gap-2">
        <h2 id="today-itinerary" className="font-serif text-2xl font-semibold">Hari Ini</h2>
        <time dateTime={date} className="text-sm">{now.toLocaleDateString()}</time>
      </div>
      {!scheduled.length && <p className="text-sm">Tidak ada trip terjadwal hari ini.</p>}
      {scheduled.map(({ trip, day, stops }) => {
        const next = stops.find((stop) => stop.startTime >= time);
        const offlineText = [
          trip.name, `${date} · ${day.dayCity || trip.cityName}`, '',
          ...stops.flatMap((stop) => [
            `${stop.startTime}–${stop.endTime}  ${stop.placeName}`,
            stop.placeAddress || stop.placeCity,
            `Jam buka: ${stop.placeOpeningHours || 'Belum tercatat'}`,
            stop.notes, mapLink(stop), '',
          ]),
        ].join('\n');
        return (
          <article key={day.id} className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-semibold">{trip.name} · {day.dayCity || trip.cityName}</h3>
              {!!stops.length && (
                <a className="inline-flex items-center gap-1 text-sm underline"
                  href={`data:text/plain;charset=utf-8,${encodeURIComponent(offlineText)}`}
                  download={`travel-ai-${date}-${trip.id}.txt`}>
                  <Download className="h-4 w-4" aria-hidden="true" /> Simpan untuk offline
                </a>
              )}
            </div>
            {!stops.length && <p className="text-sm">Belum ada tempat yang dijadwalkan.</p>}
            <ol className="space-y-2">
              {stops.map((stop) => (
                <li key={stop.id} className="rounded-xl bg-[#E5F4FF] p-3 dark:bg-white/5">
                  <p className="text-xs">{stop.startTime}–{stop.endTime}{stop.id === next?.id && ' · Berikutnya'}</p>
                  <h4 className="font-semibold">{stop.placeName}</h4>
                  <p className="text-sm">{stop.placeAddress || stop.placeCity}</p>
                  <p className="text-sm">Jam buka: {stop.placeOpeningHours || 'Belum tercatat'}</p>
                  <a href={mapLink(stop)} target="_blank" rel="noreferrer" className="mt-1 inline-flex min-h-9 items-center gap-1 text-sm underline">
                    <MapPin className="h-4 w-4" aria-hidden="true" /> Buka peta
                  </a>
                </li>
              ))}
            </ol>
          </article>
        );
      })}
    </section>
  );
}
