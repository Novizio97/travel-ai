import { useEffect, useState } from 'react';
import { Check, Copy, ExternalLink, MapPin, X } from 'lucide-react';
import type { PlaceItem } from '../types/place';
import { resolveGoogleMapsUrl } from '../utils/places';

export type PreviewLinkKind = 'video' | 'maps';

interface SourcePreviewModalProps {
  place: PlaceItem | null;
  kind: PreviewLinkKind;
  onClose: () => void;
}

export function SourcePreviewModal({ place, kind, onClose }: SourcePreviewModalProps) {
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    setCopied(false);
  }, [place?.id, kind]);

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

  const isMaps = kind === 'maps';
  const targetUrl = isMaps
    ? (resolveGoogleMapsUrl(place.lokasi) ?? place.lokasi)
    : place.linkVideo;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(targetUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard API unavailable in restricted iframe
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="source-preview-title"
        onClick={(event) => event.stopPropagation()}
        className="w-full max-w-md rounded-2xl border border-[#245652] bg-[#0B2523] p-6 text-white shadow-[0_24px_64px_rgba(0,0,0,0.55)]"
      >
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-lg border border-[#2B645F] bg-[#103835] text-[#5EEAD4]">
              {isMaps ? (
                <MapPin className="h-4 w-4" aria-hidden="true" />
              ) : (
                <ExternalLink className="h-4 w-4" aria-hidden="true" />
              )}
            </span>
            <div>
              <h2 id="source-preview-title" className="text-base font-semibold text-white">
                {isMaps ? 'Tautan Google Maps (Simulasi)' : 'Pratinjau Sumber (Simulasi)'}
              </h2>
              <p className="text-xs text-[#9AC2BC]">{place.nama}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup pratinjau tautan"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[#9AC2BC] hover:bg-[#174642] hover:text-white"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="mt-5 rounded-xl border border-[#22524E] bg-[#071C1B] p-3.5">
          <p className="text-xs font-medium text-[#8BB7B1]">
            {isMaps ? 'Tautan Lokasi Google Maps tercatat' : 'Tautan Video / Sumber tercatat'}
          </p>
          <p className="mt-1 break-all font-mono text-xs text-[#DCEFED]">{targetUrl}</p>
        </div>

        <p className="mt-4 text-xs leading-relaxed text-[#A8CCC6]">
          {isMaps
            ? 'Pada versi produksi nanti, tombol "Buka Maps" akan membuka lokasi ini langsung di aplikasi atau tab Google Maps. Pada prototype ini, tautan ditampilkan secara lokal tanpa terhubung ke internet.'
            : 'Pada versi produksi nanti, tombol "Buka sumber" akan membuka video atau tautan asli di tab browser. Pada prototype ini, tautan tidak dihubungkan ke internet dan hanya ditampilkan sebagai simulasi lokal.'}
        </p>

        <div className="mt-5 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[#245753] bg-[#0E2F2D] px-3.5 py-2 text-xs font-medium text-[#DCEFED] hover:bg-[#143D39] whitespace-nowrap"
          >
            {copied ? (
              <>
                <Check className="h-3.5 w-3.5 text-[#4ADE80]" aria-hidden="true" />
                <span>Tersalin</span>
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5 text-[#5EEAD4]" aria-hidden="true" />
                <span>Salin tautan</span>
              </>
            )}
          </button>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex min-h-[40px] items-center rounded-lg bg-gradient-to-r from-[#2DD4BF] to-[#14B8A6] px-4 py-2 text-sm font-semibold text-[#042320] hover:from-[#5EEAD4] hover:to-[#2DD4BF] whitespace-nowrap"
          >
            Tutup
          </button>
        </div>
      </div>
    </div>
  );
}
