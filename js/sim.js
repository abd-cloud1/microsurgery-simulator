// Shared mechanics: instruments that open, close and lock on to things, the curved needle, and the thread behind it.
import { T, rad, clamp, lerp, damp, angDiff } from './scene.js';
import { LOOK } from './theme.js';
import { Rope } from './rope.js';
import { Metrics } from './metrics.js';

export const INK = LOOK.ink, GO = LOOK.go, BAD = LOOK.bad, PALE = 'rgba(255,255,255,.92)';
export const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
export const other = k => k === 'L' ? 'R' : 'L';
const BASE = { R: rad(-62), L: rad(-118) };

export class Sim {
  constructor(stage) { this.stage = stage; this.guides = true; this.handed = 'R'; this.ex = null; }
  get D() { return this.handed; } get N() { return other(this.handed); }
  start(ex) {
    this.stage.clear(); this.aside = false; this.ex = ex; this.H = ex.H; this.k = (ex.H / 5) ** .75; this.metrics = new Metrics(); this.started = this.ended = false; this.settle = 0;
    const h = this.H, p = { L: { x: -.24 * h, y: -.14 * h }, R: { x: .24 * h, y: -.14 * h } };
    this.i = {}; for (const k of 'LR') {
      this.i[k] = { k, ...p[k], z: .1 * h, hx: p[k].x, hy: p[k].y, ox: 0, oy: 0, yaw: BASE[k], roll: 0, gap: 1, closed: false, live: true, hold: null, lock: false, v: 0, zt: null };
      this.tool(k, ex.constructor.tools?.[k === this.D ? 'D' : 'N'] || (k === this.D ? 'holder' : 'forceps'));
    }
    this.stage.setView(h, ex.focus || 0, true); ex.sim = this; ex.build(); this.startPos = p; return p;
  }
  tool(k, kind) { this.stage.inst[k].setKind(kind); this.i[k].kind = kind; }
  // cmds: {L,R} each {live,x,y,roll,closed,grip} in millimetres
  update(dt, cmds) {
    const ex = this.ex; if (!ex) return;
    for (const k of 'LR') {
      const i = this.i[k], c = cmds[k]; i.live = !!c?.live; if (!i.live) continue;
      const m = Math.hypot(c.x, c.y), lim = this.H * .62, f = m > lim ? lim / m : 1, px = i.x, py = i.y;
      const q = this.camera ? 1 - Math.exp(-32 * dt) : 1; // the camera is slower than the screen, so glide between its readings
      i.hx += (c.x * f - i.hx) * q; i.hy += (c.y * f - i.hy) * q; i.roll += (c.roll - i.roll) * q;
      if (!i.lock) { i.ox = damp(i.ox, 0, 5, dt); i.oy = damp(i.oy, 0, 5, dt); i.x = i.hx + i.ox; i.y = i.hy + i.oy; i.yaw = BASE[k] + i.roll; }
      i.v = damp(i.v, Math.hypot(i.x - px, i.y - py) / Math.max(dt, 1e-3), 14, dt);
      i.grip = c.grip; i.raw = c.raw;
      if (c.closed !== i.closed) { i.closed = c.closed; c.closed ? ex.onClose?.(i) : ex.onOpen?.(i); }
    }
    // The clock waits for the first real movement, so reading the instructions costs nothing.
    // With a webcam the hands first have to come back from the mouse, so both must have been in view for a second.
    if (this.camera && !this.started && this.settle < 1) { this.settle = this.i.L.live && this.i.R.live ? this.settle + dt : 0; this.startPos = { L: { x: this.i.L.hx, y: this.i.L.hy }, R: { x: this.i.R.hx, y: this.i.R.hy } }; }
    else if (!this.started) this.started = !!this.ex.hold || 'LR'.split('').some(k => this.i[k].live && (this.i[k].closed || Math.hypot(this.i[k].hx - this.startPos[k].x, this.i[k].hy - this.startPos[k].y) > this.H * .04));
    if (!ex.done) {
      if (this.started) this.metrics.update(dt, { L: this.tip('L'), R: this.tip('R') });
      ex.update(dt);
    } else ex.after?.(dt);
    if (ex.done && !this.ended) { this.ended = true; this.finish?.(ex); } // some exercises end as the jaws open, before their own update
    for (const k of 'LR') this.drawInst(this.i[k], dt);
    ex.sync?.(dt); if (!ex.done) ex.draw?.();
  }
  // After a new calibration the hands start from their home positions. Work in progress is kept; anything held is put down.
  recentre() {
    const h = this.H; for (const k of 'LR') { const i = this.i[k]; if (i.hold) this.ex.letGo(i); i.closed = false; i.ox = i.oy = 0; i.hx = (k === 'R' ? .24 : -.24) * h; i.hy = -.14 * h; const s = this.metrics.side[k]; s.fx = s.px = null; }
  }
  tip(k) { const i = this.i[k]; return { x: i.x, y: i.y, live: i.live && (this.moving ? this.moving(k) : true), scale: this.H }; }
  drawInst(i, dt) {
    const ex = this.ex, z = i.zt ?? ex.restZ?.(i) ?? .05 * this.H; i.z = damp(i.z, z, 16, dt);
    const open = i.hold ? i.holdGap ?? .06 : i.closed ? .02 : .42; i.gap = damp(i.gap, open, 22, dt);
    i.spin = damp(i.spin || 0, ex.spin?.(i) || 0, 10, dt); this.stage.inst[i.k].pose(i.x, i.y, i.z, i.yaw, i.gap, this.k, i.spin);
    this.stage.inst[i.k].obj.visible = !this.aside && (i.live || !this.camera);
  }
  lapse(code, text) { this.metrics.lapse(code, text); this.onLapse?.(text); }
}

const SPAN = rad(135);
export class Needle {
  constructor(sim, r, t) {
    this.sim = sim; this.r = r; this.t = t; this.state = 'flat'; this.by = null; this.u = .55; this.yaw = 0; this.pass = null;
    const g = arcGeometry(r, t / 2), m = new T.MeshStandardMaterial({ color: LOOK.needle, metalness: .8, roughness: .45 });
    this.obj = new T.Group(); const mesh = new T.Mesh(g, m); mesh.castShadow = true; this.obj.add(mesh); sim.stage.root.add(this.obj);
    this.P = new T.Vector3(); this.Q = new T.Quaternion(); this.v = new T.Vector3(); this.q2 = new T.Quaternion();
    this.th0 = -.3; this.first = true;
  }
  layFlat(x, y, psi, z = 0) { this.drop(); this.state = 'flat'; this.P.set(x, y, this.t / 2 + z); this.Q.setFromAxisAngle(Z, psi).multiply(this.q2.setFromAxisAngle(X, -Math.PI / 2)); const c = this.at(.5); this.P.x += x - c.x; this.P.y += y - c.y; } // x, y is the middle of the needle
  drop() { if (this.by) { this.by.hold = null; this.by.lock = false; this.by.zt = null; this.by = null; } }
  local(u) { const a = -u * SPAN; return this.v.set(this.r * Math.sin(a), 0, -this.r * Math.cos(a)); }
  at(u) { const v = this.local(u).applyQuaternion(this.Q).add(this.P); return { x: v.x, y: v.y, z: v.z }; }       // where it is meant to be
  seen(u) { const v = this.local(u).applyQuaternion(this.obj.quaternion).add(this.obj.position); return { x: v.x, y: v.y, z: v.z }; } // where it is drawn
  upright(C, yaw, th) { this.P.set(C.x, C.y, C.z); this.Q.setFromAxisAngle(Z, yaw).multiply(this.q2.setFromAxisAngle(Y, -th)); }
  get angle() { return this.pass ? this.pass.th : this.th0; }

  // Try to take hold of the needle with instrument i. Returns true when it is caught.
  grab(i) {
    if (this.by === i) return true; let best = null; const reach = Math.max(.24 * this.sim.k, .034 * this.sim.H);
    for (let u = 0; u <= 1.0001; u += .02) {
      if (this.pass) { const a = this.pass.th - u * SPAN; if (Math.abs(a) < this.pass.tc + .04) continue; }
      const p = this.at(u), d = dist(p, i); if (d < reach && (!best || d < best.d)) best = { u, d };
    }
    if (!best) return false;
    const from = this.by; this.drop(); this.by = i; i.hold = this; i.holdGap = .05; this.u = clamp(best.u, .02, .98);
    if (best.u < .07) this.sim.lapse('tip', 'Needle gripped by its point, which blunts it');
    if (this.pass) this.lockOn(i);
    else {
      // The needle holder squares the needle to its jaws; the forceps keep it at the angle they found it.
      this.back = i.k === this.sim.D && !!this.sim.ex.backhand?.(); // loaded the other way round, for a pass back towards the start
      this.rel = i.k === this.sim.D ? nominal(i.k) + (this.back ? Math.PI : 0) : this.state === 'flat' ? nominal(i.k) : angDiff(this.yaw, i.yaw);
      if (this.state === 'flat') this.yaw = i.yaw + this.rel; this.state = 'held'; const p = this.at(best.u); i.ox = p.x - i.hx; i.oy = p.y - i.hy;
    }
    this.from = from; return true;
  }
  release(i) {
    if (this.by !== i) return; this.drop();
    if (this.pass) return; const e = this.at(.5), m = Math.hypot(e.x, e.y), lim = this.sim.H * .4; if (m > lim) { e.x *= lim / m; e.y *= lim / m; } // never out of sight
    this.layFlat(e.x, e.y, this.yaw + rad(67) + Math.PI, this.sim.ex.floorAt?.(e.x, e.y) || 0); this.puts = (this.puts || 0) + 1;
  }
  lockOn(i) {
    const p = this.pass; i.lock = true; p.h0 = { x: i.hx, y: i.hy }; p.a0 = p.th; p.roll0 = i.roll; p.front = p.th - this.u * SPAN > 0; p.lat = 0;
  }
  // Start going through something. entry: {x,y,z}; yaw: heading; chord(): distance to the exit point.
  // rise(): how much higher the exit lies than the entry.
  enter(entry, chord, rise = () => 0) { this.pass = { entry, yaw: this.yaw, chord, rise, b: 0, th: 0, tc: 0, out: false, worst: 0, max: 0 }; this.solve(); this.pass.th = -this.pass.tc; if (this.by) this.lockOn(this.by); this.solve(); }
  solve() {
    const p = this.pass, c = clamp((p.out ? p.fixed : p.chord()) / 2, .01, this.r * .8), dz = clamp(p.out ? p.up : p.rise(), -c, c), l = Math.min(this.r * .85, Math.hypot(c, dz / 2)); p.c = c; p.dz = dz; p.tc = Math.asin(l / this.r); p.b = Math.atan2(dz, 2 * c);
    const h = Math.sqrt(this.r * this.r - l * l), x = c - Math.sin(p.b) * h; // the needle's circle leans with the line from entry to exit
    p.C = { x: p.entry.x + Math.cos(p.yaw) * x, y: p.entry.y + Math.sin(p.yaw) * x, z: p.entry.z + dz / 2 + Math.cos(p.b) * h };
    p.exit = { x: p.entry.x + Math.cos(p.yaw) * 2 * c, y: p.entry.y + Math.sin(p.yaw) * 2 * c, z: p.entry.z + dz };
  }
  update(dt) {
    const i = this.by, s = this.sim;
    if (this.pass) {
      const p = this.pass; this.solve();
      if (i && i.live) {
        const dx = i.hx - p.h0.x, dy = i.hy - p.h0.y, go = dx * Math.cos(p.yaw) + dy * Math.sin(p.yaw), lat = Math.abs(-dx * Math.sin(p.yaw) + dy * Math.cos(p.yaw));
        const want = p.a0 + go / (this.r * (p.front ? s.ex.cfg?.ease || .7 : .85));
        const top = p.front ? SPAN + p.tc + .3 : Math.max(p.a0, this.u * SPAN - p.tc - .14);
        p.th = damp(p.th, clamp(want, -p.tc, top), 18, dt); p.stuck = want > top + .25; p.back = !p.out && want < -p.tc - .3;
        if (!p.front) { p.lat = lat / s.H; p.max = Math.max(p.max, p.lat); p.twist = Math.abs(angDiff(i.roll, p.roll0)); }
        this.upright(p.C, p.yaw, p.th + p.b); const g = this.at(this.u); i.x = g.x; i.y = g.y; i.zt = g.z; i.ox = g.x - i.hx; i.oy = g.y - i.hy;
      } else this.upright(p.C, p.yaw, p.th + p.b);
      if (!p.out && p.th > p.tc + .02) { p.out = true; p.fixed = 2 * p.c; p.up = p.dz; s.ex.onEmerge?.(this); }
      if (p.back) { this.pass = null; if (i) i.lock = false; s.ex.onWithdraw?.(this); }
      else if (p.th - SPAN > p.tc + .03) { this.yaw = p.yaw; this.pass = null; this.state = 'held'; if (i) { i.lock = false; this.rel = angDiff(this.yaw, i.yaw); } s.ex.onThrough?.(this, p); }
    }
    if (!this.pass && i) {
      const t = i.yaw + this.rel; this.yaw += angDiff(t, this.yaw) * (1 - Math.exp(-14 * dt));
      const a = this.th0 - this.u * SPAN, C = { x: i.x - Math.cos(this.yaw) * this.r * Math.sin(a), y: i.y - Math.sin(this.yaw) * this.r * Math.sin(a) };
      const tx = C.x + Math.cos(this.yaw) * this.r * Math.sin(this.th0), ty = C.y + Math.sin(this.yaw) * this.r * Math.sin(this.th0);
      const z = (s.ex.surf ? s.ex.surf(tx, ty) : 0) + .02 * this.r; this.lift = damp(this.lift ?? z, z, 14, dt);
      C.z = this.lift + this.r * Math.cos(this.th0); this.upright(C, this.yaw, this.th0); i.zt = C.z - this.r * Math.cos(a);
    }
    const k = this.first ? 1 : 1 - Math.exp(-(this.pass ? 40 : 15) * dt); this.first = false;
    this.obj.position.lerp(this.P, k); this.obj.quaternion.slerp(this.Q, k);
  }
  get tip() { return this.at(0); }
  // Where to take the needle on the far side, once enough of it shows. Behind the point, but clear of the tissue.
  showing() { const p = this.pass; if (!p || !p.out) return 0; const f = (p.th - p.tc) / SPAN; return f < .13 ? 0 : Math.min(.17, f * .62); }
}
const X = new T.Vector3(1, 0, 0), Y = new T.Vector3(0, 1, 0), Z = new T.Vector3(0, 0, 1);
export const nominal = k => k === 'R' ? -Math.PI / 2 : Math.PI / 2; // needle heading relative to the instrument's body
export { SPAN };

function arcGeometry(r, t) {
  const n = 48, m = 10, P = [], I = [];
  for (let i = 0; i <= n; i++) {
    const u = i / n, a = -u * SPAN, w = u < .16 ? t * Math.pow(u / .16, .7) + 1e-4 : u > .93 ? t * 1.12 : t, cx = Math.sin(a), cz = -Math.cos(a);
    for (let j = 0; j < m; j++) { const b = j / m * 2 * Math.PI, d = r + w * Math.cos(b); P.push(cx * d, w * Math.sin(b), cz * d); }
  }
  for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) { const a = i * m + j, b = i * m + (j + 1) % m; I.push(a, b, a + m, b, b + m, a + m); }
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(P, 3)); g.setIndex(I); g.computeVertexNormals(); return g;
}

// The suture behind the needle: free, or running through a stitch and sliding as it is pulled.
export class Thread {
  constructor(sim, needle, total) {
    this.sim = sim; this.needle = needle; this.total = total; this.rad = .0042 * sim.H; this.E = null; this.X = null; this.lead = null; this.legs = []; this.need = (sim.ex.cfg?.draw || .26) * sim.H; this.pulled = 0;
    this.rope = this.newRope(46, total); const s = needle.at(1);
    this.rope.lay(t => ({ x: s.x + Math.sin(t * 9) * total * .05 + t * total * .3 * (sim.D === 'R' ? 1 : -1), y: s.y - t * total * .45 + Math.cos(t * 7) * total * .04, z: s.z }));
  }
  // The needle has come through: E is where it went in, X where it came out. If the thread already runs through the tissue,
  // the part between the last exit and this entry becomes a loop on the surface, to be drawn down until it lies flat.
  through(E, X) {
    if (this.lead) { this.leg = { rope: this.lead, a: E, b: this.X, from: this.leadLen, len: this.leadLen, min: Math.hypot(E.x - this.X.x, E.y - this.X.y, E.z - this.X.z) * 1.03 }; this.lead.pin = [E, this.X]; this.legs.push(this.leg); this.pulled = 0; this.lifting = .45; }
    else { this.E = E; this.tail = this.total * .96; }
    this.drawing = true; this.X = X; this.sliding = 0; this.leadLen = .02 * this.sim.H; this.lead = this.newRope(26, this.leadLen); const s = this.needle.seen(1); this.lead.lay(t => ({ x: lerp(s.x, X.x, t), y: lerp(s.y, X.y, t), z: lerp(s.z, X.z, t) }), true);
  }
  newRope(n, len) { return new Rope(this.sim.stage.root, n, len, this.rad, undefined, Math.max(1, this.sim.H / 12)); }
  drawn() { this.drawing = false; if (this.leg) this.leg.len = this.leg.min; this.leg = null; } // this pass is done; the thread stays in for the next
  undo() { this.lead?.remove(); const g = this.legs.pop(); this.lead = g.rope; this.X = g.b; this.leadLen = g.from; this.leg = null; this.drawing = false; }
  free() { this.lead?.remove(); this.lead = null; this.E = this.X = null; this.rope.len = this.total; }
  remove() { this.lead?.remove(); for (const g of this.legs) g.rope.remove(); this.legs = []; this.rope.remove(); }
  update(dt, floor) {
    const s = this.needle.seen(1), p = this.needle.pass, inside = p && p.th - SPAN > -p.tc, h = inside ? p.entry : s;
    if (this.lead) {
      this.lifting -= dt; // the needle first lifts clear, which draws no thread through
      const d = Math.hypot(h.x - this.X.x, h.y - this.X.y, h.z - this.X.z), before = this.leadLen;
      if (d > this.leadLen) { if (this.drawing) { if (this.leg) this.pulled += this.lifting > 0 ? 0 : d - this.leadLen; else this.tail -= d - this.leadLen; } this.leadLen = d; } this.sliding = damp(this.sliding || 0, (this.leadLen - before) / Math.max(dt, 1e-3), 10, dt);
      this.lead.pin = [h, this.X]; this.lead.len = this.leadLen * 1.01; this.lead.step(dt, floor);
      if (this.leg) this.leg.len = lerp(this.leg.from, this.leg.min, clamp(this.pulled / this.need, 0, 1));
      for (const g of this.legs) { g.rope.len = g.len; g.rope.step(dt, floor); }
      this.rope.pin[0] = this.E; this.rope.len = Math.max(.02, this.tail);
    } else { this.rope.pin[0] = h; this.rope.len = this.total; }
    if (this.rope.mesh.visible) this.rope.step(dt, floor);
  }
}
