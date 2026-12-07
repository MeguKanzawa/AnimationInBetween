import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHistory } from '../src/history.js';
import { addShape, deleteShape, editShape } from '../src/commands.js';
import {
  createShape,
  createScene,
  setKeyframe,
  serializeScene,
  uniqueId,
  uniqueName,
  keyAllAt,
  moveKeyframe,
  retimeRange,
} from '../src/scene.js';
import { sampleShape } from '../src/interpolate.js';

const ids = (scene) => scene.shapes.map((s) => s.id);

function threeShapes() {
  return createScene({
    shapes: [
      createShape({ id: 'floor', name: 'Floor' }),
      createShape({
        id: 'ball',
        name: 'Ball',
        type: 'circle',
        keyframes: [
          { frame: 0, props: { y: 100 }, ease: 'easeInQuad' },
          { frame: 12, props: { y: 400 }, ease: [0.2, 0, 0.4, 1] },
          { frame: 24, props: { y: 100 } },
        ],
      }),
      createShape({ id: 'box', name: 'Box' }),
    ],
  });
}

// ---- ids and names

test('uniqueId skips ids already in the scene', () => {
  const scene = createScene({ shapes: [createShape({ id: 'circle-1' }), createShape({ id: 'circle-2' })] });
  assert.equal(uniqueId(scene, 'circle'), 'circle-3');
  assert.equal(uniqueId(scene, 'rect'), 'rect-1');
});

test('uniqueName numbers repeats from 2', () => {
  const scene = createScene({ shapes: [createShape({ name: 'Circle' })] });
  assert.equal(uniqueName(scene, 'Circle'), 'Circle 2');
  assert.equal(uniqueName(scene, 'Rectangle'), 'Rectangle');
});

// ---- shape commands

test('add, undo, redo', () => {
  const scene = threeShapes();
  const history = createHistory();
  const circle = createShape({ id: 'circle-1', type: 'circle' });
  history.run(addShape(scene, circle));
  assert.deepEqual(ids(scene), ['floor', 'ball', 'box', 'circle-1']); // on top
  assert.notEqual(scene.shapes[3], circle); // a copy, not the caller's object
  history.undo();
  assert.deepEqual(ids(scene), ['floor', 'ball', 'box']);
  history.redo();
  assert.deepEqual(ids(scene), ['floor', 'ball', 'box', 'circle-1']);
});

test('deleting the middle shape and undoing puts it back in the middle, unchanged', () => {
  const scene = threeShapes();
  const history = createHistory();
  const original = serializeScene(scene);
  history.run(deleteShape(scene, 'ball'));
  assert.deepEqual(ids(scene), ['floor', 'box']);
  history.undo();
  assert.equal(serializeScene(scene), original); // same place in the drawing order, same keys
  history.redo();
  assert.deepEqual(ids(scene), ['floor', 'box']);
});

test('an older key edit still undoes after its shape was deleted and brought back', () => {
  const scene = threeShapes();
  const history = createHistory();
  history.run(editShape(scene, 'ball', 'Move', (s) => setKeyframe(s, 12, { y: 300 })));
  history.run(deleteShape(scene, 'ball'));
  history.undo(); // ball is back (as a new object)
  history.undo(); // the move, found by id
  assert.equal(sampleShape(scene.shapes[1], 12).y, 400);
});

test('deleting a shape that is not there throws instead of corrupting the scene', () => {
  const scene = threeShapes();
  assert.throws(() => deleteShape(scene, 'nope').do());
  assert.deepEqual(ids(scene), ['floor', 'ball', 'box']);
});

// ---- keyAllAt

test('keyAllAt holds the pose: the frame looks exactly the same afterwards', () => {
  const ball = threeShapes().shapes[1];
  const before = sampleShape(ball, 5);
  keyAllAt(ball, 5);
  assert.deepEqual(sampleShape(ball, 5), before);
  assert.deepEqual(Object.keys(ball.keyframes.find((k) => k.frame === 5).props), ['y']);
});

test('keyAllAt copies the ease of the segment it splits', () => {
  const ball = threeShapes().shapes[1];
  assert.equal(keyAllAt(ball, 5).ease, 'easeInQuad');
  const key = keyAllAt(ball, 18);
  assert.deepEqual(key.ease, [0.2, 0, 0.4, 1]);
  assert.notEqual(key.ease, ball.keyframes.find((k) => k.frame === 12).ease); // a copy
});

test('keyAllAt on a shape with no keys keys x and y', () => {
  const box = createShape({ base: { x: 30, y: 40 } });
  keyAllAt(box, 3);
  assert.deepEqual(box.keyframes, [{ frame: 3, props: { x: 30, y: 40 }, ease: 'linear' }]);
});

// ---- retiming

test('moveKeyframe moves a key between its neighbours, keeping values and ease', () => {
  const ball = threeShapes().shapes[1];
  assert.equal(moveKeyframe(ball, 12, 8), true);
  assert.deepEqual(ball.keyframes.map((k) => k.frame), [0, 8, 24]);
  assert.equal(ball.keyframes[1].props.y, 400);
  assert.deepEqual(ball.keyframes[1].ease, [0.2, 0, 0.4, 1]);
});

test('moveKeyframe refuses an occupied frame, a missing key, and non-frames', () => {
  const ball = threeShapes().shapes[1];
  const before = JSON.stringify(ball.keyframes);
  assert.equal(moveKeyframe(ball, 12, 24), false);
  assert.equal(moveKeyframe(ball, 5, 6), false);
  assert.equal(moveKeyframe(ball, 12, -1), false);
  assert.equal(moveKeyframe(ball, 12, 2.5), false);
  assert.equal(JSON.stringify(ball.keyframes), before);
});

test('retimeRange stays strictly between the neighbours and inside the timeline', () => {
  const ball = threeShapes().shapes[1];
  assert.deepEqual(retimeRange(ball, 0, 48), { min: 0, max: 11 });
  assert.deepEqual(retimeRange(ball, 12, 48), { min: 1, max: 23 });
  assert.deepEqual(retimeRange(ball, 24, 48), { min: 13, max: 47 });
  assert.equal(retimeRange(ball, 5, 48), null);
});
