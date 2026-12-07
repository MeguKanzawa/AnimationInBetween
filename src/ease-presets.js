// The easing dropdown's options, and the small conversions between what the dropdown shows
// and what a key stores. Pure (no DOM), so it's tested in Node; main.js builds the <select>
// from EASE_GROUPS, so this list is the only place the options are written down.
//
// A key's ease is one of:
//   - a name from easing.js ('easeOutBounce'), drawn by its function;
//   - a cubic-bezier array [x1, y1, x2, y2], which has handles you can drag and type.
// The CSS keywords (ease-in, ...) are stored as their bezier arrays, like the browser does.

import { easingNames, CSS_TIMINGS } from './easing.js';
import { Y_MIN, Y_MAX } from './curve-editor.js';

// Option values: an easing name, 'css:<keyword>', or 'custom'.
export const CUSTOM = 'custom';

// Labels say what the motion does; the real name is in brackets so it can be learned.
// `hint` is the one-line help shown under the dropdown.
export const EASE_GROUPS = [
  {
    label: 'Basic',
    options: [
      { value: 'linear', label: 'Linear: constant speed', hint: 'The same speed the whole way. Looks mechanical.' },
      { value: 'hold', label: 'Hold: jump at the next key', hint: 'Stays put, then jumps at the next key. For pose-to-pose previews.' },
    ],
  },
  {
    label: 'Slow in and slow out',
    options: [
      { value: 'easeInQuad', label: 'Ease in: speeds up (easeInQuad)', hint: 'Starts slow and speeds up, like something falling.' },
      { value: 'easeOutQuad', label: 'Ease out: slows down (easeOutQuad)', hint: 'Starts fast and slows down, like something thrown up.' },
      { value: 'easeInOutQuad', label: 'Ease in and out (easeInOutQuad)', hint: 'Slow at both ends. A natural move from pose to pose.' },
      { value: 'easeInCubic', label: 'Strong ease in (easeInCubic)', hint: 'Like ease in, but slower at the start and faster at the end.' },
      { value: 'easeOutCubic', label: 'Strong ease out (easeOutCubic)', hint: 'Like ease out, but a faster start and a longer settle.' },
      { value: 'easeInOutCubic', label: 'Strong ease in and out (easeInOutCubic)', hint: 'Slow at both ends, quick in the middle.' },
    ],
  },
  {
    label: 'Cartoony',
    options: [
      { value: 'easeOutBack', label: 'Overshoot (easeOutBack)', hint: 'Goes a little past the next key, then settles back.' },
      { value: 'easeOutBounce', label: 'Bounce (easeOutBounce)', hint: 'Bounces against the next key. Needs a long segment to show every bounce.' },
    ],
  },
  {
    label: 'CSS timings',
    options: [
      { value: 'css:ease', label: 'ease', hint: 'The CSS default: a quick start and a gentle stop. Drag the handles to change it.' },
      { value: 'css:ease-in', label: 'ease-in', hint: 'CSS ease-in: a gentle speed-up. Drag the handles to change it.' },
      { value: 'css:ease-out', label: 'ease-out', hint: 'CSS ease-out: a gentle slow-down. Drag the handles to change it.' },
      { value: 'css:ease-in-out', label: 'ease-in-out', hint: 'CSS ease-in-out: gentle at both ends. Drag the handles to change it.' },
    ],
  },
  {
    label: 'Your own',
    options: [
      { value: CUSTOM, label: 'Custom curve', hint: 'Drag the red handles, or type their numbers below. x is time, y is progress.' },
    ],
  },
];

const OPTIONS = new Map(EASE_GROUPS.flatMap((g) => g.options).map((o) => [o.value, o]));

export const hintFor = (value) => OPTIONS.get(value)?.hint ?? '';

// What the dropdown should show for a stored ease.
export function presetFor(ease) {
  if (typeof ease === 'string') return OPTIONS.has(ease) ? ease : CUSTOM;
  if (isBezier(ease)) {
    // A bezier equal to a CSS keyword shows as that keyword. [0, 0, 1, 1] is a straight
    // line, the same motion as Linear, so it shows as Linear.
    for (const [keyword, values] of Object.entries(CSS_TIMINGS)) {
      if (values.every((v, i) => v === ease[i])) return keyword === 'linear' ? 'linear' : `css:${keyword}`;
    }
  }
  return CUSTOM;
}

// Close cubic-bezier versions of the named easings (from easings.net), so "Custom curve"
// starts from what you had instead of from scratch. Bounce and hold have no bezier version:
// one cubic curve can't bounce or jump.
const LOOKALIKES = {
  linear: [0, 0, 1, 1],
  easeInQuad: [0.11, 0, 0.5, 0],
  easeOutQuad: [0.5, 1, 0.89, 1],
  easeInOutQuad: [0.45, 0, 0.55, 1],
  easeInCubic: [0.32, 0, 0.67, 0],
  easeOutCubic: [0.33, 1, 0.68, 1],
  easeInOutCubic: [0.65, 0, 0.35, 1],
  easeOutBack: [0.34, 1.56, 0.64, 1],
};

// The ease to store when `value` is picked in the dropdown, given the key's current ease.
// Always a fresh array, so two keys never share one (editing one would change both).
export function easeForPreset(value, current) {
  if (value === CUSTOM) {
    if (isBezier(current)) return [...current]; // already a curve: keep it
    return [...(LOOKALIKES[current] ?? CSS_TIMINGS.ease)];
  }
  if (value.startsWith('css:')) {
    const values = CSS_TIMINGS[value.slice(4)];
    return values ? [...values] : null;
  }
  return easingNames.includes(value) ? value : null;
}

// One typed handle number -> the value to store, or null if it isn't a number.
// index 0 and 2 are x (time): kept in 0..1, as CSS requires, or the curve would go back in
// time. 1 and 3 are y (progress): may overshoot, but only as far as the editor can show.
export function parseBezierField(index, text) {
  if (typeof text !== 'string' || text.trim() === '') return null; // Number('') is 0
  const n = Number(text.trim());
  if (!Number.isFinite(n)) return null;
  const [min, max] = index % 2 === 0 ? [0, 1] : [Y_MIN, Y_MAX];
  return Math.min(max, Math.max(min, n));
}

export const isBezier = (ease) =>
  Array.isArray(ease) && ease.length === 4 && ease.every((n) => typeof n === 'number' && Number.isFinite(n));
