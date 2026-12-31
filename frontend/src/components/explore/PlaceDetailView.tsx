import { useState, type ChangeEvent, type FormEvent } from 'react';
import {
  ArrowLeft,
  Bookmark,
  Check,
  Clock,
  Compass,
  ExternalLink,
  Image as ImageIcon,
  MapPin,
  Pencil,
  Plus,
  Receipt,
  Sparkles,
  Trash2,
  Upload,
  Utensils,
} from 'lucide-react';
import { travelApi } from '../../services/travelApi';
import type { ExplorePlace } from '../../types/explore';
import { ImageGallery } from './ImageGallery';
import { ScrollReveal } from './ScrollReveal';

interface PlaceDetailViewProps {
  place: ExplorePlace;
  backLabel: string;
  onBack: () => void;
  onOpenCity: (citySlug: string) => void;
  onToggleSave: (place: ExplorePlace) => void;
  onSaveToCollection: (place: ExplorePlace) => void;
  onAskNicoSimilar: (place: ExplorePlace) => void;
  onEditPlace: (place: ExplorePlace) => void;
  onRequestDeletePlace: (place: ExplorePlace) => void;
  onPlaceUpdated: (place: ExplorePlace) => void;
  onToast: (msg: string) => void;
}

function MetadataRow({
  icon,
  label,
  value,
  unavailableText,
}: {
  icon: React.ReactNode;
  label: string;
  value: string | null | undefined;
  unavailableText: string;
}) {
  return (
    <div className="flex items-start gap-3.5 py-4">
      <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[#B8E0FA] bg-[#E5F4FF] text-[#2463A6] dark:border-[#682A30]/45 dark:bg-[#261419] dark:text-[#C48650]">
        {icon}
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-xs font-medium text-[#58738D] dark:text-[#A6978E]">{label}</p>
        {value ? (
          <p className="mt-1 text-sm leading-relaxed text-[#17324D] dark:text-[#E9DED5]">
            {value}
          </p>
        ) : (
          <p className="mt-1 text-sm italic text-[#58738D] dark:text-[#8A7B73]">
            {unavailableText}
          </p>
        )}
      </div>
    </div>
  );
}

export function PlaceDetailView({
  place,
  backLabel,
  onBack,
  onOpenCity,
  onToggleSave,
  onSaveToCollection,
  onAskNicoSimilar,
  onEditPlace,
  onRequestDeletePlace,
  onPlaceUpdated,
  onToast,
}: PlaceDetailViewProps) {
  const [addingSource, setAddingSource] = useState(false);
  const [sourceLabel, setSourceLabel] = useState('');
  const [sourceUrl, setSourceUrl] = useState('');
  const [geocoding, setGeocoding] = useState(false);
  const [fetchingPhoto, setFetchingPhoto] = useState(false);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);

  const handleFetchPhoto = async () => {
    setFetchingPhoto(true);
    try {
      const res = await travelApi.fetchPlaceImage(place.id);
      if (res.found) {
        onPlaceUpdated(res.place);
        onToast(`Foto toko diperbarui (${res.sourceNote}).`);
      } else {
        onToast(res.message || 'Foto publik toko tidak ditemukan.');
      }
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Gagal mencari foto toko.');
    } finally {
      setFetchingPhoto(false);
    }
  };

  const handleUploadPhoto = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingPhoto(true);
    try {
      const updated = await travelApi.uploadPlaceImage(place.id, file);
      onPlaceUpdated(updated);
      onToast('Foto tempat berhasil diunggah dan diganti.');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Gagal mengunggah foto.');
    } finally {
      setUploadingPhoto(false);
      e.target.value = '';
    }
  };

  const handleAddSource = async (e: FormEvent) => {
    e.preventDefault();
    if (!sourceLabel.trim()) return;
    try {
      const updated = await travelApi.addPlaceSource(place.id, {
        label: sourceLabel.trim(),
        url: sourceUrl.trim() || null,
      });
      onPlaceUpdated(updated);
      setSourceLabel('');
      setSourceUrl('');
      setAddingSource(false);
      onToast('Sumber baru ditambahkan ke tempat ini.');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Gagal menambah sumber.');
    }
  };

  const handleGeocode = async () => {
    setGeocoding(true);
    try {
      const res = await travelApi.geocodePlace(place.id);
      if (res.found) {
        onPlaceUpdated(res.place);
        onToast(`Koordinat terverifikasi ditemukan (${res.attribution}).`);
      } else {
        onToast(res.message || 'Koordinat tidak ditemukan.');
      }
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Gagal mencari koordinat.');
    } finally {
      setGeocoding(false);
    }
  };

  const reservationLabel =
    place.reservationRequired === 'yes'
      ? 'Perlu reservasi'
      : place.reservationRequired === 'no'
        ? 'Tidak perlu reservasi'
        : null;

  return (
    <div className="space-y-8 pb-16">
      <div className="flex flex-wrap items-center justify-between gap-4 pt-2">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-2 text-xs font-semibold text-[#17324D] transition-colors hover:text-[#2463A6] dark:text-[#E9DED5] dark:hover:text-[#C48650]"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>{backLabel}</span>
        </button>

        <div className="flex flex-wrap items-center gap-2.5">
          {place.inCollection && (
            <>
              <button
                type="button"
                onClick={() => onEditPlace(place)}
                className="inline-flex min-h-[40px] items-center gap-2 rounded-full border border-[#9FD0F6] bg-white/92 px-4 py-2 text-xs font-semibold text-[#17324D] hover:border-[#3987D8] dark:border-[#E9DED5]/[0.13] dark:bg-[#191316] dark:text-[#E9DED5]"
              >
                <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Edit</span>
              </button>
              <button
                type="button"
                onClick={() => onRequestDeletePlace(place)}
                className="inline-flex min-h-[40px] items-center gap-2 rounded-full border border-rose-300 bg-white/92 px-4 py-2 text-xs font-semibold text-rose-600 hover:bg-rose-50 dark:border-rose-500/30 dark:bg-[#191316] dark:text-rose-300"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Hapus</span>
              </button>
            </>
          )}

          <button
            type="button"
            onClick={() => onToggleSave(place)}
            aria-pressed={place.isSaved}
            className={`inline-flex min-h-[40px] items-center gap-2 rounded-full border px-4 py-2 text-xs font-semibold transition-all duration-200 active:scale-[0.96] whitespace-nowrap ${
              place.isSaved
                ? 'border-[#3987D8] bg-[#E5F4FF] text-[#2463A6] shadow-[0_6px_16px_rgba(36,99,166,0.12)] dark:border-[#A95635]/60 dark:bg-[#261419] dark:text-[#C48650] dark:shadow-none'
                : 'border-[#9FD0F6] bg-white/92 text-[#17324D] shadow-[0_6px_16px_rgba(36,99,166,0.08)] hover:border-[#3987D8] hover:bg-[#F1F8FF] dark:border-[#E9DED5]/[0.13] dark:bg-[#191316] dark:text-[#E9DED5] dark:shadow-none dark:hover:border-[#C48650]/40 dark:hover:bg-[#261419]'
            }`}
          >
            <Bookmark
              key={place.isSaved ? 'saved' : 'unsaved'}
              className={`h-3.5 w-3.5 ${place.isSaved ? 'animate-bookmark-pop fill-current' : ''}`}
              aria-hidden="true"
            />
            <span>{place.isSaved ? 'Saved' : 'Save Place'}</span>
          </button>

          <button
            type="button"
            onClick={() => onSaveToCollection(place)}
            className={`inline-flex min-h-[40px] items-center gap-2 rounded-full px-5 py-2 text-xs font-semibold transition-all duration-200 active:scale-[0.97] whitespace-nowrap ${
              place.inCollection
                ? 'border border-emerald-500/40 bg-emerald-50/95 text-emerald-800 shadow-[0_6px_16px_rgba(16,185,129,0.12)] dark:border-[#C48650]/35 dark:bg-[#261419] dark:text-[#C48650] dark:shadow-none'
                : 'bg-[#2463A6] text-white shadow-[0_8px_20px_rgba(36,99,166,0.22)] hover:bg-[#1D538E] dark:border dark:border-[#C48650]/30 dark:bg-[#682A30] dark:text-[#E9DED5] dark:shadow-none dark:hover:bg-[#7D343A]'
            }`}
          >
            {place.inCollection ? (
              <>
                <Check className="h-3.5 w-3.5" aria-hidden="true" />
                <span>In My Collection</span>
              </>
            ) : (
              <>
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Save to Collection</span>
              </>
            )}
          </button>
        </div>
      </div>

      <header className="space-y-2">
        <div className="flex flex-wrap items-center gap-2 text-xs text-[#24476B] dark:text-[#A6978E]">
          <span>{place.category ?? 'Uncategorized'}</span>
          <span aria-hidden="true">·</span>
          <button
            type="button"
            onClick={() => onOpenCity(place.citySlug)}
            className="font-medium text-[#17324D] underline decoration-[#75BDF2] underline-offset-4 hover:text-[#2463A6] dark:text-[#E9DED5] dark:decoration-[#C48650]/45 dark:hover:text-[#C48650]"
          >
            {place.cityName}
          </button>
          <span aria-hidden="true">·</span>
          <span>{place.countryName}</span>
          {place.district && (
            <>
              <span aria-hidden="true">·</span>
              <span>{place.district}</span>
            </>
          )}
          {place.lastCheckedAt && (
            <>
              <span aria-hidden="true">·</span>
              <span>Terakhir dicek {place.lastCheckedAt.slice(0, 10)}</span>
            </>
          )}
        </div>

        <h1 className="font-serif text-3xl font-semibold tracking-tight text-[#17324D] dark:text-[#E9DED5] sm:text-4xl lg:text-[42px]">
          {place.name}
        </h1>
      </header>

      <div className="space-y-3">
        <ImageGallery images={place.galleryImages} placeName={place.name} />
        {place.inCollection && (
          <div className="flex flex-wrap items-center gap-2.5 text-xs">
            <button
              type="button"
              disabled={fetchingPhoto}
              onClick={() => void handleFetchPhoto()}
              className="inline-flex items-center gap-1.5 rounded-full border border-[#9FD0F6] bg-white/92 px-3.5 py-1.5 font-semibold text-[#2463A6] hover:border-[#3987D8] disabled:opacity-50 dark:border-[#C48650]/35 dark:bg-[#261419] dark:text-[#C48650]"
            >
              <ImageIcon className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{fetchingPhoto ? 'Mencari foto...' : 'Cari Foto Toko Otomatis'}</span>
            </button>
            <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-[#9FD0F6] bg-white/92 px-3.5 py-1.5 font-semibold text-[#17324D] hover:border-[#3987D8] dark:border-[#E9DED5]/[0.13] dark:bg-[#191316] dark:text-[#E9DED5]">
              <Upload className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{uploadingPhoto ? 'Mengunggah...' : 'Ganti / Upload Foto'}</span>
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className="hidden"
                onChange={(e) => void handleUploadPhoto(e)}
              />
            </label>
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 gap-10 lg:grid-cols-12">
        <ScrollReveal className="lg:col-span-7">
          <div className="space-y-10 rounded-3xl border border-[#B8E0FA]/90 bg-white/90 p-6 shadow-[0_14px_34px_rgba(36,99,166,0.09)] backdrop-blur-sm dark:border-[#E9DED5]/[0.09] dark:bg-[#191316]/90 dark:shadow-[0_14px_34px_rgba(0,0,0,0.42)] sm:p-8">
            <section aria-labelledby="heading-place-about" className="space-y-3">
              <h2
                id="heading-place-about"
                className="font-serif text-2xl font-semibold text-[#17324D] dark:text-[#E9DED5]"
              >
                About this place
              </h2>
              {place.description ? (
                <p className="text-sm leading-relaxed text-[#355370] dark:text-[#B4A49B] sm:text-[15px]">
                  {place.description}
                </p>
              ) : (
                <div className="rounded-2xl border border-[#B8E0FA] bg-[#F1F8FF] p-5 dark:border-[#E9DED5]/[0.08] dark:bg-[#140F13]">
                  <p className="text-sm font-medium text-[#17324D] dark:text-[#E9DED5]">
                    Description unavailable
                  </p>
                  <p className="mt-1 text-xs leading-relaxed text-[#4B6B8A] dark:text-[#A6978E]">
                    Belum ada catatan tersimpan untuk {place.name}. TRAVEL AI tidak mengarang fakta yang tidak ada di sumber.
                  </p>
                </div>
              )}
            </section>

            <section
              aria-labelledby="heading-place-details"
              className="border-t border-[#B8E0FA]/85 pt-8 dark:border-[#E9DED5]/[0.08]"
            >
              <h2
                id="heading-place-details"
                className="font-serif text-2xl font-semibold text-[#17324D] dark:text-[#E9DED5]"
              >
                Essential details
              </h2>

              <div className="mt-3 divide-y divide-[#D4ECFC] dark:divide-[#E9DED5]/[0.08]">
                <MetadataRow
                  icon={<Utensils className="h-4 w-4" aria-hidden="true" />}
                  label="Food type & reservation"
                  value={
                    [place.foodType, reservationLabel].filter(Boolean).join(' · ') || null
                  }
                  unavailableText="Jenis makanan dan status reservasi belum tercatat."
                />
                <MetadataRow
                  icon={<MapPin className="h-4 w-4" aria-hidden="true" />}
                  label="Address"
                  value={place.address}
                  unavailableText="Alamat belum tercatat."
                />
                <MetadataRow
                  icon={<Clock className="h-4 w-4" aria-hidden="true" />}
                  label="Opening hours"
                  value={place.openingHours}
                  unavailableText="Jam buka belum terverifikasi."
                />
                <MetadataRow
                  icon={<Receipt className="h-4 w-4" aria-hidden="true" />}
                  label="Menu & price information"
                  value={place.priceRange ?? place.menuPriceInfo}
                  unavailableText="Kisaran harga belum tercatat."
                />
              </div>
            </section>

            <section
              aria-labelledby="heading-place-sources"
              className="space-y-4 border-t border-[#B8E0FA]/85 pt-8 dark:border-[#E9DED5]/[0.08]"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2
                    id="heading-place-sources"
                    className="font-serif text-2xl font-semibold text-[#17324D] dark:text-[#E9DED5]"
                  >
                    Source references ({place.sources.length})
                  </h2>
                  <p className="mt-1 text-xs text-[#58738D] dark:text-[#A6978E]">
                    Semua tautan sumber yang merujuk ke tempat ini disimpan bersama provenance.
                  </p>
                </div>
                {place.inCollection && (
                  <button
                    type="button"
                    onClick={() => setAddingSource((p) => !p)}
                    className="inline-flex items-center gap-1 rounded-full border border-[#9FD0F6] px-3 py-1.5 text-xs font-semibold text-[#2463A6] dark:border-[#E9DED5]/[0.12] dark:text-[#C48650]"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>Tambah Sumber</span>
                  </button>
                )}
              </div>

              {addingSource && (
                <form
                  onSubmit={handleAddSource}
                  className="grid grid-cols-1 gap-2 rounded-2xl border border-[#B8E0FA] bg-[#F1F8FF] p-3.5 dark:border-[#E9DED5]/[0.08] dark:bg-[#140F13] sm:grid-cols-3"
                >
                  <input
                    required
                    value={sourceLabel}
                    onChange={(e) => setSourceLabel(e.target.value)}
                    placeholder="Label (cth. Video TikTok)"
                    className="rounded-xl border border-[#B8E0FA] bg-white px-3 py-1.5 text-xs dark:border-[#E9DED5]/[0.12] dark:bg-[#120E12]"
                  />
                  <input
                    value={sourceUrl}
                    onChange={(e) => setSourceUrl(e.target.value)}
                    placeholder="https://..."
                    className="rounded-xl border border-[#B8E0FA] bg-white px-3 py-1.5 text-xs dark:border-[#E9DED5]/[0.12] dark:bg-[#120E12]"
                  />
                  <button
                    type="submit"
                    className="rounded-full bg-[#2463A6] px-3 py-1.5 text-xs font-semibold text-white dark:bg-[#682A30]"
                  >
                    Simpan Sumber
                  </button>
                </form>
              )}

              {place.sources.length > 0 ? (
                <div className="space-y-3">
                  {place.sources.map((source) => (
                    <div
                      key={source.id}
                      className="flex flex-col gap-3 rounded-2xl border border-[#B8E0FA] bg-[#F1F8FF]/90 p-4 dark:border-[#E9DED5]/[0.09] dark:bg-[#140F13] sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-medium text-[#2463A6] dark:text-[#C48650]">
                          {source.platform} {source.strength ? `· ${source.strength}` : ''}
                        </p>
                        <p className="mt-0.5 text-sm font-semibold text-[#17324D] dark:text-[#E9DED5]">
                          {source.label}
                        </p>
                        {source.note && (
                          <p className="mt-0.5 text-xs text-[#58738D] dark:text-[#A6978E]">
                            {source.note}
                          </p>
                        )}
                      </div>

                      {source.url ? (
                        <a
                          href={source.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex min-h-[36px] shrink-0 items-center gap-1.5 self-start rounded-full border border-[#9FD0F6] bg-white px-3.5 py-1.5 text-xs font-medium text-[#17324D] transition-colors hover:border-[#3987D8] hover:text-[#2463A6] dark:border-[#E9DED5]/[0.12] dark:bg-[#261419]/80 dark:text-[#E9DED5] sm:self-auto whitespace-nowrap"
                        >
                          <span>Buka Sumber</span>
                          <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                        </a>
                      ) : (
                        <span className="text-xs italic text-[#58738D] dark:text-[#8A7B73]">
                          Tanpa tautan eksternal
                        </span>
                      )}
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-sm italic text-[#58738D] dark:text-[#8A7B73]">
                  Belum ada referensi sumber.
                </p>
              )}
            </section>
          </div>
        </ScrollReveal>

        <ScrollReveal staggerIndex={1} staggerStepMs={90} className="lg:col-span-5">
          <aside className="space-y-6">
            <div className="rounded-3xl border border-[#B8E0FA]/95 bg-white/92 p-6 shadow-[0_14px_34px_rgba(36,99,166,0.09)] backdrop-blur-sm dark:border-[#E9DED5]/[0.09] dark:bg-[#191316]/90 dark:shadow-[0_14px_34px_rgba(0,0,0,0.42)]">
              <h2 className="font-serif text-xl font-semibold text-[#17324D] dark:text-[#E9DED5]">
                Location &amp; map
              </h2>
              <p className="mt-1 text-xs text-[#58738D] dark:text-[#A6978E]">
                {place.district ? `${place.district}, ` : ''}
                {place.cityName}, {place.countryName}
              </p>

              {place.coordinates || place.mapsUrl || place.address ? (
                <div className="mt-4 space-y-3">
                  <div className="relative flex aspect-[16/10] flex-col items-center justify-center overflow-hidden rounded-2xl border border-[#B8E0FA] bg-[#F1F8FF] p-4 text-center dark:border-[#E9DED5]/[0.08] dark:bg-[#120E12]">
                    <MapPin className="h-6 w-6 text-[#2463A6] dark:text-[#C48650]" aria-hidden="true" />
                    <p className="mt-2 text-xs font-medium text-[#17324D] dark:text-[#E9DED5]">
                      {place.address ?? `${place.cityName}, ${place.countryName}`}
                    </p>
                    {place.coordinates && (
                      <p className="mt-1 font-mono text-[11px] text-[#58738D] tabular-nums dark:text-[#A6978E]">
                        {place.coordinates.lat.toFixed(5)}, {place.coordinates.lng.toFixed(5)}
                      </p>
                    )}
                  </div>
                  <a
                    href={
                      place.mapsUrl ||
                      `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
                        `${place.name}, ${place.cityName}, ${place.countryName}`,
                      )}`
                    }
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-[38px] w-full items-center justify-center gap-1.5 rounded-full border border-[#9FD0F6] bg-[#F1F8FF] px-4 py-2 text-xs font-semibold text-[#17324D] hover:bg-white dark:border-[#E9DED5]/[0.12] dark:bg-[#261419] dark:text-[#E9DED5]"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    <span>Buka di Google Maps</span>
                  </a>
                </div>
              ) : (
                <div className="mt-4 rounded-2xl border border-dashed border-[#9FD0F6] bg-[#F1F8FF]/85 px-5 py-7 text-center dark:border-[#E9DED5]/[0.12] dark:bg-[#120E12]">
                  <MapPin
                    className="mx-auto h-6 w-6 text-[#3987D8] dark:text-[#C48650]/80"
                    aria-hidden="true"
                  />
                  <p className="mt-3 text-sm font-medium text-[#17324D] dark:text-[#E9DED5]">
                    Map coordinates unavailable
                  </p>
                  <p className="mt-1 text-xs leading-relaxed text-[#4B6B8A] dark:text-[#A6978E]">
                    Koordinat terverifikasi belum tersimpan (Travel AI tidak membuat koordinat palsu).
                  </p>
                  {place.inCollection && (
                    <button
                      type="button"
                      disabled={geocoding}
                      onClick={() => void handleGeocode()}
                      className="mt-4 inline-flex items-center gap-1.5 rounded-full border border-[#9FD0F6] bg-white px-4 py-1.5 text-xs font-semibold text-[#2463A6] hover:bg-[#E5F4FF] disabled:opacity-50 dark:border-[#E9DED5]/[0.12] dark:bg-[#261419] dark:text-[#C48650]"
                    >
                      <Compass className="h-3.5 w-3.5" />
                      <span>{geocoding ? 'Mencari di OSM...' : 'Cari Koordinat (OpenStreetMap)'}</span>
                    </button>
                  )}
                </div>
              )}
            </div>

            <div className="rounded-3xl border border-[#B8E0FA]/95 bg-gradient-to-b from-white/95 to-[#F1F8FF]/95 p-6 shadow-[0_14px_34px_rgba(36,99,166,0.09)] backdrop-blur-sm dark:border-[#E9DED5]/[0.09] dark:from-[#1E1418] dark:to-[#191316] dark:shadow-[0_14px_34px_rgba(0,0,0,0.42)]">
              <div className="flex items-center gap-2 text-xs font-medium text-[#2463A6] dark:text-[#C48650]">
                <Sparkles className="h-4 w-4" aria-hidden="true" />
                <span>TRAVEL AI Discovery</span>
              </div>
              <h3 className="mt-2 font-serif text-xl font-semibold text-[#17324D] dark:text-[#E9DED5]">
                Explore more around {place.cityName}
              </h3>
              <p className="mt-1.5 text-xs leading-relaxed text-[#4B6B8A] dark:text-[#B4A49B]">
                Ask local TRAVEL AI to search for similar dining spots, cafes, or neighborhood walks near{' '}
                {place.district ?? place.cityName}.
              </p>
              <button
                type="button"
                onClick={() => onAskNicoSimilar(place)}
                className="mt-5 inline-flex min-h-[40px] w-full items-center justify-center gap-2 rounded-full bg-[#2463A6] px-4 py-2 text-xs font-semibold text-white shadow-[0_8px_20px_rgba(36,99,166,0.22)] transition-all duration-200 hover:bg-[#1D538E] active:scale-[0.98] dark:border dark:border-[#C48650]/30 dark:bg-[#682A30] dark:text-[#E9DED5] dark:shadow-none dark:hover:bg-[#7D343A]"
              >
                <span>Discover similar in {place.cityName}</span>
              </button>
            </div>
          </aside>
        </ScrollReveal>
      </div>
    </div>
  );
}
