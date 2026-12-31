interface CategoryFilterProps<T extends string> {
  options: readonly T[];
  active: T;
  label?: string;
  onChange: (value: T) => void;
}

export function CategoryFilter<T extends string>({
  options,
  active,
  label = 'Filter by category',
  onChange,
}: CategoryFilterProps<T>) {
  return (
    <div
      role="tablist"
      aria-label={label}
      className="no-scrollbar flex items-center gap-2 overflow-x-auto pb-1"
    >
      {options.map((option) => {
        const isActive = option === active;
        return (
          <button
            key={option}
            type="button"
            role="tab"
            aria-selected={isActive}
            onClick={() => onChange(option)}
            className={`min-h-[38px] shrink-0 rounded-full border px-4 py-1.5 text-xs font-medium transition-all duration-200 active:scale-[0.96] whitespace-nowrap sm:text-sm ${
              isActive
                ? 'border-[#2463A6] bg-[#2463A6] text-white shadow-[0_6px_16px_rgba(36,99,166,0.22)] dark:border-[#C48650]/40 dark:bg-[#682A30] dark:text-[#E9DED5] dark:shadow-none'
                : 'border-[#B8E0FA] bg-white/90 text-[#17324D] hover:-translate-y-0.5 hover:border-[#3987D8] hover:bg-[#F1F8FF] hover:text-[#2463A6] dark:border-[#E9DED5]/[0.11] dark:bg-[#191316]/90 dark:text-[#B4A49B] dark:hover:border-[#C48650]/35 dark:hover:bg-[#261419] dark:hover:text-[#E9DED5]'
            }`}
          >
            {option}
          </button>
        );
      })}
    </div>
  );
}
