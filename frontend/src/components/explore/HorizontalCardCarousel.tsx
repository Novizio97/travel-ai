import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
} from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import {
  computeCarouselNextScrollLeft,
  getCarouselBoundaryState,
  isCarouselDragExceeded,
} from '../../utils/carousel';
import { ScrollReveal } from './ScrollReveal';

export interface HorizontalCardCarouselProps<T> {
  items: T[];
  getItemKey: (item: T) => string;
  renderItem: (item: T, helpers: { shouldIgnoreClick: () => boolean }) => ReactNode;
  eyebrow: string;
  eyebrowTone?: 'accent' | 'muted';
  heading: string;
  headingId: string;
  controlsAriaLabel: string;
  prevButtonAriaLabel: string;
  nextButtonAriaLabel: string;
  trackAriaLabel: string;
  trackTestId?: string;
  headerAction?: ReactNode;
  /** Changing this key resets scroll position smoothly to 0 (e.g. when a country filter changes). */
  resetKey?: string;
  /** Enables subtle viewport scroll-reveal stagger on each slide. */
  revealSlides?: boolean;
  /** Shows a visible horizontal side scrollbar and floating side-scroll edge controls on the track. */
  showSideScroll?: boolean;
}

/**
 * Shared horizontal card carousel used by Explore Countries and Popular Cities.
 * Supports left/right buttons, mouse click-and-drag panning, trackpad/wheel scroll,
 * touch swipe, keyboard arrow keys, scroll snapping, and partial next-card peeking.
 */
export function HorizontalCardCarousel<T>({
  items,
  getItemKey,
  renderItem,
  eyebrow,
  eyebrowTone = 'accent',
  heading,
  headingId,
  controlsAriaLabel,
  prevButtonAriaLabel,
  nextButtonAriaLabel,
  trackAriaLabel,
  trackTestId,
  headerAction,
  resetKey,
  revealSlides = false,
  showSideScroll = false,
}: HorizontalCardCarouselProps<T>) {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const firstSlideRef = useRef<HTMLDivElement | null>(null);
  const dragStateRef = useRef({
    active: false,
    pointerId: -1,
    startX: 0,
    startScrollLeft: 0,
    moved: false,
  });

  const [isDragging, setIsDragging] = useState(false);
  const [canScrollPrev, setCanScrollPrev] = useState(false);
  const [canScrollNext, setCanScrollNext] = useState(items.length > 1);

  const syncBoundaries = useCallback(() => {
    const el = trackRef.current;
    if (!el) return;
    const nextState = getCarouselBoundaryState({
      scrollLeft: el.scrollLeft,
      clientWidth: el.clientWidth,
      scrollWidth: el.scrollWidth,
    });
    setCanScrollPrev(nextState.canScrollPrev);
    setCanScrollNext(nextState.canScrollNext);
  }, []);

  useEffect(() => {
    const el = trackRef.current;
    if (!el) return;
    if (resetKey !== undefined) {
      el.scrollLeft = 0;
    }
    syncBoundaries();
  }, [resetKey, items.length, syncBoundaries]);

  useEffect(() => {
    syncBoundaries();
    const el = trackRef.current;
    if (!el) return;

    const handleScroll = () => syncBoundaries();
    el.addEventListener('scroll', handleScroll, { passive: true });
    window.addEventListener('resize', syncBoundaries, { passive: true });

    // Translate vertical mouse-wheel scrolling into smooth horizontal side-scroll
    // while hovered over the carousel, releasing back to page scroll at either edge.
    let wheelSnapTimer: number | null = null;
    const handleWheel = (event: WheelEvent) => {
      if (event.ctrlKey) return;
      const maxScrollLeft = el.scrollWidth - el.clientWidth;
      if (maxScrollLeft <= 1) return;

      const absY = Math.abs(event.deltaY);
      const absX = Math.abs(event.deltaX);
      if (absY === 0 || absX >= absY) return;

      const delta =
        event.deltaMode === 1
          ? event.deltaY * 36
          : event.deltaMode === 2
            ? event.deltaY * el.clientWidth * 0.85
            : event.deltaY;

      const atStart = el.scrollLeft <= 1;
      const atEnd = el.scrollLeft >= maxScrollLeft - 1;
      if ((delta < 0 && atStart) || (delta > 0 && atEnd)) {
        return;
      }

      event.preventDefault();
      el.style.scrollSnapType = 'none';
      el.style.scrollBehavior = 'auto';
      el.scrollLeft = Math.max(0, Math.min(maxScrollLeft, el.scrollLeft + delta));
      syncBoundaries();

      if (wheelSnapTimer !== null) {
        window.clearTimeout(wheelSnapTimer);
      }
      wheelSnapTimer = window.setTimeout(() => {
        el.style.scrollSnapType = '';
        el.style.scrollBehavior = '';
      }, 180);
    };
    el.addEventListener('wheel', handleWheel, { passive: false });

    let resizeObserver: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(() => syncBoundaries());
      resizeObserver.observe(el);
    }

    return () => {
      el.removeEventListener('scroll', handleScroll);
      el.removeEventListener('wheel', handleWheel);
      if (wheelSnapTimer !== null) {
        window.clearTimeout(wheelSnapTimer);
      }
      window.removeEventListener('resize', syncBoundaries);
      resizeObserver?.disconnect();
    };
  }, [syncBoundaries, items.length]);

  const scrollByDirection = useCallback((direction: 'prev' | 'next') => {
    const el = trackRef.current;
    if (!el) return;

    const slideWidth = firstSlideRef.current?.getBoundingClientRect().width ?? 0;
    const styles = window.getComputedStyle(el);
    const gapPx = Number.parseFloat(styles.columnGap || styles.gap || '20') || 20;
    const stride = slideWidth > 0 ? slideWidth + gapPx : 0;

    const targetLeft = computeCarouselNextScrollLeft(
      {
        scrollLeft: el.scrollLeft,
        clientWidth: el.clientWidth,
        scrollWidth: el.scrollWidth,
      },
      direction,
      stride,
    );

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    el.scrollTo({
      left: targetLeft,
      behavior: prefersReducedMotion ? 'auto' : 'smooth',
    });
  }, []);

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'ArrowRight') {
      event.preventDefault();
      scrollByDirection('next');
    } else if (event.key === 'ArrowLeft') {
      event.preventDefault();
      scrollByDirection('prev');
    }
  };

  // Mouse click-and-drag panning (touch & trackpad use native overflow scrolling directly)
  const handlePointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (event.pointerType !== 'mouse' || event.button !== 0) return;
    const el = trackRef.current;
    if (!el) return;

    dragStateRef.current = {
      active: true,
      pointerId: event.pointerId,
      startX: event.clientX,
      startScrollLeft: el.scrollLeft,
      moved: false,
    };
  };

  const handlePointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const drag = dragStateRef.current;
    if (!drag.active || event.pointerId !== drag.pointerId) return;
    const el = trackRef.current;
    if (!el) return;

    const deltaX = event.clientX - drag.startX;
    if (!drag.moved && isCarouselDragExceeded(deltaX)) {
      drag.moved = true;
      setIsDragging(true);
      el.setPointerCapture?.(event.pointerId);
    }

    if (drag.moved) {
      el.scrollLeft = drag.startScrollLeft - deltaX;
    }
  };

  const finishPointerDrag = (event: PointerEvent<HTMLDivElement>) => {
    const drag = dragStateRef.current;
    if (!drag.active || event.pointerId !== drag.pointerId) return;
    const el = trackRef.current;

    if (drag.moved) {
      el?.releasePointerCapture?.(event.pointerId);
      setIsDragging(false);
      // Reset moved flag after the click phase so a genuine drag never triggers card navigation
      window.setTimeout(() => {
        dragStateRef.current.moved = false;
      }, 0);
    }
    drag.active = false;
    drag.pointerId = -1;
  };

  const shouldIgnoreClick = useCallback(() => dragStateRef.current.moved, []);

  return (
    <div className="space-y-5">
      {/* Header row with title, optional action/filter chip, and left/right carousel controls */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p
            className={
              eyebrowTone === 'accent'
                ? 'text-xs font-semibold text-[#2463A6] dark:font-medium dark:text-[#C48650]'
                : 'text-xs font-medium text-[#4B6B8A] dark:text-[#A6978E]'
            }
          >
            {eyebrow}
          </p>
          <h2
            id={headingId}
            className="mt-1 font-serif text-2xl font-semibold tracking-tight text-[#17324D] dark:text-[#E9DED5] sm:text-3xl"
          >
            {heading}
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {headerAction}

          <div
            role="group"
            aria-label={controlsAriaLabel}
            className="inline-flex items-center gap-2"
          >
            <button
              type="button"
              onClick={() => scrollByDirection('prev')}
              disabled={!canScrollPrev}
              aria-label={prevButtonAriaLabel}
              className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-[#9FD0F6] bg-white/88 text-[#2463A6] shadow-[0_6px_18px_rgba(36,99,166,0.12)] backdrop-blur-md transition-all duration-200 hover:-translate-y-0.5 hover:border-[#3987D8] hover:bg-white hover:text-[#17324D] hover:shadow-[0_10px_24px_rgba(36,99,166,0.2)] active:translate-y-0 active:scale-95 disabled:pointer-events-none disabled:opacity-35 disabled:shadow-none dark:border-[#E9DED5]/[0.14] dark:bg-[#191316]/90 dark:text-[#E9DED5] dark:shadow-[0_8px_20px_rgba(0,0,0,0.4)] dark:hover:border-[#C48650]/55 dark:hover:bg-[#261419] dark:hover:text-[#F4E6DA] dark:disabled:opacity-30"
            >
              <ChevronLeft className="h-4.5 w-4.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => scrollByDirection('next')}
              disabled={!canScrollNext}
              aria-label={nextButtonAriaLabel}
              className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-[#9FD0F6] bg-white/88 text-[#2463A6] shadow-[0_6px_18px_rgba(36,99,166,0.12)] backdrop-blur-md transition-all duration-200 hover:-translate-y-0.5 hover:border-[#3987D8] hover:bg-white hover:text-[#17324D] hover:shadow-[0_10px_24px_rgba(36,99,166,0.2)] active:translate-y-0 active:scale-95 disabled:pointer-events-none disabled:opacity-35 disabled:shadow-none dark:border-[#E9DED5]/[0.14] dark:bg-[#191316]/90 dark:text-[#E9DED5] dark:shadow-[0_8px_20px_rgba(0,0,0,0.4)] dark:hover:border-[#C48650]/55 dark:hover:bg-[#261419] dark:hover:text-[#F4E6DA] dark:disabled:opacity-30"
            >
              <ChevronRight className="h-4.5 w-4.5" aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>

      {/* Continuous horizontal scroll-snap track (zero page-level horizontal overflow) */}
      <div className="relative min-w-0">
        <div
          ref={trackRef}
          role="region"
          aria-roledescription="carousel"
          aria-label={trackAriaLabel}
          tabIndex={0}
          onKeyDown={handleKeyDown}
          onDragStart={(event) => event.preventDefault()}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={finishPointerDrag}
          onPointerCancel={finishPointerDrag}
          data-testid={trackTestId}
          className={`${
            showSideScroll ? 'carousel-side-scrollbar pb-4 pt-2.5' : 'no-scrollbar -my-2 py-2.5'
          } flex gap-5 overflow-x-auto pr-1 focus-visible:rounded-2xl ${
            isDragging
              ? 'cursor-grabbing select-none snap-none'
              : 'cursor-grab snap-x snap-mandatory scroll-smooth'
          }`}
          style={{ WebkitOverflowScrolling: 'touch' }}
        >
          {items.map((item, index) => {
            const content = renderItem(item, { shouldIgnoreClick });
            return (
              <div
                key={getItemKey(item)}
                ref={index === 0 ? firstSlideRef : undefined}
                className="w-[84%] shrink-0 snap-start sm:w-[calc((100%-20px)/2.22)] lg:w-[calc((100%-40px)/3.22)]"
              >
                {revealSlides ? (
                  <ScrollReveal
                    staggerIndex={index < 4 ? index : 0}
                    staggerStepMs={75}
                    className="h-full"
                  >
                    {content}
                  </ScrollReveal>
                ) : (
                  content
                )}
              </div>
            );
          })}
        </div>

        {/* Floating side-scroll edge controls when showSideScroll is active */}
        {showSideScroll && canScrollPrev && (
          <button
            type="button"
            onClick={() => scrollByDirection('prev')}
            aria-label={`${prevButtonAriaLabel} (side control)`}
            className="absolute left-2.5 top-[44%] z-10 hidden h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full border border-[#9FD0F6] bg-white/92 text-[#2463A6] shadow-[0_10px_24px_rgba(16,41,66,0.22)] backdrop-blur-md transition-all duration-200 hover:scale-105 hover:border-[#2463A6] hover:bg-white hover:text-[#17324D] active:scale-95 dark:border-[#C48650]/45 dark:bg-[#191316]/90 dark:text-[#E9DED5] dark:shadow-[0_10px_28px_rgba(0,0,0,0.65)] dark:hover:border-[#C48650] dark:hover:bg-[#261419] sm:inline-flex"
          >
            <ChevronLeft className="h-5 w-5" aria-hidden="true" />
          </button>
        )}

        {showSideScroll && canScrollNext && (
          <button
            type="button"
            onClick={() => scrollByDirection('next')}
            aria-label={`${nextButtonAriaLabel} (side control)`}
            className="absolute right-2.5 top-[44%] z-10 hidden h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full border border-[#9FD0F6] bg-white/92 text-[#2463A6] shadow-[0_10px_24px_rgba(16,41,66,0.22)] backdrop-blur-md transition-all duration-200 hover:scale-105 hover:border-[#2463A6] hover:bg-white hover:text-[#17324D] active:scale-95 dark:border-[#C48650]/45 dark:bg-[#191316]/90 dark:text-[#E9DED5] dark:shadow-[0_10px_28px_rgba(0,0,0,0.65)] dark:hover:border-[#C48650] dark:hover:bg-[#261419] sm:inline-flex"
          >
            <ChevronRight className="h-5 w-5" aria-hidden="true" />
          </button>
        )}
      </div>
    </div>
  );
}
