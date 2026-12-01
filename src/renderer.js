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

export function drawShape(ctx, shape, s, override) {
  ctx.save();
  ctx.globalAlpha = (s.opacity ?? 1) * (override?.alpha ?? 1);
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
  ctx.fillStyle = override?.color ?? s.fill;
  ctx.fill();
  ctx.restore();
}

export function drawScene(ctx, scene, frame, { onionSkin = false, onionStep = 1 } = {}) {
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

  for (const { shape, state } of sampleScene(scene, frame)) drawShape(ctx, shape, state);
}
