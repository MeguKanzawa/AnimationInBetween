import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHistory } from '../src/history.js';
import { editShape, snapshotEdit, copyKeyframes } from '../src/commands.js';
import { createShape, createScene, setKeyframe, removeKeyframe, serializeScene } from '../src/scene.js';

function makeScene() {
  const ball = createShape({
    id: 'ball',
    type: 'circle',
    keyframes: [
      { frame: 0, props: { y: 100, scaleY: 1 } },
      { frame: 12, props: { y: 400, scaleY: 0.7 } },
    ],
  });
  return createScene({ shapes: [ball] });
}

const ballOf = (scene) => scene.shapes.find((s) => s.id === 'ball');

test('edit then undo gives back exactly the original scene', () => {
  const scene = makeScene();
  const history = createHistory();
  const original = serializeScene(scene);

  history.run(editShape(scene, 'ball', 'Move', (shape) => setKeyframe(shape, 12, { y: 300 })));
  assert.notEqual(serializeScene(scene), original);

  history.undo();
  assert.equal(serializeScene(scene), original);
});

test('edit, undo, redo gives back exactly the edited scene', () => {
  const scene = makeScene();
  const history = createHistory();
  history.run(editShape(scene, 'ball', 'Move', (shape) => setKeyframe(shape, 12, { y: 300 })));
  const edited = serializeScene(scene);

  history.undo();
  history.redo();
  assert.equal(serializeScene(scene), edited);
});

test('undoing an edit to one prop keeps the other props on that key (the merge trap)', () => {
  const scene = makeScene();
  const history = createHistory();
  history.run(editShape(scene, 'ball', 'Move', (shape) => setKeyframe(shape, 12, { y: 300 })));
  history.undo();

  const key = ballOf(scene).keyframes.find((k) => k.frame === 12);
  assert.deepEqual(key.props, { y: 400, scaleY: 0.7 });
});

test('undoing a key added on an empty frame removes it completely', () => {
  const scene = makeScene();
  const history = createHistory();
  history.run(editShape(scene, 'ball', 'Add key', (shape) => setKeyframe(shape, 6, { y: 250 })));
  assert.ok(ballOf(scene).keyframes.some((k) => k.frame === 6));

  history.undo();
  assert.equal(ballOf(scene).keyframes.some((k) => k.frame === 6), false);
});

test('undoing a deleted key brings it back', () => {
  const scene = makeScene();
  const history = createHistory();
  const original = serializeScene(scene);
  history.run(editShape(scene, 'ball', 'Delete key', (shape) => removeKeyframe(shape, 12)));
  assert.equal(ballOf(scene).keyframes.length, 1);

  history.undo();
  assert.equal(serializeScene(scene), original);
});

test('two edits then two undos give back the original scene', () => {
  const scene = makeScene();
  const history = createHistory();
  const original = serializeScene(scene);
  history.run(editShape(scene, 'ball', 'Move', (shape) => setKeyframe(shape, 12, { y: 300 })));
  history.run(editShape(scene, 'ball', 'Ease', (shape) => (shape.keyframes[0].ease = [0.42, 0, 0.58, 1])));

  history.undo();
  history.undo();
  assert.equal(serializeScene(scene), original);
});

test('redo restores the snapshot and does not run the edit again', () => {
  const scene = makeScene();
  const history = createHistory();
  let calls = 0;
  history.run(
    editShape(scene, 'ball', 'Move', (shape) => {
      calls++;
      setKeyframe(shape, 12, { y: 300 });
    }),
  );
  history.undo();
  history.redo();
  assert.equal(calls, 1);
});

test('later edits cannot change a snapshot that undo will restore', () => {
  const scene = makeScene();
  const history = createHistory();
  history.run(editShape(scene, 'ball', 'Move', (shape) => setKeyframe(shape, 12, { y: 300 })));
  history.undo();

  // Change the restored keys directly (not through the history), then redo and undo again.
  ballOf(scene).keyframes[1].props.y = 999;
  history.redo();
  history.undo();
  assert.equal(ballOf(scene).keyframes[1].props.y, 400);
});

test('undo keeps the same keyframes array, so references to it stay valid', () => {
  const scene = makeScene();
  const history = createHistory();
  const keysBefore = ballOf(scene).keyframes;
  history.run(editShape(scene, 'ball', 'Move', (shape) => setKeyframe(shape, 12, { y: 300 })));
  history.undo();
  assert.equal(ballOf(scene).keyframes, keysBefore);
});

test('snapshotEdit records an edit that already happened, like a drag', () => {
  const scene = makeScene();
  const history = createHistory();
  const original = serializeScene(scene);

  const before = copyKeyframes(ballOf(scene).keyframes); // drag starts
  setKeyframe(ballOf(scene), 12, { y: 320 }); // the scene updates live while dragging
  setKeyframe(ballOf(scene), 12, { y: 350 });
  const after = copyKeyframes(ballOf(scene).keyframes); // drag ends
  history.record(snapshotEdit(scene, 'ball', 'Drag', before, after));
  const dragged = serializeScene(scene);

  history.undo(); // one undo for the whole drag
  assert.equal(serializeScene(scene), original);
  history.redo();
  assert.equal(serializeScene(scene), dragged);
});

test('editing a shape that does not exist throws a clear error', () => {
  const scene = makeScene();
  assert.throws(() => editShape(scene, 'nope', 'Move', () => {}).do(), /No shape with id "nope"/);
});
