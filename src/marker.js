/**
 * `gmp-advanced-marker[position]` parsing and factor-compensated correction.
 *
 * Google Maps Web Components reflect a marker position as "lat,lng" or
 * "lat,lng,altitude". Markers receive a configurable fraction of the GCJ-02
 * offset (default 100%, same as links); lower the factors if the Maps SDK
 * turns out to apply part of the shift internally on your page.
 */

import { formatCoord, getGcjDelta, isValidCoordinate, roundCoord } from './gcj02.js';

const NUMBER_RE = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/;

function parseStrictNumber(text) {
  const trimmed = text.trim();
  if (!NUMBER_RE.test(trimmed)) return null;
  const value = Number(trimmed);
  return Number.isFinite(value) ? value : null;
}

/**
 * @param {string} position
 * @returns {{ lat: number, lng: number, altitudeSuffix: string } | null}
 */
export function parseMarkerPosition(position) {
  if (typeof position !== 'string') return null;

  const parts = position.split(',');
  if (parts.length !== 2 && parts.length !== 3) return null;

  const lat = parseStrictNumber(parts[0]);
  const lng = parseStrictNumber(parts[1]);
  if (lat === null || lng === null || !isValidCoordinate(lat, lng)) return null;

  let altitudeSuffix = '';
  if (parts.length === 3) {
    const altitudeRaw = parts[2].trim();
    if (parseStrictNumber(altitudeRaw) === null) return null;
    altitudeSuffix = `,${altitudeRaw}`;
  }

  return { lat, lng, altitudeSuffix };
}

/**
 * Apply `lat + dLat * latFactor` and `lng + dLng * lngFactor` to a marker
 * position attribute. Returns null when nothing should change.
 *
 * @param {string} position
 * @param {{ latFactor?: number, lngFactor?: number }} [options]
 * @returns {{ position: string, lat: number, lng: number } | null}
 */
export function correctMarkerPosition(position, options = {}) {
  const latFactor = options.latFactor ?? 1.0;
  const lngFactor = options.lngFactor ?? 1.0;

  if (!Number.isFinite(latFactor) || !Number.isFinite(lngFactor)) return null;
  if (latFactor === 0 && lngFactor === 0) return null;

  const parsed = parseMarkerPosition(position);
  if (!parsed) return null;

  const [dLat, dLng] = getGcjDelta(parsed.lat, parsed.lng);
  // Outside China / invalid coordinates.
  if (dLat === 0 && dLng === 0) return null;

  const lat = parsed.lat + dLat * latFactor;
  const lng = parsed.lng + dLng * lngFactor;
  if (!isValidCoordinate(lat, lng)) return null;

  const latText = formatCoord(lat);
  const lngText = formatCoord(lng);
  const roundedLat = roundCoord(lat);
  const roundedLng = roundCoord(lng);

  if (roundedLat === parsed.lat && roundedLng === parsed.lng) return null;

  return {
    position: `${latText},${lngText}${parsed.altitudeSuffix}`,
    lat: roundedLat,
    lng: roundedLng,
  };
}
