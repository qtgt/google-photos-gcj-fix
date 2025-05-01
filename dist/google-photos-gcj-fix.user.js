// ==UserScript==
// @name         Google Photos GCJ-02 Fix
// @namespace    http://tampermonkey.net/
// @version      3.0.0
// @description  Corrects GCJ-02 offsets for Google Photos map links and markers
// @author       google-photos-gcj-fix contributors
// @match        https://photos.google.com/*
// @run-at       document-idle
// @grant        none
// @license      MIT
// ==/UserScript==
(() => {
  // src/gcj02.js
  var PI = Math.PI;
  var SEMI_MAJOR_AXIS = 6378245;
  var ECCENTRICITY_SQUARED = 0.006693421622965943;
  var DEFAULT_DECIMALS = 7;
  function isValidCoordinate(lat, lng) {
    return typeof lat === "number" && typeof lng === "number" && Number.isFinite(lat) && Number.isFinite(lng) && lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180;
  }
  function outOfChina(lat, lng) {
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return true;
    return lng < 72.004 || lng > 137.8347 || lat < 0.8293 || lat > 55.8271;
  }
  function transformLat(x, y) {
    let ret = -100 + 2 * x + 3 * y + 0.2 * y * y + 0.1 * x * y + 0.2 * Math.sqrt(Math.abs(x));
    ret += (20 * Math.sin(6 * x * PI) + 20 * Math.sin(2 * x * PI)) * 2 / 3;
    ret += (20 * Math.sin(y * PI) + 40 * Math.sin(y / 3 * PI)) * 2 / 3;
    ret += (160 * Math.sin(y / 12 * PI) + 320 * Math.sin(y * PI / 30)) * 2 / 3;
    return ret;
  }
  function transformLng(x, y) {
    let ret = 300 + x + 2 * y + 0.1 * x * x + 0.1 * x * y + 0.1 * Math.sqrt(Math.abs(x));
    ret += (20 * Math.sin(6 * x * PI) + 20 * Math.sin(2 * x * PI)) * 2 / 3;
    ret += (20 * Math.sin(x * PI) + 40 * Math.sin(x / 3 * PI)) * 2 / 3;
    ret += (150 * Math.sin(x / 12 * PI) + 300 * Math.sin(x / 30 * PI)) * 2 / 3;
    return ret;
  }
  function getGcjDelta(lat, lng) {
    if (!isValidCoordinate(lat, lng) || outOfChina(lat, lng)) return [0, 0];
    let dLat = transformLat(lng - 105, lat - 35);
    let dLng = transformLng(lng - 105, lat - 35);
    const radLat = lat / 180 * PI;
    let magic = Math.sin(radLat);
    magic = 1 - ECCENTRICITY_SQUARED * magic * magic;
    const sqrtMagic = Math.sqrt(magic);
    dLat = dLat * 180 / (SEMI_MAJOR_AXIS * (1 - ECCENTRICITY_SQUARED) / (magic * sqrtMagic) * PI);
    dLng = dLng * 180 / (SEMI_MAJOR_AXIS / sqrtMagic * Math.cos(radLat) * PI);
    return [dLat, dLng];
  }
  function wgs84ToGcj02(lat, lng) {
    const [dLat, dLng] = getGcjDelta(lat, lng);
    return [lat + dLat, lng + dLng];
  }
  function formatCoord(value, decimals = DEFAULT_DECIMALS) {
    if (!Number.isFinite(value)) {
      throw new TypeError(`formatCoord expects a finite number, got ${value}`);
    }
    let text = value.toFixed(decimals);
    if (text.includes(".")) {
      text = text.replace(/0+$/, "").replace(/\.$/, "");
    }
    return text === "-0" ? "0" : text;
  }
  function roundCoord(value, decimals = DEFAULT_DECIMALS) {
    return Number(formatCoord(value, decimals));
  }

  // src/link.js
  var COORD_QUERY_KEYS = Object.freeze(["q", "query"]);
  var GOOGLE_HOST_RE = /^(?:[a-z0-9-]+\.)*google\.(?:[a-z]{2,3}|com\.[a-z]{2}|co\.[a-z]{2})$/i;
  var LOC_RE = /^loc:\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)([\s\S]*)$/;
  var PAIR_RE = /^\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*$/;
  var LABEL_RE = /^\([\s\S]*\)$/;
  function toUrl(href) {
    if (typeof href !== "string" || href.length === 0) return null;
    try {
      return new URL(href);
    } catch {
      return null;
    }
  }
  function looksLikeGoogleMapsHref(href) {
    return typeof href === "string" && /google/i.test(href) && /maps/i.test(href);
  }
  function isGoogleMapsUrl(url) {
    if (!url || typeof url.hostname !== "string") return false;
    if (url.protocol !== "https:" && url.protocol !== "http:") return false;
    const host = url.hostname.toLowerCase();
    if (!GOOGLE_HOST_RE.test(host)) return false;
    return host.startsWith("maps.") || url.pathname === "/maps" || url.pathname.startsWith("/maps/");
  }
  function parseCoordValue(value) {
    if (typeof value !== "string") return null;
    const loc = LOC_RE.exec(value);
    if (loc) {
      const lat = Number(loc[1]);
      const lng = Number(loc[2]);
      if (!isValidCoordinate(lat, lng)) return null;
      const suffix = loc[3].trim();
      if (suffix !== "" && !LABEL_RE.test(suffix)) return null;
      return { lat, lng, prefix: "loc:", suffix };
    }
    const pair = PAIR_RE.exec(value);
    if (pair) {
      const lat = Number(pair[1]);
      const lng = Number(pair[2]);
      if (!isValidCoordinate(lat, lng)) return null;
      return { lat, lng, prefix: "", suffix: "" };
    }
    return null;
  }
  function extractMapsLinkCoords(href) {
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
    if (Math.abs(lat - parsed.lat) < 1e-12 && Math.abs(lng - parsed.lng) < 1e-12) {
      return null;
    }
    return `${parsed.prefix}${formatCoord(lat)},${formatCoord(lng)}${parsed.suffix}`;
  }
  function correctMapsLink(href, transform = wgs84ToGcj02) {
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

  // src/marker.js
  var NUMBER_RE = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/;
  function parseStrictNumber(text) {
    const trimmed = text.trim();
    if (!NUMBER_RE.test(trimmed)) return null;
    const value = Number(trimmed);
    return Number.isFinite(value) ? value : null;
  }
  function parseMarkerPosition(position) {
    if (typeof position !== "string") return null;
    const parts = position.split(",");
    if (parts.length !== 2 && parts.length !== 3) return null;
    const lat = parseStrictNumber(parts[0]);
    const lng = parseStrictNumber(parts[1]);
    if (lat === null || lng === null || !isValidCoordinate(lat, lng)) return null;
    let altitudeSuffix = "";
    if (parts.length === 3) {
      const altitudeRaw = parts[2].trim();
      if (parseStrictNumber(altitudeRaw) === null) return null;
      altitudeSuffix = `,${altitudeRaw}`;
    }
    return { lat, lng, altitudeSuffix };
  }
  function correctMarkerPosition(position, options = {}) {
    const latFactor = options.latFactor ?? 1;
    const lngFactor = options.lngFactor ?? 1;
    if (!Number.isFinite(latFactor) || !Number.isFinite(lngFactor)) return null;
    if (latFactor === 0 && lngFactor === 0) return null;
    const parsed = parseMarkerPosition(position);
    if (!parsed) return null;
    const [dLat, dLng] = getGcjDelta(parsed.lat, parsed.lng);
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
      lng: roundedLng
    };
  }

  // src/app.js
  var DEFAULT_LAT_FACTOR = 1;
  var DEFAULT_LNG_FACTOR = 1;
  var COORD_EPSILON = 1e-6;
  var ANCHOR_SELECTOR = "a[href]";
  var MARKER_SELECTOR = "gmp-advanced-marker[position]";
  var OBSERVER_OPTIONS = {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ["position", "href"]
  };
  function sameCoords(a, b) {
    return Math.abs(a.lat - b.lat) <= COORD_EPSILON && Math.abs(a.lng - b.lng) <= COORD_EPSILON;
  }
  function finiteOr(value, fallback) {
    return typeof value === "number" && Number.isFinite(value) ? value : fallback;
  }
  function createGcjFix(options = {}) {
    const doc = options.document;
    if (!doc) throw new TypeError("createGcjFix: options.document is required");
    const view = doc.defaultView || globalThis;
    const latFactor = finiteOr(options.latFactor, DEFAULT_LAT_FACTOR);
    const lngFactor = finiteOr(options.lngFactor, DEFAULT_LNG_FACTOR);
    const MutationObserverCtor = options.MutationObserver || view.MutationObserver;
    const requestFrame = typeof options.requestFrame === "function" ? options.requestFrame : (callback) => {
      if (typeof view.requestAnimationFrame === "function") {
        return view.requestAnimationFrame(callback);
      }
      return setTimeout(callback, 0);
    };
    const applied = /* @__PURE__ */ new WeakMap();
    let observer = null;
    let active = false;
    let scheduled = false;
    function correctLink(link) {
      const href = link.href;
      if (!looksLikeGoogleMapsHref(href)) return;
      const current = extractMapsLinkCoords(href);
      if (!current) return;
      const previous = applied.get(link);
      if (previous && previous.type === "link" && sameCoords(previous, current)) return;
      const correctedHref = correctMapsLink(href, wgs84ToGcj02);
      if (!correctedHref) return;
      const result = extractMapsLinkCoords(correctedHref);
      if (!result) return;
      applied.set(link, { type: "link", lat: result.lat, lng: result.lng });
      link.href = correctedHref;
    }
    function correctMarker(marker) {
      const rawPosition = marker.getAttribute("position");
      const current = parseMarkerPosition(rawPosition);
      if (!current) return;
      const previous = applied.get(marker);
      if (previous && previous.type === "marker" && sameCoords(previous, current)) return;
      const corrected = correctMarkerPosition(rawPosition, { latFactor, lngFactor });
      if (!corrected) return;
      applied.set(marker, { type: "marker", lat: corrected.lat, lng: corrected.lng });
      marker.setAttribute("position", corrected.position);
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
      if (typeof MutationObserverCtor === "function") {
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

  // src/main.js
  var LAT_FACTOR = 1;
  var LNG_FACTOR = 1;
  createGcjFix({
    document,
    latFactor: LAT_FACTOR,
    lngFactor: LNG_FACTOR
  }).start();
})();
