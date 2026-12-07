import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parsePropInput, keyState, formatNumber, toColorInputValue } from '../src/properties.js';
import { MIN_SCALE } from '../src/handles.js';
import { buildDemoScene } from '../src/demo-scene.js';

const scene = buildDemoScene();
const shape = (id) => scene.shapes.find((s) => s.id === id);

test('numbers are trimmed and parsed', () => {
  assert.equal(parsePropInput('x', '  12.5 '), 12.5);
  assert.equal(parsePropInput('rotation', '-720'), -720);
  assert.equal(parsePropInput('y', '0'), 0); // 0 is a real position, unlike a 0 scale
});

test('empty and non-numeric text is rejected, not read as 0', () => {
  for (const text of ['', '   ', 'abc', '1.2.3', 'Infinity', 'NaN']) {
    assert.equal(parsePropInput('x', text), null, JSON.stringify(text));
  }
});

test('scales stay at least MIN_SCALE from zero and keep their sign', () => {
  assert.equal(parsePropInput('scaleX', '0'), MIN_SCALE);
  assert.equal(parsePropInput('scaleY', '0.01'), MIN_SCALE);
  assert.equal(parsePropInput('scaleX', '-0.01'), -MIN_SCALE); // a flipped shape stays flipped
  assert.equal(parsePropInput('scaleX', '-1.5'), -1.5);
  // Other numbers have no such limit.
  assert.equal(parsePropInput('rotation', '0.01'), 0.01);
});

test('colors are hex only, returned as lowercase #rrggbb', () => {
  assert.equal(parsePropInput('fill', '#ABC'), '#aabbcc');
  assert.equal(parsePropInput('fill', ' #E8A93B '), '#e8a93b');
  for (const text of ['red', 'e8a93b', '#12345', '#ggg', '']) {
    assert.equal(parsePropInput('fill', text), null, JSON.stringify(text));
  }
});

test('unknown properties and non-strings are rejected', () => {
  assert.equal(parsePropInput('width', '10'), null);
  assert.equal(parsePropInput('x', 10), null);
});

test('keyState: keyed on this frame, animated between keys, or never keyed', () => {
  const ball = shape('ball');
  assert.equal(keyState(ball, 'y', 0), 'key');
  assert.equal(keyState(ball, 'y', 5), 'between');
  assert.equal(keyState(ball, 'fill', 0), 'base'); // the ball's color is never keyed
});

test('keyState is per property: a key on this frame may not set this property', () => {
  // The box's key on frame 0 sets rotation and fill, but x is never keyed on the box.
  const box = shape('box');
  assert.equal(keyState(box, 'rotation', 0), 'key');
  assert.equal(keyState(box, 'fill', 0), 'key');
  assert.equal(keyState(box, 'x', 0), 'base');
});

test('a shape with no keys is all base values', () => {
  assert.equal(keyState(shape('floor'), 'x', 0), 'base');
});

test('formatNumber shows at most 2 decimals, without trailing zeros', () => {
  assert.equal(formatNumber(1.1500000000000001), '1.15');
  assert.equal(formatNumber(300), '300');
  assert.equal(formatNumber(-0.004), '0');
  assert.equal(formatNumber(undefined), '');
});

test('toColorInputValue gives the color input a value it accepts', () => {
  assert.equal(toColorInputValue('#ABC'), '#aabbcc');
  assert.equal(toColorInputValue('#2b2f36'), '#2b2f36');
  assert.equal(toColorInputValue(undefined), '#000000');
});
