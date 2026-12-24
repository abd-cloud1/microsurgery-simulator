// Motion measures for both instruments, plus the list of technical lapses.
export class Metrics {
  constructor() { this.time = 0; this.lapses = []; this.side = { L: fresh(), R: fresh() }; this.acc = 0; }
  update(dt, tips) {
    this.time += dt; this.acc += dt; const log = this.acc > 1 / 15; if (log) this.acc = 0;
    for (const k of ['L', 'R']) {
      const s = this.side[k], i = tips[k]; if (!i.live) { s.px = s.fx = null; continue; }
      // Smooth to about 3 Hz first, or camera jitter would be added up as distance travelled.
      const a = 1 - Math.exp(-18 * dt); s.fx = s.fx === null ? i.x : s.fx + a * (i.x - s.fx); s.fy = s.fy === null || s.px === null ? i.y : s.fy + a * (i.y - s.fy);
      const t = { x: s.fx, y: s.fy, scale: i.scale };
      if (s.px !== null) {
        const d = Math.hypot(t.x - s.px, t.y - s.py); s.path += d;
        s.v += (d / Math.max(dt, 1e-3) - s.v) * Math.min(1, dt * 10);
        if (!s.on && s.v > t.scale * .3) { s.on = true; s.moves++; } else if (s.on && s.v < t.scale * .1) s.on = false; // one "movement" = one speed peak
        if (s.v < t.scale * .02) s.idle += dt;
      }
      s.px = t.x; s.py = t.y; if (log) s.trail.push([t.x, t.y]);
    }
  }
  lapse(code, text) { this.lapses.push({ code, text, t: this.time }); }
  count(code) { return this.lapses.filter(l => l.code === code).length; }
  get path() { return this.side.L.path + this.side.R.path; }
  get moves() { return this.side.L.moves + this.side.R.moves; }
}
const fresh = () => ({ path: 0, moves: 0, idle: 0, v: 0, on: false, fx: null, fy: null, px: null, py: null, trail: [] });

// One-euro filter: smooths hard when the hand is slow and lightly when it is fast.
export class OneEuro {
  constructor(min = 1.2, beta = .02) { this.min = min; this.beta = beta; this.x = null; this.dx = 0; }
  next(v, dt) {
    if (this.x === null || dt <= 0) { this.x = v; return v; }
    const a = f => { const t = 1 / (2 * Math.PI * f); return 1 / (1 + t / dt); };
    const d = (v - this.x) / dt; this.dx += a(1) * (d - this.dx);
    const far = this.snap ? Math.max(0, Math.abs(v - this.x) / this.snap - 1) * 3 : 0; // clearly somewhere else: catch up quickly
    this.x += a(this.min + this.beta * Math.abs(this.dx) + far) * (v - this.x); return this.x;
  }
  reset() { this.x = null; this.dx = 0; }
}
