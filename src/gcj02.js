/**
 * WGS-84 -> GCJ-02 offset helpers.
 *
 * The GCJ-02 offset is an approximation mandated for maps published in mainland
 * China. This module only computes the offset; it does not decide how much of
 * it to apply (links use 100%, markers use configurable factors).
 */

const PI = Math.PI;
const SEMI_MAJOR_AXIS = 6378245.0;
const ECCENTRICITY_SQUARED = 0.00669342162296594323;

/** Decimal places kept when writing coordinates back to the DOM (~1 cm). */
export const DEFAULT_DECIMALS = 7;

/**
 * @param {number} lat
 * @param {number} lng
 * @returns {boolean}
 */
export function isValidCoordinate(lat, lng) {
  return (
    typeof lat === 'number' &&
    typeof lng === 'number' &&
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180
  );
}

/**
 * Coarse rectangle commonly used by GCJ-02 implementations.
 *
 * @param {number} lat
 * @param {number} lng
 * @returns {boolean}
 */
export function outOfChina(lat, lng) {
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return true;
  return lng < 72.004 || lng > 137.8347 || lat < 0.8293 || lat > 55.8271;
}

function transformLat(x, y) {
  let ret =
    -100.0 +
    2.0 * x +
    3.0 * y +
    0.2 * y * y +
    0.1 * x * y +
    0.2 * Math.sqrt(Math.abs(x));
  ret += ((20.0 * Math.sin(6.0 * x * PI) + 20.0 * Math.sin(2.0 * x * PI)) * 2.0) / 3.0;
  ret += ((20.0 * Math.sin(y * PI) + 40.0 * Math.sin((y / 3.0) * PI)) * 2.0) / 3.0;
  ret += ((160.0 * Math.sin((y / 12.0) * PI) + 320.0 * Math.sin((y * PI) / 30.0)) * 2.0) / 3.0;
  return ret;
}

function transformLng(x, y) {
  let ret =
    300.0 +
    x +
    2.0 * y +
    0.1 * x * x +
    0.1 * x * y +
    0.1 * Math.sqrt(Math.abs(x));
  ret += ((20.0 * Math.sin(6.0 * x * PI) + 20.0 * Math.sin(2.0 * x * PI)) * 2.0) / 3.0;
  ret += ((20.0 * Math.sin(x * PI) + 40.0 * Math.sin((x / 3.0) * PI)) * 2.0) / 3.0;
  ret += ((150.0 * Math.sin((x / 12.0) * PI) + 300.0 * Math.sin((x / 30.0) * PI)) * 2.0) / 3.0;
  return ret;
}

/**
 * GCJ-02 offset (delta lat, delta lng) for a WGS-84 coordinate.
 * Returns [0, 0] for invalid coordinates or coordinates outside the
 * mainland-China bounding rectangle.
 *
 * @param {number} lat
 * @param {number} lng
 * @returns {[number, number]}
 */
export function getGcjDelta(lat, lng) {
  if (!isValidCoordinate(lat, lng) || outOfChina(lat, lng)) return [0, 0];

  let dLat = transformLat(lng - 105.0, lat - 35.0);
  let dLng = transformLng(lng - 105.0, lat - 35.0);
  const radLat = (lat / 180.0) * PI;
  let magic = Math.sin(radLat);
  magic = 1 - ECCENTRICITY_SQUARED * magic * magic;
  const sqrtMagic = Math.sqrt(magic);
  dLat = (dLat * 180.0) / (((SEMI_MAJOR_AXIS * (1 - ECCENTRICITY_SQUARED)) / (magic * sqrtMagic)) * PI);
  dLng = (dLng * 180.0) / ((SEMI_MAJOR_AXIS / sqrtMagic) * Math.cos(radLat) * PI);
  return [dLat, dLng];
}

/**
 * Full WGS-84 -> GCJ-02 conversion.
 *
 * @param {number} lat
 * @param {number} lng
 * @returns {[number, number]}
 */
export function wgs84ToGcj02(lat, lng) {
  const [dLat, dLng] = getGcjDelta(lat, lng);
  return [lat + dLat, lng + dLng];
}

/**
 * Format a coordinate with a fixed number of decimals, stripping trailing
 * zeros. Never emits scientific notation (which Google Maps would reject).
 *
 * @param {number} value
 * @param {number} [decimals]
 * @returns {string}
 */
export function formatCoord(value, decimals = DEFAULT_DECIMALS) {
  if (!Number.isFinite(value)) {
    throw new TypeError(`formatCoord expects a finite number, got ${value}`);
  }
  let text = value.toFixed(decimals);
  if (text.includes('.')) {
    text = text.replace(/0+$/, '').replace(/\.$/, '');
  }
  return text === '-0' ? '0' : text;
}

/**
 * @param {number} value
 * @param {number} [decimals]
 * @returns {number}
 */
export function roundCoord(value, decimals = DEFAULT_DECIMALS) {
  return Number(formatCoord(value, decimals));
}
