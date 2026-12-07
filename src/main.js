import { buildDemoScene } from './demo-scene.js';
import { drawScene } from './renderer.js';
import { Playback } from './playback.js';
import { createDopeSheet } from './dopesheet.js';
import {
  createScene,
  createShape,
  setKeyframe,
  removeKeyframe,
  findSegment,
  uniqueId,
  uniqueName,
  keyAllAt,
  moveKeyframe,
  retimeRange,
} from './scene.js';
import { createCurveEditor } from './curve-editor.js';
import { parseTiming } from './easing.js';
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
import { toFile, fromFile, MAX_FILE_BYTES, DEFAULT_FILE_NAME } from './file-format.js';
import { EASE_GROUPS, presetFor, easeForPreset, hintFor, parseBezierField, isBezier } from './ease-presets.js';
import { createZip } from './zip.js';
import { frameFileName, exportBaseName, exportFrames } from './export.js';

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
  exportFrames: $('export-frames'),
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

// ---- Ease dropdown and handle fields
// The dropdown lists every easing (built from ease-presets.js); a curve (cubic-bezier) also
// gets four number fields for its handles. Each change is one undo step.

const easeSelect = $('ease-select');
const easeHelp = $('ease-help');
const bezierFields = $('bezier-fields');
const bezierInputs = [...bezierFields.querySelectorAll('input[data-index]')];

// Fill the dropdown once, from the one list of options.
for (const group of EASE_GROUPS) {
  const optgroup = document.createElement('optgroup');
  optgroup.label = group.label;
  for (const { value, label } of group.options) optgroup.append(new Option(label, value));
  easeSelect.append(optgroup);
}

// Sets the ease of the segment at the playhead, through the history.
function setSegmentEase(ease, label) {
  if (!seg || !shapeById(segShapeId) || dragging()) return;
  if (JSON.stringify(readEase(seg.from)) === JSON.stringify(ease)) return; // no change, no undo step
  playback.pause();
  // The key is found by frame inside the edit, because undo swaps in fresh key objects and
  // seg.from may be an old one by then.
  const frame = seg.from.frame;
  const cmd = editShape(scene, segShapeId, label, (shape) => {
    writeEase(shape.keyframes.find((k) => k.frame === frame), ease);
  });
  cmd.frame = frame; // where undo moves the playhead back to
  edits.run(cmd);
  render(); // redraws the curve, the dropdown and the fields
}

// dropdown --> scene. "Custom curve" starts from a curve that looks like the current ease.
easeSelect.addEventListener('change', () => {
  if (!seg) return;
  const ease = easeForPreset(easeSelect.value, readEase(seg.from));
  if (ease !== null) setSegmentEase(ease, 'Change easing');
});

// handle fields --> scene: one number changed (Enter, leaving the field, or the arrows).
bezierFields.addEventListener('change', (e) => {
  const input = e.target;
  const current = seg && readEase(seg.from);
  if (!input.dataset.index || !isBezier(current)) return;
  const index = Number(input.dataset.index);
  const value = parseBezierField(index, input.value);
  if (value === null) {
    input.setAttribute('aria-invalid', 'true'); // empty or not a number: keep it to fix
    return;
  }
  input.removeAttribute('aria-invalid');
  input.value = formatHandle(value); // shows a clamped value (x of 1.5 becomes 1)
  const next = [...current];
  next[index] = value;
  setSegmentEase(next, 'Change easing');
});

// Pasting a whole CSS timing ("cubic-bezier(0.1, 0.7, 1, 0.1)" or "ease-in") into any of
// the fields sets all four. Anything else pastes normally, as a single number.
bezierFields.addEventListener('paste', (e) => {
  const ease = parseTiming(e.clipboardData?.getData('text') ?? '');
  if (!ease || !seg) return;
  e.preventDefault();
  e.target.blur();
  setSegmentEase(ease, 'Paste easing');
});

const formatHandle = (v) => String(+v.toFixed(3));

// scene --> curve, dropdown and handle fields: the selected shape's segment under the playhead.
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

  // Dropdown and help line. Nothing to ease (no segment here): greyed out and empty.
  const ease = seg ? readEase(seg.from) : null;
  easeSelect.disabled = !seg;
  const shown = seg ? presetFor(ease) : ''; // '' matches no option: the box shows empty
  if (easeSelect.value !== shown) easeSelect.value = shown; // only on a change, so an open list isn't disturbed
  easeHelp.textContent = seg ? hintFor(presetFor(ease)) : 'Put the playhead between two keys of the selected shape.';

  // Handle fields: only for curves. A named ease like bounce has no handles; picking
  // "Custom curve" turns it into a curve that looks like it.
  bezierFields.hidden = !isBezier(ease);
  if (bezierFields.hidden) return;
  bezierInputs.forEach((input, i) => {
    // Don't overwrite a number while someone is typing it (this runs every frame during playback).
    if (input === document.activeElement) return;
    input.value = formatHandle(ease[i]);
    input.removeAttribute('aria-invalid');
  });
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
  syncFileState();
  // Scene -> UI, like everything else here: grey out when there's nothing to undo or redo.
  ui.undo.disabled = !edits.canUndo;
  ui.redo.disabled = !edits.canRedo;
}

// Hands `blob` to the browser as a download called `filename`. Shared by the PNG export and
// by Save in browsers without a save dialog API.
function downloadBlob(blob, filename) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

// Saves the current frame at the scene's native size, without onion skins.
function exportFrame() {
  const off = document.createElement('canvas');
  off.width = scene.width;
  off.height = scene.height;
  drawScene(off.getContext('2d'), scene, shownFrame(playback.frame));
  off.toBlob((blob) => downloadBlob(blob, frameFileName(playback.frame, scene.frameCount)));
}

// ---- Export every frame as PNGs in one zip (milestone 4)
// Frame by frame, not in real time: each frame is drawn and encoded before the next, so a
// slow computer makes the export take longer but never drops a frame.
// Runs from a COPY of the scene, so editing while it runs can't mix two versions into one
// export. Clicking the button again cancels.

const EXPORT_FRAMES_LABEL = ui.exportFrames.textContent;
let exportJob = null; // { cancelled } while an export runs

// canvas.toBlob as a promise. A null blob means the browser couldn't encode the image.
const canvasToPng = (canvas) =>
  new Promise((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('the browser could not make a PNG'))), 'image/png'),
  );

async function exportFramesZip() {
  if (exportJob) {
    exportJob.cancelled = true; // the loop checks this between frames
    return;
  }
  commitPanelEdits(); // a half-typed value belongs in the export
  if (dragging()) return;

  const job = (exportJob = { cancelled: false });
  const copy = JSON.parse(JSON.stringify(scene)); // plain data, so this is a full copy
  const order = exportFrames(copy.frameCount, stepping); // "on twos" exports what plays
  const base = exportBaseName(fileName);
  const off = document.createElement('canvas');
  off.width = copy.width; // native size, like "Save frame as PNG"
  off.height = copy.height;
  const offCtx = off.getContext('2d');

  try {
    const files = [];
    let last = { frame: -1, data: null };
    for (let i = 0; i < order.length; i++) {
      if (job.cancelled) {
        showStatus('Export cancelled.');
        return;
      }
      ui.exportFrames.textContent = `Cancel export (${i + 1}/${order.length})`;
      // On twos, the next frame is the same drawing: reuse its PNG instead of encoding again.
      if (order[i] !== last.frame) {
        drawScene(offCtx, copy, order[i]); // no onion skins, no selection
        const png = await canvasToPng(off); // awaiting also lets the page redraw the button
        last = { frame: order[i], data: new Uint8Array(await png.arrayBuffer()) };
      }
      files.push({ name: `${base}/${frameFileName(i, copy.frameCount)}`, data: last.data });
    }
    downloadBlob(new Blob([createZip(files)], { type: 'application/zip' }), `${base}.zip`);
    showStatus(`Exported ${files.length} frames as ${base}.zip`);
  } catch (err) {
    showStatus(`Couldn't export the frames: ${err.message}`, { error: true });
  } finally {
    exportJob = null;
    ui.exportFrames.textContent = EXPORT_FRAMES_LABEL;
  }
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
ui.exportFrames.addEventListener('click', exportFramesZip);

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
  const mod = (e.ctrlKey || e.metaKey) && !e.altKey;
  // Save and Open work even while typing in a field (saving mid-edit is normal), so they come
  // before the "inside an input" check. preventDefault, or the browser saves the web page.
  if (mod && e.key.toLowerCase() === 's') {
    e.preventDefault();
    saveScene({ saveAs: e.shiftKey });
    return;
  }
  if (mod && !e.shiftKey && e.key.toLowerCase() === 'o') {
    e.preventDefault();
    openScene();
    return;
  }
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

// A side-panel field (properties or curve handles) with uncommitted text: commit it now, to the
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

// ---- Files: New, Open, Save -----------------------------------------------------------
// The checking and the file format live in file-format.js (tested in Node). This part is
// the browser side: file pickers, downloads, messages, and "unsaved changes".

const fileUi = {
  newScene: $('new-scene'),
  open: $('open-scene'),
  save: $('save-scene'),
  input: $('open-file'),
  status: $('file-status'),
  restore: $('restore-autosave'),
};

// For browsers with the File System Access API (Chrome, Edge).
const FILE_TYPES = [{ description: 'Inbetween scene', accept: { 'application/json': ['.json'] } }];
const canPickFiles = typeof window.showOpenFilePicker === 'function';
const canSaveInPlace = typeof window.showSaveFilePicker === 'function';

// The open file's name (for Save and the tab title), and its handle when the browser's file
// API gave us one: then Save writes straight back to that file instead of downloading a copy.
let fileName = DEFAULT_FILE_NAME;
let fileHandle = null;

// Unsaved changes: the history's newest command when the scene was last saved, opened or
// started. If it's a different one now, something changed since; undoing back to it counts
// as unchanged again. NEVER_SAVED is for a restored autosave, which isn't in any file yet.
const NEVER_SAVED = Symbol('never saved');
let savedAt = null;
const isDirty = () => edits.current !== savedAt;
const markClean = () => (savedAt = edits.current);

function showStatus(message, { error = false } = {}) {
  fileUi.status.textContent = message; // textContent, never innerHTML: file names come from outside
  fileUi.status.classList.toggle('is-error', error);
}

// scene --> file UI. Runs from render(): the tab title shows • while there are unsaved changes.
function syncFileState() {
  const title = `${isDirty() ? '• ' : ''}${fileName} – Inbetween`;
  if (document.title !== title) document.title = title; // render runs every frame; only write changes
  const busy = dragging();
  fileUi.newScene.disabled = busy;
  fileUi.open.disabled = busy;
  fileUi.save.disabled = busy;
  scheduleAutosave();
}

// Puts a whole new scene in the editor: Open, New, Restore and the console all come here.
// Same object (Object.assign), so every module holding `scene` sees the new one.
function replaceScene(newScene) {
  playback.pause();
  Object.assign(scene, newScene); // createScene sets every field, so nothing old survives
  // Old commands point at the old scene's shapes; undoing one now would paste them in here.
  edits.clear();
  drag = null;
  stageDrag = null;
  colorEdit = null;
  keyDrag = null;
  justDragged = false;
  // Not kept by id: another file can use 'ball' for an unrelated shape.
  selectedId = null;
  selectedKey = null;
  canvas.style.cursor = '';
  playback.fps = scene.fps;
  playback.frameCount = scene.frameCount;
  sizeCanvas(); // the new scene may be a different size
  sheet.rebuild();
  markClean();
  playback.seek(0); // renders
}

// A half-typed value counts as an edit, so it's committed first. Nothing while dragging.
function readyForFileAction() {
  commitPanelEdits();
  return !dragging();
}

const confirmDiscard = () => !isDirty() || window.confirm(`Discard unsaved changes to ${fileName}?`);

// ---- Save

async function saveScene({ saveAs = false } = {}) {
  if (!readyForFileAction()) return;
  const text = toFile(scene);
  const savedCommand = edits.current; // what this file holds, even if you edit during the await
  try {
    if (canSaveInPlace) {
      // First save (or Save As): ask where. After that, write back to the same file.
      if (saveAs || !fileHandle) {
        fileHandle = await window.showSaveFilePicker({ suggestedName: fileName, types: FILE_TYPES });
      }
      const writable = await fileHandle.createWritable();
      await writable.write(text);
      await writable.close();
      fileName = fileHandle.name;
    } else {
      // Firefox and Safari: a download. The browser decides where it goes.
      downloadBlob(new Blob([text], { type: 'application/json' }), fileName);
    }
  } catch (err) {
    if (err.name === 'AbortError') return; // closed the save dialog: not an error
    showStatus(`Couldn't save ${fileName}: ${err.message}`, { error: true });
    return;
  }
  savedAt = savedCommand;
  clearAutosave(); // it's in a file now (first: it may clear a restore offer's message)
  showStatus(`Saved ${fileName}`);
  render(); // removes the • from the title
}

// ---- Open
// "Discard unsaved changes?" is asked AFTER a file is picked and checked, not before:
// browsers only open a file picker right after a click or key press, and a confirm() dialog
// in between could use that up. It also means a bad file never asks you anything.

async function openScene() {
  if (!readyForFileAction()) return;
  if (!canPickFiles) {
    fileUi.input.click(); // continues in the input's change event
    return;
  }
  let handle;
  try {
    [handle] = await window.showOpenFilePicker({ types: FILE_TYPES });
  } catch (err) {
    if (err.name !== 'AbortError') showStatus(`Couldn't open a file: ${err.message}`, { error: true });
    return;
  }
  openFile(await handle.getFile(), handle);
}

fileUi.input.addEventListener('change', () => {
  const file = fileUi.input.files[0];
  // Reset right away: otherwise picking the same file again doesn't fire `change`.
  fileUi.input.value = '';
  if (file) openFile(file, null);
});

// Shared by the picker, the file input and drag-and-drop. `handle` is null when the browser
// gave us only the file's contents; Save then asks where to save.
async function openFile(file, handle) {
  if (file.size > MAX_FILE_BYTES) {
    showStatus(`Couldn't open ${file.name}: it's too big to be a scene file.`, { error: true });
    return;
  }
  let text;
  try {
    text = await file.text();
  } catch {
    showStatus(`Couldn't read ${file.name}.`, { error: true });
    return;
  }
  const { scene: opened, error } = fromFile(text);
  if (error) {
    // The current scene is left exactly as it was.
    showStatus(`Couldn't open ${file.name}: ${error}`, { error: true });
    return;
  }
  if (dragging() || !confirmDiscard()) return;
  replaceScene(opened);
  fileName = file.name;
  fileHandle = handle;
  clearAutosave();
  showStatus(`Opened ${file.name}`);
  render(); // the title shows the new name
}

// ---- New

function newScene() {
  if (!readyForFileAction() || !confirmDiscard()) return;
  replaceScene(createScene());
  fileName = DEFAULT_FILE_NAME;
  fileHandle = null;
  clearAutosave();
  showStatus('New empty scene. Add a shape to start.');
  render();
}

fileUi.newScene.addEventListener('click', newScene);
fileUi.open.addEventListener('click', openScene);
fileUi.save.addEventListener('click', () => saveScene());

// Closing or reloading the tab with unsaved changes: the browser's own "Leave site?" prompt.
window.addEventListener('beforeunload', (e) => {
  if (!isDirty()) return;
  e.preventDefault();
  e.returnValue = ''; // older browsers need this as well
});

// ---- Drag a scene file onto the page
// dragenter/dragleave fire for every child element crossed, so count them to know when the
// file really left the page. Only for files (not text or a shape dragged on the stage).
let fileDragDepth = 0;
const hasFiles = (e) => [...(e.dataTransfer?.types ?? [])].includes('Files');
const setDropTarget = (on) => document.body.classList.toggle('is-drop-target', on);

window.addEventListener('dragenter', (e) => {
  if (!hasFiles(e)) return;
  fileDragDepth++;
  setDropTarget(true);
});
window.addEventListener('dragleave', (e) => {
  if (!hasFiles(e)) return;
  fileDragDepth = Math.max(0, fileDragDepth - 1);
  if (fileDragDepth === 0) setDropTarget(false);
});
// Without preventDefault here, the browser won't allow a drop at all.
window.addEventListener('dragover', (e) => {
  if (!hasFiles(e)) return;
  e.preventDefault();
  e.dataTransfer.dropEffect = 'copy';
});
window.addEventListener('drop', (e) => {
  if (!hasFiles(e)) return;
  // Always: otherwise the browser navigates to the dropped file and the scene is lost.
  e.preventDefault();
  fileDragDepth = 0;
  setDropTarget(false);
  const file = e.dataTransfer.files[0];
  if (file && readyForFileAction()) openFile(file, null);
});

// ---- Autosave
// A copy of unsaved work in localStorage, a second after the last edit, offered back on the
// next visit (a crash, or closing the tab past the "Leave site?" prompt). Never the only copy
// of anything: Save is still how work is kept. Read back with the same checks as a file.
const AUTOSAVE_KEY = 'inbetween:autosave';
const AUTOSAVE_DELAY_MS = 1000;
let autosaveTimer = null;
let autosavedCommand = edits.current; // nothing to autosave at startup

function scheduleAutosave() {
  if (edits.current === autosavedCommand) return; // no edit since the last autosave
  autosavedCommand = edits.current;
  clearTimeout(autosaveTimer);
  autosaveTimer = setTimeout(writeAutosave, AUTOSAVE_DELAY_MS);
}

const restoreOffered = () => !fileUi.restore.hidden;

function writeAutosave() {
  autosaveTimer = null;
  // While last visit's work is still on offer, don't overwrite it with edits to the demo.
  if (restoreOffered()) return;
  try {
    if (isDirty()) {
      localStorage.setItem(AUTOSAVE_KEY, JSON.stringify({ fileName, time: Date.now(), file: toFile(scene) }));
    } else {
      localStorage.removeItem(AUTOSAVE_KEY); // undone back to the saved state
    }
  } catch {
    // Storage full or turned off: autosave is a bonus, never an error.
  }
}

// After Save, Open or New: the work is in a file (or deliberately thrown away), so the copy
// isn't needed. If last visit's work was still on offer, only the offer goes away: that copy
// stays until new unsaved work replaces it, so it's offered again next visit if nothing does.
function clearAutosave() {
  clearTimeout(autosaveTimer);
  autosaveTimer = null;
  autosavedCommand = edits.current;
  if (restoreOffered()) {
    dismissRestore();
    return;
  }
  try {
    localStorage.removeItem(AUTOSAVE_KEY);
  } catch {
    // as above
  }
}

// An edit made within the last second hasn't been autosaved yet: write it now.
window.addEventListener('pagehide', () => {
  if (autosaveTimer !== null) {
    clearTimeout(autosaveTimer);
    writeAutosave();
  }
});

// At startup: if there's autosaved work, say so and show a Restore button. The demo scene
// stays loaded until you choose; any edit, Open or New dismisses the offer.
function offerRestore() {
  let stored;
  try {
    stored = JSON.parse(localStorage.getItem(AUTOSAVE_KEY));
  } catch {
    return;
  }
  if (!stored || typeof stored.file !== 'string') return;
  const { scene: restored, error } = fromFile(stored.file);
  if (error) {
    clearAutosave(); // broken or from a newer version: nothing to offer
    return;
  }
  const name = typeof stored.fileName === 'string' ? stored.fileName : DEFAULT_FILE_NAME;
  const when = Number.isFinite(stored.time) ? ` from ${new Date(stored.time).toLocaleString()}` : '';
  showStatus(`Found unsaved changes to ${name}${when}.`);
  fileUi.restore.hidden = false;
  fileUi.restore.onclick = () => {
    if (dragging() || !confirmDiscard()) return;
    dismissRestore(); // the stored copy stays: the restored work is still unsaved
    replaceScene(restored);
    fileName = name;
    fileHandle = null;
    savedAt = NEVER_SAVED; // restored work isn't in any file yet, so it's unsaved
    showStatus(`Restored unsaved changes to ${name}. Save to keep them.`);
    render();
  };
}

function dismissRestore() {
  if (fileUi.restore.hidden) return;
  fileUi.restore.hidden = true;
  fileUi.restore.onclick = null;
  showStatus('');
}

sizeCanvas();
render();
offerRestore();

// A console handle for experimenting. Try:
//   const ball = inbetween.scene.shapes[1];
//   inbetween.setKeyframe(ball, 6, { x: 400 }, 'easeOutBack'); inbetween.refresh();
//   copy(inbetween.save())   // copies the scene file to your clipboard
//   inbetween.load({ shapes: [] })   // an empty scene (same checks as opening a file)
window.inbetween = {
  scene,
  edits,
  setKeyframe,
  removeKeyframe,
  save: () => toFile(scene),
  load(json) {
    const { scene: loaded, error } = fromFile(typeof json === 'string' ? json : JSON.stringify(json));
    if (error) throw new Error(error);
    replaceScene(loaded);
    fileName = DEFAULT_FILE_NAME;
    fileHandle = null;
    clearAutosave();
    render();
  },
  refresh() {
    sheet.rebuild();
    render();
  },
};
