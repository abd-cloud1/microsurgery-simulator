// Shared mechanics: instruments that open, close and lock on to things, the curved needle, and the thread behind it.
import { T, rad, clamp, lerp, damp, angDiff } from './scene.js';
import { LOOK } from './theme.js';
import { Rope } from './rope.js';
import { Metrics } from './metrics.js';

export const INK = LOOK.ink, GO = LOOK.go, BAD = LOOK.bad, PALE = 'rgba(255,255,255,.92)';
export const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
export const other = k => k === 'L' ? 'R' : 'L';
const BASE = { R: rad(-62), L: rad(-118) };
const BODY = [[0, 0], ...[0, .15, .3, .5, .7, .95, 1.2, 1.5, 1.8, 2.2, 2.7, 3.3, 4, 4.8].flatMap(d => [[d, 1], [d, -1]])]; // places along the jaws and the shaft: how far back from the tip, and on which side

export class Sim {
  constructor(stage) { this.stage = stage; this.guides = true; this.level = 0; /* 0 stitches are tied for you, 1 tie them with guidance, 2 without */ this.handed = 'R'; this.ex = null; this.badge = { w: .18, h: .06 }; /* size of the help button, as a share of the view */ }
  get D() { return this.handed; } get N() { return other(this.handed); }
  start(ex) {
    this.stage.clear(); this.aside = false; this.ex = ex; this.H = ex.H; this.k = (ex.H / 5) ** .75; this.reach = ex.H * .05; this.metrics = new Metrics(); this.started = this.ended = false; this.settle = 0;
    const h = this.H, p = { L: { x: -.24 * h, y: -.14 * h }, R: { x: .24 * h, y: -.14 * h } };
    this.i = {}; for (const k of 'LR') {
      this.i[k] = { k, ...p[k], z: .1 * h, hx: p[k].x, hy: p[k].y, ox: 0, oy: 0, yaw: BASE[k], roll: 0, gap: 1, closed: false, live: true, hold: null, lock: false, zt: null, high: 0, vx: 0, vy: 0, aim: 0, tilt: this.stage.inst[k].rest, slip: { x: 0, y: 0, z: 0 }, stay: false, auto: null, sees: null, lit: 0 };
      this.tool(k, ex.constructor.tools?.[k === this.D ? 'D' : 'N'] || (k === this.D ? 'holder' : 'forceps'));
    }
    this.stage.setView(h, ex.focus || 0, true); ex.sim = this; ex.build(); this.startPos = p; for (const k of 'LR') { const i = this.i[k]; i.was = this.at(i, this.land(i, q => ex.restZ(i, q))); Object.assign(i, i.was); } return p;
  }
  tool(k, kind) { this.stage.inst[k].setKind(kind); this.i[k].kind = kind; }
  // cmds: {L,R} each {live,x,y,roll,closed,grip} in millimetres
  update(dt, cmds) {
    const ex = this.ex; if (!ex) return;
    for (const k of 'LR') {
      const i = this.i[k], own = i.auto?.next(dt), was = own?.done && { x: i.x, y: i.y }; let c = cmds[k]; if (own?.done) i.auto = null; else if (own) c = own.value; // the assistant is steering this one
      i.live = !!c?.live; this.jaws(i, dt); if (!i.live) continue;
      const m = Math.hypot(c.x, c.y), lim = this.H * .62, f = m > lim ? lim / m : 1;
      const q = this.camera && !own ? 1 - Math.exp(-32 * dt) : 1; // the camera is slower than the screen, so glide between its readings
      const dx = (c.x * f - i.hx) * q, dy = (c.y * f - i.hy) * q; i.hx += dx; i.hy += dy; i.vx = damp(i.vx, dx / dt, 15, dt); i.vy = damp(i.vy, dy / dt, 15, dt); i.roll += (c.roll - i.roll) * q; if (!i.lock) i.yaw = BASE[k] + i.roll;
      if (!i.lock) { if (!i.stay) { const w = Math.exp(-Math.hypot(dx, dy) / (this.H * .1)); i.ox *= w; i.oy *= w; } /* an offset wears off only while the hand moves, so nothing drifts by itself */ i.z = this.depth(i, dt); if (was) this.put(i, { ...was, z: i.z }); const p = this.at(i, i.z); i.x = p.x; i.y = p.y; }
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
    if (ex.v?.turning) for (const k of 'LR') { const i = this.i[k]; if (i.live && !i.lock && i.zt === null) Object.assign(i, this.at(i, Math.max(i.z, this.land(i, p => ex.restZ(i, p))))); } // what turns lifts an instrument that lies in its way
    if (ex.done && !this.ended) { this.ended = true; this.finish?.(ex); } // some exercises end as the jaws open, before their own update
    for (const k of 'LR') this.drawInst(this.i[k], dt);
    ex.sync?.(dt); if (!ex.done) ex.draw?.();
  }
  // Where the instrument's tip is when it is at height z: on the line of sight through the hand, plus any offset still wearing off.
  at(i, z) { const p = this.stage.along({ x: i.hx, y: i.hy }, z); p.x += i.ox; p.y += i.oy; return p; }
  // Put the tip somewhere. The offset from the hand then wears off as the hand moves, so nothing jumps.
  put(i, { x, y, z }) { const p = this.stage.along({ x: i.hx, y: i.hy }, z); i.x = x; i.y = y; i.z = z; i.ox = x - p.x; i.oy = y - p.y; }
  seat(i, p) { const s = i.slip; for (const a of 'xyz') s[a] += i[a] - p[a]; this.put(i, p); } // the same, but drawn as a quick slide
  // Follow the line of sight down until something stops the tip. need(p) is the lowest height possible at p.
  pick(i, need, more = 0) { // more: how far above the tissue the search has to begin
    const top = (this.ex.roof ?? this.stage.focus * 1.5 + .12 * this.H) + more, n = 32; let a = top, b = 0;
    for (let k = 0; k <= n; k++) { const z = top * (1 - k / n), h = need(this.at(i, z)); if (h >= z) { if (!k) return h; b = z; break; } a = z; }
    for (let k = 0; k < 9; k++) { const m = (a + b) / 2; need(this.at(i, m)) >= m ? b = m : a = m; } return a;
  }
  // How near the jaws have to be, in the picture, to catch something. A hand in front of a camera is less exact than a mouse, and
  // pinching moves it a little: so what was within reach a moment ago can still be caught.
  near(i) { return this.reach * (this.camera ? 1.3 : 1) * (i.lit > 0 ? 1.4 : 1); }
  // Instruments rest on what lies under them and never pass through it. Close to something they can take, they reach to its height.
  depth(i, dt) {
    const ex = this.ex; i.lit = i.sees ? .3 : i.lit - dt; i.sees = null; if (i.zt !== null) return damp(i.z, i.zt, 24, dt);
    const rest = p => ex.restZ(i, p); let z = this.land(i, rest); const q = !i.closed && ex.lure?.(i), near = q ? clamp(2 - this.apart(i, q) / this.reach, 0, 1) : 0; if (near) z = Math.max(lerp(z, q.z, near), this.land(i, p => this.stand(p.x, p.y, 0))); return this.glide(i, z, this.soon(i, () => this.land(i, rest)), p => Math.max(this.over(i, p), ex.tips?.(i, p) || 0), dt);
  }
  // From where it is towards height z. What the hand is about to reach already lifts the instrument, so it rises over things calmly.
  // Nothing may be crossed on the way either: on the way down it waits above what is still under it, and on the way up it is over it
  // at once. It goes down only after a moment of peace, so a hand kept still at an edge does not make it bob, unless it is about to
  // take hold of a vessel. slack: how deep it may still lie.
  glide(i, z, soon, need, dt, up = 30, slack = 0) {
    const a = i.zt ?? i.z, to = Math.max(z, soon); i.high = to > a ? .35 : i.stay || this.ex.enters?.(i) ? 0 : i.high - dt; const g = to < a && i.high > 0 ? a : damp(a, to, to > a ? up : 14, dt), free = p => need(p) <= p.z + slack + .002 * this.H;
    if (free(this.at(i, g))) return g; for (let h = Math.max(a, g); h < a + .3 * this.H; h += .01 * this.H) if (free(this.at(i, h))) return h; return z;
  }
  soon(i, f) { const { hx, hy } = i, t = Math.min(.1, .15 * this.H / Math.hypot(i.vx, i.vy)); i.hx += i.vx * t; i.hy += i.vy * t; const z = f(); i.hx = hx; i.hy = hy; return z; } // f, a tenth of a second from now
  // Where the jaws or the shaft would cut into something, the whole instrument stays higher. On the line of sight that hardly shows,
  // while tipping it up would swing it into the view.
  land(i, need) { return this.pick(i, p => Math.max(need(p), this.over(i, p))); }
  // How high something r thick has to be at x, y to touch neither the tissue nor the clamps.
  stand(x, y, r) { const ex = this.ex, h = ex.solid?.(x, y) || 0; return Math.max(h && h + r, ex.v?.rig?.(x, y, r) || 0); }
  body(i, p, f) { // calls f for every place along the instrument that has something under it, which may be the other instrument (mate): the height needed there, and how far it is from the tip
    const k = this.k, a = i.yaw + i.aim, c = Math.cos(a), n = Math.sin(a), w = (i.hold ? i.gap : Math.max(i.gap, .42)) * k / 2; /* room to open the jaws */ for (const [d, s] of BODY) { const e = d * k, o = s * (w + .03 * e), x = p.x + c * e - n * o, y = p.y + n * e + c * o, r = (.03 + .05 * d) * k, h = Math.max(this.stand(x, y, r), this.ex.mate?.(i, x, y, r) || 0); if (h) f(h, e); }
  }
  over(i, p) { const t = Math.tan(this.stage.inst[i.k].rest); let z = 0; if (!this.ex.enters?.(i)) this.body(i, p, (h, e) => { z = Math.max(z, h - e * t); }); return z; } // the lowest the tip can be at p without cutting into anything
  // An instrument that is held in place by what it has taken hold of cannot stay higher, so its shaft gives way a little.
  steep(i, dt) {
    const own = this.ex.slope?.(i), rest = this.stage.inst[i.k].rest; let t = Math.tan(own ?? rest); if (own === undefined && i.lock) this.body(i, i, (h, e) => { if (e > .2 * this.k) t = Math.max(t, (h - i.z) / e); }); return damp(i.tilt, Math.min(Math.atan(t), rest + rad(9)), 10, dt);
  }
  apart(i, p) { return dist(this.stage.flat(i), this.stage.flat(p)); } // distance as the eye sees it
  closest(i, rope) { const a = this.stage.flat(i); let d = 1e9, j = 0; rope.p.forEach((q, n) => { const e = dist(a, this.stage.flat(q)); if (e < d) { d = e; j = n; } }); return { d, t: j / (rope.n - 1), p: rope.p[j] }; }
  // After a new calibration the hands start from their home positions. Work in progress is kept; anything held is put down.
  recentre() {
    const h = this.H; for (const k of 'LR') { const i = this.i[k]; if (i.hold) this.ex.letGo(i); i.closed = false; i.ox = i.oy = 0; i.hx = (k === 'R' ? .24 : -.24) * h; i.hy = -.14 * h; const s = this.metrics.side[k]; s.fx = s.px = null; }
  }
  tip(k) { const i = this.i[k]; return { x: i.hx, y: i.hy, live: i.live && !i.auto && (this.moving ? this.moving(k) : true), scale: this.H }; }
  jaws(i, dt) { // how far apart the jaws are, and how far the instrument is turned to suit what it is near
    const ex = this.ex, wide = !i.hold && !i.closed && ex.gape?.(i); i.gap = damp(i.gap, i.hold ? i.holdGap ?? .06 : i.closed ? .02 : wide || .42, wide > .42 ? 12 : 22, dt); i.aim += clamp(damp(i.aim, ex.steer?.(i) || 0, 12, dt) - i.aim, -2.4 * dt, 2.4 * dt); // a calm turn, however fast the hand passes
  }
  drawInst(i, dt) {
    const s = i.slip; i.was = { x: i.x, y: i.y, z: i.z }; i.tilt = this.steep(i, dt); for (const a of 'xyz') s[a] = damp(s[a], 0, 18, dt); this.stage.inst[i.k].pose(i.x + s.x, i.y + s.y, i.z + s.z, i.yaw + i.aim, i.gap, this.k, i.tilt);
    this.stage.inst[i.k].obj.visible = !this.aside && (i.live || !this.camera);
  }
  lapse(code, text) { this.metrics.lapse(code, text); this.onLapse?.(text); }
}

const SPAN = rad(135);
export class Needle {
  constructor(sim, r, t) {
    this.sim = sim; this.r = r; this.t = t; this.state = 'flat'; this.by = null; this.u = .55; this.yaw = 0; this.pass = null;
    const g = arcGeometry(r, t / 2), m = this.mat = new T.MeshStandardMaterial({ color: LOOK.needle, metalness: .8, roughness: .45, emissive: LOOK.lit, emissiveIntensity: 0 });
    this.obj = new T.Group(); const mesh = new T.Mesh(g, m); mesh.castShadow = true; this.obj.add(mesh); sim.stage.root.add(this.obj);
    this.P = new T.Vector3(); this.Q = new T.Quaternion(); this.v = new T.Vector3(); this.q2 = new T.Quaternion();
    this.th0 = this.th = -.3; this.first = true; // th: how far the needle is turned along its curve in the jaws. th0: point down, ready to go in
  }
  layFlat(x, y, psi, z = 0) { this.drop(); this.state = 'flat'; this.P.set(x, y, this.t / 2 + z); this.Q.setFromAxisAngle(Z, psi).multiply(this.q2.setFromAxisAngle(X, -Math.PI / 2)); const c = this.at(.5); this.P.x += x - c.x; this.P.y += y - c.y; } // x, y is the middle of the needle
  // Lay it down as near to x, y as possible, all of it on level ground and inside the view.
  settle(x, y, psi) {
    const s = this.sim, H = s.H, top = p => Math.max(s.ex.floorAt?.(p.x, p.y) || 0, s.ex.v?.rig?.(p.x, p.y, 0) || 0); let best = null;
    for (let r = 0; r < .6 && !(best?.cost < r); r += .05) for (let a = 0; a < (r ? 14 : 1); a++) {
      const cx = x + Math.cos(a * .449) * r * H, cy = y + Math.sin(a * .449) * r * H; this.layFlat(cx, cy, psi); const at = [0, .2, .4, .6, .8, 1].map(u => this.at(u)), h = at.map(top), hi = Math.max(...h), far = Math.max(...at.map(p => { const q = s.stage.flat({ ...p, z: hi }); return Math.hypot(q.x, q.y) / H; }));
      const cost = r + (hi - Math.min(...h)) / H * 20 + Math.max(0, far - .45) * 20; if (!best || cost < best.cost) best = { cost, cx, cy, hi };
    }
    this.layFlat(best.cx, best.cy, psi, best.hi);
  }
  drop() { if (this.by) { this.by.hold = null; this.by.lock = false; this.by.zt = null; this.by = null; } }
  local(u) { const a = -u * SPAN; return this.v.set(this.r * Math.sin(a), 0, -this.r * Math.cos(a)); }
  at(u) { const v = this.local(u).applyQuaternion(this.Q).add(this.P); return { x: v.x, y: v.y, z: v.z }; }       // where it is meant to be
  seen(u) { const v = this.local(u).applyQuaternion(this.obj.quaternion).add(this.obj.position); return { x: v.x, y: v.y, z: v.z }; } // where it is drawn
  upright(C, yaw, th) { this.P.set(C.x, C.y, C.z); this.Q.setFromAxisAngle(Z, yaw).multiply(this.q2.setFromAxisAngle(Y, -th)); }

  // The place on the needle nearest to the jaws, as the eye sees it. Next to the point, a safer place is taken if there is one in reach.
  find(i, r = this.sim.near(i)) {
    const f = this.sim.stage, h = f.flat(i); let best = null;
    for (let u = 0; u <= 1.0001; u += .02) {
      if (this.pass) { const a = this.pass.th - u * SPAN; if (Math.abs(a) < this.pass.tc + .04) continue; }
      const p = this.at(u), d = dist(f.flat(p), h), c = d + (u < .1 ? this.sim.reach : 0); if (d < r && (!best || c < best.c) && (this.pass || !(this.sim.ex.solid?.(p.x, p.y) > p.z + .02 * this.sim.H))) best = { u, d, c, p }; // not where the tissue covers it
    }
    return best;
  }
  // What an open instrument reaches for. While one holds the needle, the other is left free to steady the tissue.
  lure(i) { if (this.by && (this.by === i || i.k !== this.sim.D)) return null; const q = this.find(i, 2 * this.sim.reach); if (q && q.d < this.sim.near(i)) i.sees = q; return q?.p; }
  // Try to take hold of the needle with instrument i. Returns true when it is caught.
  grab(i) {
    if (this.by === i) return true; const best = this.find(i); if (!best) return false;
    const from = this.by; this.drop(); this.by = i; i.hold = this; i.holdGap = .05; this.u = clamp(best.u, .02, .98);
    if (best.u < .07) this.sim.lapse('tip', 'Needle gripped by its point, which blunts it');
    if (this.pass) this.lockOn(i);
    else {
      // The needle holder squares the needle to its jaws; the forceps keep it at the angle they found it.
      this.th = this.th0; this.back = i.k === this.sim.D && !!this.sim.ex.backhand?.(); // loaded the other way round, for a pass back towards the start
      this.rel = i.k === this.sim.D ? nominal(i.k) + (this.back ? Math.PI : 0) : this.state === 'flat' ? nominal(i.k) : angDiff(this.yaw, i.yaw);
      if (this.state === 'flat') this.yaw = i.yaw + this.rel; this.state = 'held'; this.sim.seat(i, this.at(best.u));
    }
    this.from = from; this.age = 0; return true;
  }
  release(i) {
    if (this.by !== i) return; this.drop();
    if (this.pass) return; const f = this.sim.stage, q = f.flat(this.at(.5)), m = Math.hypot(q.x, q.y), k = Math.min(1, this.sim.H * .38 / m), e = f.along({ x: q.x * k, y: q.y * k }, 0);
    this.settle(e.x, e.y, this.yaw + rad(67) + Math.PI); this.puts = (this.puts || 0) + 1;
  }
  lockOn(i) {
    const p = this.pass; this.sim.seat(i, this.at(this.u)); i.lock = true; p.h0 = { x: i.hx, y: i.hy }; p.a0 = p.th; p.roll0 = i.roll; p.front = p.th - this.u * SPAN > 0; p.lat = 0;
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
        this.upright(p.C, p.yaw, p.th + p.b); const g = this.at(this.u); s.put(i, g); i.zt = g.z;
      } else this.upright(p.C, p.yaw, p.th + p.b);
      if (!p.out && p.th > p.tc + .02) { p.out = true; p.fixed = 2 * p.c; p.up = p.dz; s.ex.onEmerge?.(this); }
      if (p.back) { this.pass = null; if (i) i.lock = false; s.ex.onWithdraw?.(this); }
      else if (p.th - SPAN > p.tc + .03) { this.yaw = p.yaw; this.th = p.th; this.pass = null; this.state = 'held'; if (i) { i.lock = false; this.rel = angDiff(this.yaw, i.yaw); } s.ex.onThrough?.(this, p); }
    }
    if (!this.pass && i) {
      const t = i.yaw + this.rel; this.yaw += angDiff(t, this.yaw) * (1 - Math.exp(-14 * dt));
      // While the thread is being drawn through, the needle stays in the jaws as it came out; after that its point turns down again.
      // It glides over whatever lies under any part of it.
      if (!s.ex.pend) this.th = damp(this.th, this.th0, 9, dt); const a = this.th - this.u * SPAN, c = Math.cos(this.yaw), n = Math.sin(this.yaw), gx = this.r * Math.sin(a), gz = -this.r * Math.cos(a), low = (x, y) => s.ex.level?.() ?? s.stand(x, y, 0);
      const pose = (yaw, th) => { const g = th - this.u * SPAN; return UNDER.map(u => { const b = th - u * SPAN, d = this.r * (Math.sin(b) - Math.sin(g)); return [Math.cos(yaw) * d, Math.sin(yaw) * d, this.r * (Math.cos(g) - Math.cos(b))]; }); };
      const over = (S, p) => { let h = 0; for (const [x, y, e] of S) h = Math.max(h, low(p.x + x, p.y + y) - e); return h + .02 * this.r; }, now = pose(this.yaw, this.th), next = s.ex.pend ? now : pose(t, this.th0); // as it is, and as it will be once it has turned
      const need = p => Math.max(over(now, p), s.over(i, p)), z = () => s.pick(i, p => Math.max(need(p), over(next, p)), 2 * this.r), g = s.at(i, s.glide(i, z(), s.soon(i, z), this.age < .3 ? () => 0 : need, dt, lerp(6, 30, clamp(this.age / .2, 0, 1)), Math.max(0, need(i.was) - i.was.z))); // when it is taken, and when it turns by itself while the hand keeps still, it is lifted calmly
      s.put(i, g); i.zt = g.z; this.upright({ x: g.x - c * gx, y: g.y - n * gx, z: g.z - gz }, this.yaw, this.th);
    }
    this.age = (this.age || 0) + dt; const k = this.first ? 1 : 1 - Math.exp(-(this.pass ? 40 : i ? lerp(15, 60, clamp(this.age / .35, 0, 1)) : 15) * dt); this.first = false;
    const lit = 'LR'.split('').some(q => s.i[q].sees && s.i[q].live && !s.i[q].closed); this.mat.emissiveIntensity = damp(this.mat.emissiveIntensity, lit ? .85 : 0, 16, dt); // it lights up when closing the jaws would catch it
    this.obj.position.lerp(this.P, k); this.obj.quaternion.slerp(this.Q, k);
  }
  get tip() { return this.at(0); }
  // Where to take the needle on the far side, once enough of it shows. Behind the point, but clear of the tissue.
  showing() { const p = this.pass; if (!p || !p.out) return 0; const f = (p.th - p.tc) / SPAN; return f < .13 ? 0 : Math.min(.17, f * .62); }
}
const UNDER = [0, .06, .12, .2, .3, .45, .7, 1]; // places along the needle that may not dip into the tissue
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
    const H = this.sim.H, nd = this.needle, q = this.sim.stage.flat(nd.by || X), c = Math.cos(nd.yaw), n = Math.sin(nd.yaw), b = q.x * c + q.y * n, room = Math.sqrt(Math.max(0, b * b - q.x * q.x - q.y * q.y + (.35 * H) ** 2)) - b; // how far the holder can still go before it nears the edge of the view
    if (this.lead) { this.leg = { rope: this.lead, a: E, b: this.X, from: this.leadLen, len: this.leadLen, min: Math.hypot(E.x - this.X.x, E.y - this.X.y, E.z - this.X.z) * 1.03 }; this.lead.pin = [E, this.X]; this.legs.push(this.leg); this.pulled = 0; }
    else { this.E = E; this.tail = this.total * .96; }
    this.gear = clamp((this.leg ? this.need : this.tail - this.sim.ex.band()[1]) / Math.max(.06 * H, room * .75), 1, 5); this.budget = 0; // where there is little room, more thread comes through for the same movement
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
      // Only the hand draws thread through, not the needle as it lifts clear or falls. A needle that lies free stays on its thread.
      const i = this.needle.by, before = this.leadLen; let d = Math.hypot(h.x - this.X.x, h.y - this.X.y, h.z - this.X.z); this.budget = i && this.was ? this.budget * Math.exp(-5 * dt) + Math.hypot(i.hx - this.was.x, i.hy - this.was.y) : 0; this.was = i && { x: i.hx, y: i.hy };
      if (d > this.leadLen && !i && !inside) { const k = 1 - this.leadLen / d, x = (this.X.x - h.x) * k, y = (this.X.y - h.y) * k; for (const p of [this.needle.P, this.needle.obj.position]) { p.x += x; p.y += y; } h.x += x; h.y += y; d = this.leadLen; }
      if (d > this.leadLen) {
        if (this.drawing) { const use = Math.min(d - this.leadLen, this.budget * 1.4); this.budget -= use / 1.4; if (this.leg) this.pulled += use * (this.pulled < this.need ? this.gear : 1); else this.tail -= use * (this.tail > this.sim.ex.band()[1] * .95 ? this.gear : 1); }
        this.leadLen = d;
      }
      this.sliding = damp(this.sliding || 0, (this.leadLen - before) / Math.max(dt, 1e-3), 10, dt);
      this.lead.pin = [h, this.X]; this.lead.len = this.leadLen * 1.01; this.lead.step(dt, floor);
      if (this.leg) this.leg.len = lerp(this.leg.from, this.leg.min, clamp(this.pulled / this.need, 0, 1));
      for (const g of this.legs) { g.rope.len = g.len; g.rope.step(dt, floor); }
      this.rope.pin[0] = this.E; this.rope.len = Math.max(.02, this.tail);
    } else { this.rope.pin[0] = h; this.rope.len = this.total; }
    if (this.rope.mesh.visible) this.rope.step(dt, floor);
  }
}
