// Easing curve editor: drag two handles to shape a cubic-bezier easing,
// the same idea as the curve editor in browser dev tools.
//
// The pure helpers at the top are exported so you can unit test them in Node.
// The parts marked TODO are yours to write; they're where the learning is.

import { resolveEasing } from './easing.js';

// Vertical room below 0 and above 1, so overshooting curves (easeOutBack) stay visible.
// Wide enough for common CSS "back" curves like cubic-bezier(0.68, -0.6, 0.32, 1.6).
export const Y_MIN = -0.75;
export const Y_MAX = 1.75;

// Curve space has t going right and progress going up.
// Canvas space has pixels going right and DOWN, so y gets flipped.
export function toCanvas(p, width, height, pad) {
  const innerW = width - pad * 2;
  const innerH = height - pad * 2;
  return {
    x: pad + p.x * innerW,
    y: pad + ((Y_MAX - p.y) / (Y_MAX - Y_MIN)) * innerH,
  };
}

export function fromCanvas(c, width, height, pad) {
  const innerW = width - pad * 2;
  const innerH = height - pad * 2;
  return {
    x: (c.x - pad) / innerW,
    y: Y_MAX - ((c.y - pad) / innerH) * (Y_MAX - Y_MIN),
  };
}

// Handle x must stay in 0..1, or the curve would go backward in time.
// Handle y may leave 0..1; that's how overshoot and anticipation happen.
export function clampHandle(p) {
  return {
    x: Math.min(1, Math.max(0, p.x)),
    y: Math.min(Y_MAX, Math.max(Y_MIN, p.y)),
  };
}

// Returns the index of the handle within `radius` pixels of the point, or -1.
export function hitHandle(point, handlePixels, radius = 10) {
  return handlePixels.findIndex((h) => Math.hypot(h.x - point.x, h.y - point.y) <= radius);
}

// onChange(ease) fires on every move while a handle is dragged (for live preview).
// onChangeEnd(ease) fires once when that drag ends, so the caller can record one undo step.
// The editor knows nothing about scenes or history; it only reports what the user did.
export function createCurveEditor(
  canvas,
  { onChange = () => {}, onChangeEnd = () => {}, width = 240, height = 320 } = {},
) {
  const PAD = 18;
  const ctx = canvas.getContext('2d');
  const dpr = window.devicePixelRatio || 1;
  canvas.width = width * dpr;
  canvas.height = height * dpr;
  canvas.style.width = `${width}px`;
  canvas.style.height = `${height}px`;

  let ease = [0.25, 0.1, 0.25, 1]; // CSS "ease"
  let frames = 0; // length of the segment being edited, for the frame dots
  let dragging = -1;
  let moved = false; // a click on a handle without moving it isn't an edit

  const isBezier = () => Array.isArray(ease);
  const handles = () => [
    { x: ease[0], y: ease[1] },
    { x: ease[2], y: ease[3] },
  ];
  const px = (p) => toCanvas(p, width, height, PAD);

  function draw() {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);

    // Reference lines: progress 0 (start value) and progress 1 (end value).
    ctx.strokeStyle = 'rgba(128, 140, 155, 0.5)';
    ctx.lineWidth = 1;
    for (const y of [0, 1]) {
      const a = px({ x: 0, y });
      const b = px({ x: 1, y });
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    }

    // TODO 1: Drawing Curve Itself
    //   const fn = resolveEasing(ease);
    //   Sample t from 0 to 1 in ~100 steps, convert { x: t, y: fn(t) } with px(),
    //   and connect the points with moveTo / lineTo.
    //   Because it uses resolveEasing, named easings like 'easeOutBounce' draw too.

    
    const fn = resolveEasing(ease);
    // canvas cant read CSS variables directly, but canvas 
    // elemss inherit the page's text color from body that is 
    // set to var(--ink)
    const ink = getComputedStyle(canvas).color;
    const STEPS = 100;
    ctx.strokeStyle = ink;
    ctx.lineWidth = 2;
    ctx.beginPath();

    for (let i = 0; i <= STEPS; i++) {
        const t = i / STEPS;
        const p = px({x: t, y: fn(t)});
        if (i === 0) {
            ctx.moveTo(p.x, p.y);
        } else {
            ctx.lineTo(p.x, p.y);
        }
    }
    ctx.stroke();

    // TODO 2: Drawming Frame Dots
    //   If frames > 0, draw a small dot at t = i / frames for i = 0..frames.
    //   These are the only values the animation ever shows. Try it on easeOutBounce
    //   over 8 frames and you'll see exactly why the bounce disappeared.

    if (frames > 0) {
        ctx.fillStyle = ink;
        for (let i = 0; i <= frames; i++) {
            const t = i / frames;
            const p = px({x: t, y: fn(t)});
            ctx.beginPath();
            ctx.arc(p.x, p.y, 3.5, 0, Math.PI * 2);
            ctx.fill();
        }
    }

    if (isBezier()) {
      // Handle arms from the curve's endpoints to each handle.
      const [h1, h2] = handles().map(px);
      const start = px({ x: 0, y: 0 });
      const end = px({ x: 1, y: 1 });
      ctx.strokeStyle = '#3e9ccc';
      ctx.lineWidth = 1.5;
      for (const [from, to] of [[start, h1], [end, h2]]) {
        ctx.beginPath();
        ctx.moveTo(from.x, from.y);
        ctx.lineTo(to.x, to.y);
        ctx.stroke();
      }
      ctx.fillStyle = '#d6453d';
      for (const h of [h1, h2]) {
        ctx.beginPath();
        ctx.arc(h.x, h.y, 6, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  function pointerPos(e) {
    const rect = canvas.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  }

  canvas.addEventListener('pointerdown', (e) => {
    if (!isBezier()) return;
    dragging = hitHandle(pointerPos(e), handles().map(px));
    moved = false;
    if (dragging >= 0) canvas.setPointerCapture(e.pointerId); // keep receiving moves outside the canvas
  });

  canvas.addEventListener('pointermove', (e) => {
    if (dragging < 0) return;
    const p = clampHandle(fromCanvas(pointerPos(e), width, height, PAD));
    const next = [...ease];
    next[dragging * 2] = p.x;
    next[dragging * 2 + 1] = p.y;
    ease = next;
    moved = true;
    draw();
    onChange(ease);
  });

  function endDrag() {
    const wasEdit = dragging >= 0 && moved;
    dragging = -1;
    moved = false;
    if (wasEdit) onChangeEnd(ease);
  }
  canvas.addEventListener('pointerup', endDrag);
  canvas.addEventListener('pointercancel', endDrag);

  // TODO 3 (accessibility): let the canvas take focus (tabindex="0") and nudge the
  // last-dragged handle with the arrow keys, 0.01 per press.

  return {
    // `value` is a bezier array, or a name like 'easeOutBounce' (shown, not draggable,
    // because named easings can't all be expressed as one cubic bezier).
    set(value, segmentFrames = 0) {
      ease = Array.isArray(value) ? [...value] : value;
      frames = segmentFrames;
      draw();
    },
    get: () => ease,
    draw,
  };
}