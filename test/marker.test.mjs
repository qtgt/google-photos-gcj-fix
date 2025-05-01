import assert from 'node:assert/strict';
import test from 'node:test';

import { formatCoord, getGcjDelta, roundCoord } from '../src/gcj02.js';
import { correctMarkerPosition, parseMarkerPosition } from '../src/marker.js';

const RAW = '39.9042,116.4074';
const [DLAT, DLNG] = getGcjDelta(39.9042, 116.4074);
const FULL = `${formatCoord(39.9042 + DLAT)},${formatCoord(116.4074 + DLNG)}`; // 39.9056033,116.4136423

test('parseMarkerPosition accepts lat,lng and lat,lng,altitude', () => {
  assert.deepEqual(parseMarkerPosition(RAW), {
    lat: 39.9042,
    lng: 116.4074,
    altitudeSuffix: '',
  });
  assert.deepEqual(parseMarkerPosition(' 39.9042 , 116.4074 '), {
    lat: 39.9042,
    lng: 116.4074,
    altitudeSuffix: '',
  });
  assert.deepEqual(parseMarkerPosition('39.9042,116.4074,123.45'), {
    lat: 39.9042,
    lng: 116.4074,
    altitudeSuffix: ',123.45',
  });
  assert.deepEqual(parseMarkerPosition('39.9042,116.4074, 50 '), {
    lat: 39.9042,
    lng: 116.4074,
    altitudeSuffix: ',50',
  });
});

test('parseMarkerPosition rejects malformed and out-of-range values', () => {
  const invalid = [
    '',
    '39.9042',
    '39.9042,',
    ',116.4074',
    '39.9042,116.4074,',
    '39.9042,116.4074,abc',
    '39.9042,116.4074,50,extra',
    '39.9042,abc',
    '91,116.4074',
    '39.9042,181',
    '-91,116.4074',
    '39.9042,-181',
    '39.9042;116.4074',
    '39.9042,116.4074junk',
    null,
    undefined,
    39.9042,
  ];

  for (const value of invalid) {
    assert.equal(parseMarkerPosition(value), null, String(value));
  }
});

test('correctMarkerPosition applies the full GCJ-02 offset by default', () => {
  const result = correctMarkerPosition(RAW);
  assert.deepEqual(result, {
    position: FULL,
    lat: roundCoord(39.9042 + DLAT),
    lng: roundCoord(116.4074 + DLNG),
  });
  assert.equal(result.position, '39.9056033,116.4136423');
});

test('correctMarkerPosition applies custom lat/lng factors', () => {
  const result = correctMarkerPosition(RAW, { latFactor: 0.5, lngFactor: 2.5 });
  assert.ok(result);
  assert.equal(
    result.position,
    `${formatCoord(39.9042 + DLAT * 0.5)},${formatCoord(116.4074 + DLNG * 2.5)}`,
  );
});

test('correctMarkerPosition preserves the altitude suffix', () => {
  const result = correctMarkerPosition('39.9042,116.4074,123.45');
  assert.ok(result);
  assert.equal(result.position, `${FULL},123.45`);
});

test('correctMarkerPosition returns null outside China, for invalid values and no-op factors', () => {
  const untouched = [
    ['35.6762,139.6503'], // Tokyo
    ['40.7128,-74.006'], // New York
    ['not-a-coordinate'],
    ['91,116.4074'],
    ['39.9042,181'],
    ['39.9042,116.4074,abc'],
    [RAW, { latFactor: 0, lngFactor: 0 }],
    [RAW, { latFactor: Number.NaN, lngFactor: 1 }],
    [RAW, { latFactor: 1, lngFactor: Number.POSITIVE_INFINITY }],
    [RAW, { latFactor: 1e-9, lngFactor: 1e-9 }], // rounds back to the original
  ];

  for (const [position, options] of untouched) {
    assert.equal(correctMarkerPosition(position, options), null, `${position} ${JSON.stringify(options)}`);
  }
});
