import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildRouteTransitionKey,
  computeStaggerDelayMs,
  shouldBypassScrollReveal,
} from './motion';

test('computeStaggerDelayMs spaces adjacent items and clamps deep grids', () => {
  assert.equal(computeStaggerDelayMs(0), 0);
  assert.equal(computeStaggerDelayMs(1), 80);
  assert.equal(computeStaggerDelayMs(2), 160);
  assert.equal(computeStaggerDelayMs(3, 90, 450), 270);
  assert.equal(computeStaggerDelayMs(12, 80, 400), 400);
  assert.equal(computeStaggerDelayMs(-2), 0);
});

test('shouldBypassScrollReveal honors missing IntersectionObserver and reduced motion', () => {
  assert.equal(shouldBypassScrollReveal(false, false), true);
  assert.equal(shouldBypassScrollReveal(true, true), true);
  assert.equal(shouldBypassScrollReveal(false, true), true);
  assert.equal(shouldBypassScrollReveal(true, false), false);
});

test('buildRouteTransitionKey stays stable for Explore filters and changes per view/slug', () => {
  assert.equal(
    buildRouteTransitionKey({ view: 'explore', countrySlug: null, category: null }),
    'explore',
  );
  assert.equal(
    buildRouteTransitionKey({ view: 'explore', countrySlug: 'japan', category: 'Restaurants' }),
    'explore',
  );
  assert.equal(buildRouteTransitionKey({ view: 'city', citySlug: 'tokyo' }), 'city:tokyo');
  assert.equal(
    buildRouteTransitionKey({
      view: 'place',
      placeId: 'place-menya-ishii',
      returnTo: 'collection',
    }),
    'place:place-menya-ishii',
  );
  assert.equal(buildRouteTransitionKey({ view: 'collection' }), 'collection');
  assert.equal(buildRouteTransitionKey({ view: 'saved' }), 'saved');
  assert.equal(buildRouteTransitionKey({ view: 'discovery', initialQuery: 'ramen' }), 'discovery');
});
