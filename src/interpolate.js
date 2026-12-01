// Interpolation: given keyframes, compute any property at any frame.
// This is the "inbetweening" engine for the vector stage of the project.

import { resolveEasing } from './easing.js';

export const lerp = (a, b, t) => a + (b - a) * t;

export function parseHex(hex) {
  let h = hex.replace('#', '');
  if (h.length === 3) h = h.split('').map((c) => c + c).join('');
  const n = parseInt(h, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function toHex([r, g, b]) {
  const clamp = (v) => Math.max(0, Math.min(255, Math.round(v)));
  return '#' + [r, g, b].map((v) => clamp(v).toString(16).padStart(2, '0')).join('');
}

// RGB interpolation. Good enough to start; perceptual spaces (OKLab) look nicer.
// Upgrading this is a nice small task: see ROADMAP.md, milestone 3.
export function lerpColor(a, b, t) {
  const ca = parseHex(a);
  const cb = parseHex(b);
  return toHex(ca.map((v, i) => lerp(v, cb[i], t)));
}

const isColor = (v) => typeof v === 'string' && v.startsWith('#');

export function interpolateValue(a, b, t) {
  if (typeof a === 'number' && typeof b === 'number') return lerp(a, b, t);
  if (isColor(a) && isColor(b)) return lerpColor(a, b, t);
  // Anything else (strings, booleans) can't be blended, so it switches at the next key.
  return t < 1 ? a : b;
}

// Each property is its own track: a keyframe only affects the properties it sets.
// So you can key `x` at frames 0 and 48, and `y` at a dozen frames in between.
// `keyframes` must be sorted by frame (scene.js keeps them sorted).
export function sampleProperty(keyframes, prop, frame) {
  let prev = null;
  let next = null;
  for (const key of keyframes) {
    if (!(prop in key.props)) continue;
    if (key.frame <= frame) prev = key;
    else {
      next = key;
      break;
    }
  }

  if (!prev && !next) return undefined;
  if (!prev) return next.props[prop];
  if (!next) return prev.props[prop];

  const t = (frame - prev.frame) / (next.frame - prev.frame);
  // The easing lives on the keyframe where a segment starts.
  const eased = resolveEasing(prev.ease)(t);
  return interpolateValue(prev.props[prop], next.props[prop], eased);
}

export function keyedProperties(keyframes) {
  const props = new Set();
  for (const key of keyframes) for (const p of Object.keys(key.props)) props.add(p);
  return props;
}

// The full state of one shape at one frame: base values overridden by keyframed tracks.
export function sampleShape(shape, frame) {
  const state = { ...shape.base };
  for (const prop of keyedProperties(shape.keyframes)) {
    const value = sampleProperty(shape.keyframes, prop, frame);
    if (value !== undefined) state[prop] = value;
  }
  return state;
}
