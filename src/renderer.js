// Draws a scene at a frame onto a 2D canvas.
// Everything is drawn in scene coordinates; the canvas transform handles pixel density.

import { sampleScene } from './scene.js';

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

// Outline for the selected shape. The path follows the shape's transform, but the stroke is
// drawn in scene space, so the line keeps the same width however the shape is scaled.
function drawSelection(ctx, shape, s) {
  ctx.save();
  traceShape(ctx, shape, s);
  ctx.strokeStyle = SELECTION;
  ctx.lineWidth = 2;
  ctx.setLineDash([6, 4]);
  ctx.stroke();
  ctx.restore();
}

export function drawScene(ctx, scene, frame, { onionSkin = false, onionStep = 1, selectedId = null } = {}) {
  const c = ctx.canvas;
  ctx.setTransform(c.width / scene.width, 0, 0, c.height / scene.height, 0, 0);
  ctx.fillStyle = scene.background;
  ctx.fillRect(0, 0, scene.width, scene.height);

  if (onionSkin) {
    for (const [offset, color, alpha] of GHOSTS) {
      const f = frame + offset * onionStep;
      if (f < 0 || f >= scene.frameCount) continue;
      for (const { shape, state } of sampleScene(scene, f)) {
        if (shape.keyframes.length === 0) continue; // static shapes don't need ghosts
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
  if (selected) drawSelection(ctx, selected.shape, selected.state);
}