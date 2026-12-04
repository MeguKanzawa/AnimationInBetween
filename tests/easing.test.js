import { test } from 'node:test';
import assert from 'node:assert/strict';
import { easings, cubicBezier, resolveEasing, parseTiming, formatTiming, CSS_TIMINGS } from '../src/easing.js';

const close = (a, b, eps = 1e-4) => assert.ok(Math.abs(a - b) < eps, `${a} is not close to ${b}`);

test('every easing except hold starts at 0 and ends at 1', () => {
  for (const [name, fn] of Object.entries(easings)) {
    if (name === 'hold') continue;
    close(fn(0), 0);
    close(fn(1), 1);
  }
});

test('ease-in is slower than linear at the start, ease-out is faster', () => {
  assert.ok(easings.easeInQuad(0.25) < 0.25);
  assert.ok(easings.easeOutQuad(0.25) > 0.25);
});

test('easeOutBack overshoots past 1 before settling', () => {
  assert.ok(easings.easeOutBack(0.7) > 1);
});

test('easeOutBounce never goes above the target or below the start', () => {
  for (let i = 0; i <= 1000; i++) {
    const t = i / 1000;
    const v = easings.easeOutBounce(t);
    assert.ok(v >= 0 && v <= 1 + 1e-9, `t = ${t} gave ${v}`);
  }
});

test('cubicBezier(0, 0, 1, 1) behaves like linear', () => {
  const ease = cubicBezier(0, 0, 1, 1);
  for (const t of [0.1, 0.33, 0.5, 0.9]) close(ease(t), t, 1e-3);
});

test('CSS ease-in-out is symmetric around the midpoint', () => {
  const ease = cubicBezier(0.42, 0, 0.58, 1);
  close(ease(0.5), 0.5, 1e-3);
  close(ease(0.2) + ease(0.8), 1, 1e-3);
});

test('resolveEasing accepts names, bezier arrays, and falls back to linear', () => {
  close(resolveEasing('easeInQuad')(0.5), 0.25);
  close(resolveEasing([0, 0, 1, 1])(0.5), 0.5, 1e-3);
  close(resolveEasing('notARealEasing')(0.5), 0.5);
});

test('parseTiming reads cubic-bezier(), bare numbers, and CSS keywords', () => {
  assert.deepEqual(parseTiming('cubic-bezier(0.42, 0, 0.58, 1)'), [0.42, 0, 0.58, 1]);
  assert.deepEqual(parseTiming('  CUBIC-BEZIER( 0.68,-0.55 , 0.27,1.55 )  '), [0.68, -0.55, 0.27, 1.55]);
  assert.deepEqual(parseTiming('0.25, 0.1, 0.25, 1'), [0.25, 0.1, 0.25, 1]);
  assert.deepEqual(parseTiming('ease-in-out'), [0.42, 0, 0.58, 1]);
  assert.deepEqual(parseTiming(' Linear '), [0, 0, 1, 1]);
});

test('parseTiming rejects anything that is not exactly four valid numbers', () => {
  assert.equal(parseTiming('0.5, 1'), null); // too few
  assert.equal(parseTiming('0, 0, 1, 1, 1'), null); // too many
  assert.equal(parseTiming('0.42,,0.58,1'), null); // empty part (Number('') would be 0)
  assert.equal(parseTiming('0.42, abc, 0.58, 1'), null); // not a number
  assert.equal(parseTiming('0, Infinity, 1, 1'), null); // not finite
  assert.equal(parseTiming('cubic-bezier(0.42, 0, 0.58, 1'), null); // missing ")"
  assert.equal(parseTiming(''), null);
  assert.equal(parseTiming(undefined), null);
});

test('parseTiming rejects x outside 0..1 but allows y to overshoot', () => {
  assert.equal(parseTiming('1.5, 0, 0.5, 1'), null);
  assert.equal(parseTiming('0.5, 0, -0.1, 1'), null);
  assert.deepEqual(parseTiming('0, -2, 1, 3'), [0, -2, 1, 3]);
});

test('parseTiming returns a copy of keyword values, so edits cannot change the table', () => {
  const v = parseTiming('ease');
  v[0] = 99;
  assert.deepEqual(CSS_TIMINGS.ease, [0.25, 0.1, 0.25, 1]);
});

test('formatTiming shows arrays as cubic-bezier() and names as they are', () => {
  assert.equal(formatTiming([0.42, 0, 0.58, 1]), 'cubic-bezier(0.42, 0, 0.58, 1)');
  assert.equal(formatTiming([0.123456, 1.56, 0.64, 1]), 'cubic-bezier(0.12, 1.56, 0.64, 1)');
  assert.equal(formatTiming('easeOutBounce'), 'easeOutBounce');
  // What formatTiming prints, parseTiming must read back.
  assert.deepEqual(parseTiming(formatTiming([0.68, -0.55, 0.27, 1.55])), [0.68, -0.55, 0.27, 1.55]);
});
