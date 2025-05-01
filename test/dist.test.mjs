import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { JSDOM } from 'jsdom';

import { formatCoord, wgs84ToGcj02 } from '../src/gcj02.js';

const pkg = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));
const code = await readFile(new URL('../dist/google-photos-gcj-fix.user.js', import.meta.url), 'utf8');

const RAW = '39.9042,116.4074';
const [GCJ_LAT, GCJ_LNG] = wgs84ToGcj02(39.9042, 116.4074);
const FULL = `${formatCoord(GCJ_LAT)},${formatCoord(GCJ_LNG)}`;

async function waitFor(predicate, timeoutMs = 1000) {
  const start = Date.now();
  while (!predicate() && Date.now() - start < timeoutMs) {
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
}

test('dist bundle starts with a complete userscript metadata block', () => {
  assert.ok(code.startsWith('// ==UserScript==\n'), 'metadata block must be the first thing in the file');

  const end = code.indexOf('// ==/UserScript==');
  assert.ok(end > 0, 'metadata block must be closed');
  const meta = code.slice(0, end);

  assert.match(meta, new RegExp(`// @version\\s+${pkg.version.replaceAll('.', '\\.')}`));
  assert.match(meta, /\/\/ @name\s+Google Photos GCJ-02 Fix/);
  assert.match(meta, /\/\/ @match\s+https:\/\/photos\.google\.com\/\*/);
  assert.match(meta, /\/\/ @run-at\s+document-idle/);
  assert.match(meta, /\/\/ @grant\s+none/);
  assert.doesNotMatch(meta, /__VERSION__/);
});

test('dist bundle is self-contained (no ESM import/export statements)', () => {
  assert.doesNotMatch(code, /^\s*import\s.+from\s/m);
  assert.doesNotMatch(code, /^\s*export\s/m);
  assert.doesNotMatch(code, /__VERSION__/);
});

test('dist bundle corrects initial links and markers when evaluated in a page', () => {
  const html = `
    <a id="link" href="https://www.google.com/maps?q=loc:${RAW}&amp;z=15">map</a>
    <gmp-advanced-marker id="marker" position="${RAW}"></gmp-advanced-marker>
  `;
  const dom = new JSDOM(`<!doctype html><html><body>${html}</body></html>`, {
    url: 'https://photos.google.com/',
    runScripts: 'outside-only',
    pretendToBeVisual: true,
  });

  dom.window.eval(code);

  const doc = dom.window.document;
  const link = doc.getElementById('link');
  const url = new dom.window.URL(link.href);
  assert.equal(url.searchParams.get('q'), `loc:${FULL}`);
  assert.equal(url.searchParams.get('z'), '15');
  assert.equal(doc.getElementById('marker').getAttribute('position'), FULL);

  dom.window.close();
});

test('dist bundle keeps working through dynamic DOM updates', async () => {
  const dom = new JSDOM('<!doctype html><html><body></body></html>', {
    url: 'https://photos.google.com/',
    runScripts: 'outside-only',
    pretendToBeVisual: true,
  });

  dom.window.eval(code);
  const doc = dom.window.document;

  const marker = doc.createElement('gmp-advanced-marker');
  marker.setAttribute('position', RAW);
  doc.body.appendChild(marker);

  await waitFor(() => marker.getAttribute('position') === FULL);
  assert.equal(marker.getAttribute('position'), FULL);

  // A page re-render writing the raw position back is corrected again.
  marker.setAttribute('position', RAW);
  await waitFor(() => marker.getAttribute('position') === FULL);
  assert.equal(marker.getAttribute('position'), FULL);

  dom.window.close();
});
