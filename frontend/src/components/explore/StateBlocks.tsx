import { AlertTriangle, Compass, RefreshCw } from 'lucide-react';

interface EmptyStateProps {
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
  secondaryActionLabel?: string;
  onSecondaryAction?: () => void;
}

export function EmptyState({
  title,
  description,
  actionLabel,
  onAction,
  secondaryActionLabel,
  onSecondaryAction,
}: EmptyStateProps) {
  return (
    <div className="rounded-3xl border border-[#B8E0FA] bg-white/88 px-6 py-16 text-center shadow-[0_12px_32px_rgba(36,99,166,0.10)] backdrop-blur-md dark:border-[#E9DED5]/[0.09] dark:bg-[#191316]/90 dark:shadow-[0_14px_34px_rgba(0,0,0,0.42)]">
      <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full border border-[#B8E0FA] bg-[#E5F4FF] text-[#2463A6] dark:border-[#682A30]/50 dark:bg-[#261419] dark:text-[#C48650]">
        <Compass className="h-5 w-5" aria-hidden="true" />
      </div>
      <h3 className="mt-4 font-serif text-xl font-semibold text-[#17324D] dark:text-[#E9DED5]">
        {title}
      </h3>
      <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-[#58738D] dark:text-[#B4A49B]">
        {description}
      </p>
      {(actionLabel || secondaryActionLabel) && (
        <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
          {actionLabel && onAction && (
            <button
              type="button"
              onClick={onAction}
              className="inline-flex min-h-[40px] items-center justify-center rounded-full bg-[#2463A6] px-5 py-2 text-xs font-semibold text-white shadow-[0_6px_16px_rgba(36,99,166,0.24)] transition-colors hover:bg-[#1D518A] dark:border dark:border-[#C48650]/30 dark:bg-[#682A30] dark:text-[#E9DED5] dark:shadow-none dark:hover:bg-[#7D343A] whitespace-nowrap"
            >
              {actionLabel}
            </button>
          )}
          {secondaryActionLabel && onSecondaryAction && (
            <button
              type="button"
              onClick={onSecondaryAction}
              className="inline-flex min-h-[40px] items-center justify-center rounded-full border border-[#9FD0F6] bg-white px-5 py-2 text-xs font-medium text-[#17324D] transition-colors hover:border-[#3987D8] hover:bg-[#F1F8FF] hover:text-[#2463A6] dark:border-[#E9DED5]/[0.13] dark:bg-[#261419]/75 dark:text-[#E9DED5] dark:hover:border-[#C48650]/35 dark:hover:bg-[#3A1D23]/75 dark:hover:text-[#E9DED5] whitespace-nowrap"
            >
              {secondaryActionLabel}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

export function LoadingState({ count = 6 }: { count?: number }) {
  return (
    <div
      role="status"
      aria-label="Loading places"
      className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3"
    >
      {Array.from({ length: count }).map((_, idx) => (
        <div
          key={idx}
          className="animate-pulse rounded-2xl border border-[#B8E0FA]/80 bg-white/85 p-2.5 shadow-[0_8px_22px_rgba(36,99,166,0.08)] dark:rounded-2xl dark:border-[#E9DED5]/[0.08] dark:bg-[#191316]/85 dark:p-2.5 dark:shadow-none"
        >
          <div className="aspect-[4/3] w-full rounded-xl bg-[#D6ECFF] dark:rounded-xl dark:bg-[#261419]" />
          <div className="mt-3 h-3 w-28 rounded bg-[#C7E4FA] dark:bg-[#2C1A20]" />
          <div className="mt-2 h-4 w-48 rounded bg-[#B8E0FA] dark:bg-[#351E24]" />
          <div className="mt-2 h-3 w-full rounded bg-[#E5F4FF] dark:bg-[#24161B]" />
        </div>
      ))}
    </div>
  );
}

interface ErrorStateProps {
  title: string;
  message: string;
  retryLabel?: string;
  onRetry?: () => void;
}

export function ErrorState({
  title,
  message,
  retryLabel = 'Try again',
  onRetry,
}: ErrorStateProps) {
  return (
    <div
      role="alert"
      className="rounded-3xl border border-rose-200 bg-white/92 px-6 py-12 text-center shadow-[0_12px_32px_rgba(36,99,166,0.10)] backdrop-blur-md dark:border-[#682A30]/55 dark:bg-[#221216]/90 dark:shadow-none"
    >
      <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-rose-100 text-rose-700 dark:border dark:border-[#682A30]/60 dark:bg-[#3A1D23] dark:text-[#C48650]">
        <AlertTriangle className="h-5 w-5" aria-hidden="true" />
      </div>
      <h3 className="mt-4 text-base font-semibold text-[#17324D] dark:text-[#E9DED5]">{title}</h3>
      <p className="mx-auto mt-1.5 max-w-md text-sm leading-relaxed text-[#58738D] dark:text-[#C4B2A9]">
        {message}
      </p>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="mt-5 inline-flex min-h-[40px] items-center gap-2 rounded-full border border-[#9FD0F6] bg-[#F1F8FF] px-5 py-2 text-xs font-semibold text-[#2463A6] transition-colors hover:border-[#3987D8] hover:bg-[#E5F4FF] dark:border-[#C48650]/30 dark:bg-[#682A30] dark:text-[#E9DED5] dark:hover:border-[#C48650]/45 dark:hover:bg-[#7D343A]"
        >
          <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
          <span>{retryLabel}</span>
        </button>
      )}
    </div>
  );
}
