import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EASE_GROUPS, CUSTOM, presetFor, easeForPreset, parseBezierField, hintFor } from '../src/ease-presets.js';
import { easingNames, CSS_TIMINGS, resolveEasing } from '../src/easing.js';
import { Y_MIN, Y_MAX } from '../src/curve-editor.js';

const values = EASE_GROUPS.flatMap((g) => g.options.map((o) => o.value));

test('every easing in easing.js can be picked in the dropdown', () => {
  // Add an easing without an option and this fails, so the dropdown can't fall behind.
  for (const name of easingNames) assert.ok(values.includes(name), `${name} has no option`);
});

test('every CSS keyword can be picked too (linear is the same motion as Linear)', () => {
  for (const keyword of Object.keys(CSS_TIMINGS)) {
    if (keyword !== 'linear') assert.ok(values.includes(`css:${keyword}`), keyword);
  }
});

test('options are unique, and each one has a label and a hint', () => {
  assert.equal(new Set(values).size, values.length);
  for (const option of EASE_GROUPS.flatMap((g) => g.options)) {
    assert.ok(option.label && option.hint, option.value);
  }
});

test('every option stores an ease the animation can actually use', () => {
  for (const value of values) {
    const ease = easeForPreset(value, 'linear');
    assert.notEqual(ease, null, value);
    const fn = resolveEasing(ease);
    assert.equal(Math.round(fn(0) * 1000), 0, value);
    if (value !== 'hold') assert.equal(Math.round(fn(1) * 1000), 1000, value);
  }
});

test('picking an option and reading it back shows the same option', () => {
  for (const value of values) {
    assert.equal(presetFor(easeForPreset(value, 'easeInQuad')), value);
  }
});

test('presetFor: names, CSS keyword curves, and anything else is custom', () => {
  assert.equal(presetFor('easeOutBounce'), 'easeOutBounce');
  assert.equal(presetFor([0.42, 0, 1, 1]), 'css:ease-in');
  assert.equal(presetFor([0, 0, 1, 1]), 'linear');
  assert.equal(presetFor([0.2, 0, 0.4, 1]), CUSTOM);
  assert.equal(presetFor('notAnEasing'), CUSTOM);
});

test('custom curve starts from a look-alike of the current named ease', () => {
  assert.deepEqual(easeForPreset(CUSTOM, 'easeInQuad'), [0.11, 0, 0.5, 0]);
  const current = [0.2, 0, 0.4, 1];
  const kept = easeForPreset(CUSTOM, current);
  assert.deepEqual(kept, current);
  assert.notEqual(kept, current); // a copy
  assert.deepEqual(easeForPreset(CUSTOM, 'easeOutBounce'), CSS_TIMINGS.ease); // no bezier bounce
});

test('CSS keywords are stored as fresh copies of their curves', () => {
  const a = easeForPreset('css:ease-in', 'linear');
  assert.deepEqual(a, CSS_TIMINGS['ease-in']);
  assert.notEqual(a, CSS_TIMINGS['ease-in']);
});

test('typed handle numbers: x stays in 0..1, y in the editor range, junk is rejected', () => {
  assert.equal(parseBezierField(0, ' 0.25 '), 0.25);
  assert.equal(parseBezierField(0, '1.5'), 1);
  assert.equal(parseBezierField(2, '-1'), 0);
  assert.equal(parseBezierField(1, '1.4'), 1.4); // overshoot is fine
  assert.equal(parseBezierField(3, '9'), Y_MAX);
  assert.equal(parseBezierField(1, '-9'), Y_MIN);
  for (const text of ['', '  ', 'abc', 'Infinity']) assert.equal(parseBezierField(0, text), null, text);
});

test('hints exist for the help line', () => {
  assert.match(hintFor('easeInQuad'), /falling/);
  assert.equal(hintFor('nope'), '');
});
