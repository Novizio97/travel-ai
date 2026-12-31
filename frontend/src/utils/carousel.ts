export interface CarouselScrollMetrics {
  scrollLeft: number;
  clientWidth: number;
  scrollWidth: number;
}

export interface CarouselBoundaryState {
  canScrollPrev: boolean;
  canScrollNext: boolean;
}

const EDGE_EPSILON_PX = 2;

/**
 * Determines whether the horizontal carousel can scroll backward or forward,
 * tolerating sub-pixel rounding across DPI scales.
 */
export function getCarouselBoundaryState(
  metrics: CarouselScrollMetrics,
): CarouselBoundaryState {
  const maxScrollLeft = Math.max(0, metrics.scrollWidth - metrics.clientWidth);
  if (maxScrollLeft <= EDGE_EPSILON_PX) {
    return { canScrollPrev: false, canScrollNext: false };
  }

  return {
    canScrollPrev: metrics.scrollLeft > EDGE_EPSILON_PX,
    canScrollNext: metrics.scrollLeft < maxScrollLeft - EDGE_EPSILON_PX,
  };
}

/**
 * Computes the next horizontal scroll offset when clicking previous or next controls.
 * Advances by a single card stride (card width + gap) and clamps cleanly to [0, maxScrollLeft].
 */
export function computeCarouselNextScrollLeft(
  metrics: CarouselScrollMetrics,
  direction: 'prev' | 'next',
  cardStridePx: number,
): number {
  const maxScrollLeft = Math.max(0, metrics.scrollWidth - metrics.clientWidth);
  const safeStride =
    Number.isFinite(cardStridePx) && cardStridePx > 0
      ? cardStridePx
      : Math.max(240, Math.round(metrics.clientWidth * 0.78));

  const delta = direction === 'next' ? safeStride : -safeStride;
  const target = metrics.scrollLeft + delta;

  if (target <= EDGE_EPSILON_PX) return 0;
  if (target >= maxScrollLeft - EDGE_EPSILON_PX) return maxScrollLeft;
  return Math.round(target);
}

export const DEFAULT_CAROUSEL_DRAG_THRESHOLD_PX = 8;

/**
 * Returns true once horizontal pointer travel exceeds the drag threshold,
 * distinguishing intentional carousel panning from regular card clicks.
 */
export function isCarouselDragExceeded(
  deltaX: number,
  thresholdPx: number = DEFAULT_CAROUSEL_DRAG_THRESHOLD_PX,
): boolean {
  return Math.abs(deltaX) >= thresholdPx;
}

