// The dope sheet: one row per shape, one column per frame, keyframes marked.
// Modeled on the exposure sheets animators use to plan timing.

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}

export function createDopeSheet(root, scene, { onSeek }) {
  const scroller = root.parentElement;
  let columns = [];
  let current = -1;
  let selectedId = null;
  let names = new Map(); // shape id -> its row's name cell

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
      name.classList.toggle('selected', shape.id === selectedId);
      names.set(shape.id, name);
      root.append(name);
      const keys = new Set(shape.keyframes.map((k) => k.frame));
      for (let f = 0; f < scene.frameCount; f++) {
        const cell = el('div', 'cell track-cell');
        cell.dataset.frame = f;
        if (keys.has(f)) {
          cell.classList.add('key');
          cell.title = `${shape.name}: keyframe on frame ${f + 1}`;
        }
        markRhythm(cell, f);
        root.append(cell);
        columns[f].push(cell);
      }
    }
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

  root.addEventListener('click', (e) => {
    const target = e.target.closest('[data-frame]');
    if (target) onSeek(Number(target.dataset.frame));
  });

  build();
  return { setCurrent, setSelected, rebuild: build };
}
