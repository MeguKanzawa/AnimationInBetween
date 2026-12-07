// Scene data model. Plain objects, so a scene saves to JSON with no extra work.
//
// scene  = { width, height, fps, frameCount, background, shapes: [shape] }
// shape  = { id, name, type: 'circle' | 'rect', base: {props}, keyframes: [key] }
// key    = { frame, props: {partial props}, ease }
//
// Frames are 0-based internally. The UI shows them 1-based, like an exposure sheet.

import { sampleShape } from './interpolate.js';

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