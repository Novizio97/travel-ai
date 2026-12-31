export type PlaceStatus = 'Perlu ditinjau' | 'Terverifikasi';

export type PlaceCategory = '' | 'Tempat Makan' | 'Tempat Menarik';

export interface PlaceItem {
  id: string;
  nama: string;
  kategori: PlaceCategory;
  negaraWilayah: string;
  lokasi: string;
  daerah: string;
  city: string;
  penjelasan: string;
  linkVideo: string;
  status: PlaceStatus;
  favorit: boolean;
  sudahDikunjungi: boolean;
  asalData: string;
  baruDitambahkan: boolean;
  diperbaruiPada: string;
}

export interface PlaceFormValues {
  nama: string;
  kategori: PlaceCategory;
  negaraWilayah: string;
  lokasi: string;
  daerah: string;
  city: string;
  penjelasan: string;
  linkVideo: string;
  status: PlaceStatus;
  favorit: boolean;
  sudahDikunjungi: boolean;
}

export type StatusFilterValue = 'semua' | PlaceStatus | 'Baru ditambahkan';

export type CategoryFilterValue = 'semua' | 'Tempat Makan' | 'Tempat Menarik' | 'kosong';

export type VisitedFilterValue = 'semua' | 'sudah' | 'belum';

export type SortField =
  | 'default'
  | 'nama'
  | 'kategori'
  | 'negaraWilayah'
  | 'daerah'
  | 'city'
  | 'kelengkapan';

export type SortDirection = 'asc' | 'desc';

export interface SortConfig {
  field: SortField;
  direction: SortDirection;
}

export interface PlaceFilters {
  query: string;
  negaraWilayah: string;
  city: string;
  kategori: CategoryFilterValue;
  status: StatusFilterValue;
  kunjungan: VisitedFilterValue;
  hanyaFavorit: boolean;
  hanyaBelumLengkap: boolean;
}

export interface DashboardStats {
  totalTempat: number;
  jumlahNegara: number;
  perluDitinjau: number;
  baruDitambahkan: number;
  jumlahFavorit: number;
  belumLengkap: number;
}

export interface TripStop {
  id: string;
  placeId: string;
  day: number; // 0 = Belum dijadwalkan, 1..N = Hari ke-N
  catatan: string;
}

export interface TripPlan {
  id: string;
  nama: string;
  deskripsi: string;
  jumlahHari: number;
  stops: TripStop[];
}

export type NavSection = 'semua' | 'trip' | 'perlu-ditinjau' | 'simulasi';

export type TableDensity = 'comfortable' | 'compact';
