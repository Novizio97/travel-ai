import { useState, type ChangeEvent, type FormEvent } from 'react';
import { CheckCircle2, FileSpreadsheet, Upload, X } from 'lucide-react';
import { travelApi, type ImportXlsxResult } from '../../services/travelApi';

interface ImportXlsxModalProps {
  isOpen: boolean;
  defaultMarkSaved: boolean;
  onClose: () => void;
  onImported: (summary: ImportXlsxResult) => Promise<void>;
}

export function ImportXlsxModal({
  isOpen,
  defaultMarkSaved,
  onClose,
  onImported,
}: ImportXlsxModalProps) {
  const [file, setFile] = useState<File | null>(null);
  const [markSaved, setMarkSaved] = useState(defaultMarkSaved);
  const [defaultCountry, setDefaultCountry] = useState('');
  const [defaultCity, setDefaultCity] = useState('');
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ImportXlsxResult | null>(null);

  if (!isOpen) return null;

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const picked = e.target.files?.[0] ?? null;
    setFile(picked);
    setError(null);
    setResult(null);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!file) {
      setError('Pilih berkas .xlsx terlebih dahulu.');
      return;
    }
    setUploading(true);
    setError(null);
    try {
      const res = await travelApi.importPlacesXlsx(file, {
        markSaved,
        defaultCountry: defaultCountry.trim(),
        defaultCity: defaultCity.trim(),
      });
      setResult(res);
      await onImported(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal mengimpor berkas .xlsx.');
    } finally {
      setUploading(false);
    }
  };

  const handleResetAndClose = () => {
    setFile(null);
    setError(null);
    setResult(null);
    onClose();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="import-xlsx-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#17324D]/50 p-4 backdrop-blur-xs dark:bg-[#080608]/80"
      onClick={handleResetAndClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-3xl border border-[#B8E0FA] bg-white p-6 shadow-2xl dark:border-[#E9DED5]/[0.11] dark:bg-[#191316] sm:p-8"
      >
        <div className="flex items-start justify-between gap-4 border-b border-[#B8E0FA] pb-4 dark:border-[#E9DED5]/[0.09]">
          <div>
            <div className="flex items-center gap-2 text-xs font-medium text-[#2463A6] dark:text-[#C48650]">
              <FileSpreadsheet className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Import Excel (.xlsx) · SQLite Lokal</span>
            </div>
            <h2
              id="import-xlsx-title"
              className="mt-1 font-serif text-2xl font-semibold text-[#17324D] dark:text-[#E9DED5]"
            >
              Import Places dari Excel
            </h2>
          </div>
          <button
            type="button"
            onClick={handleResetAndClose}
            aria-label="Tutup modal import"
            className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-[#B8E0FA] text-[#4B6B8A] hover:text-[#17324D] dark:border-[#E9DED5]/[0.11] dark:text-[#A6978E]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <p className="text-xs leading-relaxed text-[#4B6B8A] dark:text-[#B4A49B]">
            Otomatis menganalisa sheet &amp; kolom Excel untuk memisahkan{' '}
            <strong className="text-[#17324D] dark:text-[#E9DED5]">Hotel</strong>,{' '}
            <strong className="text-[#17324D] dark:text-[#E9DED5]">Tempat Belanja</strong>,{' '}
            <strong className="text-[#17324D] dark:text-[#E9DED5]">Restoran / Kafe / Wisata</strong>, serta{' '}
            <strong className="text-[#17324D] dark:text-[#E9DED5]">Barang Belanja / Oleh-oleh</strong> (masuk otomatis ke tab Shopping). Duplikat kuat digabung aman tanpa duplikasi.
          </p>

          <label className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-[#9FD0F6] bg-[#F1F8FF]/70 px-4 py-6 text-center transition-colors hover:border-[#3987D8] dark:border-[#E9DED5]/[0.15] dark:bg-[#140F13] dark:hover:border-[#C48650]/50">
            <Upload className="h-6 w-6 text-[#2463A6] dark:text-[#C48650]" aria-hidden="true" />
            <span className="text-xs font-semibold text-[#17324D] dark:text-[#E9DED5]">
              {file ? file.name : 'Klik untuk memilih berkas .xlsx'}
            </span>
            <span className="text-[11px] text-[#58738D] dark:text-[#A6978E]">
              {file ? `${Math.max(1, Math.round(file.size / 1024))} KB` : 'Maksimal 15 MB · Format .xlsx'}
            </span>
            <input
              type="file"
              accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
              className="hidden"
              onChange={handleFileChange}
            />
          </label>

          <label className="flex items-center gap-2.5 rounded-2xl border border-[#B8E0FA]/80 bg-[#F8FCFF] px-4 py-3 text-xs font-medium text-[#17324D] dark:border-[#E9DED5]/[0.08] dark:bg-[#140F13] dark:text-[#E9DED5]">
            <input
              type="checkbox"
              checked={markSaved}
              onChange={(e) => setMarkSaved(e.target.checked)}
              className="h-4 w-4 rounded accent-[#2463A6] dark:accent-[#C48650]"
            />
            <span>Tandai semua tempat hasil import sebagai Favorit di Recommendation Place</span>
          </label>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-[11px] font-semibold text-[#4B6B8A] dark:text-[#A6978E]">
                Negara default (opsional, bila kolom Negara kosong)
              </label>
              <input
                type="text"
                value={defaultCountry}
                onChange={(e) => setDefaultCountry(e.target.value)}
                placeholder="cth. Japan"
                className="mt-1 block w-full rounded-xl border border-[#B8E0FA] bg-white px-3 py-2 text-xs text-[#17324D] dark:border-[#E9DED5]/[0.12] dark:bg-[#120E12] dark:text-[#E9DED5]"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-[#4B6B8A] dark:text-[#A6978E]">
                Kota default (opsional, bila kolom Kota kosong)
              </label>
              <input
                type="text"
                value={defaultCity}
                onChange={(e) => setDefaultCity(e.target.value)}
                placeholder="cth. Tokyo"
                className="mt-1 block w-full rounded-xl border border-[#B8E0FA] bg-white px-3 py-2 text-xs text-[#17324D] dark:border-[#E9DED5]/[0.12] dark:bg-[#120E12] dark:text-[#E9DED5]"
              />
            </div>
          </div>

          {error && (
            <p role="alert" className="text-xs font-medium text-rose-600 dark:text-rose-300">
              {error}
            </p>
          )}

          {result && (
            <div className="space-y-2 rounded-2xl border border-emerald-400/50 bg-emerald-50/80 p-4 text-xs text-emerald-950 dark:border-emerald-500/30 dark:bg-emerald-950/30 dark:text-emerald-200">
              <div className="flex items-center gap-2 font-semibold">
                <CheckCircle2 className="h-4 w-4" />
                <span>Import Selesai ({result.totalRows} baris diperiksa)</span>
              </div>
              <p>
                Tempat baru: <strong>{result.createdCount}</strong> · Digabung:{' '}
                <strong>{result.mergedCount}</strong> · Review:{' '}
                <strong>{result.reviewCount}</strong> · Dilewati:{' '}
                <strong>{result.skippedCount}</strong>
              </p>
              {((result.shoppingCreatedCount ?? 0) > 0 || (result.shoppingMergedCount ?? 0) > 0) && (
                <p>
                  Barang Belanja (tab Shopping): <strong>{result.shoppingCreatedCount ?? 0}</strong> baru ·{' '}
                  <strong>{result.shoppingMergedCount ?? 0}</strong> sudah ada
                </p>
              )}
              {result.categoryBreakdown && Object.keys(result.categoryBreakdown).length > 0 && (
                <p className="text-[11px]">
                  Analisa kategori:{' '}
                  {Object.entries(result.categoryBreakdown)
                    .map(([k, v]) => `${k} (${v})`)
                    .join(' · ')}
                </p>
              )}
              {result.sheetSummaries && result.sheetSummaries.length > 0 && (
                <div className="mt-2 max-h-28 overflow-y-auto rounded-xl bg-white/75 p-2 text-[11px] text-[#17324D] dark:bg-[#140F13] dark:text-[#E9DED5]">
                  {result.sheetSummaries.map((sh) => (
                    <p key={sh.sheet}>
                      <strong>{sh.sheet}</strong>: {sh.created} baru, {sh.merged} digabung, {sh.skipped} dilewati
                    </p>
                  ))}
                </div>
              )}
              {result.skippedRows.length > 0 && (
                <div className="mt-2 max-h-28 overflow-y-auto rounded-xl bg-white/80 p-2 text-[11px] text-rose-700 dark:bg-[#140F13] dark:text-rose-300">
                  {result.skippedRows.map((s) => (
                    <p key={`${s.sheet ?? ''}-${s.row}-${s.name}`}>
                      {s.sheet ? `[${s.sheet}] ` : ''}Baris {s.row} ({s.name}): {s.reason}
                    </p>
                  ))}
                </div>
              )}
            </div>
          )}

          <div className="flex items-center justify-end gap-2.5 border-t border-[#B8E0FA]/70 pt-4 dark:border-[#E9DED5]/[0.08]">
            <button
              type="button"
              onClick={handleResetAndClose}
              className="rounded-full border border-[#9FD0F6] px-4 py-2 text-xs font-semibold text-[#4B6B8A] dark:border-[#E9DED5]/[0.12] dark:text-[#A6978E]"
            >
              {result ? 'Tutup' : 'Batal'}
            </button>
            <button
              type="submit"
              disabled={!file || uploading}
              className="inline-flex items-center gap-1.5 rounded-full bg-[#2463A6] px-5 py-2 text-xs font-semibold text-white hover:bg-[#1D538E] disabled:opacity-45 dark:bg-[#682A30] dark:text-[#E9DED5] dark:hover:bg-[#7D343A]"
            >
              <Upload className="h-3.5 w-3.5" />
              <span>{uploading ? 'Mengimpor...' : 'Import ke SQLite'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
