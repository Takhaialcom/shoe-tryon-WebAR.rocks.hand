// Watches the tracking loop FPS and steps quality down if the phone can't keep up.
// Each step is a callback supplied by app.js; the governor only decides *when*.

export class PerformanceGovernor {
  constructor({ targetFps, steps, onFps = null }) {
    this.targetFps = targetFps;
    this.steps = steps.slice(); // [() => {...}, () => {...}] applied in order
    this.onFps = onFps;
    this._frames = 0;
    this._windowStart = 0;
    this._slowWindows = 0;
    this._cooldownUntil = 0;
  }

  // call once per tracking frame
  tick(now) {
    if (!this._windowStart) this._windowStart = now;
    this._frames++;
    const dt = now - this._windowStart;
    if (dt < 1000) return;

    const fps = (this._frames * 1000) / dt;
    this._frames = 0;
    this._windowStart = now;
    if (this.onFps) this.onFps(fps);

    if (document.hidden || now < this._cooldownUntil) return;
    this._slowWindows = fps < this.targetFps ? this._slowWindows + 1 : 0;
    if (this._slowWindows >= 3 && this.steps.length) {
      const step = this.steps.shift();
      step();
      this._slowWindows = 0;
      this._cooldownUntil = now + 4000; // let the change settle before judging again
    }
  }
}
