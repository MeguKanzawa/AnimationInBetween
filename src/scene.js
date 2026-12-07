// Scene data model. Plain objects, so a scene saves to JSON with no extra work.
//
// scene  = { width, height, fps, frameCount, background, shapes: [shape] }
// shape  = { id, name, type: 'circle' | 'rect', base: {props}, keyframes: [key] }
// key    = { frame, props: {partial props}, ease }
//
// Frames are 0-based internally. The UI shows them 1-based, like an exposure sheet.

import { sampleShape, keyedProperties } from './interpolate.js';

export const DEFAULT_PROPS = {
  x: 0,
  y: 0,
  width: 100, // rect
  height: 100, // rect
  radius: 50, // circle
  cornerRadius: 0, // rect
  scaleX: 1,
  scaleY: 1,
  rotation: 0, // degrees
  opacity: 1,
  fill: '#2b2f36',
};

let nextId = 1;

function normalizeKeys(keys) {
  return keys
    .map((k) => ({ frame: k.frame, props: { ...k.props }, ease: k.ease ?? 'linear' }))
    .sort((a, b) => a.frame - b.frame);
}

export function createShape({ id, name, type = 'rect', base = {}, keyframes = [] } = {}) {
  return {
    id: id ?? `shape-${nextId++}`,
    name: name ?? type,
    type,
    base: { ...DEFAULT_PROPS, ...base },
    keyframes: normalizeKeys(keyframes),
  };
}

export function createScene({
  width = 960,
  height = 540,
  fps = 24,
  frameCount = 48,
  background = '#fbfcfd',
  shapes = [],
} = {}) {
  return { width, height, fps, frameCount, background, shapes };
}

// Add or merge a keyframe. Merging matters: keying `y` on frame 12 shouldn't erase `scaleY` there.
export function setKeyframe(shape, frame, props, ease) {
  let key = shape.keyframes.find((k) => k.frame === frame);
  if (!key) {
    key = { frame, props: {}, ease: ease ?? 'linear' };
    shape.keyframes.push(key);
    shape.keyframes.sort((a, b) => a.frame - b.frame);
  }
  Object.assign(key.props, props);
  if (ease) key.ease = ease;
  return key;
}

// Whether the shape can look different on different frames. With no keys, or keys on one
// frame only, every frame samples the same values (a single key holds before and after),
// so onion skin ghosts would be identical copies drawn on top of the shape.
export function isAnimated(shape) {
  return new Set(shape.keyframes.map((k) => k.frame)).size > 1;
}

export function removeKeyframe(shape, frame) {
  const i = shape.keyframes.findIndex((k) => k.frame === frame);
  if (i >= 0) shape.keyframes.splice(i, 1);
  return i >= 0;
}

export function sampleScene(scene, frame) {
  return scene.shapes.map((shape) => ({ shape, state: sampleShape(shape, frame) }));
}

export function serializeScene(scene) {
  return JSON.stringify(scene, null, 2);
}

export function loadScene(json) {
  const data = typeof json === 'string' ? JSON.parse(json) : json;
  return createScene({ ...data, shapes: (data.shapes ?? []).map(createShape) });
}

export function findSegment(shape, frame) {
  let from = null;
  let to = null;
  for (const key of shape.keyframes) {
    if (key.frame <= frame) from = key;
    else {
      to = key;
      break;
    }
  }
  if (from === null || to === null) { return null }
  return {from, to}
}

// ---- Adding shapes -----------------------------------------------------------------

// An id no shape in the scene has yet: 'circle-1', then 'circle-2', ...
// createShape's own counter (nextId) can't be used: it starts at 1 on every page load and
// knows nothing about the ids in a loaded scene, so it could hand out one that's taken.
export function uniqueId(scene, prefix) {
  const taken = new Set(scene.shapes.map((s) => s.id));
  let n = 1;
  while (taken.has(`${prefix}-${n}`)) n++;
  return `${prefix}-${n}`;
}

// A display name for the dope sheet: 'Circle', then 'Circle 2', 'Circle 3', ...
export function uniqueName(scene, base) {
  const taken = new Set(scene.shapes.map((s) => s.name));
  if (!taken.has(base)) return base;
  let n = 2;
  while (taken.has(`${base} ${n}`)) n++;
  return `${base} ${n}`;
}

// ---- Keys ----------------------------------------------------------------------------

// Adds a key on `frame` that holds the pose already there (a "set key" button):
//   - which properties: every one the shape already animates, or x and y if it has no keys;
//   - values: sampled at `frame`, so the frame looks exactly the same afterwards;
//   - ease: copied from the segment being split, so an eased segment doesn't turn half
//     linear. Splitting an ease-in-out still gives two ease-in-outs (it slows down in the
//     middle); real tools have the same issue, which is why animators key poses first.
export function keyAllAt(shape, frame) {
  const tracked = [...keyedProperties(shape.keyframes)];
  const props = tracked.length > 0 ? tracked : ['x', 'y'];
  const state = sampleShape(shape, frame);
  const values = Object.fromEntries(props.map((p) => [p, state[p]]));
  const ease = findSegment(shape, frame)?.from.ease;
  // A copy: a bezier array or per-property object must not be shared by two keys.
  return setKeyframe(shape, frame, values, ease === undefined ? undefined : JSON.parse(JSON.stringify(ease)));
}

// Moves the key on `from` to `to`, keeping its values and ease. Returns false (and changes
// nothing) if there's no key on `from`, `to` isn't a frame, or another key is already on
// `to`: two keys on one frame would make the timing ambiguous.
export function moveKeyframe(shape, from, to) {
  const key = shape.keyframes.find((k) => k.frame === from);
  if (!key || !Number.isInteger(to) || to < 0) return false;
  if (to === from) return true;
  if (shape.keyframes.some((k) => k.frame === to)) return false;
  key.frame = to;
  shape.keyframes.sort((a, b) => a.frame - b.frame);
  return true;
}

// How far the key on `frame` may be dragged: strictly between its neighbours (so keys
// never swap order or land on each other) and inside the timeline. null if there's no key.
export function retimeRange(shape, frame, frameCount) {
  const i = shape.keyframes.findIndex((k) => k.frame === frame);
  if (i < 0) return null;
  const prev = shape.keyframes[i - 1];
  const next = shape.keyframes[i + 1];
  return {
    min: prev ? prev.frame + 1 : 0,
    max: Math.min(next ? next.frame - 1 : Infinity, frameCount - 1),
  };
}
