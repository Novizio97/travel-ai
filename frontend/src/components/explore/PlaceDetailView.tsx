import { useState, type ChangeEvent, type FormEvent } from 'react';
import {
  ArrowLeft,
  Bookmark,
  Building2,
  Clock,
  Compass,
  ExternalLink,
  Image as ImageIcon,
  MapPin,
  Pencil,
  Plus,
  Receipt,
  ShoppingBag,
  Sparkles,
  Tag,
  Ticket,
  Trash2,
  Upload,
  Utensils,
  Wand2,
} from 'lucide-react';
import { travelApi } from '../../services/travelApi';
import type { ExplorePlace } from '../../types/explore';
import { ScrollReveal } from './ScrollReveal';
import { AddPlaceToTrip } from './AddPlaceToTrip';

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
  evidence,
  evidenceValue = value,
}: {
  icon: React.ReactNode;
  label: string;
  value: string | null | undefined;
  unavailableText: string;
  evidence?: NonNullable<ExplorePlace['provenance']>;
  evidenceValue?: string | null;
}) {
  const source = evidence?.find((entry) =>
    entry.valueSnapshot?.trim() === evidenceValue?.trim().slice(0, 500),
  );
  const latestBySource = new Map<string, NonNullable<ExplorePlace['provenance']>[number]>();
  for (const entry of evidence ?? []) {
    if (entry.sourceUrl && !latestBySource.has(entry.sourceUrl)) latestBySource.set(entry.sourceUrl, entry);
  }
  const conflicting = source?.sourceUrl && [...latestBySource.values()].some((entry) =>
    entry.sourceUrl !== source.sourceUrl && entry.valueSnapshot && entry.valueSnapshot.trim() !== source.valueSnapshot?.trim(),
  );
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
        {value && evidence && (
          <p className="mt-1 text-xs text-[#58738D] dark:text-[#A6978E]">
            {source ? <>
              {source.sourceUrl && /^https?:\/\//i.test(source.sourceUrl)
                ? <a className="underline" href={source.sourceUrl} target="_blank" rel="noreferrer">Sumber</a>
                : <span>{source.sourceType === 'manual' ? 'Input manual' : 'Tautan sumber tidak tercatat'}</span>}
              {' · '}{source.checkedAt.slice(0, 10)}{!source.verified && ' · Belum terverifikasi'}
            </> : 'Sumber nilai ini belum tercatat.'}
            {conflicting && <span className="block font-semibold text-amber-700 dark:text-amber-300">Sumber lain mencatat nilai berbeda.</span>}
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
  const [enriching, setEnriching] = useState(false);
  const [activePhotoIndex, setActivePhotoIndex] = useState(0);

  const uniqueGallery = Array.from(
    new Set([place.coverImage, ...(place.galleryImages || [])].filter(Boolean)),
  );
  const activePhoto = uniqueGallery[activePhotoIndex] ?? place.coverImage;

  const mapQuery = place.coordinates
    ? `${place.coordinates.lat},${place.coordinates.lng}`
    : [place.name, place.address, place.district, place.cityName, place.countryName]
        .filter(Boolean)
        .join(', ');
  const embeddedMapUrl = `https://maps.google.com/maps?q=${encodeURIComponent(mapQuery)}&z=${
    place.coordinates ? 16 : 15
  }&output=embed`;
  const externalMapsUrl =
    place.mapsUrl ||
    `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(mapQuery)}`;

  const handleFetchPhoto = async () => {
    setFetchingPhoto(true);
    try {
      const res = await travelApi.fetchPlaceImage(place.id);
      if (res.found) {
        onPlaceUpdated(res.place);
        setActivePhotoIndex(0);
        onToast(`Foto toko/hotel diperbarui (${res.sourceNote}).`);
      } else {
        onToast(res.message || 'Foto publik bersih belum ditemukan.');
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
      setActivePhotoIndex(0);
      onToast('Foto tempat berhasil diunggah.');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Gagal mengunggah foto.');
    } finally {
      setUploadingPhoto(false);
      e.target.value = '';
    }
  };

  const handleEnrichDetails = async () => {
    setEnriching(true);
    try {
      const res = await travelApi.enrichPlace(place.id);
      onPlaceUpdated(res.place);
      if (res.updatedFields.length > 0) {
        onToast(
          `Detail dilengkapi oleh AI lokal & peta: ${res.updatedFields.join(', ')}.`,
        );
      } else {
        onToast('Tidak ada informasi terverifikasi tambahan yang ditemukan dari sumber publik.');
      }
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Gagal melengkapi detail.');
    } finally {
      setEnriching(false);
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
      ? place.category === 'Hotel'
        ? 'Perlu booking / reservasi'
        : 'Perlu reservasi'
      : place.reservationRequired === 'no'
        ? 'Tidak perlu reservasi'
        : null;

  const detailMeta = (() => {
    switch (place.category) {
      case 'Hotel':
        return {
          typeIcon: <Building2 className="h-4 w-4" aria-hidden="true" />,
          typeLabel: 'Tipe properti & reservasi',
          typeUnavailable: 'Tipe properti/kamar dan status booking belum tercatat.',
          hoursLabel: 'Jam operasional / Check-in',
          hoursUnavailable: 'Jam check-in atau operasional belum terverifikasi.',
          priceLabel: 'Kisaran tarif / malam',
          priceUnavailable: 'Kisaran tarif penginapan belum tercatat.',
        };
      case 'Shopping':
        return {
          typeIcon: <ShoppingBag className="h-4 w-4" aria-hidden="true" />,
          typeLabel: 'Jenis toko & kunjungan',
          typeUnavailable: 'Jenis produk atau catatan kunjungan belum tercatat.',
          hoursLabel: 'Jam buka',
          hoursUnavailable: 'Jam buka toko belum terverifikasi.',
          priceLabel: 'Kisaran harga',
          priceUnavailable: 'Kisaran harga belum tercatat.',
        };
      case 'Attractions':
      case 'Local Experiences':
        return {
          typeIcon: <Ticket className="h-4 w-4" aria-hidden="true" />,
          typeLabel: 'Tipe destinasi & tiket / reservasi',
          typeUnavailable: 'Tipe destinasi dan kebutuhan tiket/reservasi belum tercatat.',
          hoursLabel: 'Jam operasional',
          hoursUnavailable: 'Jam operasional belum terverifikasi.',
          priceLabel: 'Tiket & kisaran biaya',
          priceUnavailable: 'Informasi harga tiket/biaya belum tercatat.',
        };
      case 'Restaurants':
      case 'Cafes':
        return {
          typeIcon: <Utensils className="h-4 w-4" aria-hidden="true" />,
          typeLabel: 'Jenis sajian & reservasi',
          typeUnavailable: 'Jenis sajian dan status reservasi belum tercatat.',
          hoursLabel: 'Jam buka',
          hoursUnavailable: 'Jam buka belum terverifikasi.',
          priceLabel: 'Kisaran harga & menu',
          priceUnavailable: 'Kisaran harga belum tercatat.',
        };
      default:
        return {
          typeIcon: <Tag className="h-4 w-4" aria-hidden="true" />,
          typeLabel: 'Tipe tempat & reservasi',
          typeUnavailable: 'Tipe tempat dan status reservasi belum tercatat.',
          hoursLabel: 'Jam operasional',
          hoursUnavailable: 'Jam operasional belum terverifikasi.',
          priceLabel: 'Kisaran harga / biaya',
          priceUnavailable: 'Kisaran harga belum tercatat.',
        };
    }
  })();

  return (
    <div className="space-y-8 pb-16">
      {/* Top Bar Breadcrumb & Actions */}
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
                className="inline-flex min-h-[38px] items-center gap-2 rounded-full border border-[#9FD0F6] bg-white/92 px-4 py-1.5 text-xs font-semibold text-[#17324D] hover:border-[#3987D8] dark:border-[#E9DED5]/[0.13] dark:bg-[#191316] dark:text-[#E9DED5]"
              >
                <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Edit</span>
              </button>
              <button
                type="button"
                onClick={() => onRequestDeletePlace(place)}
                className="inline-flex min-h-[38px] items-center gap-2 rounded-full border border-rose-300 bg-white/92 px-4 py-1.5 text-xs font-semibold text-rose-600 hover:bg-rose-50 dark:border-rose-500/30 dark:bg-[#191316] dark:text-rose-300"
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
            className={`inline-flex min-h-[38px] items-center gap-2 rounded-full border px-4 py-1.5 text-xs font-semibold transition-all duration-200 active:scale-[0.96] whitespace-nowrap ${
              place.isSaved
                ? 'border-[#3987D8] bg-[#E5F4FF] text-[#2463A6] dark:border-[#A95635]/60 dark:bg-[#261419] dark:text-[#C48650]'
                : 'border-[#9FD0F6] bg-white/92 text-[#17324D] hover:border-[#3987D8] dark:border-[#E9DED5]/[0.13] dark:bg-[#191316] dark:text-[#E9DED5]'
            }`}
          >
            <Bookmark
              key={place.isSaved ? 'saved' : 'unsaved'}
              className={`h-3.5 w-3.5 ${place.isSaved ? 'animate-bookmark-pop fill-current' : ''}`}
              aria-hidden="true"
            />
            <span>{place.isSaved ? 'Favorit' : 'Tandai Favorit'}</span>
          </button>

          {!place.inCollection && (
            <button
              type="button"
              onClick={() => onSaveToCollection(place)}
              className="inline-flex min-h-[38px] items-center gap-2 rounded-full bg-[#2463A6] px-5 py-1.5 text-xs font-semibold text-white hover:bg-[#1D538E] dark:border dark:border-[#C48650]/30 dark:bg-[#682A30] dark:text-[#E9DED5]"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Simpan ke Recommendation Place</span>
            </button>
          )}
        </div>
      </div>

      {/* Editorial Header */}
      <header className="space-y-1.5">
        <div className="flex flex-wrap items-center gap-2 text-xs text-[#24476B] dark:text-[#A6978E]">
          <span className="font-semibold text-[#2463A6] dark:text-[#C48650]">
            {place.category ?? 'Uncategorized'}
          </span>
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

        <h1 className="font-serif text-3xl font-semibold tracking-tight text-[#17324D] dark:text-[#E9DED5] sm:text-4xl">
          {place.name}
        </h1>
      </header>

      {/* Hero Split: Compact Store/Hotel Photo on LEFT + Interactive Map & Location on RIGHT */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left: Appropriately Sized Photo Card (never oversized on 4K TVs) */}
        <div className="space-y-3 lg:col-span-7">
          <div className="relative aspect-[16/10] max-h-[430px] w-full overflow-hidden rounded-3xl border border-[#B8E0FA] bg-[#102942] shadow-[0_14px_34px_rgba(36,99,166,0.12)] dark:border-[#E9DED5]/[0.10] dark:bg-[#140F13] dark:shadow-[0_16px_38px_rgba(0,0,0,0.48)]">
            <img
              src={activePhoto}
              alt={`${place.name} di ${place.cityName}`}
              referrerPolicy="no-referrer"
              className="h-full w-full object-cover object-center"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2.5">
            {uniqueGallery.length > 1 ? (
              <div className="flex items-center gap-2 overflow-x-auto">
                {uniqueGallery.map((imgUrl, idx) => (
                  <button
                    key={imgUrl}
                    type="button"
                    onClick={() => setActivePhotoIndex(idx)}
                    className={`h-12 w-16 shrink-0 overflow-hidden rounded-xl border-2 transition-all ${
                      idx === activePhotoIndex
                        ? 'border-[#2463A6] dark:border-[#C48650]'
                        : 'border-transparent opacity-65 hover:opacity-100'
                    }`}
                  >
                    <img
                      src={imgUrl}
                      alt=""
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-cover"
                    />
                  </button>
                ))}
              </div>
            ) : (
              <span />
            )}

            {place.inCollection && (
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <button
                  type="button"
                  disabled={fetchingPhoto}
                  onClick={() => void handleFetchPhoto()}
                  className="inline-flex items-center gap-1.5 rounded-full border border-[#9FD0F6] bg-white/92 px-3.5 py-1.5 font-semibold text-[#2463A6] hover:border-[#3987D8] disabled:opacity-50 dark:border-[#C48650]/35 dark:bg-[#261419] dark:text-[#C48650]"
                >
                  <ImageIcon className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{fetchingPhoto ? 'Mencari foto...' : 'Cari Foto Toko/Hotel'}</span>
                </button>
                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-[#9FD0F6] bg-white/92 px-3.5 py-1.5 font-semibold text-[#17324D] hover:border-[#3987D8] dark:border-[#E9DED5]/[0.13] dark:bg-[#191316] dark:text-[#E9DED5]">
                  <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{uploadingPhoto ? 'Mengunggah...' : 'Upload Foto'}</span>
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
        </div>

        {/* Right: Interactive Location & Embedded Map Panel */}
        <aside className="flex flex-col justify-between rounded-3xl border border-[#B8E0FA]/95 bg-white/92 p-5 shadow-[0_14px_34px_rgba(36,99,166,0.09)] backdrop-blur-sm dark:border-[#E9DED5]/[0.09] dark:bg-[#191316]/90 dark:shadow-[0_14px_34px_rgba(0,0,0,0.42)] lg:col-span-5">
          <div>
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 className="font-serif text-xl font-semibold text-[#17324D] dark:text-[#E9DED5]">
                  Lokasi &amp; Peta
                </h2>
                <p className="mt-0.5 text-xs text-[#58738D] dark:text-[#A6978E]">
                  {place.district ? `${place.district}, ` : ''}
                  {place.cityName}, {place.countryName}
                </p>
              </div>
              {place.coordinates && (
                <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 font-mono text-[10px] font-semibold text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
                  Pin Terverifikasi
                </span>
              )}
            </div>

            {/* Interactive Embedded Map */}
            <div className="mt-3 overflow-hidden rounded-2xl border border-[#B8E0FA] bg-[#F1F8FF] dark:border-[#E9DED5]/[0.10] dark:bg-[#120E12]">
              <iframe
                title={`Peta lokasi ${place.name}`}
                src={embeddedMapUrl}
                loading="lazy"
                referrerPolicy="no-referrer-when-downgrade"
                className="h-[250px] w-full border-0 sm:h-[275px]"
              />
            </div>

            <div className="mt-3 space-y-1 text-xs">
              <p className="line-clamp-2 text-[#17324D] dark:text-[#E9DED5]">
                <MapPin className="mr-1 inline h-3.5 w-3.5 text-[#2463A6] dark:text-[#C48650]" />
                {place.address || `${place.name}, ${place.cityName}, ${place.countryName}`}
              </p>
              {place.coordinates ? (
                <p className="font-mono text-[11px] text-[#58738D] tabular-nums dark:text-[#A6978E]">
                  Koordinat: {place.coordinates.lat.toFixed(5)}, {place.coordinates.lng.toFixed(5)}
                </p>
              ) : (
                <p className="text-[11px] italic text-[#58738D] dark:text-[#8A7B73]">
                  Pratinjau peta berdasarkan nama &amp; kota — klik tombol di bawah untuk memverifikasi koordinat.
                </p>
              )}
            </div>
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-2 pt-2">
            <a
              href={externalMapsUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-[38px] flex-1 items-center justify-center gap-1.5 rounded-full bg-[#2463A6] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1D538E] dark:border dark:border-[#C48650]/30 dark:bg-[#682A30] dark:text-[#E9DED5] dark:hover:bg-[#7D343A]"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              <span>Buka di Google Maps</span>
            </a>

            {place.inCollection && !place.coordinates && (
              <button
                type="button"
                disabled={geocoding}
                onClick={() => void handleGeocode()}
                className="inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-full border border-[#9FD0F6] bg-white px-3.5 py-2 text-xs font-semibold text-[#2463A6] hover:bg-[#E5F4FF] disabled:opacity-50 dark:border-[#E9DED5]/[0.12] dark:bg-[#261419] dark:text-[#C48650]"
              >
                <Compass className="h-3.5 w-3.5" />
                <span>{geocoding ? 'Mencari...' : 'Verifikasi Pin'}</span>
              </button>
            )}
          </div>
          {place.inCollection && <AddPlaceToTrip key={place.id} placeId={place.id} onToast={onToast} />}
        </aside>
      </div>

      {/* Bottom Split: About + Essential Details + Sources (Left) & Explore Similar (Right) */}
      <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
        <ScrollReveal className="lg:col-span-8">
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
                    Catatan belum tersedia
                  </p>
                  <p className="mt-1 text-xs leading-relaxed text-[#4B6B8A] dark:text-[#A6978E]">
                    Klik &ldquo;Lengkapi Detail (AI Lokal)&rdquo; di bawah untuk mencari ringkasan, alamat, jam buka, dan kisaran harga dari sumber publik.
                  </p>
                </div>
              )}
            </section>

            {/* Essential Details with Local AI Enrich Button */}
            <section
              aria-labelledby="heading-place-details"
              className="border-t border-[#B8E0FA]/85 pt-8 dark:border-[#E9DED5]/[0.08]"
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2
                  id="heading-place-details"
                  className="font-serif text-2xl font-semibold text-[#17324D] dark:text-[#E9DED5]"
                >
                  Essential details
                </h2>

                {place.inCollection && (
                  <button
                    type="button"
                    disabled={enriching}
                    onClick={() => void handleEnrichDetails()}
                    className="inline-flex min-h-[36px] items-center gap-1.5 rounded-full bg-[#2463A6] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#1D538E] disabled:opacity-50 dark:border dark:border-[#C48650]/35 dark:bg-[#682A30] dark:text-[#E9DED5] dark:hover:bg-[#7D343A]"
                  >
                    <Wand2 className={`h-3.5 w-3.5 ${enriching ? 'animate-spin' : ''}`} />
                    <span>{enriching ? 'AI Lokal mencari info...' : 'Lengkapi Detail (AI Lokal)'}</span>
                  </button>
                )}
              </div>

              <div className="mt-3 divide-y divide-[#D4ECFC] dark:divide-[#E9DED5]/[0.08]">
                <MetadataRow
                  icon={detailMeta.typeIcon}
                  label={detailMeta.typeLabel}
                  value={
                    [place.category, place.foodType]
                      .filter(Boolean)
                      .join(' · ') || null
                  }
                  unavailableText={detailMeta.typeUnavailable}
                />
                <MetadataRow
                  icon={<Ticket className="h-4 w-4" aria-hidden="true" />}
                  label="Reservasi"
                  value={reservationLabel}
                  evidenceValue={place.reservationRequired}
                  evidence={(place.provenance ?? []).filter((entry) => entry.fieldName === 'reservation_required')}
                  unavailableText="Persyaratan reservasi belum tercatat."
                />
                <MetadataRow
                  icon={<MapPin className="h-4 w-4" aria-hidden="true" />}
                  label="Alamat & lokasi"
                  value={place.address}
                  evidence={(place.provenance ?? []).filter((entry) => entry.fieldName === 'address')}
                  unavailableText="Alamat lengkap belum tercatat."
                />
                <MetadataRow
                  icon={<Clock className="h-4 w-4" aria-hidden="true" />}
                  label={detailMeta.hoursLabel}
                  value={place.openingHours}
                  evidence={(place.provenance ?? []).filter((entry) => entry.fieldName === 'opening_hours')}
                  unavailableText={detailMeta.hoursUnavailable}
                />
                <MetadataRow
                  icon={<Receipt className="h-4 w-4" aria-hidden="true" />}
                  label={detailMeta.priceLabel}
                  value={place.priceRange ?? place.menuPriceInfo}
                  evidence={(place.provenance ?? []).filter((entry) => entry.fieldName === 'price_range')}
                  unavailableText={detailMeta.priceUnavailable}
                />
              </div>
            </section>

            {/* Source References */}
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
                    Semua tautan video/web yang merujuk ke tempat ini disimpan bersama provenance.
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

        <ScrollReveal staggerIndex={1} staggerStepMs={90} className="lg:col-span-4">
          <div className="rounded-3xl border border-[#B8E0FA]/95 bg-gradient-to-b from-white/95 to-[#F1F8FF]/95 p-6 shadow-[0_14px_34px_rgba(36,99,166,0.09)] backdrop-blur-sm dark:border-[#E9DED5]/[0.09] dark:from-[#1E1418] dark:to-[#191316] dark:shadow-[0_14px_34px_rgba(0,0,0,0.42)]">
            <div className="flex items-center gap-2 text-xs font-medium text-[#2463A6] dark:text-[#C48650]">
              <Sparkles className="h-4 w-4" aria-hidden="true" />
              <span>TRAVEL AI Discovery</span>
            </div>
            <h3 className="mt-2 font-serif text-xl font-semibold text-[#17324D] dark:text-[#E9DED5]">
              Explore more around {place.cityName}
            </h3>
            <p className="mt-1.5 text-xs leading-relaxed text-[#4B6B8A] dark:text-[#B4A49B]">
              Ask local TRAVEL AI to search for similar spots near{' '}
              {place.district ?? place.cityName}.
            </p>
            <button
              type="button"
              onClick={() => onAskNicoSimilar(place)}
              className="mt-5 inline-flex min-h-[40px] w-full items-center justify-center gap-2 rounded-full bg-[#2463A6] px-4 py-2 text-xs font-semibold text-white shadow-[0_8px_20px_rgba(36,99,166,0.22)] transition-all duration-200 hover:bg-[#1D538E] dark:border dark:border-[#C48650]/30 dark:bg-[#682A30] dark:text-[#E9DED5] dark:hover:bg-[#7D343A]"
            >
              <span>Discover similar in {place.cityName}</span>
            </button>
          </div>
        </ScrollReveal>
      </div>
    </div>
  );
}
