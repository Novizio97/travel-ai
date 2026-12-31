import { useEffect } from 'react';
import { RotateCcw, Trash2, X } from 'lucide-react';

interface SimulationInfoModalProps {
  isOpen: boolean;
  onClose: () => void;
  onRestoreSeedData: () => void;
  onClearAllForEmptyState: () => void;
}

export function SimulationInfoModal({
  isOpen,
  onClose,
  onRestoreSeedData,
  onClearAllForEmptyState,
}: SimulationInfoModalProps) {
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

  if (!isOpen) {
    return null;
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="simulation-info-title"
        onClick={(event) => event.stopPropagation()}
        className="w-full max-w-lg rounded-2xl border border-[#245652] bg-[#0B2523] p-6 text-white shadow-[0_24px_64px_rgba(0,0,0,0.55)]"
      >
        <div className="flex items-start justify-between gap-4 border-b border-[#1E4B47] pb-4">
          <div>
            <h2 id="simulation-info-title" className="text-lg font-semibold text-white">
              Informasi Prototype & Simulasi Lokal
            </h2>
            <p className="mt-1 text-xs text-[#9AC2BC]">
              Ringkasan bagian yang berjalan sebagai simulasi sebelum tahap pengembangan asli.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup informasi simulasi"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[#9AC2BC] hover:bg-[#174642] hover:text-white"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="mt-4 space-y-3 text-sm leading-relaxed text-[#B8DCD7]">
          <p>
            Prototype <strong className="font-semibold text-white">Travel AI</strong> ini berjalan
            sepenuhnya di browser lokal tanpa koneksi ke Telegram, Google Sheets, database server,
            API, atau internet.
          </p>
          <ul className="list-disc space-y-1.5 pl-5 text-xs text-[#B8DCD7]">
            <li>
              <strong className="font-medium text-white">Login bersama:</strong> simulasi lokal yang
              menerima kata sandi contoh apa saja (bukan autentikasi sungguhan).
            </li>
            <li>
              <strong className="font-medium text-white">
                Data tempat, status, &amp; rencana trip:
              </strong>{' '}
              memakai Menya Ishii, Machi-Chuka Agattei, dan entri berlabel &ldquo;Contoh&rdquo;.
              Perubahan tambah, edit langsung di tabel, favorit, status kunjungan, hapus, dan
              susunan rencana trip hanya tersimpan lokal di browser ini.
            </li>
            <li>
              <strong className="font-medium text-white">
                Lokasi Google Maps, Link Video, &amp; Impor CSV:
              </strong>{' '}
              tombol &ldquo;Buka Maps&rdquo; dan &ldquo;Buka sumber&rdquo; membuka pratinjau tautan
              secara lokal, dan fitur Impor Data memproses file CSV atau salinan Google Sheets
              langsung di browser tanpa mengirim data ke internet.
            </li>
            <li>
              <strong className="font-medium text-white">Peta Ringkas (Placeholder):</strong> mode
              peta memakai kanvas visual ilustratif lokal tanpa koneksi API peta dan tanpa koordinat
              GPS asli. Posisi titik disusun otomatis berdasarkan kota dan daerah yang tercatat.
            </li>
          </ul>
        </div>

        <div className="mt-6 border-t border-[#1E4B47] pt-4">
          <p className="text-xs font-semibold text-[#9FD0C9]">Alat uji kondisi tampilan</p>
          <div className="mt-3 flex flex-wrap gap-2.5">
            <button
              type="button"
              onClick={() => {
                onRestoreSeedData();
                onClose();
              }}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[#245753] bg-[#0E2F2D] px-3.5 py-2 text-xs font-medium text-[#DCEFED] hover:border-[#2DD4BF]/50 hover:bg-[#143D39] whitespace-nowrap"
            >
              <RotateCcw className="h-3.5 w-3.5 text-[#5EEAD4]" aria-hidden="true" />
              <span>Muat Ulang Data Contoh</span>
            </button>

            <button
              type="button"
              onClick={() => {
                onClearAllForEmptyState();
                onClose();
              }}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-red-400/35 bg-red-950/50 px-3.5 py-2 text-xs font-medium text-red-200 hover:bg-red-900/65 whitespace-nowrap"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Uji Kondisi Daftar Kosong</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
