import assert from 'node:assert/strict';
import test from 'node:test';

import {
  formatCoord,
  getGcjDelta,
  isValidCoordinate,
  outOfChina,
  roundCoord,
  wgs84ToGcj02,
} from '../src/gcj02.js';

const BEIJING = [39.9042, 116.4074];
const BEIJING_DELTA = [0.0014033431650632778, 0.006242253788032049];

test('wgs84ToGcj02 matches the de-facto GCJ-02 reference vector', () => {
  // Reference libraries (coordtransform, gcoord) return [lng, lat]:
  // wgs84togcj02(116.404, 39.915) === [116.41024449916938, 39.91640428150164]
  const [lat, lng] = wgs84ToGcj02(39.915, 116.404);
  assert.ok(Math.abs(lat - 39.91640428150164) < 1e-12, `lat=${lat}`);
  assert.ok(Math.abs(lng - 116.41024449916938) < 1e-12, `lng=${lng}`);
});

test('getGcjDelta matches the reference delta for Beijing', () => {
  const [dLat, dLng] = getGcjDelta(...BEIJING);
  assert.ok(Math.abs(dLat - BEIJING_DELTA[0]) < 1e-12, `dLat=${dLat}`);
  assert.ok(Math.abs(dLng - BEIJING_DELTA[1]) < 1e-12, `dLng=${dLng}`);
});

test('regression: the final sine terms use /30, not the buggy /12 and /3 denominators', () => {
  // A common transcription error uses 320*sin(y*PI/12) and 300*sin(x*PI/3).
  // That gives dLat=0.002302 and dLng=0.002707 for Beijing instead of the
  // values below, and even flips the latitude direction in Sanya.
  const [dLat, dLng] = getGcjDelta(...BEIJING);
  assert.ok(dLat < 0.0016, 'Beijing latitude delta must stay around +0.0014');
  assert.ok(dLng > 0.006, 'Beijing longitude delta must stay around +0.0062');

  const [sanyaLatDelta, sanyaLngDelta] = getGcjDelta(18.2528, 109.5119);
  assert.ok(sanyaLatDelta < 0, 'Sanya latitude delta must be negative');
  assert.ok(sanyaLngDelta > 0, 'Sanya longitude delta must be positive');
});

test('wgs84ToGcj02 adds the delta returned by getGcjDelta', () => {
  const [dLat, dLng] = getGcjDelta(...BEIJING);
  const [lat, lng] = wgs84ToGcj02(...BEIJING);
  assert.ok(Math.abs(lat - (BEIJING[0] + dLat)) < 1e-15);
  assert.ok(Math.abs(lng - (BEIJING[1] + dLng)) < 1e-15);
});

test('outOfChina uses the standard bounding rectangle', () => {
  assert.equal(outOfChina(39.9042, 116.4074), false); // Beijing
  assert.equal(outOfChina(31.2304, 121.4737), false); // Shanghai
  assert.equal(outOfChina(18.2528, 109.5119), false); // Sanya
  assert.equal(outOfChina(43.8256, 87.6168), false); // Urumqi

  assert.equal(outOfChina(35.6762, 139.6503), true); // Tokyo
  assert.equal(outOfChina(40.7128, -74.006), true); // New York
  assert.equal(outOfChina(51.5074, -0.1278), true); // London
  assert.equal(outOfChina(Number.NaN, 116.4), true);
});

test('coordinates outside China are returned unchanged', () => {
  assert.deepEqual(getGcjDelta(35.6762, 139.6503), [0, 0]);
  assert.deepEqual(wgs84ToGcj02(35.6762, 139.6503), [35.6762, 139.6503]);
});

test('invalid coordinates produce no offset', () => {
  const invalid = [
    [Number.NaN, 116.4],
    [39.9, Number.NaN],
    [Number.POSITIVE_INFINITY, 116.4],
    [39.9, Number.NEGATIVE_INFINITY],
    [90.0001, 116.4],
    [-90.0001, 116.4],
    [39.9, 180.0001],
    [39.9, -180.0001],
    ['39.9', '116.4'],
  ];

  for (const [lat, lng] of invalid) {
    assert.equal(isValidCoordinate(lat, lng), false, `${lat},${lng}`);
    assert.deepEqual(getGcjDelta(lat, lng), [0, 0], `${lat},${lng}`);
  }
});

test('isValidCoordinate accepts boundary values', () => {
  assert.equal(isValidCoordinate(-90, -180), true);
  assert.equal(isValidCoordinate(90, 180), true);
  assert.equal(isValidCoordinate(0, 0), true);
});

test('formatCoord trims trailing zeros and never uses scientific notation', () => {
  assert.equal(formatCoord(39.2), '39.2');
  assert.equal(formatCoord(116.41364225378803), '116.4136423');
  assert.equal(formatCoord(-0.0000001), '-0.0000001');
  assert.equal(formatCoord(0.0000001), '0.0000001');
  assert.equal(formatCoord(0), '0');
  assert.equal(formatCoord(-0), '0');
  assert.equal(formatCoord(121.4737, 2), '121.47');
  assert.equal(formatCoord(-0.004, 2), '0');
});

test('formatCoord rejects non-finite values', () => {
  assert.throws(() => formatCoord(Number.NaN), TypeError);
  assert.throws(() => formatCoord(Number.POSITIVE_INFINITY), TypeError);
});

test('roundCoord returns a number rounded to the requested precision', () => {
  assert.equal(roundCoord(116.41364225378803), 116.4136423);
  assert.equal(roundCoord(39.2), 39.2);
  assert.equal(Object.is(roundCoord(-0), 0), true);
});
