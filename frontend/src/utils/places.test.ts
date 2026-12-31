import test from 'node:test';
import assert from 'node:assert/strict';
import { SEED_PLACES, SEED_TRIPS } from '../data/seedPlaces';
import {
  DEFAULT_FILTERS,
  DEFAULT_SORT,
  bulkDeletePlaces,
  bulkUpdatePlaceCategory,
  bulkUpdatePlaceStatus,
  bulkUpdatePlaceVisited,
  computeDashboardStats,
  createPlaceItem,
  deletePlaceItem,
  filterPlaces,
  getCityOptions,
  getCountryOptions,
  getMissingFields,
  getNextSortConfig,
  hasActiveFilters,
  sortPlaces,
  togglePlaceFavorite,
  togglePlaceStatus,
  togglePlaceVisited,
  updatePlaceItem,
  validateLoginPassword,
  validatePlaceForm,
  resolveGoogleMapsUrl,
} from './places';
import {
  SAMPLE_IMPORT_CSV,
  buildPlaceItemsFromImport,
  detectDelimiter,
  parseImportedPlaces,
} from './importPlaces';
import {
  addDayToTrip,
  addPlaceToTrip,
  bulkAddPlacesToTrip,
  createTripPlan,
  moveStopToDay,
  removePlaceFromAllTrips,
  removePlacesFromAllTrips,
  removeStopFromTrip,
  reorderStopInDay,
  updateStopNote,
} from './trips';
import {
  ALL_CITIES_KEY,
  UNKNOWN_CITY_KEY,
  computeMapPins,
  filterPlacesForMapCity,
  getCitySummaries,
  resolveActiveMapCity,
} from './cityMap';

test('seed data preserves exact facts for Menya Ishii and Machi-Chuka Agattei without inventing fields', () => {
  const menya = SEED_PLACES.find((p) => p.nama === 'Menya Ishii');
  const agattei = SEED_PLACES.find((p) => p.nama === 'Machi-Chuka Agattei');

  assert.ok(menya, 'Menya Ishii harus ada pada data contoh');
  assert.equal(menya.negaraWilayah, 'Jepang');
  assert.equal(menya.daerah, 'Hakata');
  assert.equal(menya.city, 'Fukuoka');
  assert.equal(menya.lokasi, '');
  assert.equal(menya.penjelasan, '');
  assert.equal(menya.linkVideo, '');
  assert.equal(menya.kategori, '');

  assert.ok(agattei, 'Machi-Chuka Agattei harus ada pada data contoh');
  assert.equal(agattei.negaraWilayah, 'Jepang');
  assert.equal(agattei.daerah, 'Yako');
  assert.equal(agattei.city, 'Kawasaki');
  assert.equal(agattei.lokasi, '');
  assert.equal(agattei.penjelasan, '');
  assert.equal(agattei.linkVideo, '');
  assert.equal(agattei.kategori, '');
});

test('getMissingFields identifies empty fields accurately', () => {
  const menya = SEED_PLACES[0];
  assert.deepEqual(getMissingFields(menya), [
    'Kategori',
    'Lokasi',
    'Penjelasan',
    'Link Video',
  ]);

  const kopi = SEED_PLACES[2];
  assert.deepEqual(getMissingFields(kopi), []);
});

test('computeDashboardStats calculates counts accurately', () => {
  const stats = computeDashboardStats(SEED_PLACES);
  assert.equal(stats.totalTempat, 6);
  assert.equal(stats.jumlahNegara, 4);
  assert.equal(stats.perluDitinjau, 3);
  assert.equal(stats.baruDitambahkan, 2);
  assert.equal(stats.jumlahFavorit, 3);
  assert.equal(stats.belumLengkap, 3);
});

test('getCountryOptions and getCityOptions return sorted cascading values', () => {
  const countries = getCountryOptions(SEED_PLACES);
  assert.deepEqual(countries, [
    'Indonesia (Contoh)',
    'Jepang',
    'Korea Selatan (Contoh)',
    'Taiwan (Contoh)',
  ]);

  const japanCities = getCityOptions(SEED_PLACES, 'Jepang');
  assert.deepEqual(japanCities, ['Fukuoka', 'Kawasaki', 'Kyoto (Contoh)']);
});

test('filterPlaces supports category, favorites, visited, and incomplete filters', () => {
  const makan = filterPlaces(SEED_PLACES, { ...DEFAULT_FILTERS, kategori: 'Tempat Makan' });
  assert.equal(makan.length, 2);

  const tanpaKategori = filterPlaces(SEED_PLACES, { ...DEFAULT_FILTERS, kategori: 'kosong' });
  assert.equal(tanpaKategori.length, 2);

  const favorit = filterPlaces(SEED_PLACES, { ...DEFAULT_FILTERS, hanyaFavorit: true });
  assert.equal(favorit.length, 3);

  const sudah = filterPlaces(SEED_PLACES, { ...DEFAULT_FILTERS, kunjungan: 'sudah' });
  assert.equal(sudah.length, 1);
  assert.equal(sudah[0].nama, 'Contoh Kedai Kopi Pagi');

  const belumLengkap = filterPlaces(SEED_PLACES, {
    ...DEFAULT_FILTERS,
    hanyaBelumLengkap: true,
  });
  assert.equal(belumLengkap.length, 3);
});

test('sortPlaces and getNextSortConfig sort deterministically', () => {
  const s1 = getNextSortConfig(DEFAULT_SORT, 'nama');
  assert.deepEqual(s1, { field: 'nama', direction: 'asc' });

  const s2 = getNextSortConfig(s1, 'nama');
  assert.deepEqual(s2, { field: 'nama', direction: 'desc' });

  const s3 = getNextSortConfig(s2, 'nama');
  assert.deepEqual(s3, DEFAULT_SORT);

  const sortedByName = sortPlaces(SEED_PLACES, { field: 'nama', direction: 'asc' });
  assert.equal(sortedByName[0].nama, 'Contoh Galeri Seni Lokal');
  assert.equal(sortedByName[sortedByName.length - 1].nama, 'Menya Ishii');

  const sortedByMissing = sortPlaces(SEED_PLACES, {
    field: 'kelengkapan',
    direction: 'desc',
  });
  assert.equal(getMissingFields(sortedByMissing[0]).length, 4);
});

test('hasActiveFilters detects extended filter flags', () => {
  assert.equal(hasActiveFilters(DEFAULT_FILTERS), false);
  assert.equal(hasActiveFilters({ ...DEFAULT_FILTERS, kategori: 'Tempat Makan' }), true);
  assert.equal(hasActiveFilters({ ...DEFAULT_FILTERS, hanyaFavorit: true }), true);
  assert.equal(hasActiveFilters({ ...DEFAULT_FILTERS, kunjungan: 'sudah' }), true);
  assert.equal(hasActiveFilters({ ...DEFAULT_FILTERS, hanyaBelumLengkap: true }), true);
});

test('validatePlaceForm and CRUD helpers handle favorites, visited, and categories', () => {
  const emptyErrors = validatePlaceForm({
    nama: '   ',
    kategori: '',
    negaraWilayah: '',
    lokasi: '',
    daerah: '',
    city: '',
    penjelasan: '',
    linkVideo: '',
    status: 'Perlu ditinjau',
    favorit: false,
    sudahDikunjungi: false,
  });
  assert.ok(emptyErrors.nama);
  assert.ok(emptyErrors.negaraWilayah);

  const created = createPlaceItem(
    {
      nama: 'Contoh Kafe Pelabuhan',
      kategori: 'Tempat Makan',
      negaraWilayah: 'Jepang',
      lokasi: '',
      daerah: 'Minato',
      city: 'Yokohama',
      penjelasan: '',
      linkVideo: '',
      status: 'Perlu ditinjau',
      favorit: true,
      sudahDikunjungi: false,
    },
    () => 'place-test-1',
  );

  const withAdded = [created, ...SEED_PLACES];
  const toggledFav = togglePlaceFavorite(withAdded, 'place-test-1');
  assert.equal(toggledFav[0].favorit, false);

  const toggledVisited = togglePlaceVisited(toggledFav, 'place-test-1');
  assert.equal(toggledVisited[0].sudahDikunjungi, true);

  const updated = updatePlaceItem(toggledVisited, 'place-test-1', {
    nama: 'Contoh Kafe Pelabuhan',
    kategori: 'Tempat Menarik',
    negaraWilayah: 'Jepang',
    lokasi: 'Contoh — Dermaga Utara',
    daerah: 'Minato',
    city: 'Yokohama',
    penjelasan: 'Contoh pembaruan.',
    linkVideo: '',
    status: 'Terverifikasi',
    favorit: true,
    sudahDikunjungi: true,
  });
  assert.equal(updated[0].kategori, 'Tempat Menarik');

  const statusChanged = togglePlaceStatus(updated, 'place-test-1', 'Perlu ditinjau');
  assert.equal(statusChanged[0].status, 'Perlu ditinjau');

  const afterDelete = deletePlaceItem(statusChanged, 'place-test-1');
  assert.equal(afterDelete.length, 6);
});

test('trip planning helpers create trips, add/move/reorder stops, and prune deleted places', () => {
  const newTrip = createTripPlan('Contoh Trip Korea', 2, 'Akhir pekan', () => 'trip-2');
  let trips = [...SEED_TRIPS, newTrip];

  trips = addPlaceToTrip(trips, 'trip-2', 'place-contoh-taman-sungai', 1, () => 's-1');
  trips = addPlaceToTrip(trips, 'trip-2', 'place-contoh-kedai-kopi', 1, () => 's-2');
  // Duplicate place add should be ignored
  trips = addPlaceToTrip(trips, 'trip-2', 'place-contoh-taman-sungai', 1, () => 's-dup');
  assert.equal(trips.find((t) => t.id === 'trip-2')?.stops.length, 2);

  trips = reorderStopInDay(trips, 'trip-2', 's-2', 'up');
  assert.equal(trips.find((t) => t.id === 'trip-2')?.stops[0].id, 's-2');

  trips = addDayToTrip(trips, 'trip-2');
  assert.equal(trips.find((t) => t.id === 'trip-2')?.jumlahHari, 3);

  trips = moveStopToDay(trips, 'trip-2', 's-2', 3);
  assert.equal(trips.find((t) => t.id === 'trip-2')?.stops[0].day, 3);

  trips = updateStopNote(trips, 'trip-2', 's-2', 'Datang pagi hari');
  assert.equal(trips.find((t) => t.id === 'trip-2')?.stops[0].catatan, 'Datang pagi hari');

  trips = removeStopFromTrip(trips, 'trip-2', 's-1');
  assert.equal(trips.find((t) => t.id === 'trip-2')?.stops.length, 1);

  trips = removePlaceFromAllTrips(trips, 'place-menya-ishii');
  assert.equal(
    trips.find((t) => t.id === 'trip-contoh-jepang')?.stops.some((s) => s.placeId === 'place-menya-ishii'),
    false,
  );
});

test('validateLoginPassword rejects blank input', () => {
  assert.ok(validateLoginPassword(''));
  assert.equal(validateLoginPassword('travel2026'), null);
});

test('resolveGoogleMapsUrl handles empty strings, direct URLs, and fallback queries', () => {
  assert.equal(resolveGoogleMapsUrl(''), null);
  assert.equal(resolveGoogleMapsUrl('   '), null);
  assert.equal(
    resolveGoogleMapsUrl('https://maps.app.goo.gl/abc123'),
    'https://maps.app.goo.gl/abc123',
  );
  assert.equal(
    resolveGoogleMapsUrl('Stasiun Hakata'),
    'https://www.google.com/maps/search/?api=1&query=Stasiun%20Hakata',
  );
});

test('import parser handles CSV, TSV from Google Sheets, duplicates, and invalid rows', () => {
  assert.equal(detectDelimiter('Nama\tNegara/Wilayah\tLokasi'), '\t');
  assert.equal(detectDelimiter('Nama;Negara/Wilayah;Lokasi'), ';');
  assert.equal(detectDelimiter('Nama,Negara/Wilayah,Lokasi'), ',');

  const parsedSample = parseImportedPlaces(SAMPLE_IMPORT_CSV, SEED_PLACES);
  assert.equal(parsedSample.rows.length, 3);
  assert.equal(parsedSample.validCount, 2);
  assert.equal(parsedSample.duplicateCount, 1); // Menya Ishii already exists
  assert.equal(parsedSample.invalidCount, 0);

  const builtSkipDup = buildPlaceItemsFromImport(parsedSample.rows, true, 'imp-test');
  assert.equal(builtSkipDup.length, 2);
  assert.equal(builtSkipDup[0].nama, 'Contoh Ramen Malam');
  assert.equal(builtSkipDup[0].lokasi, 'https://maps.google.com/?q=Contoh+Ramen+Malam+Osaka');
  assert.equal(builtSkipDup[0].kategori, 'Tempat Makan');

  const tsvWithError = [
    'Nama\tNegara/Wilayah\tGoogle Maps\tCity',
    'Contoh Kafe Laut\tJepang\thttps://maps.google.com/?q=Contoh+Kafe+Laut\tKamakura',
    '\tJepang\t\tTokyo',
  ].join('\n');
  const parsedTsv = parseImportedPlaces(tsvWithError, SEED_PLACES);
  assert.equal(parsedTsv.delimiter, '\t');
  assert.equal(parsedTsv.validCount, 1);
  assert.equal(parsedTsv.invalidCount, 1);
  assert.equal(parsedTsv.rows[0].lokasi, 'https://maps.google.com/?q=Contoh+Kafe+Laut');
});

test('cityMap helpers summarize cities, sync active city, and place deterministic non-overlapping pins', () => {
  const summaries = getCitySummaries(SEED_PLACES);
  assert.equal(summaries.length, 6);
  assert.equal(
    summaries.find((s) => s.key === 'Fukuoka')?.withMapsCount,
    0,
    'Menya Ishii tidak memiliki link Google Maps',
  );
  assert.equal(
    summaries.find((s) => s.key === 'Bandung (Contoh)')?.withMapsCount,
    1,
    'Contoh Kedai Kopi Pagi memiliki link Google Maps',
  );

  // Sync dengan filter City global
  assert.equal(resolveActiveMapCity(summaries, ALL_CITIES_KEY, 'Fukuoka'), 'Fukuoka');
  assert.equal(resolveActiveMapCity(summaries, 'KotaTidakAda', 'semua'), ALL_CITIES_KEY);

  const fukuokaPlaces = filterPlacesForMapCity(SEED_PLACES, 'Fukuoka');
  assert.equal(fukuokaPlaces.length, 1);
  assert.equal(fukuokaPlaces[0].nama, 'Menya Ishii');

  // Uji banyak titik dalam satu kota agar tidak bertumpuk dan tetap di dalam batas kanvas
  const denseCityPlaces = Array.from({ length: 8 }, (_, idx) =>
    createPlaceItem(
      {
        nama: `Contoh Tempat ${idx + 1}`,
        kategori: idx % 2 === 0 ? 'Tempat Makan' : 'Tempat Menarik',
        negaraWilayah: 'Jepang',
        lokasi: idx === 0 ? 'https://maps.google.com/?q=Contoh+1' : '',
        daerah: idx < 4 ? 'Hakata' : 'Tenjin',
        city: 'Fukuoka',
        penjelasan: '',
        linkVideo: '',
        status: 'Perlu ditinjau',
        favorit: false,
        sudahDikunjungi: false,
      },
      () => `dense-${idx + 1}`,
    ),
  );

  const firstRun = computeMapPins(denseCityPlaces, 'Fukuoka');
  const secondRun = computeMapPins(denseCityPlaces, 'Fukuoka');
  assert.deepEqual(firstRun.pins.map((p) => [p.x, p.y]), secondRun.pins.map((p) => [p.x, p.y]));
  assert.equal(firstRun.pins.length, 8);
  assert.equal(firstRun.zones.length, 2);

  for (const pin of firstRun.pins) {
    assert.ok(pin.x >= 12 && pin.x <= 88, `Pin x=${pin.x} berada di luar batas aman`);
    assert.ok(pin.y >= 16 && pin.y <= 78, `Pin y=${pin.y} berada di luar batas aman`);
  }

  for (let i = 0; i < firstRun.pins.length; i += 1) {
    for (let j = i + 1; j < firstRun.pins.length; j += 1) {
      const a = firstRun.pins[i];
      const b = firstRun.pins[j];
      const dist = Math.hypot(a.x - b.x, (a.y - b.y) * 1.25);
      assert.ok(dist >= 8, `Pin ${a.index} dan ${b.index} terlalu dekat (jarak=${dist.toFixed(1)})`);
    }
  }

  // Fallback kota kosong diletakkan di akhir
  const withUnknownCity = [
    createPlaceItem(
      {
        nama: 'Contoh Tanpa Kota',
        kategori: '',
        negaraWilayah: 'Jepang',
        lokasi: '',
        daerah: '',
        city: '',
        penjelasan: '',
        linkVideo: '',
        status: 'Perlu ditinjau',
        favorit: false,
        sudahDikunjungi: false,
      },
      () => 'no-city-1',
    ),
    ...SEED_PLACES,
  ];
  const summariesWithUnknown = getCitySummaries(withUnknownCity);
  assert.equal(summariesWithUnknown[summariesWithUnknown.length - 1].key, UNKNOWN_CITY_KEY);
});

test('bulk actions update status, category, visited, trips, and delete selected rows accurately', () => {
  const targetIds = new Set(['place-menya-ishii', 'place-machi-chuka-agattei']);

  const updatedCat = bulkUpdatePlaceCategory(SEED_PLACES, targetIds, 'Tempat Makan');
  assert.equal(updatedCat[0].kategori, 'Tempat Makan');
  assert.equal(updatedCat[1].kategori, 'Tempat Makan');
  assert.equal(updatedCat[3].kategori, 'Tempat Menarik'); // unchanged

  const updatedStatus = bulkUpdatePlaceStatus(updatedCat, targetIds, 'Terverifikasi');
  assert.equal(updatedStatus[0].status, 'Terverifikasi');
  assert.equal(updatedStatus[1].status, 'Terverifikasi');

  const updatedVisited = bulkUpdatePlaceVisited(updatedStatus, targetIds, true);
  assert.equal(updatedVisited[0].sudahDikunjungi, true);
  assert.equal(updatedVisited[1].sudahDikunjungi, true);

  // Bulk add to trip skips already-existing stops
  const { trips: tripsAfterBulkAdd, addedCount } = bulkAddPlacesToTrip(
    SEED_TRIPS,
    'trip-contoh-jepang',
    ['place-menya-ishii', 'place-contoh-kedai-kopi', 'place-contoh-taman-sungai'],
    1,
    'bulk-stop',
  );
  assert.equal(addedCount, 2); // Menya Ishii already in seed trip
  assert.equal(tripsAfterBulkAdd[0].stops.length, 5);

  // Bulk delete prunes both places and trip stops
  const afterBulkDelete = bulkDeletePlaces(updatedVisited, targetIds);
  assert.equal(afterBulkDelete.length, 4);

  const tripsAfterBulkDelete = removePlacesFromAllTrips(tripsAfterBulkAdd, targetIds);
  assert.equal(
    tripsAfterBulkDelete[0].stops.some((stop) => targetIds.has(stop.placeId)),
    false,
  );
});



