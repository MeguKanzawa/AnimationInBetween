import { buildDemoScene } from './demo-scene.js';
import { drawScene } from './renderer.js';
import { Playback } from './playback.js';
import { createDopeSheet } from './dopesheet.js';
import {
  createShape,
  setKeyframe,
  removeKeyframe,
  serializeScene,
  loadScene,
  findSegment,
  uniqueId,
  uniqueName,
  keyAllAt,
  moveKeyframe,
  retimeRange,
} from './scene.js';
import { createCurveEditor } from './curve-editor.js';
import { parseTiming, formatTiming } from './easing.js';
import { hitTest } from './hittest.js';
import { createHistory } from './history.js';
import { editShape, snapshotEdit, copyKeyframes, addShape, deleteShape } from './commands.js';
import {
  handlePositions,
  hitHandle,
  scaleFromHandle,
  createRotateDrag,
  cursorForHandle,
  HANDLE_HIT_PX,
  ROTATE_GAP_PX,
} from './handles.js';
import { sampleShape } from './interpolate.js';
import { PROPS, parsePropInput, keyState, formatNumber, toColorInputValue } from './properties.js';

const scene = buildDemoScene();

// Undo/redo for scene edits. Not called `history`: that name is already the browser's
// page history (window.history), so a typo or missing declaration would silently hit it.
const edits = createHistory();

const $ = (id) => document.getElementById(id);
const canvas = $('stage');
const ctx = canvas.getContext('2d');
const ui = {
  play: $('play'),
  prev: $('prev'),
  next: $('next'),
  onion: $('onion'),
  stepping: $('stepping'),
  loop: $('loop'),
  exportFrame: $('export-frame'),
  undo: $('undo'),
  redo: $('redo'),
  frameReadout: $('frame-readout'),
  timeReadout: $('time-readout'),
};

// While the fill's color picker is open and being changed, like a drag:
//   { shapeId, frame, before (keyframes), startFill (the fill shown when picking began) }
// The picker fires `input` on every color it passes through; all of them become ONE undo step.
let colorEdit = null;

// Render the canvas at device resolution so it stays sharp on high-DPI screens.
function sizeCanvas() {
  const dpr = window.devicePixelRatio || 1;
  canvas.width = Math.round(scene.width * dpr);
  canvas.height = Math.round(scene.height * dpr);
}

// Scene units per CSS pixel of the stage. The stage shows 960 scene units at whatever width
// CSS gives it; the renderer uses this to keep handles a fixed size on screen, and the
// stage drag uses it for the handle hit radius and the click-vs-drag threshold.
// (A hidden stage is 0 pixels wide; fall back to 1 instead of dividing by zero.)
const pxToScene = () => scene.width / (canvas.getBoundingClientRect().width || scene.width);

// "On twos" holds each drawing for 2 frames, which is how much hand-drawn anime is timed.
let stepping = 1;
const shownFrame = (f) => Math.floor(f / stepping) * stepping;

// The shape picked on the stage, by id (ids survive save and load; object references don't).
let selectedId = null;

const selectedShape = () => scene.shapes.find((s) => s.id === selectedId) ?? null;

// The key diamond picked on the dope sheet, as { shapeId, frame }, or null. Delete removes
// this key if there is one, and the selected shape otherwise. Clicking the stage clears it.
let selectedKey = null;

// While a key diamond is being dragged along the dope sheet (step 7):
//   { shapeId, from, current, range: { min, max }, startX, before (keyframes), moved }
let keyDrag = null;

const playback = new Playback({ fps: scene.fps, frameCount: scene.frameCount, onFrame: render });
playback.onStateChange = (playing) => {
  ui.play.textContent = playing ? 'Pause' : 'Play';
  ui.play.setAttribute('aria-pressed', String(playing));
};

const sheet = createDopeSheet($('sheet'), scene, {
  onSeek: (f) => {
    playback.pause();
    playback.seek(f);
  },
  onSelectShape: (id) => {
    selectedId = id;
    selectedKey = null;
    render();
  },
  // A diamond: select its shape and that key, and jump to it so its pose is on screen.
  onSelectKey: (id, frame) => {
    selectedId = id;
    selectedKey = { shapeId: id, frame };
    playback.pause();
    playback.seek(frame); // renders
  },
});

// The curve editor shows the selected shape's segment at the playhead: `seg` is that
// segment ({ from, to } keys) and `segShapeId` the shape it belongs to. Both are set by
// syncCurveEditor on every render, so they follow the selection, the playhead and undo.
let seg = null;
let segShapeId = null;
const shapeById = (id) => scene.shapes.find((s) => s.id === id) ?? null;

// While a curve handle is being dragged: which shape, its keyframes from before the drag,
// and the segment's start frame (where undo will move the playhead back to).
let drag = null;

// Per-property eases like { x: 'linear', default: 'easeInQuad' }: the editor edits `default`.
const isPerProperty = (e) => e && typeof e === 'object' && !Array.isArray(e);
const readEase = (key) => (isPerProperty(key.ease) ? key.ease.default ?? 'linear' : key.ease);
function writeEase(key, value) {
  key.ease = isPerProperty(key.ease) ? { ...key.ease, default: value } : value;
}

// editor --> scene: user dragged a handle. The scene updates live on every move, and the
// whole drag becomes ONE undo step when it ends (not one per pixel).
const editor = createCurveEditor(document.getElementById('curve'), {
  onChange: (ease) => {
    if (!seg) return;
    playback.pause(); // editing while playing would hop between segments mid-drag
    // First move of this drag: snapshot before writing anything.
    if (!drag) {
      const shape = shapeById(segShapeId);
      if (!shape) return;
      // The shape's id is saved, so the undo step goes to the shape that was dragged.
      drag = { shapeId: shape.id, before: copyKeyframes(shape.keyframes), frame: seg.from.frame };
    }
    writeEase(seg.from, ease);
    render();
  },
  onChangeEnd: () => {
    if (!drag) return;
    const { shapeId, before, frame } = drag;
    drag = null;
    const shape = shapeById(shapeId);
    // Dragged away and back to the same spot: nothing changed, so nothing to undo.
    if (!shape || JSON.stringify(before) === JSON.stringify(shape.keyframes)) return;
    // record, not run: the edit already happened live during the drag.
    const cmd = snapshotEdit(scene, shapeId, 'Drag easing', before, shape.keyframes);
    cmd.frame = frame;
    edits.record(cmd);
    render(); // enables the Undo button
  },
});

// timing text --> scene: user typed or pasted a CSS timing and pressed Enter (or left the field)
const timingInput = $('timing-editor');
timingInput.addEventListener('change', () => {
  if (!seg || !shapeById(segShapeId)) return;
  const text = timingInput.value.trim();
  // Unchanged named ease (like 'easeOutBounce'): nothing to do, and not an error.
  if (text === readEase(seg.from)) {
    timingInput.removeAttribute('aria-invalid');
    return;
  }
  const value = parseTiming(text);
  if (!value) {
    timingInput.setAttribute('aria-invalid', 'true');
    return;
  }
  timingInput.removeAttribute('aria-invalid');
  playback.pause();
  // Through the history so it can be undone. The key is found by frame inside the edit,
  // because undo swaps in fresh key objects and seg.from may be an old one by then.
  const frame = seg.from.frame;
  const cmd = editShape(scene, segShapeId, 'Change easing', (shape) => {
    writeEase(shape.keyframes.find((k) => k.frame === frame), value);
  });
  cmd.frame = frame; // where undo moves the playhead back to
  edits.run(cmd);
  render(); // render -> syncCurveEditor redraws the curve with the new value
});

// scene --> editor and timing text: the selected shape's segment under the playhead.
// When the playhead is ON a key, that's the segment starting there, so the curve shows
// that key's ease.
const curveNote = $('curve-note');
function syncCurveEditor() {
  const shape = selectedShape();
  segShapeId = shape?.id ?? null;
  // shownFrame, so "on twos" shows the segment that's actually on screen.
  seg = shape ? findSegment(shape, shownFrame(playback.frame)) : null;
  if (seg) editor.set(readEase(seg.from), seg.to.frame - seg.from.frame);
  else editor.set('linear', 0); // nothing selected, past the last key, or a shape with no keys

  if (!shape) curveNote.textContent = 'Select a shape on the stage';
  else if (!seg) curveNote.textContent = `${shape.name}: no segment at the playhead`;
  else curveNote.textContent = `${shape.name}, frames ${seg.from.frame + 1}–${seg.to.frame + 1}`;

  // Don't overwrite the text while someone is typing in it (this runs every frame during playback).
  if (document.activeElement === timingInput) return;
  timingInput.disabled = !seg;
  timingInput.value = seg ? formatTiming(readEase(seg.from)) : '';
  timingInput.removeAttribute('aria-invalid');
}

// Properties panel: the selected shape's values at the frame on screen. Editing a field
// keys that one property on that frame (auto-key, like dragging on the stage).
const sidePanel = document.querySelector('.side-panel');
const propsForm = $('props-form');
const propsFields = $('props-fields');
const propsNote = $('props-note');
const propInputs = [...propsForm.querySelectorAll('[data-prop]')];
const keyDots = new Map([...propsForm.querySelectorAll('[data-key-for]')].map((d) => [d.dataset.keyFor, d]));
const KEY_TEXT = {
  key: 'Keyed on this frame',
  between: 'Animated: editing adds a key here',
  base: 'Not animated: editing adds its first key',
};

// The text a field shows for a sampled value.
const displayValue = (prop, value) =>
  PROPS[prop].kind === 'color' ? toColorInputValue(value) : formatNumber(value);

// scene --> panel. Runs from render(), so it follows playback, scrubbing, drags and undo.
function syncPropsPanel() {
  const shape = selectedShape();
  propsFields.disabled = !shape;
  if (!shape) {
    propsNote.textContent = 'Select a shape on the stage';
    for (const input of propInputs) {
      input.value = ''; // a color input turns this into #000000; it's greyed out anyway
      input.removeAttribute('aria-invalid');
    }
    return;
  }

  // shownFrame, so "on twos" shows (and keys) the drawing that's actually on screen.
  const frame = shownFrame(playback.frame);
  const state = sampleShape(shape, frame);
  propsNote.textContent = `${shape.name}, frame ${frame + 1}`;

  for (const input of propInputs) {
    const prop = input.dataset.prop;
    const keyed = keyState(shape, prop, frame);
    const dot = keyDots.get(prop);
    dot.classList.toggle('is-key', keyed === 'key');
    dot.classList.toggle('is-between', keyed === 'between');
    dot.title = KEY_TEXT[keyed];

    // Don't overwrite what someone is typing (this runs every frame during playback).
    if (input === document.activeElement) continue;
    input.value = displayValue(prop, state[prop]);
    input.removeAttribute('aria-invalid');
  }
}

// panel --> scene: a number field was committed (Enter, leaving the field, or a spinner click).
// The fill field is a color input and gets its own handling (step 5).
propsForm.addEventListener('change', (e) => {
  const input = e.target;
  const prop = input.dataset.prop;
  if (!prop || PROPS[prop].kind !== 'number') return;
  const shape = selectedShape();
  if (!shape) return;

  const value = parsePropInput(prop, input.value);
  if (value === null) {
    // Empty or not a number: flag it and keep the bad text so it can be fixed.
    input.setAttribute('aria-invalid', 'true');
    return;
  }
  input.removeAttribute('aria-invalid');

  playback.pause(); // the keyed frame must be the one on screen
  const frame = shownFrame(playback.frame);
  // Show the value actually used (a scale of 0 becomes 0.05). render() skips the focused
  // field, so set it here.
  input.value = formatNumber(value);
  // Same value as already shown: nothing to key, so no key and no undo step. Compared with
  // the shown text too: a field showing 1.15 may stand for 1.1500000000000001, and
  // committing that unchanged text must not add a key.
  const current = sampleShape(shape, frame)[prop];
  if (value === current || String(value) === formatNumber(current)) return;

  // Only this one property: tracks are per property, so the others keep interpolating.
  const cmd = editShape(scene, shape.id, `Set ${PROPS[prop].label}`, (s) => {
    setKeyframe(s, frame, { [prop]: value });
  });
  cmd.frame = frame; // undo jumps back to the frame that was keyed
  edits.run(cmd);
  sheet.rebuild(); // there may be a new key diamond
  render();
});

// ---- Adding and deleting shapes and keys --------------------------------------------
// Every edit goes through the history (`edits.run`), then the dope sheet is rebuilt
// (rows or diamonds changed) and render() refreshes everything else.

const shapeActions = {
  addRect: $('add-rect'),
  addCircle: $('add-circle'),
  addKey: $('add-key'),
  deleteKey: $('delete-key'),
  deleteShape: $('delete-shape'),
};

const SHAPE_LABELS = { rect: 'Rectangle', circle: 'Circle' };

// A new shape in the middle of the stage, with no keys: it stays put until you move it,
// and the first drag (or field edit) gives it its first key. Added on top, and selected.
function addNewShape(type) {
  if (dragging()) return;
  const shape = createShape({
    id: uniqueId(scene, type),
    name: uniqueName(scene, SHAPE_LABELS[type]),
    type,
    base: { x: scene.width / 2, y: scene.height / 2 },
  });
  edits.run(addShape(scene, shape));
  selectedId = shape.id;
  selectedKey = null;
  sheet.rebuild();
  render();
}

function deleteSelectedShape() {
  const shape = selectedShape();
  if (!shape || dragging()) return;
  edits.run(deleteShape(scene, shape.id));
  selectedId = null;
  selectedKey = null;
  sheet.rebuild();
  render();
}

// "Set key": a key on the frame on screen that holds the pose already there.
function addKeyHere() {
  const shape = selectedShape();
  if (!shape || dragging()) return;
  playback.pause();
  const frame = shownFrame(playback.frame);
  if (shape.keyframes.some((k) => k.frame === frame)) return; // already keyed
  const cmd = editShape(scene, shape.id, 'Add key', (s) => keyAllAt(s, frame));
  cmd.frame = frame;
  edits.run(cmd);
  selectedKey = { shapeId: shape.id, frame }; // so Delete right after takes it back out
  sheet.rebuild();
  render();
}

function deleteKey(shapeId, frame) {
  const shape = shapeById(shapeId);
  if (!shape || dragging() || !shape.keyframes.some((k) => k.frame === frame)) return;
  const cmd = editShape(scene, shapeId, 'Delete key', (s) => removeKeyframe(s, frame));
  cmd.frame = frame; // undo jumps back to where the key was
  edits.run(cmd);
  selectedKey = null;
  sheet.rebuild();
  render();
}

// Alt+Left/Right: move the selected key one frame, within its neighbours. One undo step each.
function nudgeSelectedKey(step) {
  if (!selectedKey || dragging()) return;
  const { shapeId, frame } = selectedKey;
  const shape = shapeById(shapeId);
  const range = shape && retimeRange(shape, frame, scene.frameCount);
  const to = frame + step;
  if (!range || to < range.min || to > range.max) return;
  const cmd = editShape(scene, shapeId, 'Retime key', (s) => moveKeyframe(s, frame, to));
  cmd.frame = frame; // undo shows the key back where it was
  edits.run(cmd);
  selectedKey = { shapeId, frame: to };
  sheet.rebuild();
  playback.pause();
  playback.seek(to); // follow the key, so its pose stays on screen
}

shapeActions.addRect.addEventListener('click', () => addNewShape('rect'));
shapeActions.addCircle.addEventListener('click', () => addNewShape('circle'));
shapeActions.addKey.addEventListener('click', addKeyHere);
shapeActions.deleteKey.addEventListener('click', () => deleteKey(selectedId, shownFrame(playback.frame)));
shapeActions.deleteShape.addEventListener('click', deleteSelectedShape);

// scene --> buttons. Runs from render(). Everything is disabled mid-drag, like undo.
function syncShapeActions() {
  const shape = selectedShape();
  const busy = dragging();
  const keyedHere = !!shape && shape.keyframes.some((k) => k.frame === shownFrame(playback.frame));
  shapeActions.addRect.disabled = busy;
  shapeActions.addCircle.disabled = busy;
  shapeActions.addKey.disabled = !shape || keyedHere || busy;
  shapeActions.deleteKey.disabled = !keyedHere || busy;
  shapeActions.deleteShape.disabled = !shape || busy;
}

// Selection can point at things an edit took away: undoing "Add circle" removes the selected
// shape, undoing a retime moves the selected key off its frame. Drop those, so the panel
// never shows a shape that isn't there and Delete never targets a key that isn't there.
function dropStaleSelection() {
  if (!selectedShape()) selectedId = null;
  if (selectedKey && !shapeById(selectedKey.shapeId)?.keyframes.some((k) => k.frame === selectedKey.frame)) {
    selectedKey = null;
  }
}

// panel --> scene: the fill color. The picker fires `input` live while you move around in
// it and `change` once when you settle on a color (in Chrome and Firefox, when it closes).
// So it's handled like a drag: snapshot on the first `input`, update the scene live, and
// record one undo step on `change`.
const fillInput = $('prop-fill');

function startColorEdit() {
  const shape = selectedShape();
  if (!shape) return null;
  playback.pause(); // the keyed frame must stay the one on screen
  const frame = shownFrame(playback.frame);
  colorEdit = {
    shapeId: shape.id, // by id, and fixed: the selection could change before the picker closes
    frame,
    before: copyKeyframes(shape.keyframes),
    startFill: toColorInputValue(sampleShape(shape, frame).fill),
  };
  return colorEdit;
}

fillInput.addEventListener('input', () => {
  const value = parsePropInput('fill', fillInput.value);
  if (value === null) return; // can't happen with a color input, but never key junk
  const edit = colorEdit ?? startColorEdit();
  const shape = edit && scene.shapes.find((s) => s.id === edit.shapeId);
  if (!shape) return;
  setKeyframe(shape, edit.frame, { fill: value });
  render(); // live preview on the stage (render skips the focused picker itself)
});

function finishColorEdit() {
  if (!colorEdit) return;
  const { shapeId, frame, before, startFill } = colorEdit;
  colorEdit = null;
  const shape = scene.shapes.find((s) => s.id === shapeId);
  if (!shape) return;
  const finalFill = toColorInputValue(sampleShape(shape, frame).fill);
  if (finalFill === startFill) {
    // Back where it started (picked the same color, or the picker was cancelled and
    // reverted): undo whatever keys the live preview added, and record nothing.
    shape.keyframes.splice(0, shape.keyframes.length, ...copyKeyframes(before));
  } else {
    // record, not run: the edit already happened live while picking.
    const cmd = snapshotEdit(scene, shapeId, 'Set Fill', before, shape.keyframes);
    cmd.frame = frame;
    edits.record(cmd);
  }
  sheet.rebuild();
  render();
}

fillInput.addEventListener('change', () => {
  // Some browsers (or a hex typed straight into the picker) give a change with no input
  // before it: apply it now so it still goes through the one path above.
  if (!colorEdit) fillInput.dispatchEvent(new Event('input'));
  finishColorEdit();
});

// Escape in a number field: throw away the typing, show the scene's value again, and leave
// the field. (The window's keydown handler ignores keys inside inputs, so this lives here.)
// Not for the color input: there Escape belongs to the picker.
propsForm.addEventListener('keydown', (e) => {
  const input = e.target;
  const prop = input.dataset?.prop;
  if (e.key !== 'Escape' || !prop || PROPS[prop].kind !== 'number') return;
  const shape = selectedShape();
  if (!shape) return;
  e.preventDefault();
  input.value = displayValue(prop, sampleShape(shape, shownFrame(playback.frame))[prop]);
  input.removeAttribute('aria-invalid');
  input.blur(); // the value now matches the scene, so the change handler keys nothing
});

// No submit button, but Enter must never submit the form (that would reload the page).
propsForm.addEventListener('submit', (e) => e.preventDefault());

function render() {
  dropStaleSelection();
  const f = playback.frame;
  drawScene(ctx, scene, shownFrame(f), {
    onionSkin: ui.onion.checked,
    onionStep: stepping,
    selectedId,
    pxToScene: pxToScene(),
  });
  sheet.setCurrent(f);
  sheet.setSelected(selectedId); // highlights the row of the shape the panel is showing
  sheet.setSelectedKey(selectedKey); // rings the diamond Delete would remove
  ui.frameReadout.textContent = `Frame ${f + 1} of ${scene.frameCount}`;
  ui.timeReadout.textContent = `${(f / scene.fps).toFixed(2)} s`;
  syncCurveEditor();
  syncPropsPanel();
  syncShapeActions();
  // Scene -> UI, like everything else here: grey out when there's nothing to undo or redo.
  ui.undo.disabled = !edits.canUndo;
  ui.redo.disabled = !edits.canRedo;
}

// Saves the current frame at the scene's native size, without onion skins.
function exportFrame() {
  const off = document.createElement('canvas');
  off.width = scene.width;
  off.height = scene.height;
  drawScene(off.getContext('2d'), scene, shownFrame(playback.frame));
  off.toBlob((blob) => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `frame-${String(playback.frame + 1).padStart(4, '0')}.png`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  });
}

ui.play.addEventListener('click', () => playback.toggle());
ui.prev.addEventListener('click', () => playback.step(-1));
ui.next.addEventListener('click', () => playback.step(1));
ui.onion.addEventListener('change', render);
ui.loop.addEventListener('change', () => (playback.loop = ui.loop.checked));
ui.stepping.addEventListener('change', () => {
  stepping = Number(ui.stepping.value);
  render();
});
ui.exportFrame.addEventListener('click', exportFrame);

// Undo and redo, shared by the keyboard shortcuts and the buttons. Always the one `edits`
// history: a new createHistory() would be empty. Undo can add or remove keys, so the dope
// sheet is rebuilt, not just redrawn. Returns early when there was nothing to do.
// Mid-drag (curve handle, stage, color picker, or key diamond), the drag's "before" snapshot
// would no longer match.
const dragging = () => drag !== null || stageDrag !== null || colorEdit !== null || keyDrag !== null;
function undo() {
  if (dragging()) return;
  refreshAfterEdit(edits.undo());
}
function redo() {
  if (dragging()) return;
  refreshAfterEdit(edits.redo());
}
function refreshAfterEdit(cmd) {
  if (!cmd) return;
  sheet.rebuild();
  // Jump to the edited segment, so the change you just undid is the one on screen
  // (otherwise the curve editor may be showing a different segment and nothing seems to happen).
  if (cmd.frame !== undefined && cmd.frame !== playback.frame) {
    playback.pause();
    playback.seek(cmd.frame); // seek renders
  } else {
    render(); // also updates the buttons' disabled state
  }
}
ui.undo.addEventListener('click', undo);
ui.redo.addEventListener('click', redo);

window.addEventListener('keydown', (e) => {
  const inControl = e.target.closest('input, select, textarea');
  const undoKey = (e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'z';
  const redoKey = ((e.ctrlKey || e.metaKey) && e.shiftKey && !e.altKey && e.key.toLowerCase() === 'z') || ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y');
  const plain = !e.ctrlKey && !e.metaKey && !e.altKey;
  if (e.key === 'Escape' && stageDrag) {
    e.preventDefault();
    cancelStageDrag();
  } else if (e.key === 'Escape' && keyDrag) {
    e.preventDefault();
    cancelKeyDrag();
  } else if (e.code === 'Space') {
    if (inControl || e.target.closest('button')) return; // let focused controls handle Space
    e.preventDefault();
    playback.toggle();
  } else if (inControl) {
    return;
  } else if (e.altKey && selectedKey && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
    e.preventDefault();
    nudgeSelectedKey(e.key === 'ArrowLeft' ? -1 : 1);
  } else if (e.key === 'ArrowLeft' || e.key === ',') {
    e.preventDefault();
    playback.step(-1);
  } else if (e.key === 'ArrowRight' || e.key === '.') {
    e.preventDefault();
    playback.step(1);
  } else if (e.key === 'Home') {
    playback.seek(0);
  } else if (undoKey) {
    e.preventDefault();
    undo();
  } else if (redoKey) {
    e.preventDefault();
    redo();
  } else if (plain && (e.key === 'Delete' || e.key === 'Backspace')) {
    // The selected key if there is one, otherwise the selected shape.
    e.preventDefault();
    if (selectedKey) deleteKey(selectedKey.shapeId, selectedKey.frame);
    else deleteSelectedShape();
  } else if (plain && e.key.toLowerCase() === 'k') {
    e.preventDefault();
    addKeyHere();
  }
});

// The pointer's position in scene units. The stage shows 960 scene units at whatever width
// CSS gives it, so convert from CSS pixels (not canvas.width, which is device pixels).
function scenePoint(e) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: ((e.clientX - rect.left) * scene.width) / rect.width,
    y: ((e.clientY - rect.top) * scene.height) / rect.height,
  };
}

// A click shorter than this (in screen pixels) only selects; it doesn't move or set a key.
const MOVE_THRESHOLD_PX = 3;

// While a shape on the stage is being dragged. Everything is saved at pointerdown and the
// drag always works from it, so small per-move rounding never adds up:
//   mode:       'move', 'scale' or 'rotate' (scale and rotate are steps 5 and 6)
//   handle:     the grabbed handle, with its corner signs (null when moving)
//   frame:      the frame being keyed, fixed for the whole drag
//   startPoint: where the pointer went down, in scene units
//   start:      the shape's sampled state at `frame` when the drag began
//   before:     its keyframes then, for the undo step (step 4)
//   moved:      whether the pointer has gone past MOVE_THRESHOLD_PX yet
let stageDrag = null;

// The selected shape's handle under the point, as { shape, state, handle }, or null.
// Shared by pointerdown (what to grab) and hover (which cursor to show), so the two
// always agree on what's under the pointer.
function handleUnder(point, frame) {
  const shape = scene.shapes.find((s) => s.id === selectedId);
  if (!shape) return null;
  const state = sampleShape(shape, frame);
  const px = pxToScene();
  const handles = handlePositions(shape, state, { rotateGap: ROTATE_GAP_PX * px });
  const handle = hitHandle(point, handles, HANDLE_HIT_PX * px);
  return handle ? { shape, state, handle } : null;
}

// Cursor feedback, so it's clear what a press will do before pressing:
// a resize arrow over a corner, an open hand over the rotate handle, the move cross over
// a shape, and the normal arrow over empty paper.
function hoverCursor(point) {
  const frame = shownFrame(playback.frame);
  const grab = handleUnder(point, frame);
  if (grab) return cursorForHandle(grab.handle, grab.state);
  return hitTest(scene, frame, point) ? 'move' : '';
}

// The last pointer position over the stage, so the cursor can be refreshed after a drag
// ends from the keyboard (Escape), when there's no pointer event to read it from.
let lastPoint = null;
function refreshCursor() {
  canvas.style.cursor = lastPoint ? hoverCursor(lastPoint) : '';
}

// A side-panel field (properties or timing) with uncommitted text: commit it now, to the
// shape it belongs to. Called first thing on a press on the stage or a key diamond: the
// browser would only fire the field's change event after that handler, once the selection
// (and maybe a drag's undo snapshot) had already moved on.
function commitPanelEdits() {
  if (sidePanel.contains(document.activeElement)) document.activeElement.blur();
  finishColorEdit(); // same for a color still being picked (blur doesn't fire its change)
}

// Press on the stage: grab a handle of the selected shape, or select (and grab) the shape
// under the pointer, or deselect on empty paper.
canvas.addEventListener('pointerdown', (e) => {
  if (e.button !== 0) return; // primary button only (no right-click drags)
  commitPanelEdits();
  selectedKey = null; // clicking the stage clears the key selection (Delete then means the shape)
  const point = scenePoint(e);
  lastPoint = point;
  // shownFrame, so "on twos" hits and keys what's actually on screen.
  const frame = shownFrame(playback.frame);

  // 1. Handles of the selected shape come first: they sit on and outside its edge, where
  //    hitTest would miss the shape (and deselect it) or pick a shape behind.
  const grab = handleUnder(point, frame);
  let shape = grab?.shape ?? null;
  const handle = grab?.handle ?? null;

  // 2. Otherwise, the topmost shape under the pointer (or nothing).
  if (!handle) {
    shape = hitTest(scene, frame, point);
    selectedId = shape?.id ?? null;
  }

  if (shape) {
    const mode = handle ? handle.kind : 'move';
    const start = sampleShape(shape, frame);
    stageDrag = {
      mode,
      handle,
      shapeId: shape.id,
      frame,
      startPoint: point,
      start,
      before: copyKeyframes(shape.keyframes),
      moved: false,
      // Rotation needs memory between moves (the angle so far), so it gets its own tracker.
      rotator: mode === 'rotate' ? createRotateDrag(start, point) : null,
    };
    canvas.setPointerCapture(e.pointerId); // keep getting moves even outside the stage
    playback.pause(); // the keyed frame must stay the one on screen
    // While dragging: a closed hand for rotating; scale and move keep their hover cursor.
    canvas.style.cursor = mode === 'rotate' ? 'grabbing' : mode === 'scale' ? cursorForHandle(handle, start) : 'move';
  } else {
    canvas.style.cursor = '';
  }
  render();
});

canvas.addEventListener('pointermove', (e) => {
  const p = scenePoint(e);
  lastPoint = p;
  if (!stageDrag) {
    canvas.style.cursor = hoverCursor(p); // just hovering
    return;
  }
  const dx = p.x - stageDrag.startPoint.x;
  const dy = p.y - stageDrag.startPoint.y;

  // Ignore the tiny wobble of a normal click, so selecting doesn't create a key.
  if (!stageDrag.moved) {
    if (Math.hypot(dx, dy) < MOVE_THRESHOLD_PX * pxToScene()) return;
    stageDrag.moved = true;
  }

  const shape = scene.shapes.find((s) => s.id === stageDrag.shapeId);
  if (!shape) return;

  if (stageDrag.mode === 'move') {
    // Auto-key: from the drag-start position plus how far the pointer has gone. Only x and
    // y are keyed; the tracks are per property, so scale and rotation keep interpolating.
    const { start, frame } = stageDrag;
    setKeyframe(shape, frame, { x: start.x + dx, y: start.y + dy });
  } else if (stageDrag.mode === 'scale') {
    // Corner handle: the math lives in handles.js (tested in Node). Shift keeps proportions.
    const { start, frame, handle } = stageDrag;
    setKeyframe(shape, frame, scaleFromHandle(shape, start, handle, p, { uniform: e.shiftKey }));
  } else if (stageDrag.mode === 'rotate') {
    // Rotation handle: turn by how far the pointer has gone round the center. Shift snaps
    // to 15 degree steps.
    setKeyframe(shape, stageDrag.frame, stageDrag.rotator.update(p, { snap: e.shiftKey }));
  }

  render();
});

const DRAG_LABELS = { move: 'Move', scale: 'Scale', rotate: 'Rotate' };

// Pointer released: the whole drag becomes ONE undo step, like the curve editor's drag.
function endStageDrag() {
  if (!stageDrag) return; // a click on empty paper started no drag
  const { moved, shapeId, before, frame, mode } = stageDrag;
  stageDrag = null;
  refreshCursor(); // back to the hover cursor for whatever is under the pointer now
  if (!moved) return; // a plain click: selection already happened on pointerdown

  const shape = scene.shapes.find((s) => s.id === shapeId);
  // Dragged away and back to the exact start: nothing changed, so nothing to undo.
  if (shape && JSON.stringify(before) !== JSON.stringify(shape.keyframes)) {
    // record, not run: the edit already happened live during the drag.
    const cmd = snapshotEdit(scene, shapeId, DRAG_LABELS[mode], before, shape.keyframes);
    cmd.frame = frame; // undo jumps back to the frame that was keyed
    edits.record(cmd);
  }
  sheet.rebuild(); // dragging may have added a key, so a new diamond appears
  render(); // also enables the Undo button
}

// Drag interrupted (Escape, or the browser took the pointer away): put the keys back as
// they were and record nothing, as if the drag never happened.
function cancelStageDrag() {
  if (!stageDrag) return;
  const { moved, shapeId, before } = stageDrag;
  stageDrag = null;
  const shape = scene.shapes.find((s) => s.id === shapeId);
  if (moved && shape) {
    shape.keyframes.splice(0, shape.keyframes.length, ...copyKeyframes(before));
    sheet.rebuild();
  }
  refreshCursor(); // after restoring, so it matches where the shape is now
  render();
}

canvas.addEventListener('pointerup', endStageDrag);
canvas.addEventListener('pointercancel', cancelStageDrag);

// ---- Dragging key diamonds along the dope sheet to retime them ------------------------
// Like the stage drag: snapshot on pointerdown, move the key live, ONE undo step on release.
// The key may move only between its neighbours (retimeRange), so keys never swap or stack.
const sheetRoot = $('sheet');

// After a real drag the browser still fires a click on release, which would select or seek
// again. This swallows that one click; it's reset on every press, so it can't go stale.
let justDragged = false;

sheetRoot.addEventListener('pointerdown', (e) => {
  justDragged = false;
  if (e.button !== 0) return;
  const cell = e.target.closest('.track-cell.key');
  if (!cell || dragging()) return;
  commitPanelEdits();
  const shape = shapeById(cell.dataset.shapeId);
  const from = Number(cell.dataset.frame);
  const range = shape && retimeRange(shape, from, scene.frameCount);
  if (!range) return;
  keyDrag = {
    shapeId: shape.id,
    from,
    current: from,
    range,
    startX: e.clientX,
    before: copyKeyframes(shape.keyframes),
    moved: false,
  };
  // On the sheet itself, not the cell: rebuild() replaces the cells mid-drag.
  sheetRoot.setPointerCapture(e.pointerId);
});

sheetRoot.addEventListener('pointermove', (e) => {
  if (!keyDrag) return;
  // A plain click (selecting the key) shouldn't retime it by accident.
  if (!keyDrag.moved) {
    if (Math.abs(e.clientX - keyDrag.startX) < MOVE_THRESHOLD_PX) return;
    keyDrag.moved = true;
    playback.pause();
    selectedId = keyDrag.shapeId;
  }
  const shape = shapeById(keyDrag.shapeId);
  const at = sheet.frameAt(e.clientX);
  if (!shape || at === null) return;
  const to = Math.max(keyDrag.range.min, Math.min(keyDrag.range.max, at));
  if (to === keyDrag.current || !moveKeyframe(shape, keyDrag.current, to)) return;
  keyDrag.current = to;
  selectedKey = { shapeId: shape.id, frame: to };
  sheet.rebuild();
  playback.seek(to); // the playhead follows the key, so its pose is on screen (renders)
});

function endKeyDrag() {
  if (!keyDrag) return;
  const { shapeId, from, current, before, moved } = keyDrag;
  keyDrag = null;
  if (moved) {
    justDragged = true;
    const shape = shapeById(shapeId);
    if (shape && current !== from) {
      // record, not run: the key already moved live during the drag.
      const cmd = snapshotEdit(scene, shapeId, 'Retime key', before, shape.keyframes);
      cmd.frame = from; // undo shows the key back where it was
      edits.record(cmd);
    }
  }
  render(); // re-enables the buttons and Undo
}

// Escape or a lost pointer: put the key back and record nothing.
function cancelKeyDrag() {
  if (!keyDrag) return;
  const { shapeId, from, before, moved } = keyDrag;
  keyDrag = null;
  const shape = shapeById(shapeId);
  if (moved && shape) {
    justDragged = true;
    shape.keyframes.splice(0, shape.keyframes.length, ...copyKeyframes(before));
    selectedKey = { shapeId, frame: from };
    sheet.rebuild();
    playback.seek(from); // renders
  } else {
    render();
  }
}

sheetRoot.addEventListener('pointerup', endKeyDrag);
sheetRoot.addEventListener('pointercancel', cancelKeyDrag);
// Capture phase, so it runs before the dope sheet's own click handler. A keyboard "click"
// (Enter on a frame button, detail 0) is never a drag release, so it's never swallowed.
sheetRoot.addEventListener(
  'click',
  (e) => {
    if (!justDragged || e.detail === 0) return;
    justDragged = false;
    e.stopImmediatePropagation();
  },
  true,
);

window.addEventListener('resize', () => {
  sizeCanvas();
  render();
});

sizeCanvas();
render();

// A console handle for experimenting before the editor UI exists. Try:
//   const ball = inbetween.scene.shapes[1];
//   inbetween.setKeyframe(ball, 6, { x: 400 }, 'easeOutBack'); inbetween.refresh();
//   copy(inbetween.save())   // copies the scene JSON to your clipboard
window.inbetween = {
  scene,
  edits,
  setKeyframe,
  removeKeyframe,
  save: () => serializeScene(scene),
  load(json) {
    Object.assign(scene, loadScene(json)); // keep the same object so every module sees the update
    // Old commands point at the old scene's keys; undoing one now would paste them into this scene.
    edits.clear();
    drag = null;
    stageDrag = null;
    colorEdit = null; // its snapshot is of the old scene
    keyDrag = null;
    selectedKey = null;
    justDragged = false;
    if (!scene.shapes.some((s) => s.id === selectedId)) selectedId = null;
    playback.fps = scene.fps;
    playback.frameCount = scene.frameCount;
    sizeCanvas();
    sheet.rebuild();
    playback.seek(0);
  },
  refresh() {
    sheet.rebuild();
    render();
  },
};
