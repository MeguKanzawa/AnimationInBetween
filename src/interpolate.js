// Interpolation: given keyframes, compute any property at any frame.
// This is the "inbetweening" engine for the vector stage of the project.

import { resolveEasing } from './easing.js';

// Lerp = linear intropolation, in RGB, blends 2 colors by linearly interpolating
// their RGB channels independently between a start color and an end color based on 
// blend factor t (in range 0-1 usually)

// General linear interpolation for any two numbers: a + (b - a) * t. 
// At t = 0 you get a, at t = 1 you get b, at t = 0.5 you get the halfway point. 
// It's used for every numeric property, including x, y, rotation, and scale. 
// The ball's bounce and the box's rotation both go through it. Colors use it too, 
// but only indirectly, one channel at a time.
export const lerp = (a, b, t) => a + (b - a) * t;
export const angleDelta = (a, b) => ((b - a) % 360 + 540) % 360 - 180;
export const shortcutRotation = (a, b, t) => a + angleDelta(a, b) * t;

// It takes a hex string like "#e8a93b" (or the short form "#f00") and 
// returns an array of three numbers from 0 to 255, like [232, 169, 59]. 
// The bit-shifting line (n >> 16 & 255) pulls the red, green, and blue 
// bytes out of the single number the hex string represents.
export function parseHex(hex) {
  let h = hex.replace('#', '');
  if (h.length === 3) h = h.split('').map((c) => c + c).join('');
  const n = parseInt(h, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

// takes an [r, g, b] array and returns a hex string. 
// It also rounds and clamps each channel to 0–255, 
// which matters because easings like easeOutBack overshoot 
// and can produce values like 263 or -4.
export function toHex([r, g, b]) {
  const clamp = (v) => Math.max(0, Math.min(255, Math.round(v)));
  return '#' + [r, g, b].map((v) => clamp(v).toString(16).padStart(2, '0')).join('');
}

// RGB interpolation. Good enough to start; perceptual spaces (OKLab) look nicer.
// Upgrading this is a nice small task: see ROADMAP.md, milestone 3.

// parses both hex colors into [r, g, b] arrays, runs lerp on each channel separately, 
// then converts the result back into hex at the end. So it goes from hex to numbers, 
// does the math on the numbers, and returns hex. That last step is why toHex exists.
export function lerpColor(a, b, t) {
  const ca = parseHex(a);
  const cb = parseHex(b);
  return toHex(ca.map((v, i) => lerp(v, cb[i], t)));
}

const isColor = (v) => typeof v === 'string' && v.startsWith('#');

// Numbers go to lerp, colors go to lerpColor, and anything else (a string like a font name, 
// or a boolean) can't be blended, so it just switches from a to b when the next keyframe arrives. 
// Also note that this function doesn't do easing. It receives a t that's already been eased.
export function interpolateValue(a, b, t) {
  if (typeof a === 'number' && typeof b === 'number') return lerp(a, b, t);
  if (isColor(a) && isColor(b)) return lerpColor(a, b, t);
  // Anything else (strings, booleans) can't be blended, so it switches at the next key.
  return t < 1 ? a : b;
}

function easeFor(key, prop) {
  const e = key.ease;
  if (e && typeof e === 'object' && !Array.isArray(e)) return e[prop] ?? e.default ?? 'linear';
  return e
}

// Each property is its own track: a keyframe only affects the properties it sets.
// So you can key `x` at frames 0 and 48, and `y` at a dozen frames in between.
// `keyframes` must be sorted by frame (scene.js keeps them sorted).

// find two keyframes: the last one at or before the current frame that sets this 
// property (prev), and the first one after it that sets it (next). It skips keyframes 
// that don't mention the property, which is what makes each property its own track. 
// The if statements handle edge cases rather than errors: if no keyframe sets the property, 
// it returns undefined; before the first key it holds the first value; after the last key 
// it holds the last value. Only then does it compute t, apply prev's easing, and call interpolateValue.
export function sampleProperty(keyframes, prop, frame, rotationMode='default') {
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
  const eased = resolveEasing(easeFor(prev, prop))(t);
  if (prop === 'rotation' && rotationMode === 'short') return shortcutRotation(prev.props[prop], next.props[prop], eased);
  return interpolateValue(prev.props[prop], next.props[prop], eased);
}

// returns property names, not keyframes. For the ball, it returns a Set like {"y", 
// "scaleX", "scaleY"}, the names of every property that appears in any of its keyframes. 
// It answers the question "which tracks does this shape have?"
export function keyedProperties(keyframes) {
  const props = new Set();
  for (const key of keyframes) for (const p of Object.keys(key.props)) props.add(p);
  return props;
}

// The full state of one shape at one frame: base values overridden by keyframed tracks.

// it starts from a copy of shape.base (the default values), then for each name from keyedProperties, 
// it asks sampleProperty for the value at this frame and overwrites the default. 
// Properties that are never keyed, like the ball's radius, keep their base value.
export function sampleShape(shape, frame) {
  const state = { ...shape.base };
  for (const prop of keyedProperties(shape.keyframes)) {
    const value = sampleProperty(shape.keyframes, prop, frame, shape.base.rotationMode);
    if (value !== undefined) state[prop] = value;
  }
  return state;
}
