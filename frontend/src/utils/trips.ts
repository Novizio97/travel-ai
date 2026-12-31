import type { TripPlan, TripStop } from '../types/place';

export function createTripPlan(
  nama: string,
  jumlahHari: number,
  deskripsi = '',
  idGenerator: () => string = () =>
    `trip-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
): TripPlan {
  const safeDays = Math.max(1, Math.min(30, Math.floor(jumlahHari) || 1));
  return {
    id: idGenerator(),
    nama: nama.trim(),
    deskripsi: deskripsi.trim(),
    jumlahHari: safeDays,
    stops: [],
  };
}

export function deleteTripPlan(trips: TripPlan[], tripId: string): TripPlan[] {
  return trips.filter((trip) => trip.id !== tripId);
}

export function addPlaceToTrip(
  trips: TripPlan[],
  tripId: string,
  placeId: string,
  day = 1,
  stopIdGenerator: () => string = () =>
    `stop-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
): TripPlan[] {
  return trips.map((trip) => {
    if (trip.id !== tripId) {
      return trip;
    }
    if (trip.stops.some((stop) => stop.placeId === placeId)) {
      return trip;
    }
    const clampedDay = day <= 0 ? 0 : Math.min(day, trip.jumlahHari);
    const nextStop: TripStop = {
      id: stopIdGenerator(),
      placeId,
      day: clampedDay,
      catatan: '',
    };
    return {
      ...trip,
      stops: [...trip.stops, nextStop],
    };
  });
}

export function removeStopFromTrip(
  trips: TripPlan[],
  tripId: string,
  stopId: string,
): TripPlan[] {
  return trips.map((trip) =>
    trip.id === tripId
      ? {
          ...trip,
          stops: trip.stops.filter((stop) => stop.id !== stopId),
        }
      : trip,
  );
}

export function moveStopToDay(
  trips: TripPlan[],
  tripId: string,
  stopId: string,
  targetDay: number,
): TripPlan[] {
  return trips.map((trip) => {
    if (trip.id !== tripId) {
      return trip;
    }
    const safeDay = targetDay <= 0 ? 0 : Math.min(targetDay, trip.jumlahHari);
    return {
      ...trip,
      stops: trip.stops.map((stop) =>
        stop.id === stopId ? { ...stop, day: safeDay } : stop,
      ),
    };
  });
}

export function reorderStopInDay(
  trips: TripPlan[],
  tripId: string,
  stopId: string,
  direction: 'up' | 'down',
): TripPlan[] {
  return trips.map((trip) => {
    if (trip.id !== tripId) {
      return trip;
    }
    const target = trip.stops.find((stop) => stop.id === stopId);
    if (!target) {
      return trip;
    }
    const sameDayStops = trip.stops.filter((stop) => stop.day === target.day);
    const idxInDay = sameDayStops.findIndex((stop) => stop.id === stopId);
    const swapIdx = direction === 'up' ? idxInDay - 1 : idxInDay + 1;
    if (swapIdx < 0 || swapIdx >= sameDayStops.length) {
      return trip;
    }

    const neighborId = sameDayStops[swapIdx].id;
    const globalIdxA = trip.stops.findIndex((stop) => stop.id === stopId);
    const globalIdxB = trip.stops.findIndex((stop) => stop.id === neighborId);

    const updated = [...trip.stops];
    const temp = updated[globalIdxA];
    updated[globalIdxA] = updated[globalIdxB];
    updated[globalIdxB] = temp;

    return {
      ...trip,
      stops: updated,
    };
  });
}

export function updateStopNote(
  trips: TripPlan[],
  tripId: string,
  stopId: string,
  catatan: string,
): TripPlan[] {
  return trips.map((trip) =>
    trip.id === tripId
      ? {
          ...trip,
          stops: trip.stops.map((stop) =>
            stop.id === stopId ? { ...stop, catatan } : stop,
          ),
        }
      : trip,
  );
}

export function addDayToTrip(trips: TripPlan[], tripId: string): TripPlan[] {
  return trips.map((trip) =>
    trip.id === tripId
      ? {
          ...trip,
          jumlahHari: Math.min(30, trip.jumlahHari + 1),
        }
      : trip,
  );
}

export function removePlaceFromAllTrips(trips: TripPlan[], placeId: string): TripPlan[] {
  return trips.map((trip) => ({
    ...trip,
    stops: trip.stops.filter((stop) => stop.placeId !== placeId),
  }));
}

export function removePlacesFromAllTrips(trips: TripPlan[], placeIds: Set<string>): TripPlan[] {
  if (placeIds.size === 0) {
    return trips;
  }
  return trips.map((trip) => ({
    ...trip,
    stops: trip.stops.filter((stop) => !placeIds.has(stop.placeId)),
  }));
}

export function bulkAddPlacesToTrip(
  trips: TripPlan[],
  tripId: string,
  placeIds: string[],
  day = 1,
  stopIdPrefix = `stop-${Date.now()}`,
): { trips: TripPlan[]; addedCount: number } {
  let addedCount = 0;

  const updated = trips.map((trip) => {
    if (trip.id !== tripId) {
      return trip;
    }
    const existingIds = new Set(trip.stops.map((stop) => stop.placeId));
    const clampedDay = day <= 0 ? 0 : Math.min(day, trip.jumlahHari);
    const newStops: TripStop[] = [];

    placeIds.forEach((placeId, idx) => {
      if (existingIds.has(placeId)) {
        return;
      }
      existingIds.add(placeId);
      addedCount += 1;
      newStops.push({
        id: `${stopIdPrefix}-${idx + 1}`,
        placeId,
        day: clampedDay,
        catatan: '',
      });
    });

    if (newStops.length === 0) {
      return trip;
    }
    return {
      ...trip,
      stops: [...trip.stops, ...newStops],
    };
  });

  return { trips: updated, addedCount };
}

export function getTripsContainingPlace(trips: TripPlan[], placeId: string): TripPlan[] {
  return trips.filter((trip) => trip.stops.some((stop) => stop.placeId === placeId));
}
