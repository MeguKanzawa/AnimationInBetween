// The properties panel's logic: which fields exist, how typed text becomes a value,
// and whether a property is keyed on a frame. Pure, no DOM, so it's tested in Node;
// main.js only wires it to the inputs.

import { MIN_SCALE } from './handles.js';
import { parseHex, toHex } from './interpolate.js';

// Every field in the panel. `minAbs` keeps a scale away from zero (at 0 the shape has no
// area and could never be clicked again), the same limit the scale handles use.
export const PROPS = {
  x: { label: 'X', kind: 'number' },
  y: { label: 'Y', kind: 'number' },
  scaleX: { label: 'Scale X', kind: 'number', minAbs: MIN_SCALE },
  scaleY: { label: 'Scale Y', kind: 'number', minAbs: MIN_SCALE },
  rotation: { label: 'Rotation', kind: 'number' },
  fill: { label: 'Fill', kind: 'color' },
};

const HEX_COLOR = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i;

// Typed text -> the value to key, or null if the text isn't a valid value for `prop`.
export function parsePropInput(prop, text) {
  const spec = PROPS[prop];
  if (!spec || typeof text !== 'string') return null;
  const t = text.trim();

  if (spec.kind === 'color') {
    // Only hex, since that's all lerpColor can blend. Always returned as lowercase
    // #rrggbb, which is also the only format <input type="color"> accepts.
    return HEX_COLOR.test(t) ? toHex(parseHex(t)) : null;
  }

  // Number('') and Number('  ') are 0, so an emptied field would silently key 0. Reject it.
  if (t === '') return null;
  const n = Number(t);
  if (!Number.isFinite(n)) return null; // 'abc' (NaN), 'Infinity'

  // Too close to zero: push it out to the limit, keeping the sign so a flipped shape stays flipped.
  if (spec.minAbs && Math.abs(n) < spec.minAbs) return n < 0 ? -spec.minAbs : spec.minAbs;
  return n;
}

// How `prop` is animated at `frame`, for the panel's key indicator:
//   'key'     - a key on this frame sets this property (editing changes that key)
//   'between' - the property is animated, but not keyed on this frame (editing adds a key)
//   'base'    - never keyed: the shape's base value (editing adds its first key)
// Tracks are per property: a key on this frame that doesn't include `prop` doesn't count.
// The box's key on frame 0 sets rotation and fill, not x.
export function keyState(shape, prop, frame) {
  const key = shape.keyframes.find((k) => k.frame === frame);
  if (key && prop in key.props) return 'key';
  if (shape.keyframes.some((k) => prop in k.props)) return 'between';
  return 'base';
}

// Numbers for display: at most 2 decimals, and no trailing zeros, so 1.1500000000000001
// shows as 1.15 and 300 as 300 (not 300.00).
export function formatNumber(v) {
  return typeof v === 'number' && Number.isFinite(v) ? String(+v.toFixed(2)) : '';
}

// A fill for <input type="color">, which shows black (and warns) for anything but lowercase
// #rrggbb. Values sampled between keys already are; values stored on a key might be '#ABC'.
export function toColorInputValue(hex) {
  return parsePropInput('fill', hex) ?? '#000000';
}
