// Hit-testing: which shape is under a point?
// Pure math, no canvas, so it runs (and is tested) in Node.
//
// The renderer draws a shape with translate -> rotate -> scale. To test a point,
// we undo those three steps in reverse order, moving the point into the shape's
// local space, where the shape sits at (0, 0), unrotated and unscaled.

import { sampleScene } from './scene.js';

// Moves a scene point into a shape's local space. Returns { x, y }, or null if the
// shape is scaled to zero on either axis (it has no area, so nothing can hit it).
export function toLocal(point, s) {
  if (s.scaleX === 0 || s.scaleY === 0) return null;

  // 1. Undo the translate.
  const dx = point.x - s.x;
  const dy = point.y - s.y;

  // 2. Undo the rotate: rotate by minus the shape's rotation.
  //    Same matrix as ctx.rotate, so the direction matches even with y pointing down.
  const a = (-s.rotation * Math.PI) / 180;
  const rx = dx * Math.cos(a) - dy * Math.sin(a);
  const ry = dx * Math.sin(a) + dy * Math.cos(a);

  // 3. Undo the scale.
  return { x: rx / s.scaleX, y: ry / s.scaleY };
}

// Is the point inside this shape? `s` is the shape's sampled state at the current frame.
// Rounded corners are ignored: clicking just outside a rounded corner still counts.
export function hitShape(shape, s, point) {
  const p = toLocal(point, s);
  if (!p) return false;
  if (shape.type === 'circle') return p.x ** 2 + p.y ** 2 <= s.radius ** 2;
  return Math.abs(p.x) <= s.width / 2 && Math.abs(p.y) <= s.height / 2;
}

// The topmost shape under the point at this frame, or null.
// Shapes are drawn in array order, so later ones are on top: check from the end.
export function hitTest(scene, frame, point) {
  const sampled = sampleScene(scene, frame);
  for (let i = sampled.length - 1; i >= 0; i--) {
    const { shape, state } = sampled[i];
    if (hitShape(shape, state, point)) return shape;
  }
  return null;
}
