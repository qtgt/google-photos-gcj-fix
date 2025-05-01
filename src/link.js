/**
 * Google Maps link parsing and GCJ-02 rewriting.
 *
 * Supported coordinate parameters:
 *   q=loc:<lat>,<lng>
 *   q=loc:<lat>,<lng>(<label>)
 *   q=<lat>,<lng>
 *   query=loc:<lat>,<lng> / query=<lat>,<lng>   (Maps URLs API)
 */

import { formatCoord, isValidCoordinate, wgs84ToGcj02 } from './gcj02.js';

export const COORD_QUERY_KEYS = Object.freeze(['q', 'query']);

const GOOGLE_HOST_RE = /^(?:[a-z0-9-]+\.)*google\.(?:[a-z]{2,3}|com\.[a-z]{2}|co\.[a-z]{2})$/i;
const LOC_RE = /^loc:\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)([\s\S]*)$/;
const PAIR_RE = /^\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*$/;
const LABEL_RE = /^\([\s\S]*\)$/;

function toUrl(href) {
  if (typeof href !== 'string' || href.length === 0) return null;
  try {
    return new URL(href);
  } catch {
    return null;
  }
}

/**
 * Cheap pre-filter so the DOM scan does not URL-parse every anchor on the page.
 *
 * @param {string} href
 * @returns {boolean}
 */
export function looksLikeGoogleMapsHref(href) {
  return typeof href === 'string' && /google/i.test(href) && /maps/i.test(href);
}

/**
 * @param {URL} url
 * @returns {boolean}
 */
export function isGoogleMapsUrl(url) {
  if (!url || typeof url.hostname !== 'string') return false;
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return false;
  const host = url.hostname.toLowerCase();
  if (!GOOGLE_HOST_RE.test(host)) return false;
  return host.startsWith('maps.') || url.pathname === '/maps' || url.pathname.startsWith('/maps/');
}

/**
 * Parse one coordinate-bearing query value.
 *
 * @param {string} value
 * @returns {{ lat: number, lng: number, prefix: string, suffix: string } | null}
 */
export function parseCoordValue(value) {
  if (typeof value !== 'string') return null;

  const loc = LOC_RE.exec(value);
  if (loc) {
    const lat = Number(loc[1]);
    const lng = Number(loc[2]);
    if (!isValidCoordinate(lat, lng)) return null;

    const suffix = loc[3].trim();
    // Google may append a place label such as "(Tiananmen)"; keep it verbatim.
    if (suffix !== '' && !LABEL_RE.test(suffix)) return null;
    return { lat, lng, prefix: 'loc:', suffix };
  }

  const pair = PAIR_RE.exec(value);
  if (pair) {
    const lat = Number(pair[1]);
    const lng = Number(pair[2]);
    if (!isValidCoordinate(lat, lng)) return null;
    return { lat, lng, prefix: '', suffix: '' };
  }

  return null;
}

/**
 * Coordinates currently present in a Google Maps href, or null if the href is
 * not a supported Google Maps link.
 *
 * @param {string} href
 * @returns {{ lat: number, lng: number } | null}
 */
export function extractMapsLinkCoords(href) {
  const url = toUrl(href);
  if (!url || !isGoogleMapsUrl(url)) return null;

  for (const key of COORD_QUERY_KEYS) {
    for (const value of url.searchParams.getAll(key)) {
      const parsed = parseCoordValue(value);
      if (parsed) return { lat: parsed.lat, lng: parsed.lng };
    }
  }
  return null;
}

function shiftValue(value, transform) {
  const parsed = parseCoordValue(value);
  if (!parsed) return null;

  const shifted = transform(parsed.lat, parsed.lng);
  if (!Array.isArray(shifted) || shifted.length < 2) return null;

  const [lat, lng] = shifted;
  if (!isValidCoordinate(lat, lng)) return null;

  // Outside China (or otherwise unchanged): do not rewrite the URL at all.
  if (Math.abs(lat - parsed.lat) < 1e-12 && Math.abs(lng - parsed.lng) < 1e-12) {
    return null;
  }

  return `${parsed.prefix}${formatCoord(lat)},${formatCoord(lng)}${parsed.suffix}`;
}

/**
 * Rewrite coordinate-bearing query parameters in a Google Maps link.
 * Returns the rewritten absolute href, or null when nothing should change
 * (not a Maps link, no supported coordinates, outside China, invalid input).
 *
 * @param {string} href
 * @param {(lat: number, lng: number) => [number, number]} [transform]
 * @returns {string | null}
 */
export function correctMapsLink(href, transform = wgs84ToGcj02) {
  const url = toUrl(href);
  if (!url || !isGoogleMapsUrl(url)) return null;

  let anyChanged = false;

  for (const key of COORD_QUERY_KEYS) {
    const values = url.searchParams.getAll(key);
    if (values.length === 0) continue;

    let keyChanged = false;
    const nextValues = values.map((value) => {
      const shifted = shiftValue(value, transform);
      if (shifted === null) return value;
      keyChanged = true;
      return shifted;
    });

    if (keyChanged) {
      anyChanged = true;
      url.searchParams.delete(key);
      for (const value of nextValues) url.searchParams.append(key, value);
    }
  }

  return anyChanged ? url.href : null;
}
