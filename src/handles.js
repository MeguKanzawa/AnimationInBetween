// Transform handles for the selected shape: where they are, and which one is under a point.
// Pure math, no canvas, so it runs (and is tested) in Node, like hittest.js.

import { toLocal } from './hittest.js';
import { angleDelta } from './interpolate.js';

// Handle sizes in CSS pixels, so they look the same at any stage size. Multiply by the
// stage's scene-units-per-pixel (scene.width / rect.width) before using them in scene space.
// The renderer draws with these and the drag code hit-tests with them, so they stay in step.
export const HANDLE_SIZE_PX = 9;
export const ROTATE_GAP_PX = 24;
export const HANDLE_HIT_PX = 10;

// Local space -> scene space: the reverse of toLocal in hittest.js.
// toLocal undoes translate -> rotate -> scale, so going back applies them in the
// renderer's order, innermost first: scale, then rotate, then translate.
export function toScene(local, s) {
  // 1. Scale (in the shape's own axes, before it's rotated).
  const sx = local.x * s.scaleX;
  const sy = local.y * s.scaleY;

  // 2. Rotate by +rotation (same matrix as ctx.rotate, so clockwise with y pointing down).
  const a = (s.rotation * Math.PI) / 180;
  const rx = sx * Math.cos(a) - sy * Math.sin(a);
  const ry = sx * Math.sin(a) + sy * Math.cos(a);

  // 3. Translate to the shape's position.
  return { x: rx + s.x, y: ry + s.y };
}

// The shape's unscaled size in local space. A circle's box is its diameter.
export function localSize(shape, s) {
  if (shape.type === 'circle') return { w: s.radius * 2, h: s.radius * 2 };
  return { w: s.width, h: s.height };
}

// Handles in scene space for a shape whose sampled state is `s`:
//   4 corners: { kind: 'scale', sx, sy, x, y }, where sx/sy (+1 or -1) say which corner,
//              which the scale drag needs to know which way is "outward".
//   1 rotate:  { kind: 'rotate', x, y, anchor }, `rotateGap` scene units above the top edge;
//              `anchor` is the top edge's midpoint, for drawing the stick.
// `rotateGap` is in scene units; pass a screen distance converted with scene.width / rect.width
// so it looks the same at any zoom.
export function handlePositions(shape, s, { rotateGap = 30 } = {}) {
  const { w, h } = localSize(shape, s);
  const handles = [];
  for (const sy of [-1, 1]) {
    for (const sx of [-1, 1]) {
      handles.push({ kind: 'scale', sx, sy, ...toScene({ x: (sx * w) / 2, y: (sy * h) / 2 }, s) });
    }
  }

  // The rotate handle is offset in SCENE space along the shape's rotated "up", not in local
  // space; otherwise the gap would be stretched by scaleY. A negative scaleY flips the shape,
  // so its top edge (local y = -h/2) is then on the other side.
  const anchor = toScene({ x: 0, y: -h / 2 }, s);
  const flip = s.scaleY < 0 ? -1 : 1;
  const a = (s.rotation * Math.PI) / 180;
  // Local "up" is (0, -1); rotated by `a` that's (sin a, -cos a).
  const up = { x: Math.sin(a) * flip, y: -Math.cos(a) * flip };
  handles.push({
    kind: 'rotate',
    x: anchor.x + up.x * rotateGap,
    y: anchor.y + up.y * rotateGap,
    anchor,
  });
  return handles;
}

// Smallest scale a drag can produce. At 0 the shape has no area: toLocal returns null for it,
// so it could never be clicked again.
export const MIN_SCALE = 0.05;

// New { scaleX, scaleY } while a corner `handle` is dragged to `point` (scene units).
// `start` is the shape's sampled state when the drag began; always work from that, not
// from the last move, so nothing drifts.
//
// Scaling is around the shape's center (its origin), so the grabbed corner follows the
// pointer exactly and the opposite corner moves the other way.
//
// `uniform` (Shift) keeps the shape's proportions: both scales grow by the same factor.
export function scaleFromHandle(shape, start, handle, point, { uniform = false } = {}) {
  // 1. The pointer in the shape's own axes, but UNSCALED: undo the translate and rotate
  //    only. toLocal with scale 1 does exactly that. This is what makes a rotated shape
  //    scale along its own sides, not along the screen's x and y.
  const local = toLocal(point, { ...start, scaleX: 1, scaleY: 1 });
  const { w, h } = localSize(shape, start);

  // 2. The grabbed corner sits at (sx * w/2 * scaleX, sy * h/2 * scaleY) in that space.
  //    Solve for the scale that puts it under the pointer. sx/sy make "outward" positive
  //    for every corner. A flipped shape (negative scale) gives a negative answer here,
  //    so it stays flipped.
  let scaleX = w ? local.x / ((handle.sx * w) / 2) : start.scaleX;
  let scaleY = h ? local.y / ((handle.sy * h) / 2) : start.scaleY;

  if (uniform && start.scaleX && start.scaleY) {
    // How much each side grew compared with the start; use the bigger one for both.
    const k = Math.max(scaleX / start.scaleX, scaleY / start.scaleY);
    const kMin = MIN_SCALE / Math.min(Math.abs(start.scaleX), Math.abs(start.scaleY));
    const factor = Math.max(k, kMin);
    return { scaleX: start.scaleX * factor, scaleY: start.scaleY * factor };
  }

  return { scaleX: clampScale(scaleX, start.scaleX), scaleY: clampScale(scaleY, start.scaleY) };
}

// The pointer's angle around a center, in degrees. With y pointing down, angles grow
// clockwise, the same direction as ctx.rotate, so no sign flip is needed.
export function pointerAngle(center, point) {
  return (Math.atan2(point.y - center.y, point.x - center.x) * 180) / Math.PI;
}

// Snap step for Shift-rotate, in degrees.
export const ROTATE_SNAP = 15;

// Tracks one rotation drag. Create it at pointerdown with the shape's drag-start state
// and the pointer's start point, then call update(point) on every move.
//
// Why not just start.rotation + (angleNow - angleStart)? atan2 jumps from +180 to -180 on
// the left side of the shape, so crossing there would spin the shape a full turn. Instead,
// each move adds the SHORT change since the previous move (angleDelta), which never jumps.
// That also lets one drag go round several times: two turns is +720, which an animator
// may want (a wheel spinning twice).
export function createRotateDrag(start, startPoint) {
  let last = pointerAngle(start, startPoint);
  let turned = 0; // total degrees the pointer has gone round the center so far
  return {
    update(point, { snap = false } = {}) {
      const now = pointerAngle(start, point);
      turned += angleDelta(last, now);
      last = now;
      let rotation = start.rotation + turned;
      // Shift: snap the result (not the change) to 15 degree steps, so 0, 15, 30, ...
      if (snap) rotation = Math.round(rotation / ROTATE_SNAP) * ROTATE_SNAP;
      return { rotation };
    },
  };
}

// Keep the start's sign (dragging past the center doesn't flip the shape) and stay at
// least MIN_SCALE away from zero.
function clampScale(value, startValue) {
  const sign = startValue < 0 ? -1 : 1;
  return sign * Math.max(MIN_SCALE, value * sign);
}

// CSS resize cursors, one per 45 degree direction. Each one is a two-way arrow, so a
// direction and its opposite (0 and 180 degrees) share a cursor.
const RESIZE_CURSORS = ['ew-resize', 'nwse-resize', 'ns-resize', 'nesw-resize'];

// The cursor to show over a handle. `center` is the shape's state (its x, y).
// A corner's arrow points from the shape's center out through the corner, so it turns
// with the shape: on a shape rotated 45 degrees, the corners show up-down and left-right
// arrows. On a very wide, thin shape it's nearly left-right, which is honest, since
// dragging that corner mostly changes the width.
export function cursorForHandle(handle, center) {
  if (handle.kind === 'rotate') return 'grab';
  const angle = pointerAngle(center, handle); // y down: 45 is toward the bottom-right
  const halfTurn = ((angle % 180) + 180) % 180; // 0..180, since the arrow goes both ways
  return RESIZE_CURSORS[Math.round(halfTurn / 45) % 4];
}

// The handle within `radius` scene units of the point (the closest, if several), or null.
// Unlike the curve editor's hitHandle, this returns the handle itself, since the caller
// needs its kind and corner signs, not just an index.
export function hitHandle(point, handles, radius) {
  let best = null;
  let bestDist = radius;
  for (const h of handles) {
    const d = Math.hypot(h.x - point.x, h.y - point.y);
    if (d <= bestDist) {
      best = h;
      bestDist = d;
    }
  }
  return best;
}
