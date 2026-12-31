import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  CalendarPlus,
  Check,
  CheckCircle2,
  ChevronDown,
  Clock,
  ExternalLink,
  MapPin,
  MapPinCheck,
  Pencil,
  Plus,
  RotateCcw,
  SearchX,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import type {
  PlaceCategory,
  PlaceFormValues,
  PlaceItem,
  PlaceStatus,
  SortConfig,
  SortField,
  TableDensity,
} from '../types/place';
import {
  getMissingFields,
  toFormValues,
  validatePlaceForm,
} from '../utils/places';

interface PlacesTableProps {
  places: PlaceItem[];
  totalCount: number;
  selectedPlaceId: string | null;
  selectedRowIds: Set<string>;
  tableDensity: TableDensity;
  sortConfig: SortConfig;
  tripPlaceIds: Set<string>;
  onSortChange: (field: SortField) => void;
  onSelectPlace: (place: PlaceItem) => void;
  onToggleRowSelect: (id: string) => void;
  onToggleSelectAllVisible: (visibleIds: string[], selectAll: boolean) => void;
  onClearSelection: () => void;
  onBulkUpdateStatus: (status: PlaceStatus) => void;
  onBulkUpdateCategory: (category: PlaceCategory) => void;
  onBulkUpdateVisited: (visited: boolean) => void;
  onBulkAddToTrip: () => void;
  onRequestBulkDelete: () => void;
  onInlineSavePlace: (id: string, values: PlaceFormValues) => void;
  onEditPlaceModal: (place: PlaceItem) => void;
  onRequestDeletePlace: (place: PlaceItem) => void;
  onToggleFavorite: (place: PlaceItem) => void;
  onToggleVisited: (place: PlaceItem) => void;
  onAddToTrip: (place: PlaceItem) => void;
  onOpenMaps: (place: PlaceItem) => void;
  onOpenSource: (place: PlaceItem) => void;
  onResetFilters: () => void;
  onOpenAddForm: () => void;
  onRestoreSeedData: () => void;
}

function SortableHeader({
  label,
  field,
  sortConfig,
  onSortChange,
  compact = false,
  className = '',
}: {
  label: string;
  field: SortField;
  sortConfig: SortConfig;
  onSortChange: (field: SortField) => void;
  compact?: boolean;
  className?: string;
}) {
  const isActive = sortConfig.field === field;
  const ariaSort = isActive
    ? sortConfig.direction === 'asc'
      ? 'ascending'
      : 'descending'
    : 'none';

  return (
    <th
      scope="col"
      aria-sort={ariaSort}
      className={`${compact ? 'px-2 py-2.5' : 'px-2.5 py-3.5'} ${className}`}
    >
      <button
        type="button"
        onClick={() => onSortChange(field)}
        className={`inline-flex items-center gap-1 text-left text-xs font-semibold transition-colors whitespace-nowrap ${
          isActive ? 'text-[#5EEAD4]' : 'text-[#9FD0C9] hover:text-white'
        }`}
      >
        <span>{label}</span>
        {isActive ? (
          sortConfig.direction === 'asc' ? (
            <ArrowUp className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          ) : (
            <ArrowDown className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          )
        ) : (
          <ArrowUpDown className="h-3 w-3 shrink-0 text-[#5C8D87]" aria-hidden="true" />
        )}
      </button>
    </th>
  );
}

function PlaceMetaLine({
  place,
  missingFields,
  compact = false,
}: {
  place: PlaceItem;
  missingFields: string[];
  compact?: boolean;
}) {
  const isVerified = place.status === 'Terverifikasi';

  return (
    <div
      className={`flex flex-wrap items-center gap-x-2 gap-y-0.5 ${
        compact ? 'mt-0 text-[11px] leading-tight' : 'mt-0.5 text-xs'
      }`}
    >
      <span
        className={`inline-flex items-center gap-1 font-medium whitespace-nowrap ${
          isVerified ? 'text-[#4ADE80]' : 'text-[#FBBF24]'
        }`}
      >
        {isVerified ? (
          <CheckCircle2
            className={compact ? 'h-3 w-3 shrink-0' : 'h-3.5 w-3.5 shrink-0'}
            aria-hidden="true"
          />
        ) : (
          <Clock
            className={compact ? 'h-3 w-3 shrink-0' : 'h-3.5 w-3.5 shrink-0'}
            aria-hidden="true"
          />
        )}
        <span>{place.status}</span>
      </span>

      {place.sudahDikunjungi && (
        <span className="font-medium text-[#5EEAD4] whitespace-nowrap">Sudah dikunjungi</span>
      )}

      {place.baruDitambahkan && (
        <span className="font-medium text-[#B8DCD7] whitespace-nowrap">Baru</span>
      )}

      {missingFields.length > 0 && (
        <span
          title={`Kolom belum terisi: ${missingFields.join(', ')}`}
          className="text-[#86B0AA] whitespace-nowrap"
        >
          {missingFields.length} kolom kosong
        </span>
      )}
    </div>
  );
}

export function PlacesTable({
  places,
  totalCount,
  selectedPlaceId,
  selectedRowIds,
  tableDensity,
  sortConfig,
  tripPlaceIds,
  onSortChange,
  onSelectPlace,
  onToggleRowSelect,
  onToggleSelectAllVisible,
  onClearSelection,
  onBulkUpdateStatus,
  onBulkUpdateCategory,
  onBulkUpdateVisited,
  onBulkAddToTrip,
  onRequestBulkDelete,
  onInlineSavePlace,
  onEditPlaceModal,
  onRequestDeletePlace,
  onToggleFavorite,
  onToggleVisited,
  onAddToTrip,
  onOpenMaps,
  onOpenSource,
  onResetFilters,
  onOpenAddForm,
  onRestoreSeedData,
}: PlacesTableProps) {
  const [inlineEditId, setInlineEditId] = useState<string | null>(null);
  const [inlineDraft, setInlineDraft] = useState<PlaceFormValues | null>(null);
  const [inlineError, setInlineError] = useState<string | null>(null);
  const selectAllRef = useRef<HTMLInputElement | null>(null);

  const isCompact = tableDensity === 'compact';
  const visibleIds = places.map((place) => place.id);
  const selectedVisibleCount = visibleIds.filter((id) => selectedRowIds.has(id)).length;
  const allVisibleSelected = visibleIds.length > 0 && selectedVisibleCount === visibleIds.length;
  const someVisibleSelected = selectedVisibleCount > 0 && !allVisibleSelected;

  useEffect(() => {
    if (selectAllRef.current) {
      selectAllRef.current.indeterminate = someVisibleSelected;
    }
  }, [someVisibleSelected]);

  const startInlineEdit = (place: PlaceItem) => {
    setInlineEditId(place.id);
    setInlineDraft(toFormValues(place));
    setInlineError(null);
  };

  const cancelInlineEdit = () => {
    setInlineEditId(null);
    setInlineDraft(null);
    setInlineError(null);
  };

  const commitInlineEdit = () => {
    if (!inlineEditId || !inlineDraft) {
      return;
    }
    const validation = validatePlaceForm(inlineDraft);
    if (validation.nama || validation.negaraWilayah) {
      setInlineError(validation.nama ?? validation.negaraWilayah ?? 'Periksa isian wajib.');
      return;
    }
    onInlineSavePlace(inlineEditId, inlineDraft);
    cancelInlineEdit();
  };

  const handleInlineKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      commitInlineEdit();
    } else if (event.key === 'Escape') {
      event.preventDefault();
      cancelInlineEdit();
    }
  };

  // Empty dataset state (0 items total)
  if (totalCount === 0) {
    return (
      <section
        aria-label="Daftar tempat kosong"
        className="border-y border-white/[0.1] px-6 py-16 text-center"
      >
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl border border-[#245753] bg-[#103633] text-[#5EEAD4]">
          <MapPin className="h-6 w-6" aria-hidden="true" />
        </div>
        <h2 className="mt-4 text-lg font-semibold text-white">
          Belum ada data tempat tersimpan
        </h2>
        <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-[#A8CCC6]">
          Tabel gabungan ini akan menampung rekomendasi tempat makan dan tempat menarik dari
          berbagai negara/wilayah. Mulai dengan menambahkan entri baru atau muat ulang data contoh.
        </p>
        <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            onClick={onOpenAddForm}
            className="inline-flex min-h-[42px] items-center gap-2 rounded-lg bg-gradient-to-r from-[#2DD4BF] to-[#14B8A6] px-4 py-2 text-sm font-semibold text-[#042320] transition-all hover:from-[#5EEAD4] hover:to-[#2DD4BF] whitespace-nowrap"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>Tambah Tempat</span>
          </button>
          <button
            type="button"
            onClick={onRestoreSeedData}
            className="inline-flex min-h-[42px] items-center gap-2 rounded-lg border border-[#245753] bg-[#0E2F2D] px-4 py-2 text-sm font-medium text-[#DCEFED] transition-colors hover:bg-[#143D39] whitespace-nowrap"
          >
            <RotateCcw className="h-4 w-4" aria-hidden="true" />
            <span>Muat Ulang Data Contoh</span>
          </button>
        </div>
      </section>
    );
  }

  // No matching results for current search/filter
  if (places.length === 0) {
    return (
      <section
        aria-label="Hasil pencarian kosong"
        className="border-y border-white/[0.1] px-6 py-16 text-center"
      >
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl border border-[#245753] bg-[#103633] text-[#5EEAD4]">
          <SearchX className="h-6 w-6" aria-hidden="true" />
        </div>
        <h2 className="mt-4 text-lg font-semibold text-white">
          Tidak ada tempat yang cocok
        </h2>
        <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-[#A8CCC6]">
          Pencarian atau kombinasi filter saat ini tidak menghasilkan data. Ubah kata kunci atau
          hapus filter untuk melihat seluruh daftar.
        </p>
        <div className="mt-6">
          <button
            type="button"
            onClick={onResetFilters}
            className="inline-flex min-h-[42px] items-center gap-2 rounded-lg bg-gradient-to-r from-[#2DD4BF] to-[#14B8A6] px-4 py-2 text-sm font-semibold text-[#042320] transition-all hover:from-[#5EEAD4] hover:to-[#2DD4BF] whitespace-nowrap"
          >
            <RotateCcw className="h-4 w-4" aria-hidden="true" />
            <span>Reset filter</span>
          </button>
        </div>
      </section>
    );
  }

  const headerPadY = isCompact ? 'py-2.5' : 'py-3.5';
  const cellPad = isCompact ? 'px-2 py-1.5' : 'px-2.5 py-3.5';
  const actionBtnSize = isCompact ? 'h-7 w-7' : 'h-8 w-8';
  const actionIconSize = isCompact ? 'h-3.5 w-3.5' : 'h-4 w-4';

  return (
    <section aria-label="Tabel gabungan rekomendasi tempat">
      {/* Contextual Bulk Actions Bar */}
      {selectedVisibleCount > 0 && (
        <div
          role="region"
          aria-label="Aksi massal untuk baris terpilih"
          className="mb-3 flex flex-col gap-3 rounded-2xl border border-[#2DD4BF]/50 bg-[#103835] px-4 py-3 shadow-[0_8px_24px_rgba(0,0,0,0.28)] lg:flex-row lg:items-center lg:justify-between"
        >
          <div className="flex flex-wrap items-center gap-3">
            <span className="text-sm font-semibold text-[#5EEAD4] tabular-nums">
              {selectedVisibleCount} tempat dipilih
            </span>
            <button
              type="button"
              onClick={onClearSelection}
              className="text-xs font-medium text-[#B8DCD7] underline decoration-[#5EEAD4]/40 underline-offset-2 hover:text-white whitespace-nowrap"
            >
              Batalkan pilihan
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Bulk Status */}
            <div className="relative">
              <select
                aria-label="Ubah status massal"
                value=""
                onChange={(event) => {
                  const val = event.target.value as PlaceStatus | '';
                  if (val) {
                    onBulkUpdateStatus(val);
                  }
                }}
                className="min-h-[36px] appearance-none rounded-lg border border-[#255A55] bg-[#081F1E] py-1.5 pl-3 pr-8 text-xs font-medium text-[#E6F7F4] transition-colors hover:border-[#2DD4BF]/60 focus:border-[#2DD4BF] focus:outline-none"
              >
                <option value="" className="bg-[#0B2725] text-white">
                  Ubah status...
                </option>
                <option value="Terverifikasi" className="bg-[#0B2725] text-white">
                  Terverifikasi
                </option>
                <option value="Perlu ditinjau" className="bg-[#0B2725] text-white">
                  Perlu ditinjau
                </option>
              </select>
              <ChevronDown
                className="pointer-events-none absolute right-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#78ABA4]"
                aria-hidden="true"
              />
            </div>

            {/* Bulk Category */}
            <div className="relative">
              <select
                aria-label="Ubah kategori massal"
                value=""
                onChange={(event) => {
                  const val = event.target.value;
                  if (val === 'Tempat Makan' || val === 'Tempat Menarik') {
                    onBulkUpdateCategory(val);
                  } else if (val === '__kosong__') {
                    onBulkUpdateCategory('');
                  }
                }}
                className="min-h-[36px] appearance-none rounded-lg border border-[#255A55] bg-[#081F1E] py-1.5 pl-3 pr-8 text-xs font-medium text-[#E6F7F4] transition-colors hover:border-[#2DD4BF]/60 focus:border-[#2DD4BF] focus:outline-none"
              >
                <option value="" className="bg-[#0B2725] text-white">
                  Ubah kategori...
                </option>
                <option value="Tempat Makan" className="bg-[#0B2725] text-white">
                  Tempat Makan
                </option>
                <option value="Tempat Menarik" className="bg-[#0B2725] text-white">
                  Tempat Menarik
                </option>
                <option value="__kosong__" className="bg-[#0B2725] text-white">
                  Kosongkan kategori
                </option>
              </select>
              <ChevronDown
                className="pointer-events-none absolute right-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#78ABA4]"
                aria-hidden="true"
              />
            </div>

            {/* Bulk Visited */}
            <div className="relative">
              <select
                aria-label="Ubah status kunjungan massal"
                value=""
                onChange={(event) => {
                  const val = event.target.value;
                  if (val === 'sudah') {
                    onBulkUpdateVisited(true);
                  } else if (val === 'belum') {
                    onBulkUpdateVisited(false);
                  }
                }}
                className="min-h-[36px] appearance-none rounded-lg border border-[#255A55] bg-[#081F1E] py-1.5 pl-3 pr-8 text-xs font-medium text-[#E6F7F4] transition-colors hover:border-[#2DD4BF]/60 focus:border-[#2DD4BF] focus:outline-none"
              >
                <option value="" className="bg-[#0B2725] text-white">
                  Kunjungan...
                </option>
                <option value="sudah" className="bg-[#0B2725] text-white">
                  Tandai sudah dikunjungi
                </option>
                <option value="belum" className="bg-[#0B2725] text-white">
                  Tandai belum dikunjungi
                </option>
              </select>
              <ChevronDown
                className="pointer-events-none absolute right-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#78ABA4]"
                aria-hidden="true"
              />
            </div>

            {/* Bulk Add to Trip */}
            <button
              type="button"
              onClick={onBulkAddToTrip}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-[#2DD4BF]/40 bg-[#0D3230] px-3 py-1.5 text-xs font-medium text-[#5EEAD4] transition-colors hover:bg-[#144641] whitespace-nowrap"
            >
              <CalendarPlus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Masuk Trip</span>
            </button>

            {/* Bulk Delete */}
            <button
              type="button"
              onClick={onRequestBulkDelete}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-red-400/40 bg-red-950/60 px-3 py-1.5 text-xs font-medium text-red-200 transition-colors hover:bg-red-900/70 whitespace-nowrap"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="tabular-nums">Hapus ({selectedVisibleCount})</span>
            </button>
          </div>
        </div>
      )}

      {/* Inline edit tip bar */}
      {inlineEditId && (
        <div
          role="status"
          className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#2DD4BF]/45 bg-[#103835] px-4 py-2.5 text-xs text-[#CCFBF1]"
        >
          <span>
            Mode edit langsung di baris aktif · Tekan <strong className="text-white">Enter</strong>{' '}
            untuk simpan atau <strong className="text-white">Esc</strong> untuk batal.
            {inlineError && (
              <strong className="ml-2 text-red-300" role="alert">
                {inlineError}
              </strong>
            )}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={cancelInlineEdit}
              className="rounded-md border border-[#255A55] bg-[#081F1E] px-2.5 py-1 font-medium text-[#DCEFED] hover:bg-[#123734]"
            >
              Batal
            </button>
            <button
              type="button"
              onClick={commitInlineEdit}
              className="rounded-md bg-[#2DD4BF] px-2.5 py-1 font-semibold text-[#042320] hover:bg-[#5EEAD4]"
            >
              Simpan Baris
            </button>
          </div>
        </div>
      )}

      {/* Desktop & Wide Tablet Unified Editorial Ledger */}
      <div className="hidden border-y border-white/[0.1] md:block">
        <div className="overflow-x-auto">
          <table
            data-density={tableDensity}
            className={`w-full border-collapse text-left ${isCompact ? 'text-[13px]' : 'text-sm'}`}
          >
            <thead>
              <tr className="border-b border-white/[0.1] bg-white/[0.025] text-xs font-semibold text-[#8DB6B0]">
                <th scope="col" className={`w-9 pl-3.5 pr-1 ${headerPadY}`}>
                  <input
                    ref={selectAllRef}
                    type="checkbox"
                    checked={allVisibleSelected}
                    onChange={(event) =>
                      onToggleSelectAllVisible(visibleIds, event.target.checked)
                    }
                    aria-label="Pilih semua tempat yang tampil"
                    className="h-4 w-4 rounded border-[#2E6B66] bg-[#071C1B] text-[#2DD4BF] accent-[#2DD4BF] focus:ring-[#2DD4BF]"
                  />
                </th>
                <th scope="col" className={`w-9 pl-1.5 pr-1.5 font-mono ${headerPadY}`}>
                  No.
                </th>
                <SortableHeader
                  label="Nama"
                  field="nama"
                  sortConfig={sortConfig}
                  onSortChange={onSortChange}
                  compact={isCompact}
                  className="min-w-[165px]"
                />
                <SortableHeader
                  label="Kategori"
                  field="kategori"
                  sortConfig={sortConfig}
                  onSortChange={onSortChange}
                  compact={isCompact}
                  className="w-[100px]"
                />
                <SortableHeader
                  label="Negara/Wilayah"
                  field="negaraWilayah"
                  sortConfig={sortConfig}
                  onSortChange={onSortChange}
                  compact={isCompact}
                  className="w-[112px]"
                />
                <th scope="col" className={`w-[102px] px-2 ${headerPadY}`}>
                  Lokasi
                </th>
                <SortableHeader
                  label="Daerah"
                  field="daerah"
                  sortConfig={sortConfig}
                  onSortChange={onSortChange}
                  compact={isCompact}
                  className="w-[96px]"
                />
                <SortableHeader
                  label="City"
                  field="city"
                  sortConfig={sortConfig}
                  onSortChange={onSortChange}
                  compact={isCompact}
                  className="w-[92px]"
                />
                <th scope="col" className={`min-w-[155px] px-2 ${headerPadY}`}>
                  Penjelasan
                </th>
                <th scope="col" className={`w-[100px] px-2 ${headerPadY}`}>
                  Link Video
                </th>
                <th scope="col" className={`w-[118px] pl-1.5 pr-3.5 text-right ${headerPadY}`}>
                  Aksi
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.07]">
              {places.map((place, index) => {
                const isSelected = place.id === selectedPlaceId;
                const isChecked = selectedRowIds.has(place.id);
                const isEditingRow = inlineEditId === place.id && inlineDraft !== null;
                const missingFields = getMissingFields(place);
                const inTrip = tripPlaceIds.has(place.id);

                if (isEditingRow) {
                  return (
                    <tr
                      key={place.id}
                      data-testid={`inline-edit-row-${place.id}`}
                      className="bg-[#123D39] align-top"
                    >
                      <td className="py-2.5 pl-3.5 pr-1">
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={() => onToggleRowSelect(place.id)}
                          aria-label={`Pilih ${place.nama}`}
                          className="mt-1 h-4 w-4 rounded border-[#2E6B66] bg-[#071C1B] text-[#2DD4BF] accent-[#2DD4BF]"
                        />
                      </td>
                      <td className="py-3 pl-1.5 pr-1.5 font-mono text-xs text-[#8BB7B1] tabular-nums">
                        {index + 1}
                      </td>
                      <td className="px-1.5 py-2">
                        <input
                          type="text"
                          aria-label="Edit inline Nama"
                          value={inlineDraft.nama}
                          onChange={(e) => {
                            setInlineDraft({ ...inlineDraft, nama: e.target.value });
                            if (inlineError) setInlineError(null);
                          }}
                          onKeyDown={handleInlineKeyDown}
                          className="w-full rounded-md border border-[#295E59] bg-[#071C1B] px-2 py-1 text-sm text-white focus:border-[#2DD4BF] focus:outline-none"
                        />
                      </td>
                      <td className="px-1.5 py-2">
                        <select
                          aria-label="Edit inline Kategori"
                          value={inlineDraft.kategori}
                          onChange={(e) =>
                            setInlineDraft({
                              ...inlineDraft,
                              kategori: e.target.value as PlaceCategory,
                            })
                          }
                          onKeyDown={handleInlineKeyDown}
                          className="w-full rounded-md border border-[#295E59] bg-[#071C1B] px-2 py-1 text-xs text-white focus:border-[#2DD4BF] focus:outline-none"
                        >
                          <option value="" className="bg-[#0B2725] text-white">
                            Kosong
                          </option>
                          <option value="Tempat Makan" className="bg-[#0B2725] text-white">
                            Tempat Makan
                          </option>
                          <option value="Tempat Menarik" className="bg-[#0B2725] text-white">
                            Tempat Menarik
                          </option>
                        </select>
                      </td>
                      <td className="px-1.5 py-2">
                        <input
                          type="text"
                          aria-label="Edit inline Negara/Wilayah"
                          value={inlineDraft.negaraWilayah}
                          onChange={(e) => {
                            setInlineDraft({ ...inlineDraft, negaraWilayah: e.target.value });
                            if (inlineError) setInlineError(null);
                          }}
                          onKeyDown={handleInlineKeyDown}
                          className="w-full rounded-md border border-[#295E59] bg-[#071C1B] px-2 py-1 text-xs text-white focus:border-[#2DD4BF] focus:outline-none"
                        />
                      </td>
                      <td className="px-1.5 py-2">
                        <input
                          type="url"
                          aria-label="Edit inline Lokasi Google Maps"
                          value={inlineDraft.lokasi}
                          placeholder="Link Maps"
                          onChange={(e) =>
                            setInlineDraft({ ...inlineDraft, lokasi: e.target.value })
                          }
                          onKeyDown={handleInlineKeyDown}
                          className="w-full rounded-md border border-[#295E59] bg-[#071C1B] px-2 py-1 text-xs text-white placeholder:text-[#66918B] focus:border-[#2DD4BF] focus:outline-none"
                        />
                      </td>
                      <td className="px-1.5 py-2">
                        <input
                          type="text"
                          aria-label="Edit inline Daerah"
                          value={inlineDraft.daerah}
                          placeholder="Kosong"
                          onChange={(e) =>
                            setInlineDraft({ ...inlineDraft, daerah: e.target.value })
                          }
                          onKeyDown={handleInlineKeyDown}
                          className="w-full rounded-md border border-[#295E59] bg-[#071C1B] px-2 py-1 text-xs text-white placeholder:text-[#66918B] focus:border-[#2DD4BF] focus:outline-none"
                        />
                      </td>
                      <td className="px-1.5 py-2">
                        <input
                          type="text"
                          aria-label="Edit inline City"
                          value={inlineDraft.city}
                          placeholder="Kosong"
                          onChange={(e) =>
                            setInlineDraft({ ...inlineDraft, city: e.target.value })
                          }
                          onKeyDown={handleInlineKeyDown}
                          className="w-full rounded-md border border-[#295E59] bg-[#071C1B] px-2 py-1 text-xs text-white placeholder:text-[#66918B] focus:border-[#2DD4BF] focus:outline-none"
                        />
                      </td>
                      <td className="px-1.5 py-2">
                        <input
                          type="text"
                          aria-label="Edit inline Penjelasan"
                          value={inlineDraft.penjelasan}
                          placeholder="Kosong"
                          onChange={(e) =>
                            setInlineDraft({ ...inlineDraft, penjelasan: e.target.value })
                          }
                          onKeyDown={handleInlineKeyDown}
                          className="w-full rounded-md border border-[#295E59] bg-[#071C1B] px-2 py-1 text-xs text-white placeholder:text-[#66918B] focus:border-[#2DD4BF] focus:outline-none"
                        />
                      </td>
                      <td className="px-1.5 py-2">
                        <input
                          type="text"
                          aria-label="Edit inline Link Video"
                          value={inlineDraft.linkVideo}
                          placeholder="Kosong"
                          onChange={(e) =>
                            setInlineDraft({ ...inlineDraft, linkVideo: e.target.value })
                          }
                          onKeyDown={handleInlineKeyDown}
                          className="w-full rounded-md border border-[#295E59] bg-[#071C1B] px-2 py-1 text-xs text-white placeholder:text-[#66918B] focus:border-[#2DD4BF] focus:outline-none"
                        />
                      </td>
                      <td className="py-2 pl-1.5 pr-3.5 text-right">
                        <div className="inline-flex items-center justify-end gap-1">
                          <button
                            type="button"
                            onClick={commitInlineEdit}
                            aria-label={`Simpan perubahan ${place.nama}`}
                            className="inline-flex h-7 w-7 items-center justify-center rounded-md bg-[#2DD4BF] text-[#042320] hover:bg-[#5EEAD4]"
                          >
                            <Check className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            onClick={cancelInlineEdit}
                            aria-label={`Batalkan edit ${place.nama}`}
                            className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-[#295E59] bg-[#081F1E] text-[#B8DCD7] hover:bg-[#143D39] hover:text-white"
                          >
                            <X className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                }

                return (
                  <tr
                    key={place.id}
                    onClick={() => onSelectPlace(place)}
                    onDoubleClick={() => startInlineEdit(place)}
                    className={`group cursor-pointer align-top transition-colors ${
                      isChecked
                        ? 'bg-[#2DD4BF]/[0.11]'
                        : isSelected
                          ? 'bg-[#2DD4BF]/[0.08]'
                          : 'bg-transparent hover:bg-white/[0.035]'
                    }`}
                  >
                    <td
                      className={`pl-3.5 pr-1 ${isCompact ? 'py-2' : 'py-3.5'}`}
                      onClick={(event) => event.stopPropagation()}
                    >
                      <input
                        type="checkbox"
                        checked={isChecked}
                        onChange={() => onToggleRowSelect(place.id)}
                        aria-label={`Pilih ${place.nama}`}
                        className="mt-0.5 h-4 w-4 rounded border-[#2E6B66] bg-[#071C1B] text-[#2DD4BF] accent-[#2DD4BF] focus:ring-[#2DD4BF]"
                      />
                    </td>

                    <td
                      className={`pl-1.5 pr-1.5 font-mono text-xs text-[#7FA9A3] tabular-nums ${
                        isCompact ? 'py-2' : 'py-3.5'
                      }`}
                    >
                      {index + 1}
                    </td>

                    <td className={cellPad}>
                      <div className="flex items-start gap-1.5">
                        <button
                          type="button"
                          onClick={(event) => {
                            event.stopPropagation();
                            onToggleFavorite(place);
                          }}
                          aria-pressed={place.favorit}
                          aria-label={
                            place.favorit
                              ? `Hapus ${place.nama} dari favorit`
                              : `Tandai ${place.nama} sebagai favorit`
                          }
                          className="mt-0.5 shrink-0 text-[#4F7E78] transition-colors hover:text-[#FBBF24]"
                        >
                          <Star
                            className={`${isCompact ? 'h-3.5 w-3.5' : 'h-4 w-4'} ${
                              place.favorit ? 'fill-[#FBBF24] text-[#FBBF24]' : ''
                            }`}
                            aria-hidden="true"
                          />
                        </button>
                        <div className="min-w-0">
                          <button
                            type="button"
                            onClick={(event) => {
                              event.stopPropagation();
                              onSelectPlace(place);
                            }}
                            aria-label={`Lihat detail ${place.nama}`}
                            className="text-left font-semibold text-white transition-colors hover:text-[#5EEAD4] group-hover:text-[#5EEAD4]"
                          >
                            {place.nama}
                          </button>
                          <PlaceMetaLine
                            place={place}
                            missingFields={missingFields}
                            compact={isCompact}
                          />
                        </div>
                      </div>
                    </td>

                    <td className={`${cellPad} text-xs text-[#DCEFED]`}>
                      {place.kategori ? (
                        <span
                          className={`font-medium ${
                            place.kategori === 'Tempat Makan'
                              ? 'text-[#FDBA74]'
                              : 'text-[#7DD3FC]'
                          }`}
                        >
                          {place.kategori}
                        </span>
                      ) : (
                        <span className="text-[#68948E]">Belum diisi</span>
                      )}
                    </td>

                    <td className={`${cellPad} text-[#DCEFED]`}>
                      {place.negaraWilayah || <span className="text-[#68948E]">—</span>}
                    </td>

                    <td
                      className={cellPad}
                      onClick={(event) => event.stopPropagation()}
                    >
                      {place.lokasi ? (
                        <button
                          type="button"
                          onClick={() => onOpenMaps(place)}
                          aria-label={`Buka Google Maps untuk ${place.nama}`}
                          className="inline-flex items-center gap-1 text-xs font-medium text-[#5EEAD4] underline decoration-[#5EEAD4]/35 underline-offset-2 transition-colors hover:text-[#99F6E4] whitespace-nowrap"
                        >
                          <MapPin className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                          <span>Buka Maps</span>
                        </button>
                      ) : (
                        <span className="text-xs text-[#68948E]">Belum ada</span>
                      )}
                    </td>

                    <td className={`${cellPad} text-[#DCEFED]`}>
                      {place.daerah ? (
                        <span>{place.daerah}</span>
                      ) : (
                        <span className="text-[#68948E]">—</span>
                      )}
                    </td>

                    <td className={`${cellPad} text-[#DCEFED]`}>
                      {place.city ? (
                        <span>{place.city}</span>
                      ) : (
                        <span className="text-[#68948E]">—</span>
                      )}
                    </td>

                    <td className={`max-w-[215px] ${cellPad} text-[#B8DCD7]`}>
                      {place.penjelasan ? (
                        <p
                          className={
                            isCompact
                              ? 'line-clamp-1 leading-snug'
                              : 'line-clamp-2 leading-relaxed'
                          }
                        >
                          {place.penjelasan}
                        </p>
                      ) : (
                        <span className="text-[#68948E]">Belum diisi</span>
                      )}
                    </td>

                    <td
                      className={cellPad}
                      onClick={(event) => event.stopPropagation()}
                    >
                      {place.linkVideo ? (
                        <button
                          type="button"
                          onClick={() => onOpenSource(place)}
                          aria-label={`Buka sumber untuk ${place.nama}`}
                          className="inline-flex items-center gap-1 text-xs font-medium text-[#5EEAD4] underline decoration-[#5EEAD4]/35 underline-offset-2 transition-colors hover:text-[#99F6E4] whitespace-nowrap"
                        >
                          <span>Buka sumber</span>
                          <ExternalLink className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        </button>
                      ) : (
                        <span className="text-xs text-[#68948E]">Belum ada</span>
                      )}
                    </td>

                    <td
                      className={`${isCompact ? 'py-1.5' : 'py-3'} pl-1.5 pr-3.5 text-right`}
                      onClick={(event) => event.stopPropagation()}
                    >
                      <div className="inline-flex items-center justify-end gap-0.5">
                        <button
                          type="button"
                          onClick={() => onToggleVisited(place)}
                          aria-pressed={place.sudahDikunjungi}
                          title={
                            place.sudahDikunjungi
                              ? 'Sudah dikunjungi (klik untuk ubah)'
                              : 'Tandai sudah dikunjungi'
                          }
                          aria-label={
                            place.sudahDikunjungi
                              ? `Tandai ${place.nama} belum dikunjungi`
                              : `Tandai ${place.nama} sudah dikunjungi`
                          }
                          className={`inline-flex ${actionBtnSize} items-center justify-center rounded-md transition-colors ${
                            place.sudahDikunjungi
                              ? 'text-[#5EEAD4] hover:bg-[#174642]'
                              : 'text-[#73A09A] hover:bg-[#143D39] hover:text-white'
                          }`}
                        >
                          <MapPinCheck className={actionIconSize} aria-hidden="true" />
                        </button>

                        <button
                          type="button"
                          onClick={() => onAddToTrip(place)}
                          title={
                            inTrip
                              ? 'Sudah masuk rencana trip (klik untuk kelola)'
                              : 'Tambahkan ke rencana trip'
                          }
                          aria-label={`Tambahkan ${place.nama} ke rencana trip`}
                          className={`inline-flex ${actionBtnSize} items-center justify-center rounded-md transition-colors ${
                            inTrip
                              ? 'text-[#5EEAD4] hover:bg-[#174642]'
                              : 'text-[#89B6B0] hover:bg-[#143D39] hover:text-white'
                          }`}
                        >
                          <CalendarPlus className={actionIconSize} aria-hidden="true" />
                        </button>

                        <button
                          type="button"
                          onClick={() => startInlineEdit(place)}
                          title="Edit langsung di baris tabel"
                          aria-label={`Edit cepat ${place.nama}`}
                          className={`inline-flex ${actionBtnSize} items-center justify-center rounded-md text-[#89B6B0] transition-colors hover:bg-[#143D39] hover:text-white`}
                        >
                          <Pencil className={actionIconSize} aria-hidden="true" />
                        </button>

                        <button
                          type="button"
                          onClick={() => onRequestDeletePlace(place)}
                          title="Hapus tempat"
                          aria-label={`Hapus ${place.nama}`}
                          className={`inline-flex ${actionBtnSize} items-center justify-center rounded-md text-[#89B6B0] transition-colors hover:bg-red-950/70 hover:text-red-300`}
                        >
                          <Trash2 className={actionIconSize} aria-hidden="true" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Mobile Responsive Card List (Zero Horizontal Table Overflow) */}
      <div className="space-y-3 md:hidden" data-testid="mobile-places-list">
        <div className="flex items-center justify-between px-1">
          <label className="inline-flex min-h-[36px] cursor-pointer items-center gap-2 text-xs font-medium text-[#C8E6E1]">
            <input
              type="checkbox"
              checked={allVisibleSelected}
              onChange={(event) => onToggleSelectAllVisible(visibleIds, event.target.checked)}
              className="h-4 w-4 rounded border-[#2E6B66] bg-[#071C1B] text-[#2DD4BF] accent-[#2DD4BF]"
            />
            <span className="tabular-nums">Pilih semua ({places.length})</span>
          </label>
          {selectedVisibleCount > 0 && (
            <button
              type="button"
              onClick={onClearSelection}
              className="text-xs font-medium text-[#5EEAD4]"
            >
              Batal pilih
            </button>
          )}
        </div>

        {places.map((place, index) => {
          const areaParts = [place.daerah, place.city].filter(Boolean);
          const missingFields = getMissingFields(place);
          const inTrip = tripPlaceIds.has(place.id);
          const isChecked = selectedRowIds.has(place.id);

          return (
            <article
              key={place.id}
              className={`rounded-2xl border p-4 shadow-[0_8px_24px_rgba(0,0,0,0.22)] transition-colors ${
                isChecked
                  ? 'border-[#2DD4BF]/70 bg-[#133F3B] ring-1 ring-[#2DD4BF]/40'
                  : 'border-[#204E4A] bg-[#0D2B29]/92'
              }`}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex min-w-0 flex-1 items-start gap-2.5">
                  <input
                    type="checkbox"
                    checked={isChecked}
                    onChange={() => onToggleRowSelect(place.id)}
                    aria-label={`Pilih ${place.nama}`}
                    className="mt-1 h-4 w-4 shrink-0 rounded border-[#2E6B66] bg-[#071C1B] text-[#2DD4BF] accent-[#2DD4BF]"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-x-1.5 text-xs text-[#8BB7B1]">
                      <span className="font-mono tabular-nums">No. {index + 1}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-medium text-[#DCEFED]">{place.negaraWilayah}</span>
                      {place.kategori && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span
                            className={`font-medium ${
                              place.kategori === 'Tempat Makan'
                                ? 'text-[#FDBA74]'
                                : 'text-[#7DD3FC]'
                            }`}
                          >
                            {place.kategori}
                          </span>
                        </>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => onSelectPlace(place)}
                      aria-label={`Lihat detail ${place.nama}`}
                      className="mt-1 block text-left text-base font-semibold text-white hover:text-[#5EEAD4]"
                    >
                      {place.nama}
                    </button>

                    <PlaceMetaLine place={place} missingFields={missingFields} />
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => onToggleFavorite(place)}
                  aria-pressed={place.favorit}
                  aria-label={
                    place.favorit
                      ? `Hapus ${place.nama} dari favorit`
                      : `Tandai ${place.nama} sebagai favorit`
                  }
                  className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-[#245753] bg-[#081F1E] text-[#73A09A] hover:bg-[#143D39]"
                >
                  <Star
                    className={`h-4 w-4 ${
                      place.favorit ? 'fill-[#FBBF24] text-[#FBBF24]' : ''
                    }`}
                    aria-hidden="true"
                  />
                </button>
              </div>

              <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 border-t border-[#1C4642] pt-3 text-xs">
                <div>
                  <dt className="text-[#8BB7B1]">Daerah / City</dt>
                  <dd className="mt-0.5 font-medium text-[#E8F6F4]">
                    {areaParts.length > 0 ? areaParts.join(' · ') : 'Belum diisi'}
                  </dd>
                </div>
                <div>
                  <dt className="text-[#8BB7B1]">Lokasi (Google Maps)</dt>
                  <dd className="mt-0.5 text-[#DCEFED]">
                    {place.lokasi ? (
                      <button
                        type="button"
                        onClick={() => onOpenMaps(place)}
                        aria-label={`Buka Google Maps untuk ${place.nama}`}
                        className="inline-flex items-center gap-1 font-medium text-[#5EEAD4] underline decoration-[#5EEAD4]/35 underline-offset-2 hover:text-[#99F6E4]"
                      >
                        <MapPin className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        <span>Buka Maps</span>
                      </button>
                    ) : (
                      <span className="text-[#68948E]">Belum ada tautan</span>
                    )}
                  </dd>
                </div>
              </dl>

              <p className="mt-3 text-xs leading-relaxed text-[#B8DCD7]">
                {place.penjelasan || (
                  <span className="text-[#68948E]">Belum ada penjelasan tempat.</span>
                )}
              </p>

              <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-[#1C4642] pt-3">
                <div className="flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={() => onSelectPlace(place)}
                    className="inline-flex min-h-[40px] items-center text-xs font-semibold text-white hover:text-[#5EEAD4] whitespace-nowrap"
                  >
                    Lihat detail
                  </button>
                  <button
                    type="button"
                    onClick={() => onAddToTrip(place)}
                    className="inline-flex min-h-[40px] items-center gap-1 text-xs font-medium text-[#5EEAD4] hover:text-[#99F6E4] whitespace-nowrap"
                  >
                    <CalendarPlus className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{inTrip ? 'Di trip' : 'Masuk trip'}</span>
                  </button>
                  {place.linkVideo && (
                    <button
                      type="button"
                      onClick={() => onOpenSource(place)}
                      aria-label={`Buka sumber untuk ${place.nama}`}
                      className="inline-flex min-h-[40px] items-center gap-1 text-xs font-medium text-[#B8DCD7] hover:text-[#5EEAD4] whitespace-nowrap"
                    >
                      <span>Buka sumber</span>
                      <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  )}
                </div>

                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => onToggleVisited(place)}
                    aria-pressed={place.sudahDikunjungi}
                    aria-label={
                      place.sudahDikunjungi
                        ? `Tandai ${place.nama} belum dikunjungi`
                        : `Tandai ${place.nama} sudah dikunjungi`
                    }
                    className={`inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg border ${
                      place.sudahDikunjungi
                        ? 'border-[#2DD4BF]/50 bg-[#14443F] text-[#5EEAD4]'
                        : 'border-[#245753] bg-[#081F1E] text-[#9BC4BE] hover:bg-[#143D39] hover:text-white'
                    }`}
                  >
                    <MapPinCheck className="h-4 w-4" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onEditPlaceModal(place)}
                    aria-label={`Edit ${place.nama}`}
                    className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg border border-[#245753] bg-[#081F1E] text-[#9BC4BE] hover:bg-[#143D39] hover:text-white"
                  >
                    <Pencil className="h-4 w-4" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onRequestDeletePlace(place)}
                    aria-label={`Hapus ${place.nama}`}
                    className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg border border-[#245753] bg-[#081F1E] text-[#9BC4BE] hover:border-red-400/40 hover:bg-red-950/70 hover:text-red-300"
                  >
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}
