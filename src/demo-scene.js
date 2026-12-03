// A starter scene that exercises the engine:
//  - Ball: gravity easing plus squash and stretch (Disney principle #1).
//  - Box: snappy overshoot flips with holds between them, and color changes.
//  - Floor: a static shape with no keyframes.

import { createScene, createShape } from './scene.js';

const INK = '#2b2f36';
const OCHRE = '#e8a93b';
const BLUE = '#3e9ccc';
const FLOOR_Y = 460;
const R = 40;

// One bounce cycle starting at frame `f` (the top of the arc). 24 frames long.
// The ball's center is lifted by radius * scaleY so its bottom stays on the floor.
function bounce(f, topX, floorX, topY) {
  const onFloor = (scaleY) => FLOOR_Y - R * scaleY;
  return [
    { frame: f, props: {x: topX, y: topY, scaleX: 1, scaleY: 1 }, ease: 'easeInQuad' }, // falling speeds up
    { frame: f + 10, props: { x: floorX, y: onFloor(1.15), scaleX: 0.88, scaleY: 1.15 } }, // stretch before impact
    { frame: f + 12, props: { x: floorX, y: onFloor(0.65), scaleX: 1.35, scaleY: 0.65 } }, // squash on contact
    { frame: f + 14, props: { x: floorX, y: onFloor(1.12), scaleX: 0.9, scaleY: 1.12 }, ease: 'easeOutQuad' }, // rising slows down
  ];
}

// Flip 90 degrees over 8 frames, then hold for 4 frames.
function flips() {
  const keys = [];
  for (let i = 0; i < 4; i++) {
    const start = i * 12;
    const fromFill = i % 2 === 0 ? OCHRE : INK;
    const toFill = i % 2 === 0 ? INK : OCHRE;
    keys.push({ frame: start, props: { rotation: i * 90, fill: fromFill }, ease: [0.34, 1.56, 0.64, 1] });
    keys.push({ frame: start + 8, props: { rotation: (i + 1) * 90, fill: toFill } });
  }
  return keys;
}

export function buildDemoScene() {
  const ball = createShape({
    id: 'ball',
    name: 'Ball',
    type: 'circle',
    base: { radius: R, fill: INK},
    keyframes: [
      ...bounce(0, 225, 300, 140),
      ...bounce(24, 225, 150, 70),
      // A key one frame past the end, matching frame 0, makes the loop seamless.
      // It isn't shown on the dope sheet because frames only run 0..47.
      { frame: 48, props: { x: 225, y: 140, scaleX: 1, scaleY: 1 } },
    ],
  });

  const box = createShape({
    id: 'box',
    name: 'Box',
    type: 'rect',
    base: { x: 700, y: 300, width: 130, height: 90, cornerRadius: 10 },
    keyframes: flips(),
  });

  const floor = createShape({
    id: 'floor',
    name: 'Floor',
    type: 'rect',
    base: { x: 480, y: FLOOR_Y + 3, width: 960, height: 6, fill: INK},
  });

  const drop = createShape({
    id: 'drop',
    name: 'Drop',
    type: 'rect',
    base: { x: 480, width: 60, height: 60, cornerRadius: 6, fill: BLUE},
    keyframes: [
      { frame: 0, props: { y: 80 }, ease: 'easeOutBounce' },
      { frame: 24, props: { y: FLOOR_Y - 30 } }, // rests on the floor (half its height above it)
    ],
  });

  // Swings between 330° and 30°. The short way is 60°; the long way is 300°.
  const needle = createShape({
    id: 'needle',
    name: 'Needle',
    type: 'rect',
    base: { x: 860, y: 150, width: 12, height: 120, cornerRadius: 6, fill: INK, rotationMode: 'short' },
    keyframes: [
      { frame: 0, props: { rotation: 330 }, ease: 'easeInOutCubic' },
      { frame: 24, props: { rotation: 30 }, ease: 'easeInOutCubic' },
      { frame: 48, props: { rotation: 330 } }, // matches frame 0 for a seamless loop
    ],
  });

  return createScene({ width: 960, height: 540, fps: 24, frameCount: 48, shapes: [floor, ball, box, drop, needle] });
}
