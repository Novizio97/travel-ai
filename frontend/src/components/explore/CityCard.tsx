import { useState } from 'react';
import type { CityItem } from '../../types/explore';

interface CityCardProps {
  city: CityItem;
  collectedCount: number;
  onSelect: (city: CityItem) => void;
}

export function CityCard({ city, collectedCount, onSelect }: CityCardProps) {
  const [imgError, setImgError] = useState(false);

  return (
    <button
      type="button"
      onClick={() => onSelect(city)}
      className="group flex h-full w-full flex-col rounded-2xl border border-[#B8E0FA]/90 bg-white/92 p-2.5 text-left shadow-[0_10px_26px_rgba(36,99,166,0.10)] transition-all duration-300 ease-out hover:-translate-y-1.5 hover:border-[#3987D8] hover:bg-white hover:shadow-[0_20px_40px_rgba(36,99,166,0.20)] active:translate-y-0 active:scale-[0.99] focus-visible:outline-offset-4 dark:rounded-2xl dark:border-[#E9DED5]/[0.09] dark:bg-[#191316]/90 dark:p-2.5 dark:shadow-[0_12px_30px_rgba(0,0,0,0.45)] dark:hover:-translate-y-1 dark:hover:border-[#C48650]/40 dark:hover:bg-[#221519] dark:hover:shadow-[0_18px_42px_rgba(0,0,0,0.60)]"
    >
      <div className="relative aspect-[4/3] w-full overflow-hidden rounded-xl bg-[#102942] transition-all duration-300 dark:rounded-xl dark:border-0 dark:bg-[#140F13]">
        {!imgError ? (
          <img
            src={city.coverImage}
            alt={`${city.name}, ${city.countryName}`}
            referrerPolicy="no-referrer"
            loading="lazy"
            decoding="async"
            onError={() => setImgError(true)}
            className="h-full w-full object-cover transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:scale-[1.06]"
          />
        ) : (
          <div
            aria-hidden="true"
            className="h-full w-full bg-gradient-to-br from-[#2463A6] to-[#132F4D] dark:from-[#261419] dark:to-[#100D10]"
          />
        )}
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-t from-[#0D233B]/45 via-transparent to-transparent opacity-75 transition-opacity group-hover:opacity-55 dark:from-[#100D10]/65 dark:opacity-80 dark:group-hover:opacity-65"
        />
      </div>

      <div className="mt-3 flex items-baseline justify-between gap-2 px-1 dark:px-1">
        <h3 className="text-base font-semibold tracking-tight text-[#17324D] transition-colors group-hover:text-[#2463A6] dark:text-[#E9DED5] dark:group-hover:text-[#C48650]">
          {city.name}
        </h3>
        <span className="font-mono text-xs font-medium text-[#3987D8] tabular-nums dark:font-normal dark:text-[#C48650]/85">
          {collectedCount > 0 ? `${collectedCount} saved` : 'Example'}
        </span>
      </div>

      <div className="mt-0.5 flex items-center gap-1.5 px-1 text-xs text-[#58738D] dark:px-1 dark:text-[#A6978E]">
        <span>{city.countryName}</span>
        {city.isPopularExample && collectedCount === 0 && (
          <>
            <span aria-hidden="true">·</span>
            <span>Design preview</span>
          </>
        )}
      </div>

      {city.shortIntro && (
        <p className="mt-1.5 line-clamp-2 px-1 pb-1 text-xs leading-relaxed text-[#4B6B8A] dark:text-[#B4A49B]">
          {city.shortIntro}
        </p>
      )}
    </button>
  );
}
