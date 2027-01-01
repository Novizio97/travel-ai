import { useState } from 'react';
import { ArrowUpRight } from 'lucide-react';
import type { CountryItem } from '../../types/explore';

interface CountryCardProps {
  country: CountryItem;
  collectedCount: number;
  isSelected?: boolean;
  onSelect: (country: CountryItem) => void;
}

export function CountryCard({
  country,
  collectedCount,
  isSelected = false,
  onSelect,
}: CountryCardProps) {
  const [imgError, setImgError] = useState(false);

  return (
    <button
      type="button"
      onClick={() => onSelect(country)}
      className={`group relative flex h-full w-full flex-col overflow-hidden rounded-2xl border bg-white/92 p-1.5 text-left shadow-[0_12px_28px_rgba(36,99,166,0.12)] transition-all duration-300 ease-out hover:-translate-y-1.5 hover:shadow-[0_20px_42px_rgba(36,99,166,0.22)] active:translate-y-0 active:scale-[0.99] dark:bg-[#191316]/90 dark:p-1.5 dark:shadow-[0_14px_34px_rgba(0,0,0,0.48)] dark:hover:-translate-y-1 dark:hover:bg-[#221519] dark:hover:shadow-[0_20px_44px_rgba(0,0,0,0.62)] ${
        isSelected
          ? 'border-[#2463A6] ring-2 ring-[#3987D8]/35 dark:border-[#A95635] dark:ring-[#A95635]/30'
          : 'border-[#B8E0FA] hover:border-[#3987D8] dark:border-[#E9DED5]/[0.09] dark:hover:border-[#C48650]/40'
      }`}
    >
      <div className="relative aspect-[4/3] w-full overflow-hidden rounded-xl bg-[#102942] dark:rounded-xl dark:bg-[#191316]">
        {!imgError ? (
          <img
            src={country.coverImage}
            alt={`${country.name} travel destination`}
            referrerPolicy="no-referrer"
            loading="lazy"
            decoding="async"
            onError={() => setImgError(true)}
            className="h-full w-full object-cover transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:scale-[1.06]"
          />
        ) : (
          <div
            aria-hidden="true"
            className="h-full w-full bg-gradient-to-br from-[#2463A6] via-[#1B497A] to-[#102942] dark:from-[#261419] dark:via-[#191316] dark:to-[#100D10]"
          />
        )}

        {/* Measured scrim for 4.5:1+ white text contrast */}
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-t from-[#0D233B]/90 via-[#102A46]/32 to-transparent dark:from-[#100D10]/94 dark:via-[#191316]/38"
        />

        <div className="absolute right-3.5 top-3.5 flex h-8 w-8 items-center justify-center rounded-full bg-white/92 text-[#2463A6] shadow-sm transition-all duration-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:bg-[#2463A6] group-hover:text-white dark:border dark:border-[#E9DED5]/15 dark:bg-[#100D10]/80 dark:text-[#E9DED5] dark:shadow-none dark:group-hover:border-[#C48650]/40 dark:group-hover:bg-[#682A30] dark:group-hover:text-[#E9DED5]">
          <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
        </div>

        <div className="absolute inset-x-4 bottom-4">
          <div className="flex items-center gap-2 text-[11px] font-medium text-[#D6ECFF] dark:text-[#D5C3B6]">
            <span>{country.regionLabel}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums text-white dark:text-[#E9DED5]">
              {collectedCount > 0 ? `${collectedCount} collected` : 'Preview'}
            </span>
          </div>
          <h3 className="mt-1 font-serif text-xl font-semibold tracking-tight text-white dark:text-[#E9DED5]">
            {country.name}
          </h3>
          <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-white/85 dark:text-[#E9DED5]/78">
            {country.shortDescription}
          </p>
        </div>
      </div>
    </button>
  );
}
