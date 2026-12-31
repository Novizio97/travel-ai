import type { ExploreRoute } from '../types/explore';

/**
 * Computes a smooth stagger delay in milliseconds for adjacent revealed cards.
 * Keeps adjacent cards spaced around 70-100ms while clamping deep grids so
 * scrolling never feels sluggish.
 */
export function computeStaggerDelayMs(
  index: number,
  stepMs = 80,
  maxDelayMs = 400,
): number {
  if (!Number.isFinite(index) || index <= 0) return 0;
  if (!Number.isFinite(stepMs) || stepMs <= 0) return 0;
  const raw = Math.floor(index) * stepMs;
  return Math.min(raw, Math.max(0, maxDelayMs));
}

/**
 * Determines whether scroll-reveal hiding should be bypassed so content is
 * immediately visible (e.g. reduced motion preference or unsupported browser).
 */
export function shouldBypassScrollReveal(
  hasIntersectionObserver: boolean,
  prefersReducedMotion: boolean,
): boolean {
  return !hasIntersectionObserver || prefersReducedMotion;
}

/**
 * Builds a stable page-level transition key so navigating across top-level
 * views triggers a short fade/slide entrance without re-animating in-place
 * filters on the Explore homepage.
 */
export function buildRouteTransitionKey(route: ExploreRoute): string {
  if (route.view === 'city') return `city:${route.citySlug}`;
  if (route.view === 'place') return `place:${route.placeId}`;
  return route.view;
}
