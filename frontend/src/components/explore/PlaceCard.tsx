import { useState } from 'react';
import { Bookmark, Check, Plus } from 'lucide-react';
import type { ExplorePlace } from '../../types/explore';

interface PlaceCardProps {
  place: ExplorePlace;
  aspect?: 'portrait' | 'landscape' | 'square';
  showCollectButton?: boolean;
  onOpenPlace: (place: ExplorePlace) => void;
  onToggleSave: (place: ExplorePlace) => void;
  onSaveToCollection?: (place: ExplorePlace) => void;
}

export function PlaceCard({
  place,
  aspect = 'landscape',
  showCollectButton = false,
  onOpenPlace,
  onToggleSave,
  onSaveToCollection,
}: PlaceCardProps) {
  const [imgError, setImgError] = useState(false);
  const [bookmarkPopKey, setBookmarkPopKey] = useState(0);

  const aspectClass =
    aspect === 'portrait'
      ? 'aspect-[4/5]'
      : aspect === 'square'
        ? 'aspect-square'
        : 'aspect-[4/3]';

  const primarySource = place.sources[0]?.platform ?? null;
  const fallbackContext = [
    place.category ?? 'Tempat',
    place.district ? `di ${place.district}, ${place.cityName}` : `di ${place.cityName}`,
    place.foodType ? `· ${place.foodType}` : '',
  ]
    .filter(Boolean)
    .join(' ');
  const displaySubtitle =
    place.shortDescription || place.description || place.foodType || place.address || fallbackContext;

  return (
    <article className="group flex h-full flex-col rounded-2xl border border-[#B8E0FA]/95 bg-[#F1F8FF]/94 p-2.5 shadow-[0_10px_26px_rgba(36,99,166,0.10)] transition-all duration-300 ease-out hover:-translate-y-1.5 hover:border-[#3987D8] hover:bg-white hover:shadow-[0_20px_40px_rgba(36,99,166,0.19)] dark:rounded-2xl dark:border-[#E9DED5]/[0.09] dark:bg-[#191316]/90 dark:p-2.5 dark:shadow-[0_12px_30px_rgba(0,0,0,0.45)] dark:hover:-translate-y-1 dark:hover:border-[#C48650]/40 dark:hover:bg-[#221519] dark:hover:shadow-[0_18px_42px_rgba(0,0,0,0.60)]">
      {/* Visual Media Container (Pinterest-inspired framing) */}
      <div
        onClick={() => onOpenPlace(place)}
        role="button"
        tabIndex={0}
        onKeyDown={(event) => {
          if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            onOpenPlace(place);
          }
        }}
        aria-label={`View details for ${place.name}`}
        className={`relative ${aspectClass} w-full cursor-pointer overflow-hidden rounded-xl bg-[#102942] transition-all duration-300 dark:rounded-xl dark:border-0 dark:bg-[#140F13]`}
      >
        {!imgError ? (
          <img
            src={place.coverImage}
            alt={`${place.name} in ${place.cityName}`}
            referrerPolicy="no-referrer"
            loading="lazy"
            decoding="async"
            onError={() => setImgError(true)}
            className="h-full w-full object-cover object-center transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:scale-[1.05]"
          />
        ) : (
          <div
            aria-hidden="true"
            className="flex h-full w-full items-center justify-center bg-gradient-to-br from-[#2463A6] to-[#132F4D] p-4 text-center text-xs text-[#D6ECFF] dark:from-[#261419] dark:to-[#100D10] dark:text-[#A6978E]"
          >
            {place.cityName}
          </div>
        )}

        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#0D233B]/50 via-transparent to-black/15 dark:from-[#100D10]/60 dark:to-[#100D10]/20"
        />

        {/* Save / Bookmark Action with gentle tactile scale feedback */}
        <button
          type="button"
          onClick={(event) => {
            event.stopPropagation();
            setBookmarkPopKey((k) => k + 1);
            onToggleSave(place);
          }}
          aria-pressed={place.isSaved}
          aria-label={
            place.isSaved
              ? `Remove ${place.name} from Saved Places`
              : `Save ${place.name} to Saved Places`
          }
          className={`absolute right-3 top-3 inline-flex h-9 w-9 items-center justify-center rounded-full transition-all duration-200 hover:scale-105 active:scale-90 ${
            place.isSaved
              ? 'bg-[#2463A6] text-white shadow-md dark:border dark:border-[#C48650]/45 dark:bg-[#682A30] dark:text-[#E9DED5]'
              : 'bg-white/92 text-[#17324D] hover:bg-white dark:border dark:border-[#E9DED5]/15 dark:bg-[#100D10]/80 dark:text-[#E9DED5] dark:hover:border-[#C48650]/40 dark:hover:bg-[#261419]'
          }`}
        >
          <Bookmark
            key={bookmarkPopKey}
            className={`h-4 w-4 ${bookmarkPopKey > 0 ? 'animate-bookmark-pop' : ''} ${
              place.isSaved ? 'fill-current' : ''
            }`}
            aria-hidden="true"
          />
        </button>

        {/* Quiet bottom-left source provenance text */}
        {primarySource && (
          <div className="pointer-events-none absolute bottom-3 left-3.5 text-[11px] font-medium text-white/90 dark:text-[#E9DED5]/85">
            via {primarySource}
          </div>
        )}
      </div>

      {/* Unboxed Editorial Card Metadata (Zero pill sandwiches) */}
      <div className="mt-3 flex flex-1 flex-col px-1 pb-1 dark:px-1 dark:pb-1">
        <div className="flex min-w-0 items-center gap-1.5 overflow-hidden text-xs text-[#58738D] dark:text-[#A6978E]">
          <span className="shrink-0 whitespace-nowrap font-medium text-[#2463A6] dark:font-medium dark:text-[#C48650]">
            {place.category ?? 'Uncategorized'}
          </span>
          <span className="shrink-0" aria-hidden="true">·</span>
          <span className="truncate">{place.cityName}</span>
          {place.district && (
            <>
              <span className="shrink-0" aria-hidden="true">·</span>
              <span className="truncate">{place.district}</span>
            </>
          )}
        </div>

        <button
          type="button"
          onClick={() => onOpenPlace(place)}
          className="mt-1 text-left text-[15px] font-semibold leading-snug tracking-tight text-[#17324D] transition-colors hover:text-[#2463A6] dark:text-[#E9DED5] dark:hover:text-[#C48650]"
        >
          {place.name}
        </button>

        {displaySubtitle ? (
          <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-[#4B6B8A] dark:text-[#B4A49B]">
            {displaySubtitle}
          </p>
        ) : (
          <p className="mt-1 text-xs italic text-[#5C7B99] dark:text-[#8A7B73]">
            Belum ada catatan tambahan
          </p>
        )}

        {showCollectButton && onSaveToCollection && (
          <div className="mt-3 pt-1">
            <button
              type="button"
              onClick={() => onSaveToCollection(place)}
              className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-all duration-200 active:scale-[0.96] whitespace-nowrap ${
                place.inCollection
                  ? 'border-[#3987D8]/40 bg-[#E5F4FF] text-[#2463A6] dark:border-[#C48650]/35 dark:bg-[#261419] dark:text-[#C48650]'
                  : 'border-[#9FD0F6] bg-white text-[#17324D] hover:border-[#2463A6] hover:bg-[#E5F4FF] hover:text-[#2463A6] dark:border-[#E9DED5]/[0.14] dark:bg-[#261419]/80 dark:text-[#E9DED5] dark:hover:border-[#A95635] dark:hover:bg-[#682A30] dark:hover:text-[#E9DED5]'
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
        )}
      </div>
    </article>
  );
}
