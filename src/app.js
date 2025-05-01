/**
 * DOM orchestration for the Google Photos GCJ-02 fix.
 *
 * The controller keeps a WeakMap of the coordinates it last wrote per element.
 * An element is skipped only while its current coordinates still equal that
 * last written value:
 *   - our own attribute write (or a re-encoded copy of it) is not shifted twice;
 *   - when the page re-renders and writes the original WGS-84 value back, the
 *     element is corrected again.
 */

import { wgs84ToGcj02 } from './gcj02.js';
import { correctMapsLink, extractMapsLinkCoords, looksLikeGoogleMapsHref } from './link.js';
import { correctMarkerPosition, parseMarkerPosition } from './marker.js';

export const DEFAULT_LAT_FACTOR = 1.0;
export const DEFAULT_LNG_FACTOR = 1.0;

/** Tolerance when comparing coordinates read back from the DOM (~0.1 m). */
export const COORD_EPSILON = 1e-6;

export const ANCHOR_SELECTOR = 'a[href]';
export const MARKER_SELECTOR = 'gmp-advanced-marker[position]';

const OBSERVER_OPTIONS = {
  childList: true,
  subtree: true,
  attributes: true,
  attributeFilter: ['position', 'href'],
};

function sameCoords(a, b) {
  return Math.abs(a.lat - b.lat) <= COORD_EPSILON && Math.abs(a.lng - b.lng) <= COORD_EPSILON;
}

function finiteOr(value, fallback) {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

/**
 * @param {object} options
 * @param {Document} options.document
 * @param {number} [options.latFactor]
 * @param {number} [options.lngFactor]
 * @param {(callback: () => void) => unknown} [options.requestFrame]
 * @param {typeof MutationObserver} [options.MutationObserver]
 */
export function createGcjFix(options = {}) {
  const doc = options.document;
  if (!doc) throw new TypeError('createGcjFix: options.document is required');

  const view = doc.defaultView || globalThis;
  const latFactor = finiteOr(options.latFactor, DEFAULT_LAT_FACTOR);
  const lngFactor = finiteOr(options.lngFactor, DEFAULT_LNG_FACTOR);
  const MutationObserverCtor = options.MutationObserver || view.MutationObserver;

  const requestFrame =
    typeof options.requestFrame === 'function'
      ? options.requestFrame
      : (callback) => {
          if (typeof view.requestAnimationFrame === 'function') {
            return view.requestAnimationFrame(callback);
          }
          return setTimeout(callback, 0);
        };

  /** @type {WeakMap<Element, { type: 'link' | 'marker', lat: number, lng: number }>} */
  const applied = new WeakMap();

  let observer = null;
  let active = false;
  let scheduled = false;

  function correctLink(link) {
    const href = link.href;
    if (!looksLikeGoogleMapsHref(href)) return;

    const current = extractMapsLinkCoords(href);
    if (!current) return;

    const previous = applied.get(link);
    if (previous && previous.type === 'link' && sameCoords(previous, current)) return;

    const correctedHref = correctMapsLink(href, wgs84ToGcj02);
    if (!correctedHref) return;

    const result = extractMapsLinkCoords(correctedHref);
    if (!result) return;

    applied.set(link, { type: 'link', lat: result.lat, lng: result.lng });
    link.href = correctedHref;
  }

  function correctMarker(marker) {
    const rawPosition = marker.getAttribute('position');
    const current = parseMarkerPosition(rawPosition);
    if (!current) return;

    const previous = applied.get(marker);
    if (previous && previous.type === 'marker' && sameCoords(previous, current)) return;

    const corrected = correctMarkerPosition(rawPosition, { latFactor, lngFactor });
    if (!corrected) return;

    applied.set(marker, { type: 'marker', lat: corrected.lat, lng: corrected.lng });
    marker.setAttribute('position', corrected.position);
  }

  function run() {
    if (!active) return;
    doc.querySelectorAll(ANCHOR_SELECTOR).forEach(correctLink);
    doc.querySelectorAll(MARKER_SELECTOR).forEach(correctMarker);
  }

  function schedule() {
    if (!active || scheduled) return;
    scheduled = true;
    requestFrame(() => {
      scheduled = false;
      run();
    });
  }

  function start() {
    if (active) return;
    active = true;

    if (typeof MutationObserverCtor === 'function') {
      const root = doc.documentElement || doc;
      observer = new MutationObserverCtor(schedule);
      observer.observe(root, OBSERVER_OPTIONS);
    }

    run();
  }

  function stop() {
    active = false;
    scheduled = false;
    if (observer) {
      observer.disconnect();
      observer = null;
    }
  }

  return { start, stop, run, schedule };
}
