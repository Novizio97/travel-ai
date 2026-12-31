import type { FormEvent } from 'react';
import { ArrowRight, Search, Sparkles, X } from 'lucide-react';

interface SearchBarProps {
  id: string;
  value: string;
  placeholder: string;
  label: string;
  variant?: 'hero' | 'inline';
  submitLabel?: string;
  showAiIcon?: boolean;
  onChange: (value: string) => void;
  onSubmit?: (value: string) => void;
}

export function SearchBar({
  id,
  value,
  placeholder,
  label,
  variant = 'inline',
  submitLabel,
  showAiIcon = false,
  onChange,
  onSubmit,
}: SearchBarProps) {
  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    onSubmit?.(value);
  };

  if (variant === 'hero') {
    return (
      <form
        onSubmit={handleSubmit}
        className="flex w-full max-w-2xl flex-col gap-2 rounded-2xl border border-[#B8E0FA] bg-white/96 p-1.5 shadow-[0_18px_44px_rgba(36,99,166,0.22)] backdrop-blur-md transition-all duration-200 focus-within:border-[#3987D8] focus-within:ring-2 focus-within:ring-[#3987D8]/30 focus-within:shadow-[0_22px_50px_rgba(36,99,166,0.28)] dark:border-[#E9DED5]/[0.13] dark:bg-[#191316]/92 dark:shadow-[0_20px_50px_rgba(0,0,0,0.55)] dark:focus-within:border-[#C48650]/45 dark:focus-within:ring-[#C48650]/20 sm:flex-row sm:items-center sm:rounded-full"
      >
        <div className="relative flex flex-1 items-center">
          <label htmlFor={id} className="sr-only">
            {label}
          </label>
          <span className="pointer-events-none pl-4 text-[#3987D8] dark:text-[#C48650]">
            {showAiIcon ? (
              <Sparkles className="h-4 w-4" aria-hidden="true" />
            ) : (
              <Search className="h-4 w-4" aria-hidden="true" />
            )}
          </span>
          <input
            id={id}
            type="search"
            value={value}
            onChange={(event) => onChange(event.target.value)}
            placeholder={placeholder}
            className="min-h-[46px] w-full bg-transparent px-3 text-sm text-[#17324D] placeholder:text-[#58738D] focus:outline-none dark:text-[#E9DED5] dark:placeholder:text-[#96857D] sm:text-[15px]"
          />
          {value && (
            <button
              type="button"
              onClick={() => onChange('')}
              aria-label="Clear search"
              className="mr-1.5 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[#58738D] transition-colors hover:bg-[#E5F4FF] hover:text-[#17324D] dark:text-[#A6978E] dark:hover:bg-[#261419] dark:hover:text-[#E9DED5]"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          )}
        </div>

        <button
          type="submit"
          className="inline-flex min-h-[46px] shrink-0 items-center justify-center gap-2 rounded-xl bg-[#2463A6] px-6 py-2.5 text-sm font-semibold text-white shadow-[0_6px_16px_rgba(36,99,166,0.28)] transition-all duration-200 hover:bg-[#1D518A] active:scale-[0.97] dark:border dark:border-[#C48650]/30 dark:bg-[#682A30] dark:text-[#E9DED5] dark:shadow-[0_6px_18px_rgba(0,0,0,0.35)] dark:hover:border-[#C48650]/45 dark:hover:bg-[#7D343A] sm:rounded-full whitespace-nowrap"
        >
          <span>{submitLabel ?? 'Ask TRAVEL AI'}</span>
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </button>
      </form>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="relative flex w-full items-center">
      <label htmlFor={id} className="sr-only">
        {label}
      </label>
      <span className="pointer-events-none absolute left-3.5 text-[#3987D8] dark:text-[#A6978E]">
        {showAiIcon ? (
          <Sparkles className="h-4 w-4 text-[#2463A6] dark:text-[#C48650]" aria-hidden="true" />
        ) : (
          <Search className="h-4 w-4" aria-hidden="true" />
        )}
      </span>
      <input
        id={id}
        type="search"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        className={`min-h-[44px] w-full rounded-full border border-[#9FD0F6] bg-white/94 pl-10 text-sm text-[#17324D] placeholder:text-[#58738D] shadow-[0_6px_18px_rgba(36,99,166,0.08)] transition-all duration-200 focus:border-[#2463A6] focus:ring-2 focus:ring-[#3987D8]/25 focus:outline-none dark:border-[#E9DED5]/[0.11] dark:bg-[#191316]/95 dark:text-[#E9DED5] dark:placeholder:text-[#8A7B73] dark:shadow-none dark:focus:border-[#C48650]/50 dark:focus:ring-[#C48650]/20 ${
          submitLabel ? 'pr-28' : value ? 'pr-10' : 'pr-4'
        }`}
      />
      {value && !submitLabel && (
        <button
          type="button"
          onClick={() => onChange('')}
          aria-label="Clear search"
          className="absolute right-2.5 inline-flex h-7 w-7 items-center justify-center rounded-full text-[#58738D] hover:bg-[#E5F4FF] hover:text-[#17324D] dark:text-[#A6978E] dark:hover:bg-[#261419] dark:hover:text-[#E9DED5]"
        >
          <X className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      )}
      {submitLabel && (
        <button
          type="submit"
          className="absolute right-1.5 inline-flex min-h-[34px] items-center gap-1 rounded-full bg-[#2463A6] px-4 py-1 text-xs font-semibold text-white transition-colors hover:bg-[#1D518A] dark:border dark:border-[#C48650]/25 dark:bg-[#682A30] dark:text-[#E9DED5] dark:hover:bg-[#7D343A] whitespace-nowrap"
        >
          {submitLabel}
        </button>
      )}
    </form>
  );
}
