// Draws a scene at a frame onto a 2D canvas.
// Everything is drawn in scene coordinates; the canvas transform handles pixel density.

import { sampleScene, isAnimated } from './scene.js';
import { handlePositions, HANDLE_SIZE_PX, ROTATE_GAP_PX } from './handles.js';

// Traditional onion skin colors: past drawings in blue, upcoming drawings in red.
const PAST = '#3e9ccc';
const FUTURE = '#d6453d';
const GHOSTS = [
  [-2, PAST, 0.12],
  [-1, PAST, 0.25],
  [2, FUTURE, 0.12],
  [1, FUTURE, 0.25],
];

const SELECTION = '#1f7fb3';

// Builds the shape's outline as the current path, placed with the shape's transform.
// It leaves the transform as it found it; the path stays in place after ctx.restore(),
// because the current path isn't part of the saved canvas state.
function traceShape(ctx, shape, s) {
  ctx.save();
  ctx.translate(s.x, s.y);
  ctx.rotate((s.rotation * Math.PI) / 180);
  ctx.scale(s.scaleX, s.scaleY);

  ctx.beginPath();
  if (shape.type === 'circle') {
    ctx.arc(0, 0, s.radius, 0, Math.PI * 2);
  } else if (s.cornerRadius > 0 && ctx.roundRect) {
    ctx.roundRect(-s.width / 2, -s.height / 2, s.width, s.height, s.cornerRadius);
  } else {
    ctx.rect(-s.width / 2, -s.height / 2, s.width, s.height);
  }
  ctx.restore();
}

export function drawShape(ctx, shape, s, override) {
  ctx.save();
  ctx.globalAlpha = (s.opacity ?? 1) * (override?.alpha ?? 1);
  traceShape(ctx, shape, s);
  ctx.fillStyle = override?.color ?? s.fill;
  ctx.fill();
  ctx.restore();
}

// Outline and handles for the selected shape. `px` is scene units per CSS pixel, so every
// size below is "this many pixels on screen", however big the stage is drawn.
// The path follows the shape's transform, but the stroke is drawn in scene space, so the
// line keeps the same width however the shape is scaled.
function drawSelection(ctx, shape, s, px) {
  ctx.save();
  traceShape(ctx, shape, s);
  ctx.strokeStyle = SELECTION;
  ctx.lineWidth = 2 * px;
  ctx.setLineDash([6 * px, 4 * px]);
  ctx.stroke();
  ctx.restore();
  drawHandles(ctx, shape, s, px);
}

// handlePositions gives a list of handles in scene space; draw each one as a white shape
// with a blue outline: squares on the corners, and a circle on a stick for rotation.
function drawHandles(ctx, shape, s, px) {
  const handles = handlePositions(shape, s, { rotateGap: ROTATE_GAP_PX * px });
  const half = (HANDLE_SIZE_PX * px) / 2;

  ctx.save();
  ctx.strokeStyle = SELECTION;
  ctx.fillStyle = '#ffffff';
  ctx.lineWidth = 1.5 * px;
  for (const h of handles) {
    if (h.kind === 'rotate') {
      // The stick first, so the handle's fill covers its end.
      ctx.beginPath();
      ctx.moveTo(h.anchor.x, h.anchor.y);
      ctx.lineTo(h.x, h.y);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(h.x, h.y, half, 0, Math.PI * 2);
    } else {
      ctx.beginPath();
      ctx.rect(h.x - half, h.y - half, half * 2, half * 2);
    }
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();
}

// `pxToScene`: scene units per CSS pixel of the stage (scene.width / its on-screen width).
// Only the selection uses it, so its outline and handles keep a fixed size on screen.
export function drawScene(
  ctx,
  scene,
  frame,
  { onionSkin = false, onionStep = 1, selectedId = null, pxToScene = 1 } = {},
) {
  const c = ctx.canvas;
  ctx.setTransform(c.width / scene.width, 0, 0, c.height / scene.height, 0, 0);
  ctx.fillStyle = scene.background;
  ctx.fillRect(0, 0, scene.width, scene.height);

  if (onionSkin) {
    for (const [offset, color, alpha] of GHOSTS) {
      const f = frame + offset * onionStep;
      if (f < 0 || f >= scene.frameCount) continue;
      for (const { shape, state } of sampleScene(scene, f)) {
        if (!isAnimated(shape)) continue; // a shape that never changes would ghost onto itself
        drawShape(ctx, shape, state, { color, alpha });
      }
    }
  }

  let selected = null;
  for (const { shape, state } of sampleScene(scene, frame)) {
    drawShape(ctx, shape, state);
    if (shape.id === selectedId) selected = { shape, state };
  }
  // Drawn last, so the outline stays visible even when other shapes overlap the selection.
  if (selected) drawSelection(ctx, selected.shape, selected.state, pxToScene);
}