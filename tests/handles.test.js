import { test } from 'node:test';
import assert from 'node:assert/strict';
import { toScene, handlePositions, hitHandle } from '../src/handles.js';
import { toLocal } from '../src/hittest.js';

const state = (over = {}) => ({
  x: 100,
  y: 200,
  width: 80,
  height: 40,
  radius: 50,
  scaleX: 1,
  scaleY: 1,
  rotation: 0,
  ...over,
});

const close = (actual, expected, msg) => {
  assert.ok(Math.abs(actual.x - expected.x) < 1e-9, `${msg}: x ${actual.x} != ${expected.x}`);
  assert.ok(Math.abs(actual.y - expected.y) < 1e-9, `${msg}: y ${actual.y} != ${expected.y}`);
};

test('toScene with no rotation or scale just adds the position', () => {
  close(toScene({ x: 10, y: -5 }, state()), { x: 110, y: 195 }, 'offset');
});

test('toScene rotates clockwise with y down, like ctx.rotate', () => {
  // A point to the right of the center ends up below it after a 90 degree turn.
  close(toScene({ x: 10, y: 0 }, state({ rotation: 90 })), { x: 100, y: 210 }, 'rotated');
});

test('toScene scales before rotating', () => {
  // scaleX stretches the shape's own x axis, which points down after a 90 degree turn.
  // Scaling after rotating would stretch scene x instead and give (100, 210).
  close(toScene({ x: 10, y: 0 }, state({ rotation: 90, scaleX: 2 })), { x: 100, y: 220 }, 'scaled');
});

test('toScene is the exact reverse of toLocal', () => {
  const s = state({ rotation: 37, scaleX: 1.5, scaleY: -0.6 });
  const p = { x: 12, y: -34 };
  close(toLocal(toScene(p, s), s), p, 'local -> scene -> local');
  close(toScene(toLocal(p, s), s), p, 'scene -> local -> scene');
});

test('handlePositions puts the corners of an unrotated rect at its edges', () => {
  const rect = { type: 'rect' };
  const corners = handlePositions(rect, state()).filter((h) => h.kind === 'scale');
  assert.deepEqual(
    corners.map(({ sx, sy, x, y }) => ({ sx, sy, x, y })),
    [
      { sx: -1, sy: -1, x: 60, y: 180 },
      { sx: 1, sy: -1, x: 140, y: 180 },
      { sx: -1, sy: 1, x: 60, y: 220 },
      { sx: 1, sy: 1, x: 140, y: 220 },
    ],
  );
});

test('handlePositions sizes a circle by its diameter', () => {
  const circle = { type: 'circle' };
  const corner = handlePositions(circle, state()).find((h) => h.sx === 1 && h.sy === 1);
  close(corner, { x: 150, y: 250 }, 'bottom-right corner');
});

test('the rotate handle sits rotateGap above the top edge', () => {
  const rotate = handlePositions({ type: 'rect' }, state(), { rotateGap: 30 }).find((h) => h.kind === 'rotate');
  close(rotate.anchor, { x: 100, y: 180 }, 'anchor');
  close(rotate, { x: 100, y: 150 }, 'handle');
});

test('the rotate handle turns with the shape', () => {
  // Turned 90 degrees clockwise, the top edge faces right.
  const rotate = handlePositions({ type: 'rect' }, state({ rotation: 90 }), { rotateGap: 30 }).find(
    (h) => h.kind === 'rotate',
  );
  close(rotate.anchor, { x: 120, y: 200 }, 'anchor');
  close(rotate, { x: 150, y: 200 }, 'handle');
});

test('the rotate gap is not stretched by scale', () => {
  const rotate = handlePositions({ type: 'rect' }, state({ scaleY: 3 }), { rotateGap: 30 }).find(
    (h) => h.kind === 'rotate',
  );
  close(rotate.anchor, { x: 100, y: 140 }, 'anchor moves with the scaled edge');
  close(rotate, { x: 100, y: 110 }, 'gap stays 30');
});

test('a flipped shape keeps its rotate handle outside the shape', () => {
  const rotate = handlePositions({ type: 'rect' }, state({ scaleY: -1 }), { rotateGap: 30 }).find(
    (h) => h.kind === 'rotate',
  );
  close(rotate.anchor, { x: 100, y: 220 }, 'top edge is now at the bottom');
  close(rotate, { x: 100, y: 250 }, 'handle is below it');
});

test('hitHandle returns the closest handle within the radius, or null', () => {
  const handles = [
    { kind: 'scale', x: 0, y: 0 },
    { kind: 'rotate', x: 6, y: 0 },
  ];
  assert.equal(hitHandle({ x: 4, y: 0 }, handles, 8).kind, 'rotate');
  assert.equal(hitHandle({ x: 1, y: 0 }, handles, 8).kind, 'scale');
  assert.equal(hitHandle({ x: 50, y: 50 }, handles, 8), null);
});
