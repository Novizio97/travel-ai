import { useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  FileSpreadsheet,
  Upload,
  X,
} from 'lucide-react';
import type { PlaceItem } from '../types/place';
import {
  SAMPLE_IMPORT_CSV,
  buildPlaceItemsFromImport,
  parseImportedPlaces,
} from '../utils/importPlaces';

interface ImportModalProps {
  isOpen: boolean;
  existingPlaces: PlaceItem[];
  onImport: (newPlaces: PlaceItem[]) => void;
  onClose: () => void;
}

export function ImportModal({
  isOpen,
  existingPlaces,
  onImport,
  onClose,
}: ImportModalProps) {
  const [rawText, setRawText] = useState('');
  const [fileName, setFileName] = useState<string | null>(null);
  const [skipDuplicates, setSkipDuplicates] = useState(true);
  const [fileError, setFileError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (isOpen) {
      setRawText('');
      setFileName(null);
      setSkipDuplicates(true);
      setFileError(null);
    }
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) {
      return;
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  const parseResult = useMemo(
    () => parseImportedPlaces(rawText, existingPlaces),
    [rawText, existingPlaces],
  );

  const readyToImportCount = skipDuplicates
    ? parseResult.validCount
    : parseResult.validCount + parseResult.duplicateCount;

  if (!isOpen) {
    return null;
  }

  const handleFileChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) {
      return;
    }
    try {
      const content = await file.text();
      setRawText(content);
      setFileName(file.name);
      setFileError(null);
    } catch {
      setFileError('File tidak dapat dibaca. Pastikan formatnya CSV atau TSV teks biasa.');
    } finally {
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  const handleConfirmImport = () => {
    const items = buildPlaceItemsFromImport(parseResult.rows, skipDuplicates);
    if (items.length === 0) {
      return;
    }
    onImport(items);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="import-modal-title"
        onClick={(event) => event.stopPropagation()}
        className="flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-[#245652] bg-[#0B2523] text-white shadow-[0_24px_64px_rgba(0,0,0,0.55)]"
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-[#1E4B47] bg-[#0F312F] px-6 py-5">
          <div>
            <h2 id="import-modal-title" className="text-lg font-semibold text-white">
              Impor Data Tempat
            </h2>
            <p className="mt-1 text-xs text-[#A3C8C2]">
              Unggah file CSV/TSV atau tempel langsung salinan baris dari Google Sheets. Diproses
              sepenuhnya secara lokal di browser ini.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup modal impor"
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-[#9AC2BC] hover:bg-[#174642] hover:text-white"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-5 overflow-y-auto px-6 py-5">
          {/* File upload & quick sample actions */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#235652] bg-[#0F3130] p-4">
            <div className="flex items-center gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-[#2B645F] bg-[#081F1E] text-[#5EEAD4]">
                <FileSpreadsheet className="h-5 w-5" aria-hidden="true" />
              </span>
              <div>
                <p className="text-sm font-medium text-white">
                  {fileName ? `File dimuat: ${fileName}` : 'Pilih file CSV / TSV dari perangkat'}
                </p>
                <p className="text-xs text-[#9AC2BC]">
                  Mendukung pemisah koma (,), titik koma (;), atau tab dari Google Sheets.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <input
                ref={fileInputRef}
                type="file"
                accept=".csv,.tsv,.txt,text/csv,text/tab-separated-values,text/plain"
                onChange={handleFileChange}
                className="sr-only"
                id="import-file-input"
              />
              <label
                htmlFor="import-file-input"
                className="inline-flex min-h-[38px] cursor-pointer items-center gap-1.5 rounded-lg border border-[#255A55] bg-[#081F1E] px-3.5 py-1.5 text-xs font-medium text-[#DCEFED] hover:bg-[#143D39] whitespace-nowrap"
              >
                <Upload className="h-3.5 w-3.5 text-[#5EEAD4]" aria-hidden="true" />
                <span>Pilih File CSV</span>
              </label>

              <button
                type="button"
                onClick={() => {
                  setRawText(SAMPLE_IMPORT_CSV);
                  setFileName('contoh-impor-sheets.csv (simulasi)');
                  setFileError(null);
                }}
                className="inline-flex min-h-[38px] items-center rounded-lg border border-[#2DD4BF]/45 bg-[#123D39] px-3.5 py-1.5 text-xs font-medium text-[#5EEAD4] hover:bg-[#174A45] whitespace-nowrap"
              >
                Muat contoh CSV
              </button>
            </div>
          </div>

          {fileError && (
            <p role="alert" className="text-xs text-red-300">
              {fileError}
            </p>
          )}

          {/* Paste Area */}
          <div>
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="import-paste-area"
                className="block text-sm font-medium text-[#DCEFED]"
              >
                Atau tempel data langsung dari Google Sheets / CSV
              </label>
              {rawText && (
                <button
                  type="button"
                  onClick={() => {
                    setRawText('');
                    setFileName(null);
                  }}
                  className="text-xs font-medium text-[#9AC2BC] hover:text-white"
                >
                  Bersihkan
                </button>
              )}
            </div>
            <p className="mt-1 text-xs text-[#9AC2BC]">
              Urutan header yang dikenali otomatis: Nama, Kategori, Negara/Wilayah, Lokasi (Link
              Google Maps), Daerah, City, Penjelasan, Link Video.
            </p>
            <textarea
              id="import-paste-area"
              rows={5}
              value={rawText}
              onChange={(event) => {
                setRawText(event.target.value);
                setFileName(null);
              }}
              placeholder={
                'Nama,Kategori,Negara/Wilayah,Lokasi,Daerah,City,Penjelasan,Link Video\nContoh Ramen Malam,Tempat Makan,Jepang,https://maps.google.com/?q=Contoh+Ramen,Namba,Osaka,,'
              }
              className="mt-2 block w-full rounded-lg border border-[#245753] bg-[#071C1B] px-3 py-2.5 font-mono text-xs leading-relaxed text-[#E6F7F4] placeholder:text-[#66918B] focus:border-[#2DD4BF] focus:outline-none"
            />
          </div>

          {/* Live Preview */}
          {parseResult.rows.length > 0 && (
            <div className="space-y-3 border-t border-[#1C4642] pt-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-x-2 text-xs text-[#B8DCD7] tabular-nums">
                  <span className="font-semibold text-[#4ADE80]">
                    {parseResult.validCount} siap diimpor
                  </span>
                  {parseResult.duplicateCount > 0 && (
                    <>
                      <span aria-hidden="true" className="text-[#3C6C66]">
                        ·
                      </span>
                      <span className="font-medium text-[#FBBF24]">
                        {parseResult.duplicateCount} sudah ada (duplikat)
                      </span>
                    </>
                  )}
                  {parseResult.invalidCount > 0 && (
                    <>
                      <span aria-hidden="true" className="text-[#3C6C66]">
                        ·
                      </span>
                      <span className="font-medium text-red-300">
                        {parseResult.invalidCount} tidak valid
                      </span>
                    </>
                  )}
                </div>

                {parseResult.duplicateCount > 0 && (
                  <label className="flex items-center gap-2 text-xs text-[#DCEFED] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={skipDuplicates}
                      onChange={(e) => setSkipDuplicates(e.target.checked)}
                      className="h-4 w-4 rounded border-[#2E6B66] bg-[#071C1B] accent-[#2DD4BF]"
                    />
                    <span>Lewati data duplikat</span>
                  </label>
                )}
              </div>

              <div className="max-h-56 overflow-auto rounded-xl border border-[#21524E]">
                <table className="w-full border-collapse text-left text-xs">
                  <thead className="sticky top-0 border-b border-[#21524E] bg-[#103532] text-[#9FD0C9]">
                    <tr>
                      <th scope="col" className="px-3 py-2 font-mono">
                        Baris
                      </th>
                      <th scope="col" className="px-3 py-2">
                        Nama
                      </th>
                      <th scope="col" className="px-3 py-2">
                        Kategori
                      </th>
                      <th scope="col" className="px-3 py-2">
                        Negara/Wilayah
                      </th>
                      <th scope="col" className="px-3 py-2">
                        Lokasi (Maps)
                      </th>
                      <th scope="col" className="px-3 py-2">
                        Keterangan
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#183E3B] bg-[#092221]">
                    {parseResult.rows.slice(0, 50).map((row) => (
                      <tr key={row.rowNumber} className="align-top">
                        <td className="px-3 py-2 font-mono text-[#8BB7B1] tabular-nums">
                          {row.rowNumber}
                        </td>
                        <td className="px-3 py-2 font-medium text-white">
                          {row.nama || <span className="text-[#68948E]">—</span>}
                        </td>
                        <td className="px-3 py-2 text-[#B8DCD7]">
                          {row.kategori || <span className="text-[#68948E]">Kosong</span>}
                        </td>
                        <td className="px-3 py-2 text-[#DCEFED]">
                          {row.negaraWilayah || <span className="text-[#68948E]">—</span>}
                        </td>
                        <td className="max-w-[160px] truncate px-3 py-2 font-mono text-[11px] text-[#A8CCC6]">
                          {row.lokasi || <span className="font-sans text-[#68948E]">Kosong</span>}
                        </td>
                        <td className="px-3 py-2 whitespace-nowrap">
                          {row.error ? (
                            <span className="inline-flex items-center gap-1 text-red-300">
                              <AlertCircle className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>{row.error}</span>
                            </span>
                          ) : row.isDuplicate ? (
                            <span className="text-[#FBBF24]">
                              {skipDuplicates ? 'Duplikat (dilewati)' : 'Duplikat (akan diimpor)'}
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-[#4ADE80]">
                              <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>Siap diimpor</span>
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between gap-3 border-t border-[#1D4844] bg-[#081F1E] px-6 py-4">
          <p className="text-xs text-[#8BB7B1]">
            Kolom yang kosong pada sumber tetap dibiarkan kosong.
          </p>
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="inline-flex min-h-[40px] items-center rounded-lg border border-[#245753] bg-[#0E2F2D] px-4 py-2 text-sm font-medium text-[#DCEFED] hover:bg-[#143D39] whitespace-nowrap"
            >
              Batal
            </button>
            <button
              type="button"
              disabled={readyToImportCount === 0}
              onClick={handleConfirmImport}
              className="inline-flex min-h-[40px] items-center rounded-lg bg-gradient-to-r from-[#2DD4BF] to-[#14B8A6] px-4 py-2 text-sm font-semibold text-[#042320] transition-all hover:from-[#5EEAD4] hover:to-[#2DD4BF] disabled:cursor-not-allowed disabled:opacity-45 whitespace-nowrap"
            >
              {readyToImportCount > 0 ? `Impor ${readyToImportCount} Tempat` : 'Impor Data'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
