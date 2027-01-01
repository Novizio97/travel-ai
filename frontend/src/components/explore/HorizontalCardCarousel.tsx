import {
  useCallback,
  useEffect,
  useMemo,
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
  resetKey?: string;
  revealSlides?: boolean;
  showSideScroll?: boolean;
  /** Enables seamless infinite loop scrolling (never hits a dead end). */
  infinite?: boolean;
}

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
  infinite = false,
}: HorizontalCardCarouselProps<T>) {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const firstSlideRef = useRef<HTMLDivElement | null>(null);
  const isLoopingRef = useRef(false);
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

  const isInfiniteActive = infinite && items.length >= 2;

  // Render 3 contiguous sets in infinite mode so scrolling left or right loops seamlessly
  const renderedSlides = useMemo(() => {
    if (!isInfiniteActive) {
      return items.map((item, idx) => ({ item, key: getItemKey(item), copy: 0, origIndex: idx }));
    }
    const copies = [0, 1, 2];
    const out: Array<{ item: T; key: string; copy: number; origIndex: number }> = [];
    for (const copy of copies) {
      items.forEach((item, idx) => {
        out.push({ item, key: `${copy}-${getItemKey(item)}`, copy, origIndex: idx });
      });
    }
    return out;
  }, [items, getItemKey, isInfiniteActive]);

  const getOneSetWidth = useCallback((el: HTMLDivElement): number => {
    if (!isInfiniteActive) return 0;
    return el.scrollWidth / 3;
  }, [isInfiniteActive]);

  const recenterIfInfinite = useCallback(
    (el: HTMLDivElement) => {
      if (!isInfiniteActive || isLoopingRef.current) return;
      const oneSet = getOneSetWidth(el);
      if (oneSet <= 0) return;

      if (el.scrollLeft < oneSet * 0.35) {
        isLoopingRef.current = true;
        const prevBehavior = el.style.scrollBehavior;
        el.style.scrollBehavior = 'auto';
        el.scrollLeft += oneSet;
        el.style.scrollBehavior = prevBehavior;
        isLoopingRef.current = false;
      } else if (el.scrollLeft >= oneSet * 1.65) {
        isLoopingRef.current = true;
        const prevBehavior = el.style.scrollBehavior;
        el.style.scrollBehavior = 'auto';
        el.scrollLeft -= oneSet;
        el.style.scrollBehavior = prevBehavior;
        isLoopingRef.current = false;
      }
    },
    [isInfiniteActive, getOneSetWidth],
  );

  const syncBoundaries = useCallback(() => {
    const el = trackRef.current;
    if (!el) return;
    if (isInfiniteActive) {
      setCanScrollPrev(true);
      setCanScrollNext(true);
      return;
    }
    const nextState = getCarouselBoundaryState({
      scrollLeft: el.scrollLeft,
      clientWidth: el.clientWidth,
      scrollWidth: el.scrollWidth,
    });
    setCanScrollPrev(nextState.canScrollPrev);
    setCanScrollNext(nextState.canScrollNext);
  }, [isInfiniteActive]);

  // Position at start of middle set on mount / resetKey / item count change
  useEffect(() => {
    const el = trackRef.current;
    if (!el) return;
    if (isInfiniteActive) {
      const frame = window.requestAnimationFrame(() => {
        const oneSet = el.scrollWidth / 3;
        if (oneSet > 0) {
          el.style.scrollBehavior = 'auto';
          el.scrollLeft = oneSet;
          el.style.scrollBehavior = '';
        }
        syncBoundaries();
      });
      return () => window.cancelAnimationFrame(frame);
    }
    if (resetKey !== undefined) {
      el.scrollLeft = 0;
    }
    syncBoundaries();
  }, [resetKey, items.length, isInfiniteActive, syncBoundaries]);

  useEffect(() => {
    syncBoundaries();
    const el = trackRef.current;
    if (!el) return;

    const handleScroll = () => {
      recenterIfInfinite(el);
      syncBoundaries();
    };
    el.addEventListener('scroll', handleScroll, { passive: true });
    window.addEventListener('resize', syncBoundaries, { passive: true });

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

      if (!isInfiniteActive) {
        const atStart = el.scrollLeft <= 1;
        const atEnd = el.scrollLeft >= maxScrollLeft - 1;
        if ((delta < 0 && atStart) || (delta > 0 && atEnd)) {
          return;
        }
      }

      event.preventDefault();
      el.style.scrollSnapType = 'none';
      el.style.scrollBehavior = 'auto';
      el.scrollLeft = Math.max(0, Math.min(maxScrollLeft, el.scrollLeft + delta));
      recenterIfInfinite(el);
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
  }, [syncBoundaries, recenterIfInfinite, isInfiniteActive, items.length]);

  const scrollByDirection = useCallback(
    (direction: 'prev' | 'next') => {
      const el = trackRef.current;
      if (!el) return;

      recenterIfInfinite(el);

      const slideWidth = firstSlideRef.current?.getBoundingClientRect().width ?? 0;
      const styles = window.getComputedStyle(el);
      const gapPx = Number.parseFloat(styles.columnGap || styles.gap || '20') || 20;
      const stride = slideWidth > 0 ? slideWidth + gapPx : el.clientWidth * 0.65;

      const targetLeft = isInfiniteActive
        ? el.scrollLeft + (direction === 'next' ? stride : -stride)
        : computeCarouselNextScrollLeft(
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
    },
    [isInfiniteActive, recenterIfInfinite],
  );

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'ArrowRight') {
      event.preventDefault();
      scrollByDirection('next');
    } else if (event.key === 'ArrowLeft') {
      event.preventDefault();
      scrollByDirection('prev');
    }
  };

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
      recenterIfInfinite(el);
    }
  };

  const finishPointerDrag = (event: PointerEvent<HTMLDivElement>) => {
    const drag = dragStateRef.current;
    if (!drag.active || event.pointerId !== drag.pointerId) return;
    const el = trackRef.current;

    if (drag.moved) {
      el?.releasePointerCapture?.(event.pointerId);
      setIsDragging(false);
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
              className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-[#9FD0F6] bg-white/88 text-[#2463A6] shadow-[0_6px_18px_rgba(36,99,166,0.12)] backdrop-blur-md transition-all duration-200 hover:-translate-y-0.5 hover:border-[#3987D8] hover:bg-white hover:text-[#17324D] active:scale-95 disabled:pointer-events-none disabled:opacity-35 dark:border-[#E9DED5]/[0.14] dark:bg-[#191316]/90 dark:text-[#E9DED5] dark:hover:border-[#C48650]/55 dark:hover:bg-[#261419]"
            >
              <ChevronLeft className="h-4.5 w-4.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => scrollByDirection('next')}
              disabled={!canScrollNext}
              aria-label={nextButtonAriaLabel}
              className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-[#9FD0F6] bg-white/88 text-[#2463A6] shadow-[0_6px_18px_rgba(36,99,166,0.12)] backdrop-blur-md transition-all duration-200 hover:-translate-y-0.5 hover:border-[#3987D8] hover:bg-white hover:text-[#17324D] active:scale-95 disabled:pointer-events-none disabled:opacity-35 dark:border-[#E9DED5]/[0.14] dark:bg-[#191316]/90 dark:text-[#E9DED5] dark:hover:border-[#C48650]/55 dark:hover:bg-[#261419]"
            >
              <ChevronRight className="h-4.5 w-4.5" aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>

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
              : 'cursor-grab snap-x snap-proximity'
          }`}
          style={{ WebkitOverflowScrolling: 'touch' }}
        >
          {renderedSlides.map((slide, idx) => {
            const content = renderItem(slide.item, { shouldIgnoreClick });
            return (
              <div
                key={slide.key}
                ref={idx === 0 ? firstSlideRef : undefined}
                className="w-[84%] shrink-0 snap-start sm:w-[calc((100%-20px)/2.22)] lg:w-[calc((100%-40px)/3.22)] xl:w-[calc((100%-60px)/4.22)] 2xl:w-[calc((100%-80px)/5.22)]"
              >
                {revealSlides && !isInfiniteActive ? (
                  <ScrollReveal
                    staggerIndex={slide.origIndex < 4 ? slide.origIndex : 0}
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

        {showSideScroll && canScrollPrev && (
          <button
            type="button"
            onClick={() => scrollByDirection('prev')}
            aria-label={`${prevButtonAriaLabel} (side control)`}
            className="absolute left-2.5 top-[44%] z-10 hidden h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full border border-[#9FD0F6] bg-white/92 text-[#2463A6] shadow-[0_10px_24px_rgba(16,41,66,0.22)] backdrop-blur-md transition-all duration-200 hover:scale-105 hover:border-[#2463A6] hover:bg-white active:scale-95 dark:border-[#C48650]/45 dark:bg-[#191316]/90 dark:text-[#E9DED5] dark:hover:border-[#C48650] dark:hover:bg-[#261419] sm:inline-flex"
          >
            <ChevronLeft className="h-5 w-5" aria-hidden="true" />
          </button>
        )}

        {showSideScroll && canScrollNext && (
          <button
            type="button"
            onClick={() => scrollByDirection('next')}
            aria-label={`${nextButtonAriaLabel} (side control)`}
            className="absolute right-2.5 top-[44%] z-10 hidden h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full border border-[#9FD0F6] bg-white/92 text-[#2463A6] shadow-[0_10px_24px_rgba(16,41,66,0.22)] backdrop-blur-md transition-all duration-200 hover:scale-105 hover:border-[#2463A6] hover:bg-white active:scale-95 dark:border-[#C48650]/45 dark:bg-[#191316]/90 dark:text-[#E9DED5] dark:hover:border-[#C48650] dark:hover:bg-[#261419] sm:inline-flex"
          >
            <ChevronRight className="h-5 w-5" aria-hidden="true" />
          </button>
        )}
      </div>
    </div>
  );
}
