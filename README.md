# google-photos-gcj-fix

A small Tampermonkey userscript for Google Photos. Photos taken in mainland China store WGS-84 coordinates, while the map there is drawn in GCJ-02, so the map link and the marker can land a few hundred metres away from the actual spot. This script shifts them before they are used.

一种尝试

## Install

Add `dist/google-photos-gcj-fix.user.js` to Tampermonkey, then open a photo with location data on photos.google.com. It runs only on that site and makes no network requests.

## Notes

Map links get the full GCJ-02 offset. Markers use the same offset by default; if they overshoot on your page, lower `LAT_FACTOR` and `LNG_FACTOR` together in `src/main.js` and rebuild.

The last two sine terms in the usual GCJ-02 routine are divided by 30. Using 12 and 3 there is an easy mistake to make, and it gives an offset that looks reasonable but drifts in different directions depending on where you are. The code in `src/gcj02.js` uses 30.

Links written as `q=loc:lat,lng`, `q=lat,lng` or `query=lat,lng` are handled, including URL-encoded values and place labels. Points outside a rough China bounding box are left alone. Paths such as `/maps/place/...` and parameters like `ll` or `destination` are not touched.

## Source

`src/` has the source, `dist/` the built userscript, and `test/` the tests. `npm run build` builds it, `npm test` runs the tests. MIT.
