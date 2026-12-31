import { useEffect, useState } from 'react';
import {
  CalendarPlus,
  CheckCircle2,
  Clock,
  ExternalLink,
  MapPinCheck,
  Pencil,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import type { PlaceItem, PlaceStatus, TripPlan } from '../types/place';
import { getMissingFields } from '../utils/places';
import { getTripsContainingPlace } from '../utils/trips';

interface PlaceDetailPanelProps {
  place: PlaceItem | null;
  trips: TripPlan[];
  onClose: () => void;
  onEdit: (place: PlaceItem) => void;
  onDelete: (place: PlaceItem) => void;
  onToggleStatus: (place: PlaceItem, nextStatus: PlaceStatus) => void;
  onToggleFavorite: (place: PlaceItem) => void;
  onToggleVisited: (place: PlaceItem) => void;
  onAddToTrip: (place: PlaceItem, tripId: string) => void;
  onOpenTripWorkspace: (tripId: string) => void;
  onOpenMaps: (place: PlaceItem) => void;
  onOpenSource: (place: PlaceItem) => void;
}

function EmptyFieldLabel() {
  return <span className="italic text-[#68948E]">Belum diketahui (kosong)</span>;
}

export function PlaceDetailPanel({
  place,
  trips,
  onClose,
  onEdit,
  onDelete,
  onToggleStatus,
  onToggleFavorite,
  onToggleVisited,
  onAddToTrip,
  onOpenTripWorkspace,
  onOpenMaps,
  onOpenSource,
}: PlaceDetailPanelProps) {
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [selectedTripId, setSelectedTripId] = useState<string>('');

  useEffect(() => {
    setConfirmDelete(false);
    if (trips.length > 0) {
      setSelectedTripId((prev) =>
        trips.some((t) => t.id === prev) ? prev : trips[0].id,
      );
    }
  }, [place?.id, trips]);

  useEffect(() => {
    if (!place) {
      return;
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [place, onClose]);

  if (!place) {
    return null;
  }

  const isVerified = place.status === 'Terverifikasi';
  const nextStatus: PlaceStatus = isVerified ? 'Perlu ditinjau' : 'Terverifikasi';
  const missingFields = getMissingFields(place);
  const linkedTrips = getTripsContainingPlace(trips, place.id);

  return (
    <div
      className="fixed inset-0 z-40 flex justify-end bg-black/60 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <aside
        role="dialog"
        aria-modal="true"
        aria-labelledby="detail-panel-title"
        onClick={(event) => event.stopPropagation()}
        className="flex h-full w-full max-w-lg flex-col border-l border-[#21524E] bg-[#0A2321] text-[#F0FDFB] shadow-[0_24px_64px_rgba(0,0,0,0.55)]"
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-[#21524E] bg-gradient-to-r from-[#0E312E] via-[#103437] to-[#173035] px-6 py-5">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-1.5 text-xs font-medium text-[#5EEAD4]">
              <span>{place.negaraWilayah}</span>
              {place.kategori && (
                <>
                  <span aria-hidden="true" className="text-[#3C6C66]">
                    ·
                  </span>
                  <span
                    className={
                      place.kategori === 'Tempat Makan' ? 'text-[#FDBA74]' : 'text-[#7DD3FC]'
                    }
                  >
                    {place.kategori}
                  </span>
                </>
              )}
            </div>
            <h2
              id="detail-panel-title"
              className="mt-1 text-xl font-semibold tracking-tight text-white"
            >
              {place.nama}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup panel detail"
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-[#9AC2BC] transition-colors hover:bg-[#174642] hover:text-white"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        {/* Quick personal preference toggles */}
        <div className="flex flex-wrap items-center gap-2 border-b border-[#1D4844] bg-[#0D2B29] px-6 py-3">
          <button
            type="button"
            onClick={() => onToggleFavorite(place)}
            aria-pressed={place.favorit}
            className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
              place.favorit
                ? 'border-[#FBBF24]/50 bg-[#3B2A14] text-[#FDE68A]'
                : 'border-[#255A55] bg-[#081F1E] text-[#CBE8E3] hover:bg-[#143D39] hover:text-white'
            }`}
          >
            <Star
              className={`h-3.5 w-3.5 ${
                place.favorit ? 'fill-[#FBBF24] text-[#FBBF24]' : 'text-[#73A09A]'
              }`}
              aria-hidden="true"
            />
            <span>{place.favorit ? 'Difavoritkan' : 'Tandai favorit'}</span>
          </button>

          <button
            type="button"
            onClick={() => onToggleVisited(place)}
            aria-pressed={place.sudahDikunjungi}
            className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
              place.sudahDikunjungi
                ? 'border-[#2DD4BF]/55 bg-[#14443F] text-[#5EEAD4]'
                : 'border-[#255A55] bg-[#081F1E] text-[#CBE8E3] hover:bg-[#143D39] hover:text-white'
            }`}
          >
            <MapPinCheck className="h-3.5 w-3.5" aria-hidden="true" />
            <span>
              {place.sudahDikunjungi ? 'Sudah dikunjungi' : 'Tandai sudah dikunjungi'}
            </span>
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-6 overflow-y-auto px-6 py-6">
          {/* Missing fields notice */}
          {missingFields.length > 0 && (
            <div className="rounded-xl border border-[#FBBF24]/35 bg-[#332411]/75 px-4 py-3 text-xs text-[#FDE68A]">
              <p className="font-medium">
                {missingFields.length} kolom belum terisi ({missingFields.join(', ')})
              </p>
              <p className="mt-0.5 text-[#FCD34D]/80">
                Biarkan kosong jika belum diketahui, atau lengkapi lewat tombol Edit di bawah.
              </p>
            </div>
          )}

          {/* Geographic & Category Details */}
          <div>
            <h3 className="text-xs font-semibold text-[#8BB7B1]">Informasi Tempat & Wilayah</h3>
            <dl className="mt-3 grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="border-b border-[#19403D] pb-3">
                <dt className="text-xs text-[#8BB7B1]">Kategori</dt>
                <dd className="mt-1 text-sm font-medium text-white">
                  {place.kategori || <EmptyFieldLabel />}
                </dd>
              </div>
              <div className="border-b border-[#19403D] pb-3">
                <dt className="text-xs text-[#8BB7B1]">Negara/Wilayah</dt>
                <dd className="mt-1 text-sm font-medium text-white">
                  {place.negaraWilayah || <EmptyFieldLabel />}
                </dd>
              </div>
              <div className="border-b border-[#19403D] pb-3">
                <dt className="text-xs text-[#8BB7B1]">City</dt>
                <dd className="mt-1 text-sm font-medium text-white">
                  {place.city || <EmptyFieldLabel />}
                </dd>
              </div>
              <div className="border-b border-[#19403D] pb-3">
                <dt className="text-xs text-[#8BB7B1]">Daerah</dt>
                <dd className="mt-1 text-sm font-medium text-white">
                  {place.daerah || <EmptyFieldLabel />}
                </dd>
              </div>
              <div className="border-b border-[#19403D] pb-3 sm:col-span-2">
                <dt className="text-xs text-[#8BB7B1]">Lokasi (Google Maps)</dt>
                <dd className="mt-1.5 text-sm font-medium text-white">
                  {place.lokasi ? (
                    <div className="space-y-2">
                      <p className="break-all font-mono text-xs font-normal text-[#A8CCC6]">
                        {place.lokasi}
                      </p>
                      <button
                        type="button"
                        onClick={() => onOpenMaps(place)}
                        className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-[#2DD4BF]/45 bg-[#0D3230] px-3.5 py-1.5 text-xs font-medium text-[#5EEAD4] transition-colors hover:bg-[#144641] whitespace-nowrap"
                      >
                        <span>Buka Google Maps</span>
                        <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  ) : (
                    <EmptyFieldLabel />
                  )}
                </dd>
              </div>
            </dl>
          </div>

          {/* Description */}
          <div>
            <h3 className="text-xs font-semibold text-[#8BB7B1]">Penjelasan</h3>
            <p className="mt-2 text-sm leading-relaxed text-[#DCEFED]">
              {place.penjelasan || <EmptyFieldLabel />}
            </p>
          </div>

          {/* Source Link */}
          <div className="border-t border-[#19403D] pt-5">
            <h3 className="text-xs font-semibold text-[#8BB7B1]">Link Sumber</h3>
            {place.linkVideo ? (
              <div className="mt-2 space-y-2">
                <p className="break-all font-mono text-xs text-[#A8CCC6]">{place.linkVideo}</p>
                <button
                  type="button"
                  onClick={() => onOpenSource(place)}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-[#2DD4BF]/45 bg-[#0D3230] px-3.5 py-1.5 text-xs font-medium text-[#5EEAD4] transition-colors hover:bg-[#144641] whitespace-nowrap"
                >
                  <span>Buka sumber</span>
                  <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            ) : (
              <p className="mt-2 text-sm">
                <EmptyFieldLabel />
              </p>
            )}
          </div>

          {/* Trip Planner Link */}
          <div className="border-t border-[#19403D] pt-5">
            <h3 className="text-xs font-semibold text-[#8BB7B1]">Rencana Trip</h3>
            {linkedTrips.length > 0 && (
              <div className="mt-2 space-y-1.5">
                {linkedTrips.map((trip) => (
                  <div
                    key={trip.id}
                    className="flex items-center justify-between gap-2 text-xs text-[#DCEFED]"
                  >
                    <span>Terdaftar di {trip.nama}</span>
                    <button
                      type="button"
                      onClick={() => onOpenTripWorkspace(trip.id)}
                      className="font-medium text-[#5EEAD4] hover:text-[#99F6E4] underline decoration-[#5EEAD4]/35 underline-offset-2 whitespace-nowrap"
                    >
                      Buka rencana
                    </button>
                  </div>
                ))}
              </div>
            )}

            {trips.length > 0 && (
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <select
                  aria-label="Pilih rencana trip"
                  value={selectedTripId}
                  onChange={(e) => setSelectedTripId(e.target.value)}
                  className="min-h-[38px] flex-1 rounded-lg border border-[#245753] bg-[#071C1B] px-3 py-1.5 text-xs text-white focus:border-[#2DD4BF] focus:outline-none"
                >
                  {trips.map((trip) => (
                    <option key={trip.id} value={trip.id} className="bg-[#0B2725] text-white">
                      {trip.nama}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => {
                    if (selectedTripId) {
                      onAddToTrip(place, selectedTripId);
                    }
                  }}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-[#245753] bg-[#0E2F2D] px-3 py-1.5 text-xs font-medium text-[#DCEFED] hover:border-[#2DD4BF]/50 hover:bg-[#143D39] whitespace-nowrap"
                >
                  <CalendarPlus className="h-3.5 w-3.5 text-[#5EEAD4]" aria-hidden="true" />
                  <span>Masukkan ke trip</span>
                </button>
              </div>
            )}
          </div>

          {/* Simulated Metadata */}
          <div className="rounded-xl border border-[#235652] bg-[#0F3130] p-4">
            <h3 className="text-xs font-semibold text-[#CBE8E3]">
              Asal Data & Status Verifikasi (Contoh Simulasi)
            </h3>

            <dl className="mt-3 space-y-3 text-sm">
              <div className="flex items-start justify-between gap-4">
                <dt className="text-xs text-[#8BB7B1]">Asal data</dt>
                <dd className="text-right text-xs font-medium text-white">{place.asalData}</dd>
              </div>
              <div className="flex items-center justify-between gap-4">
                <dt className="text-xs text-[#8BB7B1]">Status verifikasi</dt>
                <dd
                  className={`inline-flex items-center gap-1 text-xs font-semibold ${
                    isVerified ? 'text-[#4ADE80]' : 'text-[#FBBF24]'
                  }`}
                >
                  {isVerified ? (
                    <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                  ) : (
                    <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  <span>{place.status}</span>
                </dd>
              </div>
              <div className="flex items-start justify-between gap-4">
                <dt className="text-xs text-[#8BB7B1]">Catatan pembaruan</dt>
                <dd className="text-right text-xs text-[#A8CCC6]">{place.diperbaruiPada}</dd>
              </div>
            </dl>

            <div className="mt-4 border-t border-[#1F4E4A] pt-3">
              <button
                type="button"
                onClick={() => onToggleStatus(place, nextStatus)}
                className="text-xs font-medium text-[#5EEAD4] underline decoration-[#5EEAD4]/35 underline-offset-2 hover:text-[#99F6E4]"
              >
                Ubah status simulasi menjadi &ldquo;{nextStatus}&rdquo;
              </button>
            </div>
          </div>

          {/* Inline Delete Confirmation */}
          {confirmDelete && (
            <div
              role="alert"
              className="rounded-xl border border-red-400/35 bg-red-950/60 p-4 text-sm text-red-100"
            >
              <p className="font-medium">Hapus &ldquo;{place.nama}&rdquo; dari daftar simulasi?</p>
              <p className="mt-1 text-xs text-red-200/80">
                Tindakan ini hanya menghapus data contoh secara lokal di browser ini.
              </p>
              <div className="mt-3 flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => onDelete(place)}
                  className="inline-flex min-h-[38px] items-center rounded-lg bg-red-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-red-500 whitespace-nowrap"
                >
                  Ya, Hapus
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDelete(false)}
                  className="inline-flex min-h-[38px] items-center rounded-lg border border-red-400/35 bg-[#0A2321] px-3.5 py-1.5 text-xs font-medium text-[#DCEFED] hover:bg-[#143D39] whitespace-nowrap"
                >
                  Batal
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="flex items-center justify-between gap-3 border-t border-[#1D4844] bg-[#081F1E] px-6 py-4">
          <button
            type="button"
            onClick={() => setConfirmDelete(true)}
            className="inline-flex min-h-[42px] items-center gap-1.5 rounded-lg border border-red-400/40 bg-red-950/50 px-4 py-2 text-sm font-medium text-red-200 transition-colors hover:bg-red-900/65 whitespace-nowrap"
          >
            <Trash2 className="h-4 w-4" aria-hidden="true" />
            <span>Hapus</span>
          </button>

          <button
            type="button"
            onClick={() => onEdit(place)}
            className="inline-flex min-h-[42px] items-center gap-1.5 rounded-lg bg-gradient-to-r from-[#2DD4BF] to-[#14B8A6] px-5 py-2 text-sm font-semibold text-[#042320] transition-all hover:from-[#5EEAD4] hover:to-[#2DD4BF] whitespace-nowrap"
          >
            <Pencil className="h-4 w-4" aria-hidden="true" />
            <span>Edit</span>
          </button>
        </div>
      </aside>
    </div>
  );
}
