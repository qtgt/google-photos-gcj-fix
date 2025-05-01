import { createGcjFix } from './app.js';

// Marker multipliers. 1.0 applies the full GCJ-02 offset, the same as links.
// If markers overshoot on your page, lower both values together (for example
// to 0.5). If they still fall short in the same direction, raise them a little.
// Map links always use the full offset and ignore these values.
// Run `npm run build` after changing them.
const LAT_FACTOR = 1.0;
const LNG_FACTOR = 1.0;

createGcjFix({
  document,
  latFactor: LAT_FACTOR,
  lngFactor: LNG_FACTOR,
}).start();
