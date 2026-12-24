// The first six exercises, and the stitching shared by all others. Each exercise builds its props, reacts to the instruments and reports what happened.
import { LOOK } from './theme.js';
import { T, rad, clamp, lerp, damp, angDiff } from './scene.js';
import { INK, GO, BAD, PALE, dist, other, Needle, Thread, SPAN, nominal } from './sim.js';
import { Vessel } from './vessel.js';
import { Rope } from './rope.js';

const deg = a => Math.abs(a) * 180 / Math.PI, avg = a => a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0, f2 = v => v.toFixed(2), span = (a, b, n = 2) => a.toFixed(n) === b.toFixed(n) ? a.toFixed(n) : `${a.toFixed(n)} to ${b.toFixed(n)}`;
const mesh = (sim, geo, mat, x, y, z, parent) => { const m = new T.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; (parent || sim.stage.root).add(m); return m; };

class Exercise {
  constructor() { this.step = 0; this.hint = ''; this.done = false; }
  get st() { return this.sim.stage; }
  flash(text) { this.note = { text, t: 2.6 }; }
  coach(dt) { if (this.note && (this.note.t -= dt) <= 0) this.note = null; }
  progress() { return 0; }
  get shown() { return this.step; } // which line of the step list is lit
  stuck = 'Take the needle behind its point, or use the gold button to have it drawn out.';
  want() { return null; } // the hand this step needs, for people steering one instrument at a time
  restZ() { return .05 * this.H; } // the lowest an instrument can go at a place. solid(x, y), where there is one, is the height of the tissue there; level() is the least height at which a needle is carried
  letGo(i) { i.hold = null; i.zt = null; }

  // A little help. Once the point of the needle is well out, what is left is to take it on the far side and draw it through, and
  // people can have that done for them. offer: where the button for it lies in the picture. eager: they seem to be stuck.
  offered(dt) {
    const nd = this.needle, p = nd.pass, i = this.sim.i[this.sim.D]; if (!p || !nd.showing() || i.auto || nd.by && p.front) { this.offer = null; return; }
    const t = this.st.flat(nd.at(0)); if (!this.offer) { this.offer = this.beside(t, p.yaw); this.wait = 0; }
    const o = this.offer; o.x = t.x + o.dx; o.y = t.y + o.dy; this.wait += dt; this.eager = (this.missed || 0) > 1 || this.wait > 9;
  }
  // A free place for the button near the point at t: straight ahead of the needle if it fits inside the view there, else more to one side.
  beside(t, yaw) {
    const H = this.st.H, w = this.sim.badge.w * H / 2, h = this.sim.badge.h * H / 2; let best = null;
    for (const a of [0, .5, -.5, 1, -1, 1.57, -1.57]) {
      const c = Math.cos(yaw + a), n = Math.sin(yaw + a), d = .06 * H + Math.min(w / Math.max(.01, Math.abs(c)), h / Math.max(.01, Math.abs(n))), dx = c * d, dy = n * d, far = Math.hypot(Math.abs(t.x + dx) + w, Math.abs(t.y + dy) + h);
      if (!best || far < best.far) best = { dx, dy, w, h, far }; if (far < .47 * H) break;
    }
    return best;
  }
  pinched(i) { const o = this.offer, q = this.st.flat(i), m = .015 * this.st.H; if (!o || Math.abs(q.x - o.x) > o.w + m || Math.abs(q.y - o.y) > o.h + m) return false; this.assist(); return true; } // with a webcam the button is pressed with the jaws
  assist() { const i = this.sim.i[this.sim.D]; if (!this.offer || i.auto) return; if (i.hold) this.needle.release(i); this.offer = null; this.missed = 0; this.helped = (this.helped || 0) + 1; i.auto = this.drawOut(i); }
  *drawOut(i) { // moves the needle holder as a hand would: take the needle behind its point, then follow its curve
    const nd = this.needle, st = this.st, H = this.H, at = st.flat(i), c = { live: true, x: at.x, y: at.y, roll: i.roll, closed: false, grip: 1 }, p = nd.pass, ux = Math.cos(p.yaw), uy = Math.sin(p.yaw); i.ox = i.oy = 0; let dt = yield c;
    for (let t = 0, far = 1; t < 1.5 && (far > .008 * H || t < .3); t += dt) { const q = st.flat(nd.at(nd.showing())), k = 1 - Math.exp(-8 * dt); far = Math.hypot(q.x - c.x, q.y - c.y); c.x += (q.x - c.x) * k; c.y += (q.y - c.y) * k; dt = yield c; }
    c.closed = true; c.grip = 0; for (let t = 0; t < .2; t += dt) dt = yield c; if (nd.by !== i) return;
    const v = nd.r * (this.cfg?.ease || .7) * 2.9; for (let t = 0; t < 4 && nd.pass; t += dt) { c.x += ux * v * dt; c.y += uy * v * dt; dt = yield c; } yield* this.trail(c, ux, uy, dt);
  }
  *trail() { }
}

/* 1 ─ hold a tip inside a ring, then trace a line */
export class Steady extends Exercise {
  static id = 'steady'; static title = 'Steady tip'; static mag = 25;
  static goal = 'Hold each tip inside a 0.5 mm ring for five seconds, then trace the line without touching its edges.';
  static steps = ['Hold the marked tip in the ring', 'Hold the other tip in its ring', 'Hold both tips still together', 'Trace the line from the dot to the end'];
  H = 8;
  build() {
    this.R = .27; const o = this.sim.D === 'R' ? 1 : -1; this.spots = { [this.sim.D]: { x: o * 1.1, y: .5 }, [this.sim.N]: { x: -o * 1.1, y: .5 } };
    this.hold = 0; this.dev = []; this.out = 0; this.samples = { L: [], R: [] }; this.i = 0; this.w = .22; this.on = false; this.off = 0;
    this.path = Array.from({ length: 121 }, (_, i) => { const t = i / 120; return { x: o * lerp(2.5, -2.5, t), y: .15 + 1.05 * Math.sin(t * Math.PI * 2.5) * (1 - .35 * t), z: .02 }; });
  }
  restZ() { return .06; }
  want() { const s = this.sim, n = s.N; return this.step === 0 || this.step === 3 ? s.D : this.step === 1 ? n : ['L', 'R'].find(k => dist(s.i[k], this.spots[k]) >= this.R) || null; }
  keys() { return this.step === 0 ? [this.sim.D] : this.step === 1 ? [this.sim.N] : ['L', 'R']; }
  update(dt) {
    this.coach(dt); const s = this.sim;
    if (this.step < 3) {
      const ks = this.keys(), ok = ks.every(k => s.i[k].live && dist(s.i[k], this.spots[k]) < this.R);
      if (ok) { this.hold += dt; this.was = true; this.sample(ks, dt); this.hint = 'Good. Keep the tip still and breathe normally.'; }
      else { if (this.was && this.hold > .4) { s.lapse('drift', 'Tip drifted out of the ring'); this.was = false; } this.hold = Math.max(0, this.hold - dt * 1.5); this.hint = ks.length > 1 ? 'Bring both tips into their rings.' : `Move the ${ks[0] === 'L' ? 'left' : 'right'} tip into the ring.`; }
      if (this.hold >= 5) {
        for (const k of ks) this.dev.push(tremor(this.samples[k])); this.samples = { L: [], R: [] }; this.hold = 0; this.was = false; this.step++;
      }
    } else {
      const p = s.i[s.D]; let best = 1e9, at = this.i; for (let j = Math.max(0, this.i - 4); j < Math.min(121, this.i + 8); j++) { const d = dist(p, this.path[j]); if (d < best) { best = d; at = j; } }
      if (!this.on) { this.hint = 'Put the tip on the dot to begin.'; if (dist(p, this.path[0]) < this.w) this.on = true; return; }
      this.hint = 'Follow the line at an even pace.'; if (best < this.w * 2.5) this.i = Math.max(this.i, at); (this.err ??= []).push(best);
      const bad = best > this.w; if (bad) { this.out += dt; this.hint = 'Back to the line.'; if (!this.offL) s.lapse('edge', 'Tip crossed the edge of the line'); } this.offL = bad ? true : best > this.w * .8 ? this.offL : false;
      if (this.i >= 119 || this.i > 112 && dist(p, this.path[120]) < this.w * .7) this.done = true;
    }
  }
  // Wobble is measured before the tremor filter. With a webcam that is once for every new picture.
  sample(ks, dt) {
    const s = this.sim; this.tick = (this.tick || 0) + dt; const due = this.tick >= 1 / 30; if (due) this.tick %= 1 / 30;
    for (const k of ks) { const i = s.i[k], r = i.raw; if (r ? r.n !== i.rawN : due) { i.rawN = r?.n; this.samples[k].push(r ? [r.x, r.y] : [i.x, i.y]); } }
  }
  progress() { return this.step < 3 ? (this.step + this.hold / 5) / 4 : .75 + .25 * this.i / 120; }
  draw() {
    const g = this.st;
    if (this.step < 3) for (const k of 'LR') {
      const on = this.keys().includes(k), p = this.spots[k], inn = dist(this.sim.i[k], p) < this.R;
      g.ring(p, this.R, on ? INK : LOOK.faint, { w: on ? 2.5 : 1.5, fill: on ? 'rgba(255,255,255,.35)' : null });
      if (on) { g.ring(p, this.R + .1, inn ? GO : INK, { w: 6, frac: this.hold / 5 }); g.label({ ...p, y: p.y - .62 }, k === 'L' ? 'Left tip' : 'Right tip'); }
    } else {
      const px = this.w * 2 * g.mm; g.line(this.path, LOOK.band, px); g.line(this.path, 'rgba(255,255,255,.55)', 1.5, [5, 6]);
      if (this.i > 0) g.line(this.path.slice(0, this.i + 1), GO, 4); g.dot(this.path[this.i], 6, this.offL ? BAD : GO, '#fff'); g.label(this.path[120], 'End', INK, -28);
    }
  }
  report() {
    const d = avg(this.dev) * 1000, e = avg(this.err || [0]);
    return { rows: [['Tip wobble while holding', `${d.toFixed(0)} µm`], ['Average distance from the line', `${f2(e)} mm`], ['Time outside the line', `${this.out.toFixed(1)} s`]], tips: [d > 45 && 'Rest your wrists and the sides of your hands on the table. Support close to the instrument steadies the tip more than effort does.', this.out > 1 && 'Slow down on the curves and look ahead of the tip, not at it.'] };
  }
}
function tremor(a) { // RMS distance from a short moving average, so slow drift is not counted as wobble
  if (a.length < 12) return 0; let s = 0, n = 0; for (let i = 3; i < a.length - 3; i++) { let x = 0, y = 0; for (let j = -3; j <= 3; j++) { x += a[i + j][0]; y += a[i + j][1]; } s += (a[i][0] - x / 7) ** 2 + (a[i][1] - y / 7) ** 2; n++; } return Math.sqrt(s / n);
}

/* 2 ─ pick up a bead, pass it to the other hand, place it */
export class Beads extends Exercise {
  static id = 'beads'; static title = 'Bead transfer'; static mag = 16;
  static goal = 'Lift each bead with the forceps, pass it to the needle holder in the air, and set it in a well.';
  static steps = ['Close the forceps on a bead', 'Take it with the needle holder', 'Release it over an empty well'];
  H = 12.5;
  build() {
    const o = this.o = this.sim.D === 'R' ? 1 : -1, s = this.sim, tray = new T.MeshPhysicalMaterial({ color: LOOK.tray, roughness: .35, clearcoat: .5 }), hole = new T.MeshStandardMaterial({ color: LOOK.hole, roughness: .8 });
    this.r = .4; this.wells = []; this.beads = [];
    for (let i = 0; i < 6; i++) {
      const x = o * (1.7 + (i % 2) * 1.75), y = 2 - Math.floor(i / 2) * 1.75; this.wells.push({ x, y, full: null });
      mesh(s, new T.CylinderGeometry(.74, .8, .3, 40), tray, x, y, .15).rotation.x = Math.PI / 2; mesh(s, new T.TorusGeometry(.62, .12, 14, 44), tray, x, y, .32); mesh(s, new T.CircleGeometry(.56, 36), hole, x, y, .31);
      const cols = [...LOOK.beads, ...LOOK.beads], m = mesh(s, new T.SphereGeometry(this.r, 32, 22), new T.MeshPhysicalMaterial({ color: cols[i], roughness: .16, clearcoat: 1, emissive: LOOK.lit, emissiveIntensity: 0 }), 0, 0, 0);
      const a = i / 6 * 6.28; this.beads.push({ m, x: -o * 2.7 + Math.cos(a) * 1.15, y: .3 + Math.sin(a) * 1.3, z: this.r, by: null, passed: false, well: null });
    }
    this.drops = 0;
  }
  restZ(i) { return i.closed ? .42 : .62; }
  near(i) { let b = null, d = 1e9; for (const q of this.beads) if (!q.well && q.by !== i) { const e = this.sim.apart(i, q); if (e < d) { d = e; b = q; } } return { b, d }; }
  room(i) { return this.r * this.sim.near(i) / this.sim.reach; }
  lure(i) { const { b, d } = this.near(i); if (b && !i.hold && d < this.room(i) * .85) i.sees = b; return b && d < this.r * 2.5 ? b : null; }
  want() { const s = this.sim, b = this.beads.find(b => b.by); return !b ? s.N : b.by.k === s.D ? b.passed ? s.D : s.N : s.D; }
  letGo(i) { i.hold.by = null; i.hold.passed = false; super.letGo(i); }
  onClose(i) {
    const s = this.sim, { b, d } = this.near(i); const r = this.room(i); if (!b || d > r * 1.35) return;
    if (d > r * .85 && !b.by) { const a = Math.atan2(b.y - i.y, b.x - i.x); b.vx = Math.cos(a) * 5; b.vy = Math.sin(a) * 5; s.lapse('slip', 'Bead shot out: the tips closed off centre'); return; }
    if (b.by) { b.by.hold = null; b.by.zt = null; b.passed = b.passed || i.k === s.D; } else if (i.k === s.D && !b.passed) this.flash('Lift beads with the forceps, then hand them over.');
    b.by = i; i.hold = b; i.holdGap = .37; b.dx = b.x - i.x; b.dy = b.y - i.y; if (i.k === s.N && this.fromN === undefined) this.fromN = true;
  }
  onOpen(i) {
    const b = i.hold; if (!b) return; i.hold = null; i.zt = null; b.by = null; const f = this.st, w = this.wells.find(w => !w.full && dist(f.flat({ ...w, z: .31 }), f.flat(b)) < .56);
    if (w && b.passed) { w.full = b; b.well = w; b.tx = w.x; b.ty = w.y; if (this.beads.every(q => q.well)) this.done = true; return; }
    if (w) { this.flash('Pass it between your hands first.'); b.vx = -this.o * 4; return; }
    this.drops++; this.sim.lapse('drop', 'Bead dropped'); b.passed = false;
  }
  update(dt) {
    this.coach(dt); const h = this.beads.find(b => b.by); this.step = !h ? 0 : h.passed || h.by.k === this.sim.D ? 2 : 1;
    this.hint = this.note?.text || (!h ? 'Straddle a bead with the forceps and close.' : this.step === 1 ? 'Bring the open needle holder to the bead and close on it, then open the forceps.' : 'Carry the bead over an empty well and open.');
  }
  sync(dt) {
    for (const b of this.beads) {
      if (b.by) { b.dx *= .85; b.dy *= .85; b.x = b.by.x + b.dx; b.y = b.by.y + b.dy; b.z = damp(b.z, 1.15, 9, dt); b.by.zt = b.z; }
      else {
        if (b.vx || b.vy) { b.x += (b.vx || 0) * dt; b.y += (b.vy || 0) * dt; const k = Math.exp(-5 * dt); b.vx = (b.vx || 0) * k; b.vy = (b.vy || 0) * k; const m = Math.hypot(b.x, b.y); if (m > 5) { b.x *= 5 / m; b.y *= 5 / m; } if (Math.hypot(b.vx, b.vy) < .05) b.vx = b.vy = 0; }
        if (b.well) { b.x = damp(b.x, b.tx, 16, dt); b.y = damp(b.y, b.ty, 16, dt); } b.z = damp(b.z, b.well ? this.r + .2 : this.r, 13, dt);
      }
      b.m.position.set(b.x, b.y, b.z); b.m.material.emissiveIntensity = damp(b.m.material.emissiveIntensity, 'LR'.split('').some(k => this.sim.i[k].sees === b && !this.sim.i[k].closed) ? .28 : 0, 16, dt);
    }
  }
  progress() { return this.beads.filter(b => b.well).length / 6; }
  draw() {
    if (!this.sim.guides) return; const h = this.beads.find(b => b.by);
    if (!h) { const n = this.sim.i[this.sim.N], b = this.beads.filter(b => !b.well).sort((a, c) => dist(a, n) - dist(c, n))[0]; if (b) this.st.ring({ x: b.x, y: b.y, z: b.z }, this.r + .16, INK, { w: 2.5 }); }
    else if (this.step === 2) for (const w of this.wells) if (!w.full) this.st.ring({ ...w, z: .32 }, .84, GO, { w: 2.5 });
  }
  report() { const s = this.sim.metrics; return { rows: [['Beads placed', '6 of 6'], ['Beads dropped', String(this.drops)], ['Beads that shot out', String(s.count('slip'))]], tips: [s.count('slip') > 1 && 'Let the tips straddle the bead fully before you close. Close slowly and only as far as you need.', this.drops > 1 && 'Open the first instrument only once the second has a firm hold.'] }; }
}

/* 3 ─ needle and thread through nine eyes set in a circle */
export class Clock extends Exercise {
  static id = 'clock'; static title = 'Round the clock'; static mag = 16;
  static goal = 'Pass the needle through nine eyes set in a circle, letting go and taking it again on the far side each time.';
  static steps = ['Grip the needle just behind its middle', 'Push the point through the marked eye', 'Let go and take the needle beyond the eye', 'Draw it through and move on'];
  H = 12.5; focus = .6;
  build() {
    const s = this.sim, o = this.o = s.D === 'R' ? 1 : -1, steel = new T.MeshStandardMaterial({ color: LOOK.eye, metalness: 1, roughness: .25 }), base = o > 0 ? rad(208) : rad(-28);
    this.zc = 1.15; this.w = .42; this.n = 0; this.eyes = [0, 22, 42, 18, -8, -30, -45, -22, 0].map((t, i) => {
      const a = rad(90 - i * 40), x = o * Math.cos(a) * 3.7, y = Math.sin(a) * 3.7, yaw = base + o * rad(t), g = new T.Group(); g.position.set(x, y, 0); g.rotation.z = yaw; s.stage.root.add(g);
      const ring = new T.Mesh(new T.TorusGeometry(this.w + .06, .085, 14, 44), steel); ring.rotation.y = Math.PI / 2; ring.scale.y = 1.15; ring.position.z = this.zc; ring.castShadow = true; g.add(ring);
      const post = new T.Mesh(new T.CylinderGeometry(.09, .11, this.zc - this.w - .05, 14), steel); post.rotation.x = Math.PI / 2; post.position.z = (this.zc - this.w - .05) / 2; post.castShadow = true; g.add(post);
      const foot = new T.Mesh(new T.CylinderGeometry(.3, .34, .16, 28), new T.MeshStandardMaterial({ color: LOOK.foot, roughness: .6 })); foot.rotation.x = Math.PI / 2; foot.position.z = .08; foot.receiveShadow = foot.castShadow = true; g.add(foot);
      return { x, y, yaw, z: this.zc, i };
    });
    this.needle = new Needle(s, 1.75, .15); this.needle.layFlat(0, -1, o > 0 ? rad(60) : rad(75));
    this.thread = new Thread(s, this.needle, 9); this.old = []; this.lastTip = null; this.regrips = 0;
  }
  level() { return this.zc; } // the needle is carried at the height of the eyes
  restZ() { return this.needle.pass || this.needle.by ? this.zc + .25 : .15; }
  lure(i) { return this.needle.lure(i); }
  want() { return this.sim.D; }
  letGo(i) { this.needle.release(i); }
  onClose(i) { if (this.pinched(i)) return; const p = this.needle.pass; if (this.needle.grab(i)) this.regrips += p ? 1 : 0; else if (p?.out && i.k === this.sim.D) this.missed = (this.missed || 0) + 1; }
  onOpen(i) { this.needle.release(i); }
  onThrough() {
    this.missed = 0; const e = this.eyes[this.n], prev = this.n ? this.eyes[this.n - 1] : null;
    if (prev) { const r = new Rope(this.st.root, 18, 1, this.thread.rad), sag = Math.min(.55, dist(prev, e) * .2); r.lay(t => ({ x: lerp(prev.x, e.x, t), y: lerp(prev.y, e.y, t), z: this.zc - Math.sin(t * Math.PI) * sag }), true); }
    this.n++; this.lastTip = null; if (this.n >= 9) this.done = true;
  }
  onWithdraw() { this.lastTip = null; }
  update(dt) {
    this.coach(dt); const nd = this.needle, e = this.eyes[this.n], s = this.sim;
    if (!nd.pass && nd.by && e) {
      const t = nd.tip, c = Math.cos(e.yaw), n = Math.sin(e.yaw), a = (t.x - e.x) * c + (t.y - e.y) * n, l = -(t.x - e.x) * n + (t.y - e.y) * c, off = Math.abs(angDiff(nd.yaw, e.yaw)), p = this.lastTip;
      this.hint = nd.by.k !== s.D ? 'Pass the needle to the needle holder.' : nd.u < .36 ? 'Held too near its point. Put it down and grip it just behind the middle.' : off > rad(38) ? 'Turn the needle to line up with the arrow.' : 'Guide the point through the marked eye.'; this.step = 1;
      if (p && p.a < 0 && a >= 0 && a - p.a < 1.5 && a - p.sa > Math.abs(l - p.sl) * .8 && Math.abs(l) < this.w + .3) {
        if (off > rad(38)) { this.flash('Too much of an angle. Line the needle up with the arrow.'); if (!this.bump) { s.lapse('rim', 'Needle met the eye at an angle'); this.bump = 1; } }
        else if (Math.abs(l) > this.w * .96) { if (!this.bump) { s.lapse('rim', 'Needle point struck the rim'); this.bump = 1; } }
        else if (nd.u >= .36) { nd.enter({ x: e.x - n * l * .8 , y: e.y + c * l * .8, z: this.zc }, () => .12); }
      }
      if (a < -.35) this.bump = 0; const k = 1 - Math.exp(-7 * dt); this.lastTip = { a, l, sa: p ? p.sa + (a - p.sa) * k : a, sl: p ? p.sl + (l - p.sl) * k : l }; // sa, sl trail behind, giving a steady heading
    } else if (nd.pass) {
      const p = nd.pass, reach = p.th > .55; this.lastTip = null; this.step = p.front ? 3 : 2;
      this.hint = nd.by ? p.front ? 'Follow the curve of the needle and draw it through.' : reach ? 'Enough is through. Let go, then take the needle beyond the eye.' : 'Keep pushing along the curve.' : this.eager && this.offer ? this.stuck : 'Take the needle on the far side of the eye, behind its point.';
    } else { this.step = 0; this.hint = 'Close the needle holder on the needle, just behind its middle.'; this.lastTip = null; }
    if (this.note) this.hint = this.note.text;
    nd.update(dt); this.offered(dt);
  }
  after(dt) { this.needle.update(dt); }
  sync(dt) {
    const p = this.eyes[this.n - 1]; if (this.done) { this.thread.update(dt, () => 0); return; }
    if (p) { const s = this.needle.seen(1); this.thread.total = Math.max(.6, Math.hypot(s.x - p.x, s.y - p.y) * 1.12); this.thread.rope.pin[1] = p; } this.thread.update(dt, () => 0);
  }
  progress() { return this.n / 9; }
  draw() {
    const g = this.st, e = this.eyes[this.n]; if (!e) return; const c = Math.cos(e.yaw), n = Math.sin(e.yaw), at = d => ({ x: e.x + c * d, y: e.y + n * d, z: this.zc });
    if (!this.needle.pass) { g.ring({ x: e.x, y: e.y, z: 0 }, .72, INK, { w: 3 }); if (this.sim.guides) g.arrow(at(-1.5), at(-.45), INK, 3); }
    if (this.sim.guides) this.eyes.forEach((q, i) => { const m = Math.hypot(q.x, q.y), k = 1.27; g.label({ x: q.x * k, y: q.y * k, z: .2 }, String(i + 1), i < this.n ? GO : INK, 0, 16); });
    if (this.needle.pass && this.sim.guides) gripZone(this);
  }
  report() { const m = this.sim.metrics; return { rows: [['Eyes threaded', '9 of 9'], ['Rim strikes', String(m.count('rim'))], ['Seconds per eye', (m.time / 9).toFixed(1)]], tips: [m.count('rim') > 1 && 'Turn the needle to face the eye before you move forward. Most rim strikes come from correcting the angle too late.', m.count('tip') > 0 && 'Take the needle behind its point on the far side. Gripping the point blunts it.'] }; }
}
function gripZone(ex) { // shows where to take the needle once its point is out
  const nd = ex.needle, p = nd.pass, u = nd.showing(); if (!u || nd.by && (p.front || p.th < p.tc + .3)) return;
  const a = nd.seen(u); ex.st.ring(a, .12 * ex.sim.k, GO, { w: 3 });
}

/* Stitches of every kind: in a vessel, a nerve, a glove or a skin pad. The tissue is an object with one shared set of methods. */
export class Suturing extends Exercise {
  tissue() { const c = this.cfg, o = this.o; return new Vessel(this.sim, { R: c.R, gap: c.gap, tilt: o * rad(28), len: c.H * 1.1, clampAt: c.H * .36 }); }
  build() {
    const s = this.sim, c = this.cfg; this.o = s.D === 'R' ? 1 : -1; this.H = c.H; this.i = 0; this.k = 0;
    this.v = this.tissue(); this.focus = this.v.focus * 1.25; s.stage.setView(c.H, this.v.focus, true);
    this.needle = new Needle(s, c.nr, c.nt); this.ideal = c.aim || c.nt * 3; this.pend = null; this.recs = []; this.hold = 0; this.set = 0; this.reload();
  }
  reload() {
    this.thread?.remove(); const c = this.cfg, nd = this.needle, k = nd.by;
    if (k && k.k === this.sim.D) { nd.u = c.grip || .57; nd.rel = nominal(k.k); nd.back = false; } else this.home();
    nd.first = true; nd.update(0); this.thread = new Thread(this.sim, nd, c.H * .68);
  }
  home() { this.needle.settle(this.o * this.H * .175, -this.H * .275, this.o > 0 ? rad(60) : rad(75)); }
  surf(x, y) { return this.v.surf(x, y); }
  floorAt(x, y) { return this.v.surf(x, y); }
  solid(x, y) { return this.v.clear(x, y); }
  restZ(i, p) { return Math.max(this.v.clear(p.x, p.y, .03 * this.sim.k) + .012 * this.H, this.sim.above(i, p, this.v)); }
  lure(i) { return this.tying || this.flowing !== undefined ? null : this.needle.lure(i); }
  site() { return this.cfg.sites[this.i]; }
  // The pass to make now: side 0 means either side will do. A stitch can take several passes with the same thread.
  plan() { return { side: 0, aim: this.ideal, y: this.v.siteY(this.site()) }; }
  passes() { return 1; }
  backhand() { const q = this.plan(); return !!q.side && q.side !== this.o; }
  want() { return this.tying || this.flowing !== undefined ? null : this.sim.D; }
  letGo(i) { this.needle.release(i); }
  onClose(i) {
    if (this.tying || this.pinched(i)) return; const p = this.needle.pass;
    if (!this.needle.grab(i) && p?.out && i.k === this.sim.D) this.missed = (this.missed || 0) + 1;
  }
  onOpen(i) { this.needle.release(i); }
  *trail(c, ux, uy, dt) { // the rest of drawing it out by itself: pull the thread to the right length and let it settle
    const g = this.thread, hi = this.band()[1], v = .42 * this.H; for (let t = 0; t < 4 && this.pend && !(g.leg ? g.pulled > g.need * 1.05 : g.tail < hi * .93); t += dt) { c.x += ux * v * dt; c.y += uy * v * dt; dt = yield c; } for (let t = 0; t < 2 && this.pend; t += dt) dt = yield c;
  }
  frame() { // the needle in the tissue's own frame
    const nd = this.needle, t = this.v.to(nd.tip), a = angDiff(nd.yaw, this.v.tilt), side = Math.sign(t.s) || 1; const toward = -side * Math.cos(a) > 0; return { ...t, side, a: side > 0 ? angDiff(a, Math.PI) : a, toward };
  }
  prelude() { return false; } // work to do before the first stitch
  update(dt) {
    this.coach(dt); const s = this.sim, nd = this.needle, v = this.v, c = this.cfg; v.update(dt); nd.update(dt); this.offered(dt);
    if (v.turning) this.turned = true; else if (this.turned) { this.turned = false; if (!nd.by && !nd.pass && !this.pend) this.home(); } // what turned may have come to lie over the needle
    if (this.flowing !== undefined) return this.flow(dt);
    if (this.tying) { this.tying -= dt; this.hint = this.tieText || 'Your assistant ties and cuts the suture.'; if (this.tying <= 0) { this.tying = 0; this.tieText = ''; this.next(); } return; }
    if (this.prelude(dt)) return;
    if (nd.pass) { this.driving(dt); return; } v.press(0, 0, 0);
    if (this.pend) { this.pulling(dt); return; }
    const q = this.plan(), turn = 'Let go and take the needle again. The holder turns it round for the way back.';
    if (!nd.by) { this.step = 0; this.hold = 0; this.hint = this.note?.text || (q.side && this.backhand() ? 'Take the needle again, just behind its middle. The holder turns it round for the way back.' : 'Close the needle holder on the needle, just behind its middle.'); return; }
    // Needle in hand, looking for an entry point
    const f = this.frame(), g = v.gapAt(f.y), bite = Math.abs(f.s) - g / 2, on = Math.abs(f.y) < v.half && bite > .006 * c.H && bite < q.aim * 7; this.step = 1; this.fr = f; this.bite = bite;
    const tp = nd.tip, still = this.lt && dist(tp, this.lt) < c.H * .022; if (!still) this.lt = tp; let why = ''; // still = staying near one spot, so hand and camera jitter do not reset it
    if (nd.by.k !== s.D) why = 'Pass the needle to the needle holder.';
    else if (nd.back !== this.backhand()) why = nd.back ? 'Let go and take the needle again, so that it points forward.' : turn;
    else if (nd.u < .4) why = 'Held too near its point. Put it down and grip it just behind the middle.';
    else if (nd.u > .9) why = 'Held too near the thread. Put it down and grip it closer to the middle.';
    else if (v.turning) why = 'Wait until it has turned.';
    else if (on && q.side && f.side !== q.side) why = q.side === this.o ? 'Start on the marked side.' : 'This pass goes the other way. Start on the marked side.';
    else if (on && (!f.toward || deg(f.a) > 65)) why = 'Turn the needle to point across the gap.';
    if (on && !why && still) { this.hold += dt; v.press(f.s, f.y, clamp(this.hold / .7, 0, 1)); } else this.hold = 0;
    this.hint = this.note?.text || why || (on ? this.hold > .05 ? 'Hold still. The point is going in.' : 'Stop over your entry point and hold still.' : this.where);
    if (this.hold > .7) this.puncture(f, bite, g, q.aim);
  }
  within = 5; // how far from the edge the forceps still count as steadying it, in bites
  where = 'Bring the point over the vessel wall, just beside the cut edge.'; lost = 'Take the needle again behind the vessel wall.'; far = 'Take the needle on the far side, behind its point.';
  puncture(f, bite, g, aim) {
    const nd = this.needle, v = this.v, e = nd.tip, th = v.angleAt(f.y); this.hold = 0; e.z = v.top(f.s, f.y);
    this.cur = { side: f.side, in: bite, thIn: th, y: f.y, a: f.a, gap: g, aim, out: Math.max(.03 * aim, 2 * aim - bite), helped: false };
    nd.enter(e, () => (this.cur.in + g + this.cur.out) / Math.max(.35, Math.cos(this.cur.a)), v.rise && (() => v.rise(this.cur, e.z)));
  }
  driving(dt) {
    const s = this.sim, nd = this.needle, p = nd.pass, c = this.cfg, cur = this.cur, v = this.v, n = s.i[s.N], g = cur.gap; this.step = p.front ? 3 : 2;
    if (!p.out) { // forceps on the far edge decide where the needle comes out
      const q = v.to(n), far = -cur.side * q.s - g / 2, line = cur.y + Math.tan(cur.a) * (q.s - cur.side * (cur.in + g / 2)); cur.helped = n.live && n.hold !== nd && far > .004 * c.H && far < cur.aim * this.within && Math.abs(q.y - line) < v.near;
      cur.out = damp(cur.out, cur.helped ? far : Math.max(.03 * cur.aim, 2 * cur.aim - cur.in), 10, dt); v.press(-cur.side * (g / 2 + cur.out), line, .8);
      if (!cur.torn && p.max > .075) { cur.torn = true; s.lapse('tear', this.tearText); }
    } else v.press(0, 0, 0);
    const enough = p.th > p.tc + .5;
    this.hint = this.note?.text || (nd.by ? p.front ? 'Follow the curve and draw the needle out.' : p.stuck && !nd.showing() ? 'The holder has reached the tissue. Let go and grip the needle further back.' : p.lat > .045 ? 'Straight ahead. You are pulling sideways.' : p.out ? enough || p.stuck ? 'Enough is through. Let go, then take the needle on the far side.' : 'The point is out. Push a little further.' : cur.helped ? 'Good support. Push along the curve of the needle.' : 'Push along the curve. Hold the forceps on the far edge to steady it.' : nd.showing() ? this.eager && this.offer ? this.stuck : this.far : this.lost);
  }
  tearText = 'Needle dragged sideways and tore the wall';
  onWithdraw() { this.sim.lapse('repunct', 'Needle backed out: an extra hole'); this.lt = null; }
  onThrough(nd, p) {
    const cur = this.cur, v = this.v, m = v.half * 1.05, yo = clamp(v.to(p.exit).y, -m, m); cur.thOut = v.angleAt(yo); cur.theta = cur.thIn + angDiff(cur.thOut, cur.thIn) / 2; cur.yo = yo;
    this.thread.through({ ...p.entry }, { ...p.exit }); this.pend = cur; this.set = 0; this.tight = false; this.missed = 0; this.eager = false;
  }
  band() { return [this.H * .13, this.H * .42]; }
  pulling(dt) {
    const t = this.thread, [lo, hi] = this.band(); this.step = 3;
    if (t.leg) { // a later pass: draw the loop on the surface down until it lies flat
      const f = t.pulled / t.need; if (t.pulled > t.need + .2 * this.H && !this.tight) { this.tight = true; this.sim.lapse('tight', 'Pulled too tight: the edges bunch up'); }
      if (f >= .97) { this.hint = t.pulled > t.need + .1 * this.H ? 'That is tight enough. Ease off and hold.' : 'The loop lies flat. Hold it there.'; this.set = t.sliding < this.H * .05 ? this.set + dt : 0; if (this.set > .5) this.done1(); }
      else { this.set = 0; this.hint = this.needle.by ? 'Draw the thread through until the loop lies flat.' : 'Pick up the needle and draw the loop flat.'; } return;
    }
    if (t.tail < this.H * .05) { this.sim.lapse('pull', 'Thread pulled right out'); t.free(); this.pend = null; this.k = 0; this.flash('The thread came out. Place the stitch again.'); return; }
    if (t.tail < hi) { this.hint = 'Stop there and hold. That tail is right for the knot.'; this.set = t.sliding < this.H * .05 ? this.set + dt : 0; if (this.set > .8) { if (t.tail < lo) this.sim.lapse('tail', 'Tail left too short to tie'); this.done1(); } }
    else { this.set = 0; this.hint = this.needle.by ? 'Draw the thread through until the short tail is inside the mark.' : 'Pick up the needle and draw the thread through.'; }
  }
  // One pass is finished: note how it was placed, then go on to the next pass or tie.
  done1() {
    const r = this.pend; this.pend = null; this.judge(r); this.recs.push(r); this.thread.drawn(); this.lt = null; this.k++;
    if (this.k < this.passes()) { this.flash(r.ok ? 'Good. Now the way back.' : 'Now the way back.'); return; } this.tie(r);
  }
  words = { wide: 'Bite too wide', shallow: 'Bite too close to the edge' };
  judge(r) {
    const s = this.sim, id = r.aim; r.angle = deg(r.a); r.ok = true; const bad = (c, t) => { s.lapse(c, t); r.ok = false; };
    if (r.in > id * 2 || r.out > id * 2) bad('wide', this.words.wide); if (r.in < id * .42 || r.out < id * .42) bad('shallow', this.words.shallow);
    if (Math.abs(r.in - r.out) > id * .84) bad('uneven', 'Bites unequal on the two sides'); if (r.angle > 38) bad('oblique', 'Oblique stitch'); if (r.torn || this.tight) r.ok = false;
  }
  tie(r) {
    this.v.addStitch(r); this.hideThread(); this.tying = 1.3; this.flash(r.ok ? 'Good stitch.' : 'Stitch placed. Check the notes at the end.');
    if (this.needle.by && this.needle.by.k !== this.sim.D) this.needle.drop();
  }
  hideThread() { const t = this.thread; t.lead?.remove(); t.lead = null; for (const g of t.legs) g.rope.remove(); t.legs = []; t.rope.mesh.visible = false; }
  next() { this.i++; this.k = 0; if (this.i >= this.cfg.sites.length) { this.finishUp(); return; } this.turnTo(); this.reload(); this.lt = null; }
  turnTo() { if (this.cfg.turn) this.v.rollTo = this.v.roll + angDiff(-this.site(), this.v.roll); }
  finishUp() { this.done = true; }
  after(dt) { this.v.update(dt); this.needle.update(dt); }
  sync(dt) { if (this.thread && !this.tying && this.flowing === undefined) this.thread.update(dt, (x, y) => this.v.surf(x, y)); }
  progress() { return Math.min(1, (this.i + (this.k + (this.pend ? .75 : this.needle.pass ? .4 : 0)) / this.passes()) / this.cfg.sites.length); }
  draw() {
    const g = this.st, c = this.cfg, v = this.v, nd = this.needle; if (this.flowing !== undefined || this.tying) return; const q = this.plan(), id = q.aim;
    if (this.sim.guides && !this.pend && !nd.pass && !v.turning) {
      const e = v.gapAt(q.y) / 2, r = Math.min(id * .42, .022 * c.H); for (const s of [-1, 1]) { const p = v.from(s * (e + id), q.y), go = !q.side || s === q.side; g.ring(p, r, INK, { w: 2, fill: go ? PALE : null }); if (go) g.dot(p, 2.5, INK); }
      const a = q.side || 1; g.line([v.from(a * (e + id - r), q.y), v.from(-a * (e + id - r), q.y)], INK, 1.5, [4, 5]);
    }
    if (nd.by && !nd.pass && !this.pend) { const t = nd.seen(0); if (this.hold > .02) g.ring(t, Math.min(id * .75, .03 * c.H), GO, { w: 5, frac: this.hold / .7 }); else g.ring(t, Math.min(id * .3, .013 * c.H), 'rgba(255,255,255,.9)', { w: 1.5 }); }
    if (nd.pass && this.sim.guides) { const p = nd.pass; if (!p.out) g.dot(p.exit, 5, this.cur.helped ? GO : INK, '#fff'); gripZone(this); }
    if (this.pend && this.sim.guides) {
      const t = this.thread, cur = this.pend, a = t.leg ? t.leg.b : v.from(cur.side * (cur.gap / 2 + cur.in), cur.y), [lo, hi] = this.band(), k = t.leg ? clamp(t.pulled / t.need, 0, 1) : clamp((t.total - t.tail) / (t.total - (lo + hi) / 2), 0, 1);
      g.ring({ ...a }, .055 * c.H, (t.leg ? k >= .97 : t.tail < hi) ? GO : INK, { w: 6, frac: k });
    }
  }
  table() { return { head: ['Stitch', 'Entry bite', 'Exit bite', 'Angle off square'], rows: this.recs.map((r, i) => [String(i + 1), `${f2(r.in)} mm`, `${f2(r.out)} mm`, `${r.angle.toFixed(0)}°`, r.ok]) }; }
  biteTip = `A bite of about three needle widths is`;
  baseTips() {
    const r = this.recs, m = this.sim.metrics, id = this.ideal; return [
      m.count('wide') > 0 && `Enter closer to the edge. ${this.biteTip} ${f2(id)} mm here.`, m.count('shallow') > 0 && `Enter a little further from the edge, about ${f2(id)} mm, so the thread has enough tissue to hold.`,
      m.count('uneven') > 0 && 'Rest the forceps on the far edge where you want the needle to come out. That sets the exit bite.', avg(r.map(q => q.angle)) > 12 && 'Turn the needle square to the cut edge before you go in. The hand turns, not the wrist position.',
      m.count('tear') > 0 && 'Drive by rolling the needle along its curve. Do not push the holder sideways.', m.count('repunct') > 0 && 'Settle on the entry point before you stop. Every extra hole weakens the edge.', m.count('pull') > 0 && 'Watch the short tail, not the needle, while you draw the thread through.', m.count('tight') > 0 && 'Stop pulling as soon as the loop lies flat. Tight loops cut off the blood supply to the edges.', m.count('tip') > 0 && 'Take the needle behind its point. Gripping the point blunts it.'];
  }
}
export { deg, avg, f2, span, mesh, Exercise, gripZone };
export const STEPS = ['Grip the needle just behind its middle', 'Hold the point still over the entry spot', 'Push along the curve until the point is out', 'Take it on the far side and draw the thread through'];
export class Stitch extends Suturing {
  static id = 'stitch'; static title = 'Single stitch'; static mag = 25; static steps = STEPS;
  static goal = 'Place three stitches across a 2 mm vessel. Go in square to the edge, with a bite of three needle widths on each side.';
  H = 8; cfg = { H: 8, R: 1, gap: .3, nr: 1.45, nt: .1, sites: [0, rad(26), rad(-26)] };
  report() { const r = this.recs, all = r.flatMap(q => [q.in, q.out]); return { rows: [['Average bite', `${f2(avg(all))} mm (aim ${f2(this.ideal)})`], ['Average angle off square', `${avg(r.map(q => q.angle)).toFixed(0)}°`], ['Clean stitches', `${r.filter(q => q.ok).length} of ${r.length}`]], table: this.table(), tips: this.baseTips() }; }
}
export class Anastomosis extends Suturing {
  static id = 'vessel'; static title = 'Vessel anastomosis'; static mag = 40; static steps = STEPS;
  static goal = 'Join a 1 mm artery end to end with eight stitches. The clamp turns after each one. Then the clamps come off and blood runs.';
  H = 5; cfg = { H: 5, R: .5, gap: .16, nr: .9, nt: .06, turn: true, sites: [0, 180, 90, 270, 45, 225, 135, 315].map(rad) };
  finishUp() {
    this.flowing = 0; this.thread.remove(); this.needle.drop(); this.needle.obj.visible = false; const a = this.recs.map(r => ((r.theta % 6.28319) + 6.28319) % 6.28319).sort((x, y) => x - y);
    this.gaps = a.map((t, i) => ({ g: (i ? t - a[i - 1] : t + 6.28319 - a[a.length - 1]), mid: t - (i ? t - a[i - 1] : t + 6.28319 - a[a.length - 1]) / 2 })); let holes = 0;
    for (const q of this.gaps) { if (deg(q.g) > 64) { this.sim.lapse('space', 'Gap between stitches too wide'); holes++; q.leak = q.mid; } else if (deg(q.g) < 24) this.sim.lapse('space', 'Two stitches too close together'); }
    for (const r of this.recs) if (r.torn || Math.min(r.in, r.out) < this.ideal * .42) { this.gaps.push({ leak: r.theta }); holes++; } this.holes = holes; this.v.rollTo = this.v.roll;
  }
  flow(dt) {
    const t = this.flowing += dt; this.step = 9; this.hint = t < 1.4 ? 'Clamps off.' : this.holes ? `Blood is leaking from ${this.holes} ${this.holes > 1 ? 'places' : 'place'}.` : 'Blood is flowing and the join is dry.';
    this.v.flow(dt, t); this.v.rollTo = this.v.roll + (t > 1.4 ? .5 : 0); if (t > 1.6 && !this.leaked) { this.leaked = true; for (const q of this.gaps) if (q.leak !== undefined) this.v.leak(q.leak); } if (t > 9) this.done = true;
  }
  after(dt) { this.v.update(dt); }
  report() { const r = this.recs, gs = this.gaps.filter(q => q.g).map(q => deg(q.g)); return { rows: [['Flow test', this.holes ? `Leaks in ${this.holes} ${this.holes > 1 ? 'places' : 'place'}` : 'Open, no leak'], ['Clean stitches', `${r.filter(q => q.ok).length} of ${r.length}`], ['Spacing', `${span(Math.min(...gs), Math.max(...gs), 0)}° (aim 45°)`], ['Average bite', `${f2(avg(r.flatMap(q => [q.in, q.out])))} mm (aim ${f2(this.ideal)})`]], table: this.table(), tips: [this.sim.metrics.count('space') > 0 && 'Place opposite stitches first, then halve each remaining gap. It keeps the spacing even.', ...this.baseTips()] }; }
}

/* 5 ─ instrument tie: a double throw, then two single throws in alternating directions */
export class Knot extends Exercise {
  static id = 'knot'; static title = 'Instrument tie'; static mag = 25;
  static goal = 'Tie a square knot with the instruments: a double first throw, then two single throws, each wound the opposite way.';
  static steps = ['Take the long thread with the forceps', 'Wind it round the needle holder tip', 'Grip the short tail with the needle holder', 'Pull the ends apart until the knot is snug'];
  H = 8; focus = 1.6;
  build() {
    const s = this.sim, o = this.o = s.D === 'R' ? 1 : -1; this.v = new Vessel(s, { R: 1, gap: .22, tilt: 0, len: 9, clampAt: 3.1 }); s.stage.setView(8, 1.6, true);
    this.r = .034; this.c = this.v.from(0, 0); this.c.z += .05; this.flip = 1; this.throws = []; this.phase = 'take'; this.w = 0; this.need = 2; this.loops = 0; this.tight = 0;
    this.long = new Rope(s.stage.root, 44, 5.4, this.r); this.short = new Rope(s.stage.root, 18, 1.7, this.r); this.taut = new Rope(s.stage.root, 90, 1, this.r); this.taut.mesh.visible = false; this.pull = new Rope(s.stage.root, 24, 1, this.r); this.pull.mesh.visible = false;
    const black = new T.MeshStandardMaterial({ color: 0x15161c, roughness: .35 }); this.knot = mesh(s, new T.SphereGeometry(this.r * 2.3, 18, 12), black, this.c.x, this.c.y, this.c.z); this.knot.scale.setScalar(.01); this.layEnds(true);
  }
  layEnds(now) { // the long thread starts on the forceps side; each throw crosses the ends over
    const L = -this.o * this.flip; this.long.pin = [this.c, null]; this.short.pin = [this.c, null]; this.long.len = 5.4;
    this.long.lay(t => ({ x: L * Math.sin(Math.min(1, t * 1.2) * 1.5) * 2.5 + L * t * .3, y: -t * t * 1.5 + .5 * Math.sin(t * 5), z: this.v.surf(L * t * 2.8, -t * t * 1.5 + .5 * Math.sin(t * 5)) + .05 }));
    this.short.lay(t => ({ x: -L * t * 1.45, y: .35 * Math.sin(t * 2.4), z: this.c.z + .1 * t })); if (now) for (let i = 0; i < 40; i++) { this.long.step(.016, this.floor); this.short.step(.016, this.floor); }
  }
  floor = (x, y) => this.v.surf(x, y);
  surf(x, y) { return this.v.surf(x, y); }
  solid(x, y) { return this.v.clear(x, y); }
  restZ(i, p) { return Math.max(this.v.clear(p.x, p.y, .04) + .16, this.phase === 'wind' ? 2.28 : 0, this.sim.above(i, p, this.v)); }
  lure(i) { const s = this.sim; if (i.k === s.N) { if (this.phase !== 'take') return null; const q = s.closest(i, this.long); if (q.d < s.near(i) && q.t >= .22) i.sees = q; return q.p; } if (this.phase !== 'wind' || !this.loops) return null; if (s.apart(i, this.tail) < s.near(i) * 1.2) i.sees = this.tail; return this.tail; }
  want() { return this.phase === 'take' || this.phase === 'wind' && this.loops < this.need ? this.sim.N : this.phase === 'wind' ? this.sim.D : null; }
  letGo() { this.reset(); }
  get tail() { const q = this.short.p; return q[q.length - 2]; }
  onClose(i) {
    const s = this.sim;
    if (i.k === s.N && this.phase === 'take') {
      const q = s.closest(i, this.long); if (q.d > s.near(i)) return; if (q.t < .22) { this.flash('Take it further from the vessel, about halfway along.'); return; }
      this.at = Math.min(.75, q.t); i.hold = this.long; i.holdGap = .03; this.phase = 'wind'; this.w = 0; this.last = null; this.long.pin = [this.c, null];
    } else if (i.k === s.D && this.phase === 'wind') {
      if (s.apart(i, this.tail) > s.near(i) * 1.2) return; if (!this.loops) { this.flash('Wind the long thread round the needle holder first.'); return; }
      if (this.loops !== this.need) s.lapse('count', this.need === 2 ? 'First throw was not double' : 'Extra turn on a single throw');
      const dir = Math.sign(this.w), prev = this.throws.at(-1); if (prev && prev.dir === dir) s.lapse('granny', 'Wound the same way twice: a granny knot, which slips');
      this.cur = { dir, loops: this.loops, max: 0 }; this.phase = 'pull'; i.hold = this.short; i.holdGap = .03; this.d0 = dist(s.i.L, s.i.R); this.tight = 0; this.snug = 0; this.slide = 0;
    }
  }
  onOpen(i) {
    if (!i.hold) return; i.hold = null; const s = this.sim;
    if (this.phase === 'pull') { if (this.tight >= .85) return this.lock(); if (this.snug > 0) return; this.reset('Do not let go until the throw is snug.'); s.lapse('letgo', 'Let go before the throw was snug'); }
    else if (this.phase === 'wind' && i.k === s.N) this.reset('The thread slipped. Take it again.');
  }
  reset(msg) { for (const k of 'LR') this.sim.i[k].hold = null; this.phase = 'take'; this.w = 0; this.loops = 0; this.tight = 0; this.taut.mesh.visible = this.pull.mesh.visible = false; this.short.mesh.visible = true; this.layEnds(); if (msg) this.flash(msg); }
  lock() {
    const c = this.cur, s = this.sim; c.tight = c.max; if (c.max > 1.45) s.lapse('strangle', 'Throw pulled too tight: it strangles the wall'); this.throws.push(c); this.need = 1; this.flip = -this.flip; const n = this.throws.length; this.knot.scale.set(.7 + n * .22, .7 + n * .2, .5 + n * .18);
    if (n === 1) this.v.addStitch({ side: 1, in: .3, out: .3, thIn: 0, thOut: 0, theta: 0, k: 0 }); this.reset(); if (n >= 3) { this.done = true; this.long.mesh.visible = false; this.short.len = .5; this.short.lay(t => ({ x: t * .4, y: t * .1, z: this.c.z }), true); } else this.flash(`Throw ${n} is snug. Now wind the other way.`);
  }
  update(dt) {
    this.coach(dt); const s = this.sim, n = s.i[s.N], d = s.i[s.D]; this.v.update(dt); this.step = { take: 0, wind: this.loops >= this.need ? 2 : 1, pull: 3 }[this.phase];
    if (this.phase === 'take') this.hint = 'Close the forceps on the long thread, about halfway along.';
    if (this.phase === 'wind') {
      const x = n.x - d.x, y = n.y - d.y, r = Math.hypot(x, y), a = Math.atan2(y, x); if (this.last !== null && r > .12 && r < 3.4) this.w += angDiff(a, this.last); this.last = a;
      this.loops = Math.floor((Math.abs(this.w) + rad(55)) / (2 * Math.PI)); const prev = this.throws.at(-1);
      this.hint = this.loops >= this.need ? 'Keep the loop on. Take the end of the short tail with the needle holder.' : `Circle the forceps round the needle holder tip, ${prev ? prev.dir > 0 ? 'clockwise' : 'anticlockwise' : 'either way'}: ${this.need === 2 ? 'two turns' : 'one turn'}.`;
    }
    if (this.phase === 'pull') {
      const t = clamp((dist(n, d) - Math.max(.9, this.d0)) / 2, 0, 2); this.slide = damp(this.slide, clamp(t * 1.6, 0, 1), 9, dt); this.tight = t; this.cur.max = Math.max(this.cur.max, t); this.snug = t >= .85 ? this.snug + dt : 0;
      this.hint = t < .85 ? 'Pull your hands apart, level with the vessel.' : 'Snug. Stop pulling and let go.'; if (t > 1.45) this.hint = 'Too tight. Ease off.'; if (this.snug > 1.4) this.lock();
    }
    if (this.note) this.hint = this.note.text;
  }
  sync(dt) {
    const s = this.sim, n = s.i[s.N], d = s.i[s.D]; this.long.glow(this.phase === 'take' && n.sees && !n.closed ? .5 : 0, dt); this.short.glow(this.phase === 'wind' && d.sees && !d.closed ? .5 : 0, dt); if (this.done) { this.short.step(dt, this.floor); return; }
    if (this.phase === 'take') { this.long.pin = [this.c, null]; this.long.step(dt, this.floor); this.short.step(dt, this.floor); return; }
    // Thread under the operator's control: from the knot, round the needle holder, to the forceps
    const P = [], N = { x: n.x, y: n.y, z: n.z }, k = this.phase === 'pull' ? this.slide : 0, turns = Math.abs(this.phase === 'pull' ? this.cur.loops : this.w / 6.28318), dir = Math.sign(this.phase === 'pull' ? this.cur.dir : this.w) || 1;
    const C = { x: lerp(d.x, this.c.x, k), y: lerp(d.y, this.c.y, k), z: lerp(d.z + .05, this.c.z + .04, k) }, R = lerp(.2, .06, k), M = 90, aEnd = Math.atan2(n.y - C.y, n.x - C.x) - dir * 1.2, a0 = aEnd - dir * turns * 6.28318;
    const body = Math.cos(d.yaw), by = Math.sin(d.yaw), q = turns > .15 ? .3 : .5;
    for (let i = 0; i < M; i++) {
      const t = i / (M - 1); let p; const coil = u => { const a = a0 + dir * u * turns * 6.28318, up = (u - .5) * turns * .13 * (1 - k); return { x: C.x + Math.cos(a) * R + body * (up + .12 * (1 - k)), y: C.y + Math.sin(a) * R + by * (up + .12 * (1 - k)), z: C.z + .1 * (1 - k) + up * .6 }; };
      if (turns < .15) p = { x: lerp(this.c.x, N.x, t), y: lerp(this.c.y, N.y, t), z: lerp(this.c.z, N.z, t) + Math.sin(t * Math.PI) * .12 };
      else if (t < q) { const e = coil(0), u = t / q; p = { x: lerp(this.c.x, e.x, u), y: lerp(this.c.y, e.y, u), z: lerp(this.c.z, e.z, u) + Math.sin(u * Math.PI) * .1 }; }
      else if (t < .75) p = coil((t - q) / (.75 - q)); else { const e = coil(1), u = (t - .75) / .25; p = { x: lerp(e.x, N.x, u), y: lerp(e.y, N.y, u), z: lerp(e.z, N.z, u) }; }
      p.z = Math.max(p.z, this.v.surf(p.x, p.y) + this.r); const g = this.taut.p[i]; g.x = p.x; g.y = p.y; g.z = p.z;
    }
    this.taut.mesh.visible = true; this.taut.draw(); this.long.pin = [N, null]; this.long.len = 5.4 * (1 - (this.at || .5)); this.long.step(dt, this.floor);
    if (this.phase === 'pull') { this.pull.mesh.visible = true; this.short.mesh.visible = false; this.pull.p.forEach((g, i) => { const t = i / 23; g.x = lerp(this.c.x, d.x, t); g.y = lerp(this.c.y, d.y, t); g.z = Math.max(lerp(this.c.z, d.z, t), this.v.surf(g.x, g.y) + this.r); }); this.pull.draw(); } else this.short.step(dt, this.floor);
  }
  progress() { return Math.min(1, (this.throws.length + ({ take: 0, wind: .3, pull: .7 }[this.phase])) / 3); }
  draw() {
    const g = this.st, s = this.sim, d = s.i[s.D], n = s.i[s.N]; if (!s.guides) return;
    if (this.phase === 'take') g.ring(this.long.p[Math.round(43 * .5)], .24, INK, { w: 3 });
    if (this.phase === 'wind') {
      if (this.loops < this.need) { const f = clamp(Math.abs(this.w) / (this.need * 6.28318 - rad(55)), 0, 1); g.ring(d, .85, LOOK.faint, { w: 2, dash: [5, 6] }); g.ring(d, .85, GO, { w: 5, frac: f }); }
      else g.ring(this.tail, .28, GO, { w: 3 });
    }
    if (this.phase === 'pull') { const L = { x: -1.3, y: -2.15, z: 0 }, R = { x: 1.3, y: -2.15, z: 0 }, at = t => ({ x: lerp(-1.3, 1.3, t / 2), y: -2.15, z: 0 }); g.line([L, R], LOOK.band, 12); g.line([at(.85), at(1.45)], GO, 12); g.dot(at(this.tight), 8, this.tight > 1.45 ? BAD : INK, '#fff'); g.label({ x: 0, y: -2.15 }, 'Tension', INK, 22); }
  }
  report() { const t = this.throws, alt = t.every((q, i) => !i || q.dir !== t[i - 1].dir); return { rows: [['Knot', alt ? 'Square, lies flat' : 'Granny, can slip'], ['Turns in each throw', t.map(q => q.loops).join(', ') + ' (aim 2, 1, 1)'], ['Peak tension', t.map(q => q.max > 1.45 ? 'high' : 'good').join(', ')]], tips: [!alt && 'Wind the thread the opposite way on every throw.', t.some(q => q.max > 1.45) && 'Stop as soon as the edges meet. A tight knot cuts off blood supply to the wall.', this.sim.metrics.count('letgo') > 0 && 'Keep both ends in the jaws until the throw sits down.'] }; }
}

