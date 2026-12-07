// The dope sheet: one row per shape, one column per frame, keyframes marked.
// Modeled on the exposure sheets animators use to plan timing.

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}

// Callbacks (the sheet never edits the scene itself; main.js decides what a click means):
//   onSeek(frame)              a frame number or an empty cell was clicked
//   onSelectShape(id)          a row name was clicked
//   onSelectKey(id, frame)     a key diamond was clicked
export function createDopeSheet(root, scene, { onSeek, onSelectShape = () => {}, onSelectKey = () => {} }) {
  const scroller = root.parentElement;
  let columns = [];
  let current = -1;
  let selectedId = null;
  let selectedKey = null; // { shapeId, frame } or null
  let names = new Map(); // shape id -> its row's name cell
  let rows = new Map(); // shape id -> its row's cells, indexed by frame

  // Thicker lines every 6 frames (a quarter second at 24 fps) and every second.
  function markRhythm(cell, f) {
    if ((f + 1) % scene.fps === 0) cell.classList.add('second');
    else if ((f + 1) % 6 === 0) cell.classList.add('beat');
  }

  function build() {
    root.replaceChildren();
    root.style.setProperty('--frames', scene.frameCount);
    columns = Array.from({ length: scene.frameCount }, () => []);
    names = new Map();
    rows = new Map();

    root.append(el('div', 'corner', 'Frame'));
    for (let f = 0; f < scene.frameCount; f++) {
      const btn = el('button', 'cell frame-btn', String(f + 1));
      btn.type = 'button';
      btn.dataset.frame = f;
      btn.setAttribute('aria-label', `Go to frame ${f + 1}`);
      if ((f + 1) % 6 === 0 || f === 0) btn.classList.add('labeled');
      markRhythm(btn, f);
      root.append(btn);
      columns[f].push(btn);
    }

    for (const shape of scene.shapes) {
      const name = el('div', 'track-name', shape.name);
      name.dataset.shapeId = shape.id;
      name.title = `Select ${shape.name}`;
      name.classList.toggle('selected', shape.id === selectedId);
      names.set(shape.id, name);
      root.append(name);
      const keys = new Set(shape.keyframes.map((k) => k.frame));
      const cells = [];
      for (let f = 0; f < scene.frameCount; f++) {
        const cell = el('div', 'cell track-cell');
        cell.dataset.frame = f;
        cell.dataset.shapeId = shape.id;
        if (keys.has(f)) {
          cell.classList.add('key');
          cell.title = `${shape.name}: keyframe on frame ${f + 1}. Drag to retime, Delete to remove.`;
        }
        markRhythm(cell, f);
        root.append(cell);
        columns[f].push(cell);
        cells.push(cell);
      }
      rows.set(shape.id, cells);
    }
    // Rebuilding makes new cells, so the selected key's ring has to be put back.
    const key = selectedKey;
    selectedKey = null;
    setSelectedKey(key);
    const was = current;
    current = -1;
    if (was >= 0) setCurrent(was);
  }

  function keepVisible(cell) {
    const nameWidth = root.firstElementChild.offsetWidth;
    const left = cell.offsetLeft;
    const right = left + cell.offsetWidth;
    const viewLeft = scroller.scrollLeft + nameWidth;
    const viewRight = scroller.scrollLeft + scroller.clientWidth;
    if (left < viewLeft || right > viewRight) scroller.scrollLeft = left - nameWidth - 24;
  }

  function setCurrent(f) {
    if (f === current) return;
    columns[current]?.forEach((c) => c.classList.remove('now'));
    columns[current]?.[0]?.removeAttribute('aria-current');
    columns[f]?.forEach((c) => c.classList.add('now'));
    columns[f]?.[0]?.setAttribute('aria-current', 'true');
    current = f;
    if (columns[f]) keepVisible(columns[f][0]);
  }

  // Marks the selected shape's row, so it's clear which shape the side panel shows.
  function setSelected(id) {
    if (id === selectedId) return;
    names.get(selectedId)?.classList.remove('selected');
    names.get(id)?.classList.add('selected');
    selectedId = id;
  }

  // Rings one key diamond (the one Delete removes). `key` is { shapeId, frame } or null.
  function setSelectedKey(key) {
    const cellOf = (k) => (k ? rows.get(k.shapeId)?.[k.frame] : null);
    if (key?.shapeId === selectedKey?.shapeId && key?.frame === selectedKey?.frame) return;
    cellOf(selectedKey)?.classList.remove('key-selected');
    cellOf(key)?.classList.add('key-selected');
    selectedKey = key ? { ...key } : null;
  }

  // The frame column under a screen x position (for dragging diamonds), unclamped.
  // From the frame-number buttons, which are exactly one column wide.
  function frameAt(clientX) {
    const first = columns[0]?.[0];
    if (!first) return null;
    const r = first.getBoundingClientRect();
    return Math.floor((clientX - r.left) / r.width);
  }

  root.addEventListener('click', (e) => {
    const name = e.target.closest('.track-name');
    if (name) return onSelectShape(name.dataset.shapeId);
    const key = e.target.closest('.track-cell.key');
    if (key) return onSelectKey(key.dataset.shapeId, Number(key.dataset.frame));
    const target = e.target.closest('[data-frame]');
    if (target) onSeek(Number(target.dataset.frame));
  });

  build();
  return { setCurrent, setSelected, setSelectedKey, frameAt, rebuild: build };
}
