import { test } from 'node:test';
import assert from 'node:assert/strict';
import { toLocal, hitShape, hitTest } from '../src/hittest.js';
import { createShape, createScene } from '../src/scene.js';

// A shape's state as the renderer would see it (DEFAULT_PROPS filled in by createShape).
const stateOf = (shape) => shape.base;

test('toLocal undoes translate, rotate, and scale', () => {
  const s = { x: 100, y: 100, rotation: 90, scaleX: 2, scaleY: 1 };
  // 10 units below the center. Undoing a 90° rotation turns "below" into "to the right",
  // then undoing scaleX = 2 halves it.
  const p = toLocal({ x: 100, y: 110 }, s);
  assert.ok(Math.abs(p.x - 5) < 1e-9, `x was ${p.x}`);
  assert.ok(Math.abs(p.y) < 1e-9, `y was ${p.y}`);
});

test('a plain rect is hit inside and missed outside', () => {
  const rect = createShape({ type: 'rect', base: { x: 200, y: 200, width: 100, height: 50 } });
  assert.equal(hitShape(rect, stateOf(rect), { x: 240, y: 200 }), true);
  assert.equal(hitShape(rect, stateOf(rect), { x: 260, y: 200 }), false);
});

test('a rotated rect is missed inside its unrotated bounds', () => {
  const rect = createShape({ type: 'rect', base: { x: 200, y: 200, width: 100, height: 50, rotation: 45 } });
  // (240, 200) is inside the unrotated rect, but in local space y is about -28.3,
  // past the half-height of 25. Fails if the rotation is skipped or goes the wrong way.
  assert.equal(hitShape(rect, stateOf(rect), { x: 240, y: 200 }), false);
  // Along the rotated long axis it's a hit.
  assert.equal(hitShape(rect, stateOf(rect), { x: 230, y: 230 }), true);
});

test('a scaled circle is hit where only the scale makes it reach', () => {
  const circle = createShape({ type: 'circle', base: { x: 100, y: 100, radius: 40, scaleX: 2 } });
  // 70 away horizontally: local x = 70 / 2 = 35, inside the radius of 40.
  assert.equal(hitShape(circle, stateOf(circle), { x: 170, y: 100 }), true);
  // Vertically it isn't scaled, so 50 away is outside.
  assert.equal(hitShape(circle, stateOf(circle), { x: 100, y: 150 }), false);
});

test('a shape scaled to zero cannot be hit', () => {
  const rect = createShape({ type: 'rect', base: { x: 0, y: 0, scaleY: 0 } });
  assert.equal(toLocal({ x: 0, y: 0 }, stateOf(rect)), null);
  assert.equal(hitShape(rect, stateOf(rect), { x: 0, y: 0 }), false);
});

test('hitTest returns the topmost shape, or null', () => {
  const below = createShape({ id: 'below', type: 'rect', base: { x: 100, y: 100 } });
  const above = createShape({ id: 'above', type: 'rect', base: { x: 100, y: 100 } });
  const scene = createScene({ shapes: [below, above] });
  assert.equal(hitTest(scene, 0, { x: 100, y: 100 })?.id, 'above');
  assert.equal(hitTest(scene, 0, { x: 900, y: 500 }), null);
});

test('hitTest uses where the shape is at the given frame', () => {
  const mover = createShape({
    id: 'mover',
    type: 'circle',
    base: { y: 100, radius: 20 },
    keyframes: [
      { frame: 0, props: { x: 0 } },
      { frame: 10, props: { x: 200 } },
    ],
  });
  const scene = createScene({ shapes: [mover] });
  assert.equal(hitTest(scene, 5, { x: 100, y: 100 })?.id, 'mover'); // halfway there at frame 5
  assert.equal(hitTest(scene, 0, { x: 100, y: 100 }), null); // still at x = 0 on frame 0
});
