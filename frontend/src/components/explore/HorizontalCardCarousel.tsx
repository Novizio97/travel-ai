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

  // Smooth rAF inertia state (eliminates discrete mouse-wheel stepping and infinite-wrap stutter)
  const animFrameRef = useRef<number | null>(null);
  const currentScrollRef = useRef(0);
  const targetScrollRef = useRef(0);
  const isAnimatingRef = useRef(false);

  const dragStateRef = useRef({
    active: false,
    pointerId: -1,
    startX: 0,
    startScrollLeft: 0,
    lastX: 0,
    lastTime: 0,
    velocity: 0,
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

  const stopAnimation = useCallback(() => {
    if (animFrameRef.current !== null) {
      window.cancelAnimationFrame(animFrameRef.current);
      animFrameRef.current = null;
    }
    isAnimatingRef.current = false;
  }, []);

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

  const wrapInfiniteCoords = useCallback(
    (el: HTMLDivElement) => {
      if (!isInfiniteActive) return;
      const oneSet = el.scrollWidth / 3;
      if (oneSet <= 0) return;

      if (currentScrollRef.current < oneSet * 0.4) {
        currentScrollRef.current += oneSet;
        targetScrollRef.current += oneSet;
        el.scrollLeft = currentScrollRef.current;
      } else if (currentScrollRef.current > oneSet * 1.6) {
        currentScrollRef.current -= oneSet;
        targetScrollRef.current -= oneSet;
        el.scrollLeft = currentScrollRef.current;
      }
    },
    [isInfiniteActive],
  );

  const startSmoothGlide = useCallback(() => {
    const el = trackRef.current;
    if (!el || isAnimatingRef.current) return;

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    if (prefersReduced) {
      currentScrollRef.current = targetScrollRef.current;
      el.scrollLeft = currentScrollRef.current;
      wrapInfiniteCoords(el);
      syncBoundaries();
      return;
    }

    isAnimatingRef.current = true;
    let lastTs = performance.now();

    const step = (now: number) => {
      const node = trackRef.current;
      if (!node || !isAnimatingRef.current) {
        isAnimatingRef.current = false;
        animFrameRef.current = null;
        return;
      }

      // Frame-rate-independent exponential smoothing (butter smooth on 60Hz, 120Hz, 144Hz)
      const dtMs = Math.min(34, Math.max(4, now - lastTs));
      lastTs = now;
      const easeFactor = 1 - Math.exp(-dtMs / 68);

      const maxScroll = Math.max(0, node.scrollWidth - node.clientWidth);
      if (!isInfiniteActive) {
        targetScrollRef.current = Math.max(0, Math.min(maxScroll, targetScrollRef.current));
      }

      const diff = targetScrollRef.current - currentScrollRef.current;
      if (Math.abs(diff) < 0.35) {
        currentScrollRef.current = targetScrollRef.current;
        node.scrollLeft = currentScrollRef.current;
        wrapInfiniteCoords(node);
        syncBoundaries();
        isAnimatingRef.current = false;
        animFrameRef.current = null;
        return;
      }

      currentScrollRef.current += diff * easeFactor;
      node.scrollLeft = currentScrollRef.current;
      wrapInfiniteCoords(node);
      syncBoundaries();

      animFrameRef.current = window.requestAnimationFrame(step);
    };

    animFrameRef.current = window.requestAnimationFrame(step);
  }, [isInfiniteActive, syncBoundaries, wrapInfiniteCoords]);

  // Position at start of middle set on mount / resetKey / item count change
  useEffect(() => {
    const el = trackRef.current;
    if (!el) return;
    stopAnimation();
    if (isInfiniteActive) {
      const frame = window.requestAnimationFrame(() => {
        const oneSet = el.scrollWidth / 3;
        if (oneSet > 0) {
          el.scrollLeft = oneSet;
          currentScrollRef.current = oneSet;
          targetScrollRef.current = oneSet;
        }
        syncBoundaries();
      });
      return () => window.cancelAnimationFrame(frame);
    }
    if (resetKey !== undefined) {
      el.scrollLeft = 0;
      currentScrollRef.current = 0;
      targetScrollRef.current = 0;
    }
    syncBoundaries();
  }, [resetKey, items.length, isInfiniteActive, syncBoundaries, stopAnimation]);

  useEffect(() => {
    syncBoundaries();
    const el = trackRef.current;
    if (!el) return;

    const handleScroll = () => {
      // Only sync from native scroll (e.g. touch swipe / trackpad horizontal) when rAF isn't driving
      if (!isAnimatingRef.current && !dragStateRef.current.active) {
        currentScrollRef.current = el.scrollLeft;
        targetScrollRef.current = el.scrollLeft;
        wrapInfiniteCoords(el);
        syncBoundaries();
      }
    };
    el.addEventListener('scroll', handleScroll, { passive: true });
    window.addEventListener('resize', syncBoundaries, { passive: true });

    const handleWheel = (event: WheelEvent) => {
      if (event.ctrlKey) return;
      const maxScrollLeft = el.scrollWidth - el.clientWidth;
      if (maxScrollLeft <= 1) return;

      const absY = Math.abs(event.deltaY);
      const absX = Math.abs(event.deltaX);
      if (absY === 0 && absX === 0) return;

      // Support both vertical mouse wheel AND horizontal trackpad scroll smoothly
      const rawDelta = absY > absX ? event.deltaY : event.deltaX;
      const delta =
        event.deltaMode === 1
          ? rawDelta * 42
          : event.deltaMode === 2
            ? rawDelta * el.clientWidth * 0.85
            : rawDelta * 1.25;

      if (!isInfiniteActive) {
        const atStart = el.scrollLeft <= 1 && targetScrollRef.current <= 1;
        const atEnd = el.scrollLeft >= maxScrollLeft - 1 && targetScrollRef.current >= maxScrollLeft - 1;
        if ((delta < 0 && atStart) || (delta > 0 && atEnd)) {
          return;
        }
      }

      event.preventDefault();
      if (!isAnimatingRef.current) {
        currentScrollRef.current = el.scrollLeft;
        targetScrollRef.current = el.scrollLeft;
      }
      targetScrollRef.current += delta;
      startSmoothGlide();
    };
    el.addEventListener('wheel', handleWheel, { passive: false });

    let resizeObserver: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(() => syncBoundaries());
      resizeObserver.observe(el);
    }

    return () => {
      stopAnimation();
      el.removeEventListener('scroll', handleScroll);
      el.removeEventListener('wheel', handleWheel);
      window.removeEventListener('resize', syncBoundaries);
      resizeObserver?.disconnect();
    };
  }, [syncBoundaries, wrapInfiniteCoords, startSmoothGlide, stopAnimation, isInfiniteActive, items.length]);

  const scrollByDirection = useCallback(
    (direction: 'prev' | 'next') => {
      const el = trackRef.current;
      if (!el) return;

      const slideWidth = firstSlideRef.current?.getBoundingClientRect().width ?? 0;
      const styles = window.getComputedStyle(el);
      const gapPx = Number.parseFloat(styles.columnGap || styles.gap || '20') || 20;
      const stride = slideWidth > 0 ? slideWidth + gapPx : el.clientWidth * 0.65;

      if (!isAnimatingRef.current) {
        currentScrollRef.current = el.scrollLeft;
        targetScrollRef.current = el.scrollLeft;
      }

      if (isInfiniteActive) {
        targetScrollRef.current += direction === 'next' ? stride : -stride;
      } else {
        targetScrollRef.current = computeCarouselNextScrollLeft(
          {
            scrollLeft: targetScrollRef.current,
            clientWidth: el.clientWidth,
            scrollWidth: el.scrollWidth,
          },
          direction,
          stride,
        );
      }
      startSmoothGlide();
    },
    [isInfiniteActive, startSmoothGlide],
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
    stopAnimation();

    dragStateRef.current = {
      active: true,
      pointerId: event.pointerId,
      startX: event.clientX,
      startScrollLeft: el.scrollLeft,
      lastX: event.clientX,
      lastTime: performance.now(),
      velocity: 0,
      moved: false,
    };
    currentScrollRef.current = el.scrollLeft;
    targetScrollRef.current = el.scrollLeft;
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
      const now = performance.now();
      const dt = Math.max(1, now - drag.lastTime);
      drag.velocity = (drag.lastX - event.clientX) / dt;
      drag.lastX = event.clientX;
      drag.lastTime = now;

      const nextLeft = drag.startScrollLeft - deltaX;
      currentScrollRef.current = nextLeft;
      targetScrollRef.current = nextLeft;
      el.scrollLeft = nextLeft;
      if (isInfiniteActive) {
        const oneSet = el.scrollWidth / 3;
        if (oneSet > 0) {
          if (currentScrollRef.current < oneSet * 0.4) {
            currentScrollRef.current += oneSet;
            targetScrollRef.current += oneSet;
            drag.startScrollLeft += oneSet;
            el.scrollLeft = currentScrollRef.current;
          } else if (currentScrollRef.current > oneSet * 1.6) {
            currentScrollRef.current -= oneSet;
            targetScrollRef.current -= oneSet;
            drag.startScrollLeft -= oneSet;
            el.scrollLeft = currentScrollRef.current;
          }
        }
      }
    }
  };

  const finishPointerDrag = (event: PointerEvent<HTMLDivElement>) => {
    const drag = dragStateRef.current;
    if (!drag.active || event.pointerId !== drag.pointerId) return;
    const el = trackRef.current;

    if (drag.moved) {
      el?.releasePointerCapture?.(event.pointerId);
      setIsDragging(false);
      // Apply gentle momentum glide after releasing drag
      if (Math.abs(drag.velocity) > 0.12) {
        targetScrollRef.current = currentScrollRef.current + drag.velocity * 180;
        startSmoothGlide();
      }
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
          className={`no-scrollbar -my-2 py-2.5 flex gap-5 overflow-x-auto pr-1 focus-visible:rounded-2xl ${
            isDragging ? 'cursor-grabbing select-none' : 'cursor-grab'
          }`}
          style={{ WebkitOverflowScrolling: 'touch', scrollBehavior: 'auto' }}
        >
          {renderedSlides.map((slide, idx) => {
            const content = renderItem(slide.item, { shouldIgnoreClick });
            return (
              <div
                key={slide.key}
                ref={idx === 0 ? firstSlideRef : undefined}
                className="w-[84%] shrink-0 sm:w-[calc((100%-20px)/2.22)] lg:w-[calc((100%-40px)/3.22)] xl:w-[calc((100%-60px)/4.22)] 2xl:w-[calc((100%-80px)/5.22)]"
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
