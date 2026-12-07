import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lerpColor, sampleProperty, sampleShape } from '../src/interpolate.js';
import { createShape, setKeyframe, removeKeyframe, serializeScene, loadScene, createScene, findSegment, isAnimated } from '../src/scene.js';

const keys = [
  { frame: 0, props: { x: 0 }, ease: 'linear' },
  { frame: 10, props: { x: 100 }, ease: 'linear' },
];

test('linear interpolation between two keyframes', () => {
  assert.equal(sampleProperty(keys, 'x', 5), 50);
});

test('values hold before the first key and after the last', () => {
  assert.equal(sampleProperty(keys, 'x', -3), 0);
  assert.equal(sampleProperty(keys, 'x', 25), 100);
});

test('hold easing keeps the previous value until the next key', () => {
  const held = [{ ...keys[0], ease: 'hold' }, keys[1]];
  assert.equal(sampleProperty(held, 'x', 9), 0);
  assert.equal(sampleProperty(held, 'x', 10), 100);
});

test('properties are separate tracks', () => {
  const shape = createShape({
    base: { y: 7 },
    keyframes: [
      { frame: 0, props: { x: 0, rotation: 0 } },
      { frame: 4, props: { rotation: 40 } },
      { frame: 10, props: { x: 100 } },
    ],
  });
  const s = sampleShape(shape, 2);
  assert.equal(s.x, 20); // interpolates 0 -> 10, ignoring the key at frame 4
  assert.equal(s.rotation, 20);
  assert.equal(s.y, 7); // never keyed, so it comes from base
});

test('colors interpolate through RGB', () => {
  assert.equal(lerpColor('#000000', '#ffffff', 0.5), '#808080');
  assert.equal(lerpColor('#f00', '#00f', 0), '#ff0000');
});

test('setKeyframe merges props into an existing key and keeps keys sorted', () => {
  const shape = createShape({ keyframes: [{ frame: 10, props: { x: 1 } }] });
  setKeyframe(shape, 4, { x: 0 });
  setKeyframe(shape, 10, { y: 5 });
  assert.deepEqual(shape.keyframes.map((k) => k.frame), [4, 10]);
  assert.deepEqual(shape.keyframes[1].props, { x: 1, y: 5 });
  assert.equal(removeKeyframe(shape, 4), true);
  assert.equal(shape.keyframes.length, 1);
});

test('scenes survive a save and load round trip', () => {
  const scene = createScene({ shapes: [createShape({ id: 'a', keyframes: keys })] });
  const copy = loadScene(serializeScene(scene));
  assert.equal(sampleShape(copy.shapes[0], 5).x, 50);
});

test('a keyframe can ease each property differently', () => {
  const keys = [
    { frame: 0, props: { x: 0, y: 0 }, ease: { x: 'linear', default: 'easeInQuad' } },
    { frame: 10, props: { x: 100, y: 100 } },
  ];
  assert.equal(sampleProperty(keys, 'x', 5), 50); // linear
  assert.equal(sampleProperty(keys, 'y', 5), 25); // eased in
});

test('when two keys share a frame, the later one wins', () => {
  const keys = [
    { frame: 0, props: { x: 0}},
    { frame: 0, props: { x: 100}},
    { frame: 10, props: { x: 200}},
  ];
  assert.equal(sampleProperty(keys, 'x', 5), 150);
});

test('handles single key', () => {
  const keys = [
    { frame: 0, props: { x: 42 }},
  ];
  assert.equal(sampleProperty(keys, 'x', 5), 42);
});

test('handles negative keys', () => {
  const keys = [
    { frame: -10, props: { x: 0 }},
    { frame: 10, props: { x: 100 }},
  ];
  assert.equal(sampleProperty(keys, 'x', -15), 0);
  assert.equal(sampleProperty(keys, 'x', -5), 25);
  assert.equal(sampleProperty(keys, 'x', 0), 50);
});

test('findSegment returns the keys on either side of a frame', () => {
  const shape = createShape({
    keyframes: [
      {frame: 0, props: { x: 0 }},
      {frame: 10, props: { x: 1 }},
      {frame: 20, props: { x: 2 }},
    ]
  })
  assert.equal(findSegment(shape, 12).from.frame, 10);
  assert.equal(findSegment(shape, 12).to.frame, 20);
  assert.equal(findSegment(shape, 10).from.frame, 10); // on a key, the segment starts there
  assert.equal(findSegment(shape, 25), null); // after the last key theres nothing to ease
})

test('short rotation mode takes the short way around', () => {
  const keys = [
    { frame: 0, props: { rotation: 350, x: 0 } },
    { frame: 10, props: { rotation: 10, x: 100 } },
  ];
  assert.equal(sampleProperty(keys, 'rotation', 5, 'short') % 360, 0); // 350° + 10° = 360°, same as 0°
  assert.equal(sampleProperty(keys, 'rotation', 5), 180); // default mode goes the long way
  assert.equal(sampleProperty(keys, 'x', 5, 'short'), 50); // other properties aren't affected
});

test('isAnimated: needs keys on at least two different frames', () => {
  const shape = createShape({ id: 'floor' });
  assert.equal(isAnimated(shape), false); // no keys
  setKeyframe(shape, 12, { fill: '#ff0000' });
  assert.equal(isAnimated(shape), false); // one key holds the same value on every frame
  setKeyframe(shape, 20, { x: 50 });
  assert.equal(isAnimated(shape), true); // different properties still count: x and fill
});
