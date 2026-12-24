// Mouse, trackpad and touch control: one instrument at a time, the other stays parked where it was left.
import { rad, clamp } from './scene.js';

export class PointerInput {
  constructor(el, stage) {
    this.stage = stage; this.active = 'R'; this.toggle = false; this.down = false;
    this.h = { L: st(), R: st() }; this.p = null; this.off = { x: 0, y: 0 }; this.height = 0;
    el.addEventListener('pointermove', e => { if (e.pointerType === 'touch' && !e.isPrimary) return; if (document.activeElement !== el && e.pointerType !== 'touch') el.focus({ preventScroll: true }); /* so the keys work at once */ this.move(e, el); });
    el.addEventListener('pointerdown', e => {
      if (e.button !== 0) return; el.focus({ preventScroll: true }); try { el.setPointerCapture(e.pointerId); } catch { }
      if (e.pointerType === 'touch') { this.anchor(e, el); return; } // touch only moves; the Grip button closes the jaws
      this.move(e, el); this.press();
    });
    el.addEventListener('pointerup', e => { if (e.pointerType !== 'touch') this.release(); });
    el.addEventListener('pointercancel', () => this.release());
    el.addEventListener('contextmenu', e => e.preventDefault());
    el.addEventListener('wheel', e => { e.preventDefault(); const d = e.deltaMode ? e.deltaY * 33 : e.deltaY; this.turn(-rad(clamp(d * .08, -6, 6))); /* in proportion, so a trackpad swipe does not spin the hand */ }, { passive: false });
    this.keys = new Set();
    el.addEventListener('keydown', e => {
      const k = e.key.toLowerCase(); if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (k === ' ') { e.preventDefault(); if (!e.repeat) this.swap(); }
      else if (k === 'q' || k === 'e') { e.preventDefault(); this.keys.add(k); }
      else if (k === 'g' && !e.repeat) this.h[this.active].closed = !this.h[this.active].closed;
      else if (k.startsWith('arrow')) { e.preventDefault(); this.keys.add(k); }
    });
    addEventListener('keyup', e => this.keys.delete(e.key.toLowerCase())); addEventListener('blur', () => this.keys.clear());
  }
  reset(H, start) {
    for (const k of 'LR') { const s = this.h[k] = st(); s.x = start[k].x; s.y = start[k].y; }
    this.p = null; this.H = H; this.down = false;
  }
  point(e, el) { const r = el.getBoundingClientRect(); return this.stage.unproject((e.clientX - r.left) * this.stage.w / r.width, (e.clientY - r.top) * this.stage.w / r.height, this.height); }
  anchor(e, el) { const q = this.point(e, el), s = this.h[this.active]; this.p = q; this.off = { x: s.x - q.x, y: s.y - q.y }; this.touch = true; }
  move(e, el) {
    const q = this.point(e, el), s = this.h[this.active];
    if (!this.p) this.off = { x: s.x - q.x, y: s.y - q.y };
    else if (e.pointerType !== 'touch') { const k = Math.exp(-Math.hypot(q.x - this.p.x, q.y - this.p.y) / (this.H * .12)); this.off.x *= k; this.off.y *= k; } // drift back under the cursor without a jump
    this.p = q; s.x = q.x + this.off.x; s.y = q.y + this.off.y;
  }
  press() { const s = this.h[this.active]; this.down = true; if (this.toggle) s.closed = !s.closed; else s.closed = true; }
  release() { if (this.down && !this.toggle) this.h[this.active].closed = false; this.down = false; }
  turn(a) { const s = this.h[this.active]; s.roll = Math.max(-rad(100), Math.min(rad(100), s.roll + a)); }
  swap(to) { const n = to || (this.active === 'R' ? 'L' : 'R'); if (n === this.active) return; this.down = false; this.active = n; this.p = null; if (!this.holds?.(n)) this.h[n].closed = false; /* jaws left shut on nothing open again, so the next click grips */ this.onSwap?.(n); }
  tick(dt) {
    if (this.keys.has('q')) this.turn(rad(70) * dt); if (this.keys.has('e')) this.turn(-rad(70) * dt);
    const s = this.h[this.active], v = this.H * .22 * dt; let mv = false;
    for (const [k, x, y] of [['arrowleft', -1, 0], ['arrowright', 1, 0], ['arrowup', 0, 1], ['arrowdown', 0, -1]]) if (this.keys.has(k)) { s.x += x * v; s.y += y * v; mv = true; }
    if (mv && this.p) this.off = { x: s.x - this.p.x, y: s.y - this.p.y };
  }
  read(k) { const s = this.h[k]; return { live: true, x: s.x, y: s.y, roll: s.roll, closed: s.closed, grip: s.closed ? 0 : 1 }; }
}
const st = () => ({ x: 0, y: 0, roll: 0, closed: false });
