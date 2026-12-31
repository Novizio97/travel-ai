import type {
  DashboardStats,
  PlaceCategory,
  PlaceFilters,
  PlaceFormValues,
  PlaceItem,
  PlaceStatus,
  SortConfig,
  SortField,
} from '../types/place';

export const DEFAULT_FILTERS: PlaceFilters = {
  query: '',
  negaraWilayah: 'semua',
  city: 'semua',
  kategori: 'semua',
  status: 'semua',
  kunjungan: 'semua',
  hanyaFavorit: false,
  hanyaBelumLengkap: false,
};

export const DEFAULT_SORT: SortConfig = {
  field: 'default',
  direction: 'asc',
};

export const EMPTY_FORM_VALUES: PlaceFormValues = {
  nama: '',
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
};

export interface PlaceFormErrors {
  nama?: string;
  negaraWilayah?: string;
}

export function normalizeText(value: string): string {
  return value.trim().toLocaleLowerCase('id-ID');
}

/**
 * Mengubah nilai kolom Lokasi menjadi tautan Google Maps yang rapi.
 * Jika sudah berupa URL http(s), dipakai langsung; jika teks lokasi biasa,
 * dibentuk tautan pencarian Google Maps lokal tanpa menambah fakta baru.
 */
export function resolveGoogleMapsUrl(lokasi: string): string | null {
  const trimmed = lokasi.trim();
  if (!trimmed) {
    return null;
  }
  if (/^https?:\/\//i.test(trimmed)) {
    return trimmed;
  }
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(trimmed)}`;
}

/**
 * Mengembalikan daftar nama kolom opsional yang masih kosong pada sebuah tempat.
 */
export function getMissingFields(place: PlaceItem): string[] {
  const missing: string[] = [];
  if (!place.kategori.trim()) missing.push('Kategori');
  if (!place.lokasi.trim()) missing.push('Lokasi');
  if (!place.daerah.trim()) missing.push('Daerah');
  if (!place.city.trim()) missing.push('City');
  if (!place.penjelasan.trim()) missing.push('Penjelasan');
  if (!place.linkVideo.trim()) missing.push('Link Video');
  return missing;
}

export function computeDashboardStats(places: PlaceItem[]): DashboardStats {
  const uniqueCountries = new Set(
    places
      .map((item) => item.negaraWilayah.trim())
      .filter((country) => country.length > 0),
  );

  let perluDitinjau = 0;
  let baruDitambahkan = 0;
  let jumlahFavorit = 0;
  let belumLengkap = 0;

  for (const item of places) {
    if (item.status === 'Perlu ditinjau') {
      perluDitinjau += 1;
    }
    if (item.baruDitambahkan) {
      baruDitambahkan += 1;
    }
    if (item.favorit) {
      jumlahFavorit += 1;
    }
    if (getMissingFields(item).length > 0) {
      belumLengkap += 1;
    }
  }

  return {
    totalTempat: places.length,
    jumlahNegara: uniqueCountries.size,
    perluDitinjau,
    baruDitambahkan,
    jumlahFavorit,
    belumLengkap,
  };
}

export function getCountryOptions(places: PlaceItem[]): string[] {
  const unique = new Set<string>();
  for (const item of places) {
    const trimmed = item.negaraWilayah.trim();
    if (trimmed) {
      unique.add(trimmed);
    }
  }
  return Array.from(unique).sort((a, b) => a.localeCompare(b, 'id-ID'));
}

export function getCityOptions(places: PlaceItem[], selectedCountry: string): string[] {
  const unique = new Set<string>();
  for (const item of places) {
    if (
      selectedCountry !== 'semua' &&
      item.negaraWilayah.trim() !== selectedCountry.trim()
    ) {
      continue;
    }
    const trimmed = item.city.trim();
    if (trimmed) {
      unique.add(trimmed);
    }
  }
  return Array.from(unique).sort((a, b) => a.localeCompare(b, 'id-ID'));
}

export function filterPlaces(places: PlaceItem[], filters: PlaceFilters): PlaceItem[] {
  const normalizedQuery = normalizeText(filters.query);

  return places.filter((item) => {
    if (
      filters.negaraWilayah !== 'semua' &&
      item.negaraWilayah.trim() !== filters.negaraWilayah.trim()
    ) {
      return false;
    }

    if (filters.city !== 'semua' && item.city.trim() !== filters.city.trim()) {
      return false;
    }

    if (filters.kategori === 'kosong') {
      if (item.kategori.trim() !== '') {
        return false;
      }
    } else if (filters.kategori !== 'semua' && item.kategori !== filters.kategori) {
      return false;
    }

    if (filters.status === 'Baru ditambahkan') {
      if (!item.baruDitambahkan) {
        return false;
      }
    } else if (filters.status !== 'semua' && item.status !== filters.status) {
      return false;
    }

    if (filters.kunjungan === 'sudah' && !item.sudahDikunjungi) {
      return false;
    }
    if (filters.kunjungan === 'belum' && item.sudahDikunjungi) {
      return false;
    }

    if (filters.hanyaFavorit && !item.favorit) {
      return false;
    }

    if (filters.hanyaBelumLengkap && getMissingFields(item).length === 0) {
      return false;
    }

    if (normalizedQuery.length > 0) {
      const searchableFields = [
        item.nama,
        item.kategori,
        item.negaraWilayah,
        item.lokasi,
        item.daerah,
        item.city,
        item.penjelasan,
        item.status,
      ];
      const matched = searchableFields.some((field) =>
        normalizeText(field).includes(normalizedQuery),
      );
      if (!matched) {
        return false;
      }
    }

    return true;
  });
}

export function sortPlaces(places: PlaceItem[], sort: SortConfig): PlaceItem[] {
  const sortField = sort.field;
  if (sortField === 'default') {
    return places;
  }

  const directionFactor = sort.direction === 'asc' ? 1 : -1;
  const copy = [...places];

  copy.sort((a, b) => {
    if (sortField === 'kelengkapan') {
      const missingDiff = getMissingFields(a).length - getMissingFields(b).length;
      if (missingDiff !== 0) {
        return missingDiff * directionFactor;
      }
      return a.nama.localeCompare(b.nama, 'id-ID');
    }

    const fieldA = a[sortField].trim();
    const fieldB = b[sortField].trim();

    // Letakkan nilai kosong di bagian bawah saat ascending agar mudah dipindai
    if (!fieldA && !fieldB) {
      return a.nama.localeCompare(b.nama, 'id-ID');
    }
    if (!fieldA) return 1;
    if (!fieldB) return -1;

    const cmp = fieldA.localeCompare(fieldB, 'id-ID', { sensitivity: 'base' });
    if (cmp !== 0) {
      return cmp * directionFactor;
    }
    return a.nama.localeCompare(b.nama, 'id-ID');
  });

  return copy;
}

export function getNextSortConfig(current: SortConfig, clickedField: SortField): SortConfig {
  if (current.field !== clickedField) {
    return { field: clickedField, direction: 'asc' };
  }
  if (current.direction === 'asc') {
    return { field: clickedField, direction: 'desc' };
  }
  return DEFAULT_SORT;
}

export function hasActiveFilters(filters: PlaceFilters): boolean {
  return (
    filters.query.trim().length > 0 ||
    filters.negaraWilayah !== 'semua' ||
    filters.city !== 'semua' ||
    filters.kategori !== 'semua' ||
    filters.status !== 'semua' ||
    filters.kunjungan !== 'semua' ||
    filters.hanyaFavorit ||
    filters.hanyaBelumLengkap
  );
}

export function validatePlaceForm(values: PlaceFormValues): PlaceFormErrors {
  const errors: PlaceFormErrors = {};

  if (!values.nama.trim()) {
    errors.nama = 'Nama tempat wajib diisi.';
  }

  if (!values.negaraWilayah.trim()) {
    errors.negaraWilayah = 'Negara/Wilayah wajib diisi.';
  }

  return errors;
}

export function createPlaceItem(
  values: PlaceFormValues,
  idGenerator: () => string = () =>
    `place-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
): PlaceItem {
  return {
    id: idGenerator(),
    nama: values.nama.trim(),
    kategori: values.kategori,
    negaraWilayah: values.negaraWilayah.trim(),
    lokasi: values.lokasi.trim(),
    daerah: values.daerah.trim(),
    city: values.city.trim(),
    penjelasan: values.penjelasan.trim(),
    linkVideo: values.linkVideo.trim(),
    status: values.status,
    favorit: values.favorit,
    sudahDikunjungi: values.sudahDikunjungi,
    asalData: 'Input Manual Dashboard (Simulasi)',
    baruDitambahkan: true,
    diperbaruiPada: 'Baru ditambahkan (simulasi lokal)',
  };
}

export function updatePlaceItem(
  places: PlaceItem[],
  id: string,
  values: PlaceFormValues,
): PlaceItem[] {
  return places.map((item) => {
    if (item.id !== id) {
      return item;
    }
    return {
      ...item,
      nama: values.nama.trim(),
      kategori: values.kategori,
      negaraWilayah: values.negaraWilayah.trim(),
      lokasi: values.lokasi.trim(),
      daerah: values.daerah.trim(),
      city: values.city.trim(),
      penjelasan: values.penjelasan.trim(),
      linkVideo: values.linkVideo.trim(),
      status: values.status,
      favorit: values.favorit,
      sudahDikunjungi: values.sudahDikunjungi,
      diperbaruiPada: 'Diubah secara lokal (simulasi)',
    };
  });
}

export function togglePlaceStatus(
  places: PlaceItem[],
  id: string,
  nextStatus: PlaceStatus,
): PlaceItem[] {
  return places.map((item) =>
    item.id === id
      ? {
          ...item,
          status: nextStatus,
          diperbaruiPada: 'Status diubah secara lokal (simulasi)',
        }
      : item,
  );
}

export function togglePlaceFavorite(places: PlaceItem[], id: string): PlaceItem[] {
  return places.map((item) =>
    item.id === id
      ? {
          ...item,
          favorit: !item.favorit,
        }
      : item,
  );
}

export function togglePlaceVisited(places: PlaceItem[], id: string): PlaceItem[] {
  return places.map((item) =>
    item.id === id
      ? {
          ...item,
          sudahDikunjungi: !item.sudahDikunjungi,
          diperbaruiPada: !item.sudahDikunjungi
            ? 'Ditandai sudah dikunjungi (simulasi)'
            : 'Ditandai belum dikunjungi (simulasi)',
        }
      : item,
  );
}

export function deletePlaceItem(places: PlaceItem[], id: string): PlaceItem[] {
  return places.filter((item) => item.id !== id);
}

export function bulkUpdatePlaceStatus(
  places: PlaceItem[],
  ids: Set<string>,
  nextStatus: PlaceStatus,
): PlaceItem[] {
  if (ids.size === 0) {
    return places;
  }
  return places.map((item) =>
    ids.has(item.id)
      ? {
          ...item,
          status: nextStatus,
          diperbaruiPada: 'Status diubah massal (simulasi)',
        }
      : item,
  );
}

export function bulkUpdatePlaceCategory(
  places: PlaceItem[],
  ids: Set<string>,
  nextCategory: PlaceCategory,
): PlaceItem[] {
  if (ids.size === 0) {
    return places;
  }
  return places.map((item) =>
    ids.has(item.id)
      ? {
          ...item,
          kategori: nextCategory,
          diperbaruiPada: 'Kategori diubah massal (simulasi)',
        }
      : item,
  );
}

export function bulkUpdatePlaceVisited(
  places: PlaceItem[],
  ids: Set<string>,
  visited: boolean,
): PlaceItem[] {
  if (ids.size === 0) {
    return places;
  }
  return places.map((item) =>
    ids.has(item.id)
      ? {
          ...item,
          sudahDikunjungi: visited,
          diperbaruiPada: visited
            ? 'Ditandai sudah dikunjungi massal (simulasi)'
            : 'Ditandai belum dikunjungi massal (simulasi)',
        }
      : item,
  );
}

export function bulkDeletePlaces(places: PlaceItem[], ids: Set<string>): PlaceItem[] {
  if (ids.size === 0) {
    return places;
  }
  return places.filter((item) => !ids.has(item.id));
}

export function toFormValues(place: PlaceItem): PlaceFormValues {
  return {
    nama: place.nama,
    kategori: place.kategori,
    negaraWilayah: place.negaraWilayah,
    lokasi: place.lokasi,
    daerah: place.daerah,
    city: place.city,
    penjelasan: place.penjelasan,
    linkVideo: place.linkVideo,
    status: place.status,
    favorit: place.favorit,
    sudahDikunjungi: place.sudahDikunjungi,
  };
}

export function validateLoginPassword(password: string): string | null {
  if (!password.trim()) {
    return 'Masukkan kata sandi bersama untuk masuk ke mode simulasi.';
  }
  return null;
}

/**
 * Normalisasi data tersimpan lama dari localStorage agar kompatibel dengan field baru.
 */
export function normalizeStoredPlaces(raw: unknown): PlaceItem[] | null {
  if (!Array.isArray(raw)) {
    return null;
  }
  return raw.map((entry) => {
    const item = entry as Partial<PlaceItem>;
    return {
      id: typeof item.id === 'string' ? item.id : `place-${Math.random().toString(36).slice(2, 8)}`,
      nama: typeof item.nama === 'string' ? item.nama : '',
      kategori:
        item.kategori === 'Tempat Makan' || item.kategori === 'Tempat Menarik'
          ? item.kategori
          : '',
      negaraWilayah: typeof item.negaraWilayah === 'string' ? item.negaraWilayah : '',
      lokasi: typeof item.lokasi === 'string' ? item.lokasi : '',
      daerah: typeof item.daerah === 'string' ? item.daerah : '',
      city: typeof item.city === 'string' ? item.city : '',
      penjelasan: typeof item.penjelasan === 'string' ? item.penjelasan : '',
      linkVideo: typeof item.linkVideo === 'string' ? item.linkVideo : '',
      status: item.status === 'Terverifikasi' ? 'Terverifikasi' : 'Perlu ditinjau',
      favorit: Boolean(item.favorit),
      sudahDikunjungi: Boolean(item.sudahDikunjungi),
      asalData:
        typeof item.asalData === 'string' ? item.asalData : 'Data lokal (Simulasi)',
      baruDitambahkan: Boolean(item.baruDitambahkan),
      diperbaruiPada:
        typeof item.diperbaruiPada === 'string' ? item.diperbaruiPada : 'Data contoh awal',
    };
  });
}
