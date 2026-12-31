import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeCarouselNextScrollLeft,
  getCarouselBoundaryState,
  isCarouselDragExceeded,
} from './carousel';

test('getCarouselBoundaryState reports disabled prev at start, both enabled mid-track, and disabled next at end', () => {
  assert.deepEqual(
    getCarouselBoundaryState({ scrollLeft: 0, clientWidth: 1200, scrollWidth: 2400 }),
    { canScrollPrev: false, canScrollNext: true },
  );

  assert.deepEqual(
    getCarouselBoundaryState({ scrollLeft: 420, clientWidth: 1200, scrollWidth: 2400 }),
    { canScrollPrev: true, canScrollNext: true },
  );

  assert.deepEqual(
    getCarouselBoundaryState({ scrollLeft: 1199, clientWidth: 1200, scrollWidth: 2400 }),
    { canScrollPrev: true, canScrollNext: false },
  );

  // Single-card or fully visible tracks disable both navigation arrows
  assert.deepEqual(
    getCarouselBoundaryState({ scrollLeft: 0, clientWidth: 1200, scrollWidth: 1200 }),
    { canScrollPrev: false, canScrollNext: false },
  );
  assert.deepEqual(
    getCarouselBoundaryState({ scrollLeft: 0, clientWidth: 1200, scrollWidth: 380 }),
    { canScrollPrev: false, canScrollNext: false },
  );
});

test('computeCarouselNextScrollLeft steps by card stride and clamps cleanly to start and end', () => {
  const metrics = { scrollLeft: 0, clientWidth: 1200, scrollWidth: 2400 };
  assert.equal(computeCarouselNextScrollLeft(metrics, 'next', 380), 380);
  assert.equal(computeCarouselNextScrollLeft(metrics, 'prev', 380), 0);

  const nearEnd = { scrollLeft: 1000, clientWidth: 1200, scrollWidth: 2400 };
  assert.equal(computeCarouselNextScrollLeft(nearEnd, 'next', 380), 1200);
  assert.equal(computeCarouselNextScrollLeft(nearEnd, 'prev', 380), 620);

  // Falls back cleanly when stride is 0 or invalid
  assert.equal(computeCarouselNextScrollLeft(metrics, 'next', 0), 936);
});

test('isCarouselDragExceeded separates click jitter from intentional horizontal dragging', () => {
  assert.equal(isCarouselDragExceeded(0), false);
  assert.equal(isCarouselDragExceeded(5), false);
  assert.equal(isCarouselDragExceeded(-7.5), false);
  assert.equal(isCarouselDragExceeded(8), true);
  assert.equal(isCarouselDragExceeded(-18), true);
});

