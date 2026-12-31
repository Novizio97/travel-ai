import { useEffect, useState, type FormEvent } from 'react';
import { X } from 'lucide-react';
import type { PlaceCategory, PlaceFormValues, PlaceStatus } from '../types/place';
import {
  EMPTY_FORM_VALUES,
  validatePlaceForm,
  type PlaceFormErrors,
} from '../utils/places';

interface PlaceFormModalProps {
  isOpen: boolean;
  mode: 'create' | 'edit';
  initialValues?: PlaceFormValues;
  countrySuggestions: string[];
  onSave: (values: PlaceFormValues) => void;
  onCancel: () => void;
}

export function PlaceFormModal({
  isOpen,
  mode,
  initialValues,
  countrySuggestions,
  onSave,
  onCancel,
}: PlaceFormModalProps) {
  const [values, setValues] = useState<PlaceFormValues>(initialValues ?? EMPTY_FORM_VALUES);
  const [errors, setErrors] = useState<PlaceFormErrors>({});

  useEffect(() => {
    if (isOpen) {
      setValues(initialValues ?? EMPTY_FORM_VALUES);
      setErrors({});
    }
  }, [isOpen, initialValues]);

  useEffect(() => {
    if (!isOpen) {
      return;
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onCancel();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onCancel]);

  if (!isOpen) {
    return null;
  }

  const handleFieldChange = <K extends keyof PlaceFormValues>(
    key: K,
    value: PlaceFormValues[K],
  ) => {
    setValues((prev) => ({ ...prev, [key]: value }));
    if (key === 'nama' && errors.nama) {
      setErrors((prev) => ({ ...prev, nama: undefined }));
    }
    if (key === 'negaraWilayah' && errors.negaraWilayah) {
      setErrors((prev) => ({ ...prev, negaraWilayah: undefined }));
    }
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const nextErrors = validatePlaceForm(values);
    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      return;
    }
    onSave(values);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-[2px]"
      onClick={onCancel}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="place-form-title"
        onClick={(event) => event.stopPropagation()}
        className="flex max-h-[90vh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-[#245652] bg-[#0B2523] text-white shadow-[0_24px_64px_rgba(0,0,0,0.55)]"
      >
        <div className="flex items-start justify-between gap-4 border-b border-[#1E4B47] bg-[#0F312F] px-6 py-5">
          <div>
            <h2 id="place-form-title" className="text-lg font-semibold text-white">
              {mode === 'create' ? 'Tambah Tempat Baru' : 'Edit Data Tempat'}
            </h2>
            <p className="mt-1 text-xs text-[#A3C8C2]">
              Biarkan kolom kosong jika informasi belum diketahui. Perubahan hanya tersimpan secara
              lokal di prototype ini.
            </p>
          </div>
          <button
            type="button"
            onClick={onCancel}
            aria-label="Tutup form"
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-[#9AC2BC] hover:bg-[#174642] hover:text-white"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} noValidate className="flex flex-1 flex-col overflow-hidden">
          <div className="flex-1 space-y-4 overflow-y-auto px-6 py-5">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="field-nama" className="block text-sm font-medium text-[#DCEFED]">
                  Nama <span className="text-red-400">*</span>
                </label>
                <input
                  id="field-nama"
                  type="text"
                  value={values.nama}
                  onChange={(event) => handleFieldChange('nama', event.target.value)}
                  placeholder="Contoh: Menya Ishii"
                  aria-invalid={Boolean(errors.nama)}
                  className={`mt-1.5 block w-full rounded-lg border bg-[#071C1B] px-3 py-2 text-sm text-white placeholder:text-[#66918B] focus:outline-none ${
                    errors.nama
                      ? 'border-red-400 focus:border-red-300'
                      : 'border-[#245753] focus:border-[#2DD4BF]'
                  }`}
                />
                {errors.nama && (
                  <p role="alert" className="mt-1 text-xs text-red-300">
                    {errors.nama}
                  </p>
                )}
              </div>

              <div>
                <label
                  htmlFor="field-negara"
                  className="block text-sm font-medium text-[#DCEFED]"
                >
                  Negara/Wilayah <span className="text-red-400">*</span>
                </label>
                <input
                  id="field-negara"
                  type="text"
                  list="country-suggestions-list"
                  value={values.negaraWilayah}
                  onChange={(event) => handleFieldChange('negaraWilayah', event.target.value)}
                  placeholder="Contoh: Jepang"
                  aria-invalid={Boolean(errors.negaraWilayah)}
                  className={`mt-1.5 block w-full rounded-lg border bg-[#071C1B] px-3 py-2 text-sm text-white placeholder:text-[#66918B] focus:outline-none ${
                    errors.negaraWilayah
                      ? 'border-red-400 focus:border-red-300'
                      : 'border-[#245753] focus:border-[#2DD4BF]'
                  }`}
                />
                <datalist id="country-suggestions-list">
                  {countrySuggestions.map((country) => (
                    <option key={country} value={country} />
                  ))}
                </datalist>
                {errors.negaraWilayah && (
                  <p role="alert" className="mt-1 text-xs text-red-300">
                    {errors.negaraWilayah}
                  </p>
                )}
              </div>
            </div>

            {/* Category selector */}
            <div>
              <span className="block text-sm font-medium text-[#DCEFED]">Kategori</span>
              <div className="mt-2 inline-flex flex-wrap rounded-lg border border-[#1E4B47] bg-[#071C1B] p-1">
                {(
                  [
                    { value: '', label: 'Belum diketahui' },
                    { value: 'Tempat Makan', label: 'Tempat Makan' },
                    { value: 'Tempat Menarik', label: 'Tempat Menarik' },
                  ] as Array<{ value: PlaceCategory; label: string }>
                ).map((option) => {
                  const active = values.kategori === option.value;
                  return (
                    <button
                      key={option.label}
                      type="button"
                      onClick={() => handleFieldChange('kategori', option.value)}
                      className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                        active
                          ? 'bg-[#2DD4BF] font-semibold text-[#042320] shadow-xs'
                          : 'text-[#A8CCC6] hover:text-white'
                      }`}
                    >
                      {option.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="field-daerah"
                  className="block text-sm font-medium text-[#DCEFED]"
                >
                  Daerah
                </label>
                <input
                  id="field-daerah"
                  type="text"
                  value={values.daerah}
                  onChange={(event) => handleFieldChange('daerah', event.target.value)}
                  placeholder="Opsional (kosong)"
                  className="mt-1.5 block w-full rounded-lg border border-[#245753] bg-[#071C1B] px-3 py-2 text-sm text-white placeholder:text-[#66918B] focus:border-[#2DD4BF] focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="field-city" className="block text-sm font-medium text-[#DCEFED]">
                  City
                </label>
                <input
                  id="field-city"
                  type="text"
                  value={values.city}
                  onChange={(event) => handleFieldChange('city', event.target.value)}
                  placeholder="Opsional (kosong)"
                  className="mt-1.5 block w-full rounded-lg border border-[#245753] bg-[#071C1B] px-3 py-2 text-sm text-white placeholder:text-[#66918B] focus:border-[#2DD4BF] focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="field-lokasi"
                className="block text-sm font-medium text-[#DCEFED]"
              >
                Lokasi (Link Google Maps)
              </label>
              <input
                id="field-lokasi"
                type="url"
                value={values.lokasi}
                onChange={(event) => handleFieldChange('lokasi', event.target.value)}
                placeholder="https://maps.app.goo.gl/... (kosongkan jika belum ada)"
                className="mt-1.5 block w-full rounded-lg border border-[#245753] bg-[#071C1B] px-3 py-2 text-sm text-white placeholder:text-[#66918B] focus:border-[#2DD4BF] focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="field-penjelasan"
                className="block text-sm font-medium text-[#DCEFED]"
              >
                Penjelasan
              </label>
              <textarea
                id="field-penjelasan"
                rows={3}
                value={values.penjelasan}
                onChange={(event) => handleFieldChange('penjelasan', event.target.value)}
                placeholder="Catatan singkat rekomendasi (biarkan kosong jika belum diketahui)"
                className="mt-1.5 block w-full rounded-lg border border-[#245753] bg-[#071C1B] px-3 py-2 text-sm text-white placeholder:text-[#66918B] focus:border-[#2DD4BF] focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="field-link-video"
                className="block text-sm font-medium text-[#DCEFED]"
              >
                Link Video
              </label>
              <input
                id="field-link-video"
                type="url"
                value={values.linkVideo}
                onChange={(event) => handleFieldChange('linkVideo', event.target.value)}
                placeholder="Kosongkan jika belum ada tautan sumber"
                className="mt-1.5 block w-full rounded-lg border border-[#245753] bg-[#071C1B] px-3 py-2 text-sm text-white placeholder:text-[#66918B] focus:border-[#2DD4BF] focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-1 gap-4 border-t border-[#1C4642] pt-4 sm:grid-cols-2">
              <div>
                <span className="block text-sm font-medium text-[#DCEFED]">
                  Status verifikasi (simulasi)
                </span>
                <div className="mt-2 inline-flex rounded-lg border border-[#1E4B47] bg-[#071C1B] p-1">
                  {(['Perlu ditinjau', 'Terverifikasi'] as PlaceStatus[]).map((statusOption) => {
                    const active = values.status === statusOption;
                    return (
                      <button
                        key={statusOption}
                        type="button"
                        onClick={() => handleFieldChange('status', statusOption)}
                        className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                          active
                            ? 'bg-[#2DD4BF] font-semibold text-[#042320] shadow-xs'
                            : 'text-[#A8CCC6] hover:text-white'
                        }`}
                      >
                        {statusOption}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-2 pt-1">
                <label className="flex items-center gap-2.5 text-sm text-[#DCEFED] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={values.favorit}
                    onChange={(event) => handleFieldChange('favorit', event.target.checked)}
                    className="h-4 w-4 rounded border-[#2E6B66] bg-[#071C1B] accent-[#2DD4BF]"
                  />
                  <span>Tandai sebagai favorit</span>
                </label>
                <label className="flex items-center gap-2.5 text-sm text-[#DCEFED] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={values.sudahDikunjungi}
                    onChange={(event) =>
                      handleFieldChange('sudahDikunjungi', event.target.checked)
                    }
                    className="h-4 w-4 rounded border-[#2E6B66] bg-[#071C1B] accent-[#2DD4BF]"
                  />
                  <span>Sudah pernah dikunjungi</span>
                </label>
              </div>
            </div>
          </div>

          <div className="flex items-center justify-end gap-3 border-t border-[#1D4844] bg-[#081F1E] px-6 py-4">
            <button
              type="button"
              onClick={onCancel}
              className="inline-flex min-h-[42px] items-center rounded-lg border border-[#245753] bg-[#0E2F2D] px-4 py-2 text-sm font-medium text-[#DCEFED] transition-colors hover:bg-[#143D39] whitespace-nowrap"
            >
              Batal
            </button>
            <button
              type="submit"
              className="inline-flex min-h-[42px] items-center rounded-lg bg-gradient-to-r from-[#2DD4BF] to-[#14B8A6] px-5 py-2 text-sm font-semibold text-[#042320] transition-all hover:from-[#5EEAD4] hover:to-[#2DD4BF] whitespace-nowrap"
            >
              Simpan
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
