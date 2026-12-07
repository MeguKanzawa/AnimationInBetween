// Saving and opening scene files. Pure (no DOM), so it's tested in Node; main.js does the
// downloading, file pickers and messages.
//
// A file is the scene wrapped in an envelope:
//   { "format": "inbetween", "version": 1, "scene": { width, height, fps, ... } }
// `format` tells an Inbetween file apart from any other JSON; `version` lets a later
// milestone change the format and still open old files. A bare scene (what
// copy(inbetween.save()) gave you before files existed) is read as version 1.
//
// Opening never trusts the file: it might be hand-edited, from a newer version, or not
// ours at all. Anything wrong is rejected with a message that says WHERE (like
// "shapes[2].keyframes[0].frame must be a whole number, 0 or more"), and nothing is
// "fixed" quietly. Missing optional fields get the usual defaults from loadScene.

import { loadScene, DEFAULT_PROPS } from './scene.js';
import { easingNames } from './easing.js';

export const FORMAT = 'inbetween';
export const VERSION = 1;

// Bigger than any real scene; reading a huge file would freeze the page first.
export const MAX_FILE_BYTES = 5 * 1024 * 1024;

export const DEFAULT_FILE_NAME = 'untitled.inbetween.json';

// Scene -> file text. Indented, so files are readable and diff nicely in git.
export function toFile(scene) {
  return `${JSON.stringify({ format: FORMAT, version: VERSION, scene }, null, 2)}\n`;
}

// File text -> { scene } or { error }. A bad file is normal user input, not a bug, so this
// returns the problem instead of throwing it.
export function fromFile(text) {
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    return { error: "This isn't a JSON file." };
  }
  if (!isObject(data)) return { error: "This isn't an Inbetween file." };

  let raw = data;
  if ('format' in data) {
    if (data.format !== FORMAT) return { error: "This isn't an Inbetween file." };
    if (!Number.isInteger(data.version) || data.version < 1) {
      return { error: 'The file\'s "version" must be a whole number, 1 or more.' };
    }
    if (data.version > VERSION) {
      return {
        error: `This file was made with a newer version of Inbetween (format ${data.version}; this one reads up to ${VERSION}).`,
      };
    }
    raw = data.scene;
  } else if (!Array.isArray(data.shapes)) {
    // Not wrapped and no shapes either: some other JSON file.
    return { error: "This isn't an Inbetween file." };
  }

  try {
    checkScene(raw);
  } catch (e) {
    if (e instanceof FileError) return { error: e.message };
    throw e; // a real bug in the checks: don't hide it
  }
  // Built by the same code as every other scene, so defaults come from one place.
  return { scene: loadScene(raw) };
}

// ---- Checks --------------------------------------------------------------------------
// Each check throws a FileError naming the path to the bad value; fromFile turns it into
// { error }. Throwing keeps the checks short: no "if (error) return error" after each call.

class FileError extends Error {}

function fail(path, problem) {
  throw new FileError(`${path} ${problem}`);
}

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const HEX_COLOR = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i;
const SHAPE_TYPES = ['rect', 'circle'];
const ROTATION_MODES = ['default', 'short'];

// Scene settings: all optional (createScene has defaults), but must be sane if present.
const SCENE_LIMITS = {
  width: [1, 10000],
  height: [1, 10000],
  fps: [1, 240],
  frameCount: [1, 100000],
};

function checkScene(scene) {
  if (!isObject(scene)) fail('scene', 'is missing.');
  for (const [field, [min, max]] of Object.entries(SCENE_LIMITS)) {
    const v = scene[field];
    if (v !== undefined && !(Number.isInteger(v) && v >= min && v <= max)) {
      fail(field, `must be a whole number from ${min} to ${max}.`);
    }
  }
  if (scene.background !== undefined && !isHex(scene.background)) {
    fail('background', 'must be a hex color like "#fbfcfd".');
  }
  if (!Array.isArray(scene.shapes)) fail('shapes', 'must be a list.');

  // Everything finds shapes by id (selection, undo, the dope sheet), so ids must be unique.
  const ids = new Set();
  scene.shapes.forEach((shape, i) => {
    checkShape(shape, `shapes[${i}]`);
    if (ids.has(shape.id)) fail(`shapes[${i}].id`, `"${shape.id}" is used by another shape too.`);
    ids.add(shape.id);
  });
}

function checkShape(shape, path) {
  if (!isObject(shape)) fail(path, 'must be an object.');
  if (typeof shape.id !== 'string' || shape.id === '') fail(`${path}.id`, 'must be a non-empty string.');
  if (!SHAPE_TYPES.includes(shape.type)) fail(`${path}.type`, `must be ${quoteList(SHAPE_TYPES)}.`);
  if (shape.name !== undefined && typeof shape.name !== 'string') fail(`${path}.name`, 'must be a string.');

  if (shape.base !== undefined) {
    if (!isObject(shape.base)) fail(`${path}.base`, 'must be an object.');
    for (const [prop, value] of Object.entries(shape.base)) {
      if (prop === 'rotationMode') {
        if (!ROTATION_MODES.includes(value)) fail(`${path}.base.rotationMode`, `must be ${quoteList(ROTATION_MODES)}.`);
      } else {
        checkProp(prop, value, `${path}.base.${prop}`);
      }
    }
  }

  if (shape.keyframes !== undefined) {
    if (!Array.isArray(shape.keyframes)) fail(`${path}.keyframes`, 'must be a list.');
    const frames = new Set();
    shape.keyframes.forEach((key, i) => {
      const keyPath = `${path}.keyframes[${i}]`;
      checkKey(key, keyPath);
      // Two keys on one frame make the timing ambiguous (which one wins?).
      if (frames.has(key.frame)) fail(`${keyPath}.frame`, `${key.frame} already has a key.`);
      frames.add(key.frame);
    });
  }
}

function checkKey(key, path) {
  if (!isObject(key)) fail(path, 'must be an object.');
  // Frames past the scene's last frame are fine: the demo ball's loop key is on frame 48.
  if (!Number.isInteger(key.frame) || key.frame < 0) fail(`${path}.frame`, 'must be a whole number, 0 or more.');
  if (!isObject(key.props)) fail(`${path}.props`, 'must be an object.');
  for (const [prop, value] of Object.entries(key.props)) checkProp(prop, value, `${path}.props.${prop}`);
  if (key.ease !== undefined) checkEase(key.ease, `${path}.ease`);
}

// Property values, the same in `base` and in keys. Unknown names are rejected rather than
// kept: in a hand-edited file "colour" is a typo, and it would never be drawn.
const NON_NEGATIVE = new Set(['width', 'height', 'radius', 'cornerRadius']); // canvas throws on negative sizes

function checkProp(prop, value, path) {
  if (!(prop in DEFAULT_PROPS)) fail(path, "isn't a property Inbetween knows.");
  if (prop === 'fill') {
    if (!isHex(value)) fail(path, 'must be a hex color like "#e8a93b".');
    return;
  }
  if (typeof value !== 'number' || !Number.isFinite(value)) fail(path, 'must be a number.');
  if (NON_NEGATIVE.has(prop) && value < 0) fail(path, "can't be negative.");
  // The canvas silently ignores an opacity outside 0..1 (it keeps the previous one).
  if (prop === 'opacity' && (value < 0 || value > 1)) fail(path, 'must be from 0 to 1.');
}

// An ease: a name ('easeOutBounce'), a cubic-bezier [x1, y1, x2, y2], or per property
// ({ x: 'linear', default: 'easeInQuad' }) made of those.
function checkEase(ease, path) {
  if (isObject(ease)) {
    for (const [prop, value] of Object.entries(ease)) {
      if (prop !== 'default' && !(prop in DEFAULT_PROPS)) fail(`${path}.${prop}`, "isn't a property Inbetween knows.");
      checkSingleEase(value, `${path}.${prop}`);
    }
    return;
  }
  checkSingleEase(ease, path);
}

function checkSingleEase(ease, path) {
  if (typeof ease === 'string') {
    // resolveEasing would quietly fall back to linear for an unknown name. Say so instead.
    if (!easingNames.includes(ease)) fail(path, `"${ease}" isn't an easing Inbetween knows.`);
    return;
  }
  if (Array.isArray(ease)) {
    if (ease.length !== 4 || !ease.every((n) => typeof n === 'number' && Number.isFinite(n))) {
      fail(path, 'must be 4 numbers, like a CSS cubic-bezier().');
    }
    // As in CSS: x values outside 0..1 would make the curve go backwards in time.
    if (ease[0] < 0 || ease[0] > 1 || ease[2] < 0 || ease[2] > 1) {
      fail(path, 'must have its 1st and 3rd numbers (the x values) from 0 to 1.');
    }
    return;
  }
  fail(path, 'must be an easing name or 4 cubic-bezier numbers.');
}

const isHex = (v) => typeof v === 'string' && HEX_COLOR.test(v);
const quoteList = (items) => items.map((s) => `"${s}"`).join(' or ');
