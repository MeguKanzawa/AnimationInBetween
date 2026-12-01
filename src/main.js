import { buildDemoScene } from './demo-scene.js';
import { drawScene } from './renderer.js';
import { Playback } from './playback.js';
import { createDopeSheet } from './dopesheet.js';
import { setKeyframe, removeKeyframe, serializeScene, loadScene } from './scene.js';

const scene = buildDemoScene();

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
  frameReadout: $('frame-readout'),
  timeReadout: $('time-readout'),
};

// Render the canvas at device resolution so it stays sharp on high-DPI screens.
function sizeCanvas() {
  const dpr = window.devicePixelRatio || 1;
  canvas.width = Math.round(scene.width * dpr);
  canvas.height = Math.round(scene.height * dpr);
}

// "On twos" holds each drawing for 2 frames, which is how much hand-drawn anime is timed.
let stepping = 1;
const shownFrame = (f) => Math.floor(f / stepping) * stepping;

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
});

function render() {
  const f = playback.frame;
  drawScene(ctx, scene, shownFrame(f), { onionSkin: ui.onion.checked, onionStep: stepping });
  sheet.setCurrent(f);
  ui.frameReadout.textContent = `Frame ${f + 1} of ${scene.frameCount}`;
  ui.timeReadout.textContent = `${(f / scene.fps).toFixed(2)} s`;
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

window.addEventListener('keydown', (e) => {
  const inControl = e.target.closest('input, select, textarea');
  if (e.code === 'Space') {
    if (inControl || e.target.closest('button')) return; // let focused controls handle Space
    e.preventDefault();
    playback.toggle();
  } else if (inControl) {
    return;
  } else if (e.key === 'ArrowLeft' || e.key === ',') {
    e.preventDefault();
    playback.step(-1);
  } else if (e.key === 'ArrowRight' || e.key === '.') {
    e.preventDefault();
    playback.step(1);
  } else if (e.key === 'Home') {
    playback.seek(0);
  }
});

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
  setKeyframe,
  removeKeyframe,
  save: () => serializeScene(scene),
  load(json) {
    Object.assign(scene, loadScene(json)); // keep the same object so every module sees the update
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
