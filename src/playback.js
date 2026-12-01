// Fixed-rate playback. requestAnimationFrame fires at the monitor's rate (60, 120, 144 Hz),
// so we accumulate elapsed time and advance one animation frame per 1000/fps ms.

export class Playback {
  constructor({ fps = 24, frameCount = 48, loop = true, onFrame = () => {} } = {}) {
    this.fps = fps;
    this.frameCount = frameCount;
    this.loop = loop;
    this.onFrame = onFrame;
    this.onStateChange = null;
    this.frame = 0;
    this.playing = false;
    this._raf = null;
    this._last = 0;
    this._acc = 0;
    this._tick = this._tick.bind(this);
  }

  play() {
    if (this.playing) return;
    if (!this.loop && this.frame >= this.frameCount - 1) this.frame = 0;
    this.playing = true;
    this._last = performance.now();
    this._acc = 0;
    this._raf = requestAnimationFrame(this._tick);
    this.onStateChange?.(true);
  }

  pause() {
    if (!this.playing) return;
    this.playing = false;
    cancelAnimationFrame(this._raf);
    this.onStateChange?.(false);
  }

  toggle() {
    this.playing ? this.pause() : this.play();
  }

  seek(frame) {
    this.frame = Math.max(0, Math.min(this.frameCount - 1, Math.round(frame)));
    this.onFrame(this.frame);
  }

  step(delta) {
    this.pause();
    const n = this.frameCount;
    this.seek((((this.frame + delta) % n) + n) % n);
  }

  _tick(now) {
    if (!this.playing) return;
    // Cap the gap so a backgrounded tab doesn't fast-forward through the whole clip.
    this._acc += Math.min(now - this._last, 250);
    this._last = now;

    const frameDuration = 1000 / this.fps;
    let changed = false;
    while (this._acc >= frameDuration) {
      this._acc -= frameDuration;
      changed = true;
      if (this.frame < this.frameCount - 1) this.frame++;
      else if (this.loop) this.frame = 0;
      else {
        this.pause();
        break;
      }
    }
    if (changed) this.onFrame(this.frame);
    if (this.playing) this._raf = requestAnimationFrame(this._tick);
  }
}
