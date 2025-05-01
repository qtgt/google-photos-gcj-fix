import assert from 'node:assert/strict';
import test from 'node:test';
import { JSDOM } from 'jsdom';

import { createGcjFix } from '../src/app.js';
import { formatCoord, getGcjDelta, wgs84ToGcj02 } from '../src/gcj02.js';

const RAW = '39.9042,116.4074';
const RAW_LINK = `https://www.google.com/maps?q=loc:${RAW}&z=15`;
const RAW_LINK_ATTR = RAW_LINK.replaceAll('&', '&amp;');

const [DLAT, DLNG] = getGcjDelta(39.9042, 116.4074);
const FULL = `${formatCoord(39.9042 + DLAT)},${formatCoord(116.4074 + DLNG)}`;
const FULL_LOC = `loc:${FULL}`;
const HALF = `${formatCoord(39.9042 + DLAT * 0.5)},${formatCoord(116.4074 + DLNG * 0.5)}`;

const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

function setup(html = '', options = {}) {
  const dom = new JSDOM(`<!doctype html><html><body>${html}</body></html>`, {
    url: 'https://photos.google.com/',
    pretendToBeVisual: true,
  });

  const frames = [];
  const fix = createGcjFix({
    document: dom.window.document,
    // Manual frame queue so tests are deterministic and can inspect coalescing.
    requestFrame: (callback) => {
      frames.push(callback);
      return frames.length;
    },
    ...options,
  });

  const flush = () => {
    while (frames.length > 0) frames.shift()();
  };

  const settle = async () => {
    await tick();
    flush();
    await tick();
    flush();
  };

  return { dom, doc: dom.window.document, fix, frames, flush, settle };
}

const defaultHtml = `
  <a id="link" href="${RAW_LINK_ATTR}">map</a>
  <gmp-advanced-marker id="marker" position="${RAW}"></gmp-advanced-marker>
`;

function qOf(link, key = 'q') {
  return new URL(link.href).searchParams.get(key);
}

test('start() corrects initial links with 100% GCJ-02 and markers with full GCJ-02 by default', () => {
  const { dom, doc, fix } = setup(defaultHtml);
  fix.start();

  const link = doc.getElementById('link');
  assert.equal(qOf(link), FULL_LOC);
  assert.equal(new URL(link.href).searchParams.get('z'), '15');

  const marker = doc.getElementById('marker');
  assert.equal(marker.getAttribute('position'), FULL);

  dom.window.close();
});

test('marker factors are configurable', () => {
  const { dom, doc, fix } = setup(defaultHtml, { latFactor: 0.5, lngFactor: 0.5 });
  fix.start();

  assert.equal(doc.getElementById('marker').getAttribute('position'), HALF);
  // Links are never affected by marker factors.
  assert.equal(qOf(doc.getElementById('link')), FULL_LOC);

  dom.window.close();
});

test('zero marker factors leave markers untouched while links are still corrected', () => {
  const { dom, doc, fix } = setup(defaultHtml, { latFactor: 0, lngFactor: 0 });
  fix.start();

  assert.equal(doc.getElementById('marker').getAttribute('position'), RAW);
  assert.equal(qOf(doc.getElementById('link')), FULL_LOC);

  dom.window.close();
});

test('non-finite marker factors fall back to the defaults', () => {
  const { dom, doc, fix } = setup(defaultHtml, { latFactor: Number.NaN, lngFactor: Number.POSITIVE_INFINITY });
  fix.start();

  assert.equal(doc.getElementById('marker').getAttribute('position'), FULL);

  dom.window.close();
});

test('its own attribute writes do not trigger a second correction', async () => {
  const { dom, doc, fix, settle } = setup(defaultHtml);
  fix.start();

  const link = doc.getElementById('link');
  const marker = doc.getElementById('marker');
  const firstHref = link.href;
  const firstPosition = marker.getAttribute('position');

  // Repeated scans plus the MutationObserver records from our own writes.
  fix.run();
  fix.run();
  fix.start(); // idempotent
  await settle();

  assert.equal(link.href, firstHref);
  assert.equal(marker.getAttribute('position'), firstPosition);

  dom.window.close();
});

test('a re-encoded copy of the corrected link is not shifted twice', async () => {
  const { dom, doc, fix, settle } = setup(defaultHtml);
  fix.start();

  const link = doc.getElementById('link');
  const correctedHref = link.href;
  const decodedHref = decodeURIComponent(correctedHref);
  assert.notEqual(decodedHref, correctedHref);

  link.setAttribute('href', decodedHref);
  await settle();

  assert.equal(qOf(link), FULL_LOC);

  dom.window.close();
});

test('elements reset by the page to their original coordinates are corrected again', async () => {
  const { dom, doc, fix, settle } = setup(defaultHtml);
  fix.start();

  const link = doc.getElementById('link');
  const marker = doc.getElementById('marker');

  // Simulate a Google Photos re-render writing the raw WGS-84 values back.
  link.setAttribute('href', RAW_LINK);
  marker.setAttribute('position', RAW);
  await settle();

  assert.equal(qOf(link), FULL_LOC);
  assert.equal(marker.getAttribute('position'), FULL);

  // A second reset (via properties this time) must also be handled.
  link.href = RAW_LINK;
  marker.setAttribute('position', RAW);
  await settle();

  assert.equal(qOf(link), FULL_LOC);
  assert.equal(marker.getAttribute('position'), FULL);

  dom.window.close();
});

test('a link pointing to a different raw location is corrected relative to the new location', async () => {
  const { dom, doc, fix, settle } = setup(defaultHtml);
  fix.start();

  const link = doc.getElementById('link');
  link.setAttribute('href', 'https://www.google.com/maps?q=loc:31.2304,121.4737&z=15');
  await settle();

  const [lat, lng] = wgs84ToGcj02(31.2304, 121.4737);
  assert.equal(qOf(link), `loc:${formatCoord(lat)},${formatCoord(lng)}`);

  dom.window.close();
});

test('supports plain q=, Maps URLs query=, labels and altitude markers', () => {
  const html = `
    <a id="plain" href="https://www.google.com/maps?q=${RAW}&amp;z=15">plain</a>
    <a id="query" href="https://www.google.com/maps/search/?api=1&amp;query=${RAW}">query</a>
    <a id="label" href="https://maps.google.com/?q=loc:${RAW}(Tiananmen)">label</a>
    <gmp-advanced-marker id="alt" position="${RAW},123.45"></gmp-advanced-marker>
  `;
  const { dom, doc, fix } = setup(html);
  fix.start();

  assert.equal(qOf(doc.getElementById('plain')), FULL);
  assert.equal(qOf(doc.getElementById('query'), 'query'), FULL);
  assert.equal(new URL(doc.getElementById('query').href).searchParams.get('api'), '1');
  assert.equal(qOf(doc.getElementById('label')), `${FULL_LOC}(Tiananmen)`);
  assert.equal(new URL(doc.getElementById('label').href).hostname, 'maps.google.com');
  assert.equal(doc.getElementById('alt').getAttribute('position'), `${FULL},123.45`);

  dom.window.close();
});

test('links outside China, invalid coordinates and non-target links are left untouched', () => {
  const tokyoLink = 'https://www.google.com/maps?q=loc:35.6762,139.6503';
  const html = `
    <a id="tokyo" href="${tokyoLink}">tokyo</a>
    <a id="bad" href="https://www.google.com/maps?q=loc:abc,def">bad</a>
    <a id="search" href="https://www.google.com/search?q=loc:${RAW}">search</a>
    <a id="other" href="https://example.com/maps?q=loc:${RAW}">other</a>
    <gmp-advanced-marker id="tokyo-marker" position="35.6762,139.6503"></gmp-advanced-marker>
    <gmp-advanced-marker id="bad-marker" position="not-a-coordinate"></gmp-advanced-marker>
  `;
  const { dom, doc, fix } = setup(html);
  fix.start();

  assert.equal(doc.getElementById('tokyo').getAttribute('href'), tokyoLink);
  assert.equal(doc.getElementById('bad').getAttribute('href'), 'https://www.google.com/maps?q=loc:abc,def');
  assert.equal(
    doc.getElementById('search').getAttribute('href'),
    `https://www.google.com/search?q=loc:${RAW}`,
  );
  assert.equal(
    doc.getElementById('other').getAttribute('href'),
    `https://example.com/maps?q=loc:${RAW}`,
  );
  assert.equal(doc.getElementById('tokyo-marker').getAttribute('position'), '35.6762,139.6503');
  assert.equal(doc.getElementById('bad-marker').getAttribute('position'), 'not-a-coordinate');

  dom.window.close();
});

test('dynamically inserted links and markers are corrected', async () => {
  const { dom, doc, fix, settle } = setup();
  fix.start();

  const link = doc.createElement('a');
  link.id = 'dynamic-link';
  link.href = RAW_LINK;
  doc.body.appendChild(link);

  const marker = doc.createElement('gmp-advanced-marker');
  marker.id = 'dynamic-marker';
  marker.setAttribute('position', RAW);
  doc.body.appendChild(marker);

  await settle();

  assert.equal(qOf(link), FULL_LOC);
  assert.equal(marker.getAttribute('position'), FULL);

  dom.window.close();
});

test('multiple DOM mutations in one frame are coalesced into a single correction pass', async () => {
  const { dom, doc, fix, frames, flush } = setup();
  fix.start();
  assert.equal(frames.length, 0);

  const first = doc.createElement('gmp-advanced-marker');
  first.setAttribute('position', RAW);
  const second = doc.createElement('gmp-advanced-marker');
  second.setAttribute('position', '31.2304,121.4737');
  doc.body.append(first, second);

  await tick();
  assert.equal(frames.length, 1, 'expected exactly one scheduled frame');

  flush();
  assert.equal(first.getAttribute('position'), FULL);
  assert.notEqual(second.getAttribute('position'), '31.2304,121.4737');

  dom.window.close();
});

test('stop() disconnects the observer and cancels pending scheduled work', async () => {
  const { dom, doc, fix, flush, settle } = setup(defaultHtml);
  fix.start();

  const link = doc.getElementById('link');
  const marker = doc.getElementById('marker');

  // Reset both, which schedules a frame through the observer.
  marker.setAttribute('position', RAW);
  link.setAttribute('href', RAW_LINK);
  await tick();

  fix.stop();
  flush();
  await settle();

  assert.equal(marker.getAttribute('position'), RAW);
  assert.equal(link.getAttribute('href'), RAW_LINK);

  // New nodes added after stop() must not be touched.
  const late = doc.createElement('gmp-advanced-marker');
  late.setAttribute('position', RAW);
  doc.body.appendChild(late);
  await settle();

  assert.equal(late.getAttribute('position'), RAW);

  dom.window.close();
});

test('start() can be called again after stop()', async () => {
  const { dom, doc, fix, settle } = setup(defaultHtml);
  fix.start();
  fix.stop();

  const marker = doc.getElementById('marker');
  marker.setAttribute('position', RAW);
  await settle();
  assert.equal(marker.getAttribute('position'), RAW);

  fix.start();
  assert.equal(marker.getAttribute('position'), FULL);

  // Observer is active again after restart.
  marker.setAttribute('position', RAW);
  await settle();
  assert.equal(marker.getAttribute('position'), FULL);

  dom.window.close();
});

test('createGcjFix requires a document', () => {
  assert.throws(() => createGcjFix(), TypeError);
  assert.throws(() => createGcjFix({}), TypeError);
});
