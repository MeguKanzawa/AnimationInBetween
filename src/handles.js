// Transform handles for the selected shape: where they are, and which one is under a point.
// Pure math, no canvas, so it runs (and is tested) in Node, like hittest.js.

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
