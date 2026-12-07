import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  toScene,
  handlePositions,
  hitHandle,
  scaleFromHandle,
  MIN_SCALE,
  pointerAngle,
  createRotateDrag,
  cursorForHandle,
} from '../src/handles.js';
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

// Scale drags. The rect is 80 x 40 centered at (100, 200), so its bottom-right corner
// (sx: 1, sy: 1) starts at (140, 220) when unrotated.
const rect = { type: 'rect' };
const bottomRight = { kind: 'scale', sx: 1, sy: 1 };
const topLeft = { kind: 'scale', sx: -1, sy: -1 };
const near = (actual, expected) => {
  assert.ok(Math.abs(actual.scaleX - expected.scaleX) < 1e-9, `scaleX ${actual.scaleX} != ${expected.scaleX}`);
  assert.ok(Math.abs(actual.scaleY - expected.scaleY) < 1e-9, `scaleY ${actual.scaleY} != ${expected.scaleY}`);
};

test('dragging a corner outward scales so the corner sits under the pointer', () => {
  // 20 units further right: the half-width goes from 40 to 60.
  near(scaleFromHandle(rect, state(), bottomRight, { x: 160, y: 220 }), { scaleX: 1.5, scaleY: 1 });
  // The opposite corner works the same way, with its signs flipped.
  near(scaleFromHandle(rect, state(), topLeft, { x: 40, y: 170 }), { scaleX: 1.5, scaleY: 1.5 });
});

test('a rotated shape scales along its own sides, not the screen axes', () => {
  // Turned 90 degrees, the shape's x axis points down the screen. The bottom-right corner
  // is at (80, 240); dragging it straight down by 40 stretches scaleX, not scaleY.
  const s = state({ rotation: 90 });
  near(scaleFromHandle(rect, s, bottomRight, { x: 80, y: 280 }), { scaleX: 2, scaleY: 1 });
});

test('scaling works from the drag-start scale, wherever the shape already was', () => {
  // Already scaled 2x: the corner is at (180, 220). Dragging it to (140, 220) halves it.
  near(scaleFromHandle(rect, state({ scaleX: 2 }), bottomRight, { x: 140, y: 220 }), { scaleX: 1, scaleY: 1 });
});

test('dragging past the center stops at MIN_SCALE instead of flipping or reaching zero', () => {
  near(scaleFromHandle(rect, state(), bottomRight, { x: 50, y: 150 }), { scaleX: MIN_SCALE, scaleY: MIN_SCALE });
});

test('a flipped shape stays flipped while scaling', () => {
  // scaleX -1 mirrors the shape, so its sx: 1 corner is on the LEFT, at (60, 220).
  near(scaleFromHandle(rect, state({ scaleX: -1 }), bottomRight, { x: 40, y: 220 }), { scaleX: -1.5, scaleY: 1 });
});

test('uniform scaling grows both sides by the bigger factor and keeps proportions', () => {
  near(scaleFromHandle(rect, state(), bottomRight, { x: 160, y: 220 }, { uniform: true }), { scaleX: 1.5, scaleY: 1.5 });
  // Starting 2:1 stays 2:1.
  const s = state({ scaleX: 2, scaleY: 1 });
  near(scaleFromHandle(rect, s, bottomRight, { x: 180, y: 230 }, { uniform: true }), { scaleX: 3, scaleY: 1.5 });
});

test('a circle scales by its diameter', () => {
  // radius 50: the bottom-right corner of its box starts at (150, 250).
  near(scaleFromHandle({ type: 'circle' }, state(), bottomRight, { x: 175, y: 250 }), { scaleX: 1.5, scaleY: 1 });
});

// Rotation drags, around a shape centered at (100, 200).
const center = state();
// The point at `deg` degrees around the center (0 = right, 90 = below, since y points down).
const around = (deg, r = 50) => ({
  x: 100 + r * Math.cos((deg * Math.PI) / 180),
  y: 200 + r * Math.sin((deg * Math.PI) / 180),
});
const nearDeg = (actual, expected) =>
  assert.ok(Math.abs(actual - expected) < 1e-9, `rotation ${actual} != ${expected}`);

test('pointerAngle is clockwise with y down, like ctx.rotate', () => {
  nearDeg(pointerAngle(center, { x: 150, y: 200 }), 0); // right
  nearDeg(pointerAngle(center, { x: 100, y: 250 }), 90); // below
  nearDeg(pointerAngle(center, { x: 100, y: 150 }), -90); // above
});

test('dragging the rotate handle a quarter turn clockwise adds 90 degrees', () => {
  // The handle starts above the center; drag it round to the right.
  const drag = createRotateDrag(center, around(-90));
  nearDeg(drag.update(around(-45)).rotation, 45);
  nearDeg(drag.update(around(0)).rotation, 90);
});

test('rotation adds to the shape\'s starting rotation', () => {
  const drag = createRotateDrag(state({ rotation: 45 }), around(-90));
  nearDeg(drag.update(around(0)).rotation, 135);
});

test('crossing the left side does not spin the shape a full turn', () => {
  // atan2 jumps from +180 to -180 on the left. Going from just above-left to just
  // below-left is a small counterclockwise move: about -20 degrees, not +340.
  const drag = createRotateDrag(center, around(-170));
  nearDeg(drag.update(around(170)).rotation, -20);
});

test('one drag can go round more than once', () => {
  const drag = createRotateDrag(center, around(0));
  let result;
  for (let deg = 45; deg <= 720; deg += 45) result = drag.update(around(deg));
  nearDeg(result.rotation, 720);
});

test('Shift snaps the result to 15 degree steps', () => {
  const drag = createRotateDrag(state({ rotation: 7 }), around(-90));
  nearDeg(drag.update(around(0), { snap: true }).rotation, 90); // 97 snaps to 90
  nearDeg(drag.update(around(1), { snap: false }).rotation, 98); // snapping didn't lose the real angle
});

test('corner cursors point from the center through the corner', () => {
  const corners = handlePositions({ type: 'rect' }, state({ width: 40, height: 40 }));
  const cursorAt = (sx, sy) => cursorForHandle(corners.find((h) => h.sx === sx && h.sy === sy), center);
  assert.equal(cursorAt(1, 1), 'nwse-resize'); // bottom-right
  assert.equal(cursorAt(-1, -1), 'nwse-resize'); // top-left: same two-way arrow
  assert.equal(cursorAt(1, -1), 'nesw-resize'); // top-right
  assert.equal(cursorAt(-1, 1), 'nesw-resize'); // bottom-left
});

test('corner cursors turn with the shape', () => {
  // A square rotated 45 degrees has its corners straight right, down, left and up.
  const s = state({ width: 40, height: 40, rotation: 45 });
  const corner = handlePositions({ type: 'rect' }, s).find((h) => h.sx === 1 && h.sy === 1);
  assert.equal(cursorForHandle(corner, s), 'ns-resize');
});

test('a very wide shape gets left-right arrows on its corners', () => {
  const s = state({ width: 960, height: 6 });
  const corner = handlePositions({ type: 'rect' }, s).find((h) => h.sx === 1 && h.sy === 1);
  assert.equal(cursorForHandle(corner, s), 'ew-resize');
});

test('the rotate handle shows an open hand', () => {
  const rotate = handlePositions({ type: 'rect' }, state()).find((h) => h.kind === 'rotate');
  assert.equal(cursorForHandle(rotate, state()), 'grab');
});
