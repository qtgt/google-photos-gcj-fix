import assert from 'node:assert/strict';
import test from 'node:test';

import { formatCoord, wgs84ToGcj02 } from '../src/gcj02.js';
import {
  correctMapsLink,
  extractMapsLinkCoords,
  isGoogleMapsUrl,
  looksLikeGoogleMapsHref,
  parseCoordValue,
} from '../src/link.js';

const RAW = '39.9042,116.4074';
const [GCJ_LAT, GCJ_LNG] = wgs84ToGcj02(39.9042, 116.4074);
const GCJ = `${formatCoord(GCJ_LAT)},${formatCoord(GCJ_LNG)}`; // 39.9056033,116.4136423
const GCJ_LOC = `loc:${GCJ}`;

function queryOf(href, key = 'q') {
  return new URL(href).searchParams.get(key);
}

test('isGoogleMapsUrl accepts Google Maps hosts and paths', () => {
  const accepted = [
    'https://www.google.com/maps?q=loc:39.9042,116.4074',
    'https://google.com/maps?q=loc:39.9042,116.4074',
    'https://maps.google.com/?q=loc:39.9042,116.4074',
    'https://maps.google.cn/?q=loc:39.9042,116.4074',
    'https://www.google.cn/maps?q=loc:39.9042,116.4074',
    'https://www.google.com.hk/maps?q=loc:39.9042,116.4074',
    'https://www.google.co.jp/maps?q=loc:39.9042,116.4074',
    'https://www.google.com/maps/search/?api=1&query=39.9042,116.4074',
    'http://www.google.com/maps?q=loc:39.9042,116.4074',
  ];

  for (const href of accepted) {
    assert.equal(isGoogleMapsUrl(new URL(href)), true, href);
  }
});

test('isGoogleMapsUrl rejects non-Maps and lookalike hosts', () => {
  const rejected = [
    'https://www.google.com/search?q=loc:39.9042,116.4074',
    'https://www.google.com/?q=loc:39.9042,116.4074',
    'https://example.com/maps?q=loc:39.9042,116.4074',
    'https://notgoogle.com/maps?q=loc:39.9042,116.4074',
    'https://google.com.evil.example/maps?q=loc:39.9042,116.4074',
    'https://maps.example.com/?q=loc:39.9042,116.4074',
    'ftp://www.google.com/maps?q=loc:39.9042,116.4074',
  ];

  for (const href of rejected) {
    assert.equal(isGoogleMapsUrl(new URL(href)), false, href);
  }
});

test('looksLikeGoogleMapsHref is a cheap pre-filter', () => {
  assert.equal(looksLikeGoogleMapsHref('https://www.google.com/maps?q=loc:1,2'), true);
  assert.equal(looksLikeGoogleMapsHref('https://maps.google.com/?q=loc:1,2'), true);
  assert.equal(looksLikeGoogleMapsHref('https://example.com/'), false);
  assert.equal(looksLikeGoogleMapsHref(null), false);
});

test('parseCoordValue handles loc, plain pairs and labels', () => {
  assert.deepEqual(parseCoordValue('loc:39.9042,116.4074'), {
    lat: 39.9042,
    lng: 116.4074,
    prefix: 'loc:',
    suffix: '',
  });
  assert.deepEqual(parseCoordValue('loc: 39.9042 , 116.4074 (Tiananmen)'), {
    lat: 39.9042,
    lng: 116.4074,
    prefix: 'loc:',
    suffix: '(Tiananmen)',
  });
  assert.deepEqual(parseCoordValue(' 39.9042 , 116.4074 '), {
    lat: 39.9042,
    lng: 116.4074,
    prefix: '',
    suffix: '',
  });
  assert.equal(parseCoordValue('loc:39.9042,116.4074junk'), null);
  assert.equal(parseCoordValue('loc:91,116.4074'), null);
  assert.equal(parseCoordValue('loc:39.9042,181'), null);
  assert.equal(parseCoordValue('39.9042'), null);
  assert.equal(parseCoordValue(''), null);
  assert.equal(parseCoordValue(null), null);
});

test('correctMapsLink rewrites q=loc: with full GCJ-02 and keeps other params', () => {
  const out = correctMapsLink(`https://www.google.com/maps?q=loc:${RAW}&z=15`);
  assert.ok(out);

  const url = new URL(out);
  assert.equal(url.hostname, 'www.google.com');
  assert.equal(url.pathname, '/maps');
  assert.equal(url.searchParams.get('q'), GCJ_LOC);
  assert.equal(url.searchParams.get('z'), '15');
});

test('correctMapsLink accepts percent-encoded query values', () => {
  const out = correctMapsLink('https://www.google.com/maps?q=loc%3A39.9042%2C116.4074&z=15');
  assert.ok(out);
  assert.equal(queryOf(out), GCJ_LOC);
  assert.equal(queryOf(out, 'z'), '15');
});

test('correctMapsLink handles extra params, param order and hash fragments', () => {
  const out = correctMapsLink(`https://www.google.com/maps?hl=zh-CN&q=loc:${RAW}&z=17#photo`);
  assert.ok(out);

  const url = new URL(out);
  assert.equal(url.searchParams.get('hl'), 'zh-CN');
  assert.equal(url.searchParams.get('q'), GCJ_LOC);
  assert.equal(url.searchParams.get('z'), '17');
  assert.equal(url.hash, '#photo');
});

test('correctMapsLink preserves a place label suffix', () => {
  const out = correctMapsLink(`https://www.google.com/maps?q=loc:${RAW}(Tiananmen)`);
  assert.ok(out);
  assert.equal(queryOf(out), `${GCJ_LOC}(Tiananmen)`);
});

test('correctMapsLink supports maps.google.com and google.cn hosts', () => {
  const mapsHost = correctMapsLink(`https://maps.google.com/?q=loc:${RAW}`);
  assert.ok(mapsHost);
  assert.equal(new URL(mapsHost).hostname, 'maps.google.com');
  assert.equal(queryOf(mapsHost), GCJ_LOC);

  const cnHost = correctMapsLink(`https://www.google.cn/maps?q=loc:${RAW}`);
  assert.ok(cnHost);
  assert.equal(new URL(cnHost).hostname, 'www.google.cn');
  assert.equal(queryOf(cnHost), GCJ_LOC);
});

test('correctMapsLink supports plain q=lat,lng', () => {
  const out = correctMapsLink(`https://www.google.com/maps?q=${RAW}&z=15`);
  assert.ok(out);
  assert.equal(queryOf(out), GCJ);
  assert.equal(queryOf(out, 'z'), '15');
});

test('correctMapsLink supports the Maps URLs API query= parameter', () => {
  const out = correctMapsLink(`https://www.google.com/maps/search/?api=1&query=${RAW}`);
  assert.ok(out);
  assert.equal(queryOf(out, 'query'), GCJ);
  assert.equal(queryOf(out, 'api'), '1');
});

test('correctMapsLink rewrites every supported coordinate parameter', () => {
  const out = correctMapsLink(
    `https://www.google.com/maps/search/?api=1&query=${RAW}&q=loc:${RAW}`,
  );
  assert.ok(out);
  assert.equal(queryOf(out, 'query'), GCJ);
  assert.equal(queryOf(out, 'q'), GCJ_LOC);
});

test('correctMapsLink leaves non-coordinate parameters alone', () => {
  const out = correctMapsLink(
    `https://www.google.com/maps/search/?api=1&query=${RAW}&q=coffee%20shop`,
  );
  assert.ok(out);
  assert.equal(queryOf(out, 'query'), GCJ);
  assert.equal(queryOf(out, 'q'), 'coffee shop');
});

test('correctMapsLink returns null outside China, for invalid input and non-Maps links', () => {
  const untouched = [
    'https://www.google.com/maps?q=loc:35.6762,139.6503', // Tokyo
    'https://www.google.com/maps?q=loc:40.7128,-74.006', // New York
    'https://www.google.com/maps?q=loc:abc,def',
    'https://www.google.com/maps?q=loc:91,116.4074',
    'https://www.google.com/maps?q=loc:39.9042,181',
    'https://www.google.com/maps?q=loc:39.9042,116.4074junk',
    'https://www.google.com/maps?q=coffee',
    'https://www.google.com/search?q=loc:39.9042,116.4074',
    'https://example.com/maps?q=loc:39.9042,116.4074',
    '/maps?q=loc:39.9042,116.4074',
    'not a url',
    '',
  ];

  for (const href of untouched) {
    assert.equal(correctMapsLink(href), null, href);
  }
});

test('correctMapsLink accepts a custom transform (used by tests and callers)', () => {
  const out = correctMapsLink(
    `https://www.google.com/maps?q=loc:${RAW}`,
    (lat, lng) => [lat + 0.1, lng + 0.2],
  );
  assert.ok(out);
  assert.equal(queryOf(out), 'loc:40.0042,116.6074');
});

test('extractMapsLinkCoords reads the coordinates currently present in an href', () => {
  assert.deepEqual(extractMapsLinkCoords(`https://www.google.com/maps?q=loc:${RAW}`), {
    lat: 39.9042,
    lng: 116.4074,
  });
  assert.deepEqual(
    extractMapsLinkCoords('https://www.google.com/maps/search/?api=1&query=39.9042%2C116.4074'),
    { lat: 39.9042, lng: 116.4074 },
  );
  assert.equal(extractMapsLinkCoords('https://www.google.com/maps?q=coffee'), null);
  assert.equal(extractMapsLinkCoords('https://example.com/maps?q=loc:39.9,116.4'), null);
  assert.equal(extractMapsLinkCoords('not a url'), null);
});
