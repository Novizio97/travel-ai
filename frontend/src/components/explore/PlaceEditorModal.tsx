import { useState, type FormEvent } from 'react';
import { Link2, PencilLine, Sparkles, Trash2, X } from 'lucide-react';
import { pollJobUntilDone, travelApi } from '../../services/travelApi';
import type { ExploreCategory, ExplorePlace } from '../../types/explore';

interface PlaceEditorModalProps {
  isOpen: boolean;
  initialPlace?: ExplorePlace | null;
  onClose: () => void;
  onSubmit: (payload: Record<string, unknown>, existingId?: string) => Promise<void>;
}

interface ExtractedPlaceCandidate {
  name?: string;
  countryName?: string;
  cityName?: string;
  district?: string | null;
  category?: ExploreCategory | null;
  foodType?: string | null;
  address?: string | null;
  openingHours?: string | null;
  priceRange?: string | null;
  reservationRequired?: 'unknown' | 'yes' | 'no';
  shortDescription?: string | null;
  missingFields?: string[];
}

const CATEGORIES: Array<{ value: '' | ExploreCategory; label: string }> = [
  { value: '', label: 'Belum ditentukan' },
  { value: 'Restaurants', label: 'Restoran / Tempat Makan' },
  { value: 'Cafes', label: 'Kafe / Minuman' },
  { value: 'Attractions', label: 'Tempat Unik / Wisata' },
  { value: 'Hotel', label: 'Hotel / Penginapan' },
  { value: 'Shopping', label: 'Belanja' },
  { value: 'Local Experiences', label: 'Pengalaman Lokal' },
  { value: 'Other', label: 'Lainnya' },
];

export function PlaceEditorModal({
  isOpen,
  initialPlace,
  onClose,
  onSubmit,
}: PlaceEditorModalProps) {
  const [entryMode, setEntryMode] = useState<'manual' | 'link'>('manual');
  const [videoUrlInput, setVideoUrlInput] = useState('');
  const [videoCaptionInput, setVideoCaptionInput] = useState('');
  const [analyzingLink, setAnalyzingLink] = useState(false);
  const [linkStatusNote, setLinkStatusNote] = useState<string | null>(null);
  const [extractedCandidates, setExtractedCandidates] = useState<ExtractedPlaceCandidate[]>([]);

  const [name, setName] = useState(initialPlace?.name ?? '');
  const [countryName, setCountryName] = useState(initialPlace?.countryName ?? '');
  const [cityName, setCityName] = useState(initialPlace?.cityName ?? '');
  const [district, setDistrict] = useState(initialPlace?.district ?? '');
  const [category, setCategory] = useState<'' | ExploreCategory>(initialPlace?.category ?? '');
  const [foodType, setFoodType] = useState(initialPlace?.foodType ?? '');
  const [address, setAddress] = useState(initialPlace?.address ?? '');
  const [openingHours, setOpeningHours] = useState(initialPlace?.openingHours ?? '');
  const [priceRange, setPriceRange] = useState(
    initialPlace?.priceRange ?? initialPlace?.menuPriceInfo ?? '',
  );
  const [reservationRequired, setReservationRequired] = useState<'unknown' | 'yes' | 'no'>(
    initialPlace?.reservationRequired ?? 'unknown',
  );
  const [lat, setLat] = useState(
    initialPlace?.coordinates ? String(initialPlace.coordinates.lat) : '',
  );
  const [lng, setLng] = useState(
    initialPlace?.coordinates ? String(initialPlace.coordinates.lng) : '',
  );
  const [description, setDescription] = useState(initialPlace?.description ?? '');
  const [sourceUrl, setSourceUrl] = useState('');
  const [sourceLabel, setSourceLabel] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!isOpen) return null;

  const applyCandidateToForm = (cand: ExtractedPlaceCandidate, urlUsed: string) => {
    if (cand.name) setName(cand.name);
    if (cand.countryName) setCountryName(cand.countryName);
    if (cand.cityName) setCityName(cand.cityName);
    if (cand.district) setDistrict(cand.district);
    if (cand.category) setCategory(cand.category);
    if (cand.foodType) setFoodType(cand.foodType);
    if (cand.address) setAddress(cand.address);
    if (cand.openingHours) setOpeningHours(cand.openingHours);
    if (cand.priceRange) setPriceRange(cand.priceRange);
    if (cand.reservationRequired) setReservationRequired(cand.reservationRequired);
    if (cand.shortDescription) setDescription(cand.shortDescription);
    if (urlUsed) {
      setSourceUrl(urlUsed);
      setSourceLabel('Link Video / Web (AI Lokal)');
    }
  };

  const handleAnalyzeLink = async () => {
    if (!videoUrlInput.trim() && !videoCaptionInput.trim()) {
      setError('Masukkan link video/web atau catatan tempat terlebih dahulu.');
      return;
    }
    setAnalyzingLink(true);
    setError(null);
    setLinkStatusNote('AI Lokal (Qwen3.5 4B) sedang membaca metadata publik dan mengekstrak info toko...');
    setExtractedCandidates([]);
    try {
      const { job } = await travelApi.startExtract(
        videoCaptionInput.trim(),
        videoUrlInput.trim(),
      );
      const done = await pollJobUntilDone(job.id, undefined, 150_000);
      if (done.status !== 'succeeded' || !done.result) {
        setError(done.errorMessage || 'Ekstraksi AI lokal gagal.');
        setLinkStatusNote(null);
        return;
      }
      const res = done.result as {
        places?: ExtractedPlaceCandidate[];
        metadata?: { honestyNote?: string; title?: string };
        clarificationQuestion?: string | null;
      };
      const found = res.places ?? [];
      setExtractedCandidates(found);
      if (found.length > 0) {
        applyCandidateToForm(found[0], videoUrlInput.trim());
        setLinkStatusNote(
          `${found.length > 1 ? `Ditemukan ${found.length} tempat — pilih di bawah atau periksa form.` : 'Informasi berhasil diekstrak ke form di bawah.'} ${res.metadata?.honestyNote || ''}`.trim(),
        );
      } else {
        if (videoUrlInput.trim()) {
          setSourceUrl(videoUrlInput.trim());
          setSourceLabel(res.metadata?.title || 'Link Video / Web');
        }
        setLinkStatusNote(
          res.clarificationQuestion ||
            res.metadata?.honestyNote ||
            'Nama/kota tempat tidak terlihat di metadata publik link ini. Lengkapi field wajib di form bawah.',
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menjalankan analisa AI lokal.');
      setLinkStatusNote(null);
    } finally {
      setAnalyzingLink(false);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !countryName.trim() || !cityName.trim()) {
      setError('Nama tempat, negara/wilayah, dan kota wajib diisi.');
      return;
    }
    const payload: Record<string, unknown> = {
      name: name.trim(),
      countryName: countryName.trim(),
      cityName: cityName.trim(),
      district: district.trim() || null,
      category: category || null,
      foodType: foodType.trim() || null,
      address: address.trim() || null,
      openingHours: openingHours.trim() || null,
      priceRange: priceRange.trim() || null,
      reservationRequired,
      description: description.trim() || null,
      shortDescription: description.trim() ? description.trim().slice(0, 180) : null,
      sourceType: entryMode === 'link' ? 'ai_discovery' : 'manual',
    };
    if (lat.trim() && lng.trim()) {
      const parsedLat = Number(lat);
      const parsedLng = Number(lng);
      if (Number.isNaN(parsedLat) || Number.isNaN(parsedLng)) {
        setError('Koordinat lat/lng harus berupa angka yang valid.');
        return;
      }
      payload.coordinates = { lat: parsedLat, lng: parsedLng };
    }
    if (!initialPlace && sourceUrl.trim()) {
      payload.sources = [
        {
          label: sourceLabel.trim() || 'Tautan sumber',
          url: sourceUrl.trim(),
          strength: entryMode === 'link' ? 'clue' : 'manual',
        },
      ];
    }

    setSaving(true);
    setError(null);
    try {
      await onSubmit(payload, initialPlace?.id);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menyimpan tempat.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#17324D]/50 p-4 backdrop-blur-xs dark:bg-[#080608]/80"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-3xl border border-[#B8E0FA] bg-white p-6 shadow-2xl dark:border-[#E9DED5]/[0.11] dark:bg-[#191316] sm:p-8"
      >
        <div className="flex items-start justify-between gap-4 border-b border-[#B8E0FA] pb-4 dark:border-[#E9DED5]/[0.09]">
          <div>
            <p className="text-xs font-medium text-[#2463A6] dark:text-[#C48650]">
              {initialPlace ? 'Edit Tempat' : 'Tambah Tempat Baru · Manual atau Link Video (AI Lokal)'}
            </p>
            <h2 className="mt-1 font-serif text-2xl font-semibold text-[#17324D] dark:text-[#E9DED5]">
              {initialPlace ? initialPlace.name : 'Catat Toko / Tempat Baru'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup form"
            className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-[#B8E0FA] text-[#4B6B8A] hover:text-[#17324D] dark:border-[#E9DED5]/[0.11] dark:text-[#A6978E]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Mode Switcher when Adding New Place */}
        {!initialPlace && (
          <div className="mt-4 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setEntryMode('manual')}
              className={`inline-flex items-center gap-2 rounded-full px-4 py-2 text-xs font-semibold transition-colors ${
                entryMode === 'manual'
                  ? 'bg-[#2463A6] text-white dark:bg-[#682A30] dark:text-[#E9DED5]'
                  : 'border border-[#B8E0FA] bg-[#F1F8FF] text-[#4B6B8A] dark:border-[#E9DED5]/[0.12] dark:bg-[#140F13] dark:text-[#A6978E]'
              }`}
            >
              <PencilLine className="h-3.5 w-3.5" />
              <span>Input Manual</span>
            </button>
            <button
              type="button"
              onClick={() => setEntryMode('link')}
              className={`inline-flex items-center gap-2 rounded-full px-4 py-2 text-xs font-semibold transition-colors ${
                entryMode === 'link'
                  ? 'bg-[#2463A6] text-white dark:bg-[#682A30] dark:text-[#E9DED5]'
                  : 'border border-[#B8E0FA] bg-[#F1F8FF] text-[#4B6B8A] dark:border-[#E9DED5]/[0.12] dark:bg-[#140F13] dark:text-[#A6978E]'
              }`}
            >
              <Link2 className="h-3.5 w-3.5" />
              <span>Dari Link Video / Web (AI Lokal)</span>
            </button>
          </div>
        )}

        {/* AI Local Video/Link Extraction Panel */}
        {!initialPlace && entryMode === 'link' && (
          <div className="mt-4 space-y-3 rounded-2xl border border-[#9FD0F6] bg-[#F1F8FF]/85 p-4 dark:border-[#C48650]/30 dark:bg-[#140F13]">
            <div className="flex items-center gap-2 text-xs font-semibold text-[#2463A6] dark:text-[#C48650]">
              <Sparkles className="h-3.5 w-3.5" />
              <span>Ekstrak Otomatis dengan Local AI (Qwen3.5 4B)</span>
            </div>
            <p className="text-[11px] leading-relaxed text-[#4B6B8A] dark:text-[#B4A49B]">
              Tempel link TikTok, Instagram, YouTube, atau website. AI lokal membaca metadata publik (tanpa mengunduh video) dan mengisi form di bawah otomatis untuk Anda tinjau sebelum disimpan.
            </p>
            <input
              type="url"
              value={videoUrlInput}
              onChange={(e) => setVideoUrlInput(e.target.value)}
              placeholder="https://www.tiktok.com/... atau https://www.instagram.com/reel/..."
              className="block w-full rounded-xl border border-[#B8E0FA] bg-white px-3.5 py-2 text-xs text-[#17324D] dark:border-[#E9DED5]/[0.12] dark:bg-[#191316] dark:text-[#E9DED5]"
            />
            <textarea
              rows={2}
              value={videoCaptionInput}
              onChange={(e) => setVideoCaptionInput(e.target.value)}
              placeholder="Caption / catatan tambahan dari video (opsional, membantu bila metadata platform dibatasi)..."
              className="block w-full rounded-xl border border-[#B8E0FA] bg-white px-3.5 py-2 text-xs text-[#17324D] dark:border-[#E9DED5]/[0.12] dark:bg-[#191316] dark:text-[#E9DED5]"
            />
            <div className="flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                disabled={analyzingLink}
                onClick={() => void handleAnalyzeLink()}
                className="inline-flex items-center gap-1.5 rounded-full bg-[#2463A6] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1D538E] disabled:opacity-50 dark:bg-[#682A30] dark:text-[#E9DED5]"
              >
                <Sparkles className={`h-3.5 w-3.5 ${analyzingLink ? 'animate-spin' : ''}`} />
                <span>{analyzingLink ? 'AI Lokal menganalisa...' : 'Analisa Link dengan AI Lokal'}</span>
              </button>
            </div>

            {linkStatusNote && (
              <p className="rounded-xl bg-white/90 px-3 py-2 text-[11px] leading-relaxed text-[#17324D] dark:bg-[#191316] dark:text-[#E9DED5]">
                {linkStatusNote}
              </p>
            )}

            {extractedCandidates.length > 1 && (
              <div className="space-y-1.5">
                <p className="text-[11px] font-semibold text-[#2463A6] dark:text-[#C48650]">
                  Pilih salah satu tempat yang terdeteksi dari video:
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {extractedCandidates.map((cand, idx) => (
                    <button
                      key={`${cand.name}-${idx}`}
                      type="button"
                      onClick={() => applyCandidateToForm(cand, videoUrlInput.trim())}
                      className="rounded-full border border-[#9FD0F6] bg-white px-3 py-1 text-[11px] font-medium text-[#17324D] hover:bg-[#E5F4FF] dark:border-[#C48650]/40 dark:bg-[#261419] dark:text-[#E9DED5]"
                    >
                      {idx + 1}. {cand.name || 'Tempat'} ({cand.cityName || '?'})
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field label="Nama Tempat *" value={name} onChange={setName} placeholder="cth. Menya Ishii" required />
            <Field label="Negara / Wilayah *" value={countryName} onChange={setCountryName} placeholder="cth. Japan" required />
            <Field label="Kota / City *" value={cityName} onChange={setCityName} placeholder="cth. Fukuoka" required />
            <Field label="Daerah / District" value={district} onChange={setDistrict} placeholder="cth. Hakata" />
            <div>
              <label className="block text-xs font-semibold text-[#17324D] dark:text-[#E9DED5]">
                Kategori
              </label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as '' | ExploreCategory)}
                className="mt-1.5 block w-full rounded-xl border border-[#B8E0FA] bg-white px-3 py-2 text-sm text-[#17324D] dark:border-[#E9DED5]/[0.12] dark:bg-[#120E12] dark:text-[#E9DED5]"
              >
                {CATEGORIES.map((c) => (
                  <option key={c.label} value={c.value}>
                    {c.label}
                  </option>
                ))}
              </select>
            </div>
            <Field label="Jenis Makanan" value={foodType} onChange={setFoodType} placeholder="cth. Tonkotsu Ramen, Izakaya" />
            <Field label="Jam Buka (isi jika diketahui)" value={openingHours} onChange={setOpeningHours} placeholder="cth. 11:00–21:00" />
            <Field label="Kisaran Harga" value={priceRange} onChange={setPriceRange} placeholder="cth. ¥1,000–¥2,000" />
            <div>
              <label className="block text-xs font-semibold text-[#17324D] dark:text-[#E9DED5]">
                Perlu Reservasi?
              </label>
              <select
                value={reservationRequired}
                onChange={(e) => setReservationRequired(e.target.value as 'unknown' | 'yes' | 'no')}
                className="mt-1.5 block w-full rounded-xl border border-[#B8E0FA] bg-white px-3 py-2 text-sm text-[#17324D] dark:border-[#E9DED5]/[0.12] dark:bg-[#120E12] dark:text-[#E9DED5]"
              >
                <option value="unknown">Belum diketahui</option>
                <option value="yes">Ya, perlu reservasi</option>
                <option value="no">Tidak perlu reservasi</option>
              </select>
            </div>
            <Field label="Alamat" value={address} onChange={setAddress} placeholder="Alamat terverifikasi (opsional)" />
            <Field label="Latitude (terverifikasi)" value={lat} onChange={setLat} placeholder="cth. 33.5902" />
            <Field label="Longitude (terverifikasi)" value={lng} onChange={setLng} placeholder="cth. 130.4017" />
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#17324D] dark:text-[#E9DED5]">
              Penjelasan / Catatan
            </label>
            <textarea
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Catatan rekomendasi atau alasan ingin dikunjungi..."
              className="mt-1.5 block w-full rounded-xl border border-[#B8E0FA] bg-white px-3 py-2 text-sm text-[#17324D] dark:border-[#E9DED5]/[0.12] dark:bg-[#120E12] dark:text-[#E9DED5]"
            />
          </div>

          {!initialPlace && (
            <div className="grid grid-cols-1 gap-4 rounded-2xl border border-[#B8E0FA]/80 bg-[#F1F8FF]/70 p-4 dark:border-[#E9DED5]/[0.08] dark:bg-[#140F13] sm:grid-cols-2">
              <Field label="Tautan Sumber (opsional)" value={sourceUrl} onChange={setSourceUrl} placeholder="https://..." />
              <Field label="Label Sumber" value={sourceLabel} onChange={setSourceLabel} placeholder="cth. TikTok / Artikel / Maps" />
            </div>
          )}

          {error && (
            <p role="alert" className="text-xs font-medium text-rose-600 dark:text-rose-300">
              {error}
            </p>
          )}

          <div className="flex items-center justify-end gap-3 border-t border-[#B8E0FA]/70 pt-4 dark:border-[#E9DED5]/[0.08]">
            <button
              type="button"
              onClick={onClose}
              className="rounded-full border border-[#9FD0F6] px-4 py-2 text-xs font-semibold text-[#4B6B8A] hover:text-[#17324D] dark:border-[#E9DED5]/[0.12] dark:text-[#A6978E]"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-full bg-[#2463A6] px-5 py-2 text-xs font-semibold text-white hover:bg-[#1D538E] disabled:opacity-50 dark:bg-[#682A30] dark:text-[#E9DED5] dark:hover:bg-[#7D343A]"
            >
              {saving ? 'Menyimpan...' : initialPlace ? 'Simpan Perubahan' : 'Simpan ke Database'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function Field({
  label,
  value,
  onChange,
  placeholder,
  required,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  required?: boolean;
}) {
  return (
    <div>
      <label className="block text-xs font-semibold text-[#17324D] dark:text-[#E9DED5]">
        {label}
      </label>
      <input
        type="text"
        required={required}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="mt-1.5 block w-full rounded-xl border border-[#B8E0FA] bg-white px-3 py-2 text-sm text-[#17324D] focus:border-[#3987D8] focus:outline-none dark:border-[#E9DED5]/[0.12] dark:bg-[#120E12] dark:text-[#E9DED5] dark:focus:border-[#C48650]"
      />
    </div>
  );
}

interface DeletePlaceDialogProps {
  place: ExplorePlace | null;
  onClose: () => void;
  onConfirmDelete: (placeId: string, confirmName: string) => Promise<void>;
}

export function DeletePlaceDialog({ place, onClose, onConfirmDelete }: DeletePlaceDialogProps) {
  const [typedName, setTypedName] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  if (!place) return null;

  const matches = typedName.trim().toLowerCase() === place.name.trim().toLowerCase();

  const handleConfirm = async () => {
    if (!matches) return;
    setBusy(true);
    setErr(null);
    try {
      await onConfirmDelete(place.id, typedName.trim());
      setTypedName('');
      onClose();
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Gagal menghapus tempat.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#17324D]/55 p-4 backdrop-blur-xs dark:bg-[#080608]/80"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md rounded-3xl border border-rose-300 bg-white p-6 shadow-2xl dark:border-rose-500/30 dark:bg-[#191316]"
      >
        <div className="flex items-center gap-2 text-xs font-semibold text-rose-600 dark:text-rose-400">
          <Trash2 className="h-4 w-4" />
          <span>Hapus Permanen dari Database Aktif</span>
        </div>
        <h3 className="mt-2 font-serif text-xl font-semibold text-[#17324D] dark:text-[#E9DED5]">
          Hapus &ldquo;{place.name}&rdquo;?
        </h3>
        <p className="mt-2 text-xs leading-relaxed text-[#4B6B8A] dark:text-[#B4A49B]">
          Sumber dan catatan yang hanya terkait dengan tempat ini ikut dihapus. Pengetahuan bersama yang terkait tempat lain tetap aman.
        </p>

        <div className="mt-4">
          <label className="block text-xs font-semibold text-[#17324D] dark:text-[#E9DED5]">
            Ketik persis <span className="font-mono text-rose-600 dark:text-rose-300">{place.name}</span> untuk konfirmasi:
          </label>
          <input
            type="text"
            value={typedName}
            onChange={(e) => setTypedName(e.target.value)}
            placeholder={place.name}
            className="mt-1.5 block w-full rounded-xl border border-rose-300 bg-white px-3 py-2 text-sm text-[#17324D] focus:outline-none dark:border-rose-500/40 dark:bg-[#120E12] dark:text-[#E9DED5]"
          />
        </div>

        {err && <p className="mt-2 text-xs text-rose-600 dark:text-rose-300">{err}</p>}

        <div className="mt-5 flex justify-end gap-2.5">
          <button
            type="button"
            onClick={onClose}
            className="rounded-full border border-[#B8E0FA] px-4 py-2 text-xs font-semibold text-[#4B6B8A] dark:border-[#E9DED5]/[0.12] dark:text-[#A6978E]"
          >
            Batal
          </button>
          <button
            type="button"
            disabled={!matches || busy}
            onClick={handleConfirm}
            className="rounded-full bg-rose-600 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-40"
          >
            {busy ? 'Menghapus...' : 'Hapus Permanen'}
          </button>
        </div>
      </div>
    </div>
  );
}
