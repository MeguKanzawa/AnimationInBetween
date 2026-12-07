import { test } from 'node:test';
import assert from 'node:assert/strict';
import { toFile, fromFile, VERSION } from '../src/file-format.js';
import { buildDemoScene } from '../src/demo-scene.js';
import { serializeScene } from '../src/scene.js';
import { createHistory } from '../src/history.js';

// A small valid scene to break one field at a time.
function validScene() {
  return {
    width: 960,
    height: 540,
    fps: 24,
    frameCount: 48,
    background: '#fbfcfd',
    shapes: [
      { id: 'floor', name: 'Floor', type: 'rect', base: { y: 500, width: 960, height: 6 } },
      {
        id: 'ball',
        name: 'Ball',
        type: 'circle',
        base: { radius: 30, fill: '#2b2f36' },
        keyframes: [
          { frame: 0, props: { y: 100 }, ease: 'easeInQuad' },
          { frame: 12, props: { y: 470 }, ease: [0.2, 0, 0.4, 1] },
          { frame: 24, props: { y: 100 }, ease: { y: 'easeOutQuad', default: 'linear' } },
        ],
      },
    ],
  };
}

const wrap = (scene) => JSON.stringify({ format: 'inbetween', version: 1, scene });

// Breaks a copy of the valid scene with `change`, and returns the error message.
function errorFor(change) {
  const scene = validScene();
  change(scene);
  const result = fromFile(wrap(scene));
  assert.ok(result.error, 'expected the file to be rejected');
  return result.error;
}

// ---- round trips

test('the demo scene saves and opens back exactly the same', () => {
  const demo = buildDemoScene();
  const { scene, error } = fromFile(toFile(demo));
  assert.equal(error, undefined);
  assert.equal(serializeScene(scene), serializeScene(demo)); // eases, the frame-48 key, all of it
});

test('a saved file is the scene in a versioned envelope', () => {
  const file = JSON.parse(toFile(buildDemoScene()));
  assert.equal(file.format, 'inbetween');
  assert.equal(file.version, VERSION);
  assert.ok(Array.isArray(file.scene.shapes));
});

test('a bare scene (the old console save) opens as version 1', () => {
  const { scene, error } = fromFile(JSON.stringify(validScene()));
  assert.equal(error, undefined);
  assert.deepEqual(scene.shapes.map((s) => s.id), ['floor', 'ball']);
});

test('missing optional fields get the usual defaults', () => {
  const { scene } = fromFile(wrap({ shapes: [{ id: 'a', type: 'rect' }] }));
  assert.equal(scene.fps, 24);
  assert.equal(scene.shapes[0].name, 'rect');
  assert.equal(scene.shapes[0].base.scaleX, 1);
  assert.deepEqual(scene.shapes[0].keyframes, []);
});

test('an empty scene is a valid file (File > New, then Save)', () => {
  assert.deepEqual(fromFile(wrap({ shapes: [] })).scene.shapes, []);
});

// ---- not our file

test('not JSON, not an object, or some other JSON', () => {
  assert.match(fromFile('{ nope').error, /isn't a JSON file/);
  assert.match(fromFile('[1, 2]').error, /isn't an Inbetween file/);
  assert.match(fromFile('{"name": "package"}').error, /isn't an Inbetween file/);
  assert.match(fromFile('{"format": "other", "version": 1, "scene": {}}').error, /isn't an Inbetween file/);
});

test('a file from a newer version is refused, saying so', () => {
  const error = fromFile(JSON.stringify({ format: 'inbetween', version: VERSION + 1, scene: validScene() })).error;
  assert.match(error, /newer version/);
});

test('an envelope with no scene in it', () => {
  assert.match(fromFile('{"format": "inbetween", "version": 1}').error, /scene is missing/);
});

// ---- every error names where the problem is

test('scene settings', () => {
  assert.match(errorFor((s) => (s.fps = 0)), /^fps must be a whole number/);
  assert.match(errorFor((s) => (s.frameCount = 2.5)), /^frameCount/);
  assert.match(errorFor((s) => (s.background = 'white')), /^background must be a hex color/);
  assert.match(errorFor((s) => (s.shapes = {})), /^shapes must be a list/);
});

test('shapes: duplicate ids, unknown types, missing ids', () => {
  assert.match(errorFor((s) => (s.shapes[1].id = 'floor')), /^shapes\[1\]\.id "floor" is used by another shape/);
  assert.match(errorFor((s) => (s.shapes[1].type = 'triangle')), /^shapes\[1\]\.type must be "rect" or "circle"/);
  assert.match(errorFor((s) => delete s.shapes[0].id), /^shapes\[0\]\.id must be a non-empty string/);
});

test('property values in base and in keys', () => {
  assert.match(errorFor((s) => (s.shapes[1].base.fill = 'red')), /^shapes\[1\]\.base\.fill must be a hex color/);
  assert.match(errorFor((s) => (s.shapes[1].base.radius = -5)), /^shapes\[1\]\.base\.radius can't be negative/);
  assert.match(errorFor((s) => (s.shapes[1].base.colour = '#fff')), /^shapes\[1\]\.base\.colour isn't a property/);
  assert.match(errorFor((s) => (s.shapes[1].keyframes[0].props.y = '100')), /keyframes\[0\]\.props\.y must be a number/);
  assert.match(errorFor((s) => (s.shapes[1].keyframes[0].props.opacity = 2)), /props\.opacity must be from 0 to 1/);
  assert.match(errorFor((s) => (s.shapes[1].base.rotationMode = 'long')), /rotationMode must be "default" or "short"/);
});

test('keyframe frames: whole numbers, 0 or more, one key per frame', () => {
  assert.match(errorFor((s) => (s.shapes[1].keyframes[0].frame = -1)), /^shapes\[1\]\.keyframes\[0\]\.frame must be a whole number/);
  assert.match(errorFor((s) => (s.shapes[1].keyframes[0].frame = 2.5)), /keyframes\[0\]\.frame/);
  assert.match(errorFor((s) => (s.shapes[1].keyframes[1].frame = 0)), /keyframes\[1\]\.frame 0 already has a key/);
  assert.match(errorFor((s) => delete s.shapes[1].keyframes[0].props), /keyframes\[0\]\.props must be an object/);
});

test('eases: known names, valid beziers, per-property objects', () => {
  assert.match(errorFor((s) => (s.shapes[1].keyframes[0].ease = 'bouncy')), /ease "bouncy" isn't an easing/);
  assert.match(errorFor((s) => (s.shapes[1].keyframes[1].ease = [1.2, 0, 0.4, 1])), /keyframes\[1\]\.ease must have its 1st and 3rd/);
  assert.match(errorFor((s) => (s.shapes[1].keyframes[1].ease = [0, 0, 1])), /must be 4 numbers/);
  assert.match(errorFor((s) => (s.shapes[1].keyframes[2].ease.y = 'nope')), /keyframes\[2\]\.ease\.y "nope"/);
});

test('opening never changes the text it was given', () => {
  const text = wrap(validScene());
  const copy = text.slice();
  fromFile(text);
  assert.equal(text, copy);
});

// ---- unsaved changes, from the history

test('history.current: same command = unchanged since saving, even after undo/redo', () => {
  const history = createHistory();
  const cmd = () => ({ do() {}, undo() {} });
  assert.equal(history.current, null);
  history.run(cmd());
  const savedAt = history.current; // "Save"
  history.run(cmd());
  assert.notEqual(history.current, savedAt); // edited since
  history.undo();
  assert.equal(history.current, savedAt); // undone back to the saved state
  history.undo();
  assert.notEqual(history.current, savedAt); // before the save
  history.redo();
  assert.equal(history.current, savedAt);
});

// ---- example files

test('every file in examples/ opens without errors', async () => {
  const { readdirSync, readFileSync } = await import('node:fs');
  const dir = new URL('../examples/', import.meta.url);
  const files = readdirSync(dir).filter((f) => f.endsWith('.json'));
  assert.ok(files.length > 0);
  for (const name of files) {
    const { error } = fromFile(readFileSync(new URL(name, dir), 'utf8'));
    assert.equal(error, undefined, `${name}: ${error}`);
  }
});
