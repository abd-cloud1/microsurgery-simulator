// Microsurgery beyond the stitch: preparing the vessel ends, testing the flow, and joining a nerve.
import { LOOK } from './theme.js';
import { T, rad, clamp, lerp, damp, angDiff } from './scene.js';
import { INK, GO, BAD, dist } from './sim.js';
import { Exercise, Suturing, Anastomosis, STEPS, deg, avg, f2, span } from './exercises.js';
import { Vessel } from './vessel.js';
import { Branch } from './branch.js';
import { Rope } from './rope.js';

/* Clean the two ends of a divided vessel, then widen them */
export class Prepare extends Exercise {
  static id = 'prep'; static title = 'Vessel preparation'; static mag = 25; static tools = { D: 'scissors', N: 'forceps' };
  static goal = 'Trim the loose outer layer level with each cut end, then widen both ends. The forceps never touch the wall.';
  static steps = ['Take a loose strand with the forceps', 'Draw it out straight, past the cut end', 'Cut it level with the end', 'Slide closed tips into the opening, in line with the vessel', 'Open the tips and hold for a second'];
  H = 8;
  build() {
    const s = this.sim, o = this.o = s.D === 'R' ? 1 : -1, R = this.R = .85, g = this.g = 2.1; this.v = new Vessel(s, { R, gap: g, tilt: 0, len: 8, clampAt: 3.3 }); this.focus = R * 1.6; s.stage.setView(8, this.focus, true);
    this.bed = this.v.zc + R * .35; this.strands = []; this.scraps = []; this.cuts = []; this.wide = [0, 0]; this.got = [false, false]; this.phase = 'trim';
    for (const side of [-o, o]) for (const y of [.46, -.02, -.5]) {
      const q = { side, y: y * R, len: 1.12 + Math.random() * .14, held: null, moving: 0 }, a = (Math.random() - .5) * .5; q.root = this.v.from(side * (g / 2 + .3), q.y); q.root.z += .01;
      q.ropes = [-.13, -.05, .02, .1].map((w, j) => { const c = Math.random() * 6, l = q.len * [.86, 1, .95, .78][j], r = new Rope(s.stage.root, 16, l, [.018, .032, .026, .016][j], [0xf6e8da, 0xf3dfce, 0xfaf0e4, 0xefd2c2][j]); r.mesh.material.roughness = .5; r.w = w; r.full = l; // a wisp of loose tissue, made of four fibres
        r.pin = [{ x: q.root.x + side * Math.random() * .16, y: q.y + w, z: this.v.top(q.root.x, q.y + w) + .012 }, null]; r.lay(t => { const x = q.root.x - side * t * l, y = q.y + w * (1 - t * .9) + a * t * t + .055 * Math.sin(t * 7 + c) * t, over = this.g / 2 - side * x; return { x, y, z: over < 0 ? this.v.top(x, y) + .02 : lerp(this.v.top(q.root.x, y) + .02, this.bed + .02, clamp(over * 2.2, 0, 1)) }; }, true); return r; }); this.strands.push(q);
    }
  }
  floor = (x, y) => { const p = this.v.to({ x, y }); return Math.abs(p.s) < this.g / 2 ? this.bed : this.v.top(p.s, p.y); };
  inGap(i) { return Math.abs(i.x) < this.g / 2 && Math.abs(i.y) < this.R * .8; }
  restZ(i) { return i.in ? this.v.zc + .02 : i.hold ? this.bed + .35 : this.inGap(i) ? this.phase === 'widen' ? this.v.zc + .02 : this.bed + .06 : this.v.surf(i.x, i.y) + .06; }
  want() { const s = this.sim; if (this.phase === 'trim') { const h = this.held; return h && h.taut > .9 ? s.D : s.N; } const n = this.next(); return n < 0 ? null : n ? 'L' : 'R'; } // the right end is reached from the left, and the other way round
  next() { const a = this.o > 0 ? [0, 1] : [1, 0]; return a.find(i => !this.got[i]) ?? -1; }
  get held() { return this.strands.find(q => q.held); }
  letGo(i) { const q = this.held; if (q && q.held === i) this.drop(q); super.letGo(i); i.in = false; }
  drop(q) { q.held = null; q.moving = 1.5; for (const r of q.ropes) { r.pin[1] = null; r.len = r.full; } }
  onClose(i) {
    const s = this.sim, v = this.v, over = Math.abs(i.y) < this.R * .95 && Math.abs(i.x) > this.g / 2 + .12 && Math.abs(i.x) < 3; if (this.phase === 'widen') return;
    if (i.k === s.N) {
      let b = null; for (const q of this.strands) if (!q.cut) for (const r of q.ropes) { const n = r.nearest(i.x, i.y); if (n.d < .24 && n.t > .3 && (!b || n.d < b.d)) b = { q, d: n.d }; }
      if (b) { const q = b.q; q.held = i; i.hold = q; i.holdGap = .03; for (const r of q.ropes) r.pin[1] = null; } else if (over) s.lapse('wall', 'Forceps closed on the vessel wall'); return;
    }
    const q = this.held; if (!q) { if (over) s.lapse('nick', 'Scissors closed on the vessel wall'); else if (this.strands.some(z => !z.cut && z.ropes[1].nearest(i.x, i.y).d < .2)) this.flash('Hold the strand with the forceps first.'); return; }
    const a = q.root, b = q.held, L = dist(a, b) || 1, t = clamp(((i.x - a.x) * (b.x - a.x) + (i.y - a.y) * (b.y - a.y)) / L / L, 0, 1), p = { x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t) };
    if (dist(p, i) > .22 || t > .97) { if (over) s.lapse('nick', 'Scissors closed on the vessel wall'); return; } if (q.taut < .9) { this.flash('Draw the strand out until it is straight, then cut.'); return; }
    const e = this.g / 2 - q.side * p.x; let ok = true; if (e < -.13) { s.lapse('nick', 'Scissors closed on the vessel wall'); ok = false; } else if (e > .34) { s.lapse('stub', 'Strand cut too long: it can fall into the join'); ok = false; }
    this.cuts.push({ side: q.side, left: Math.max(0, e), ok }); q.cut = p; q.held = null; b.hold = null; const z = this.bed + .3;
    q.ropes.forEach((r, j) => { r.pin = [{ x: p.x, y: p.y + r.w * .4, z }, null]; r.len = Math.max(.1, L * (1 - t)); r.lay(f => ({ x: lerp(p.x, b.x, f), y: lerp(p.y, b.y, f), z }), true); r.pin = [null, { x: b.x, y: b.y, z }]; });
    this.scraps.push({ ropes: q.ropes, by: b, t: 0 }); if (e > .05) this.stub(q, e); this.flash(ok ? 'Clean cut.' : e > 0 ? 'Cut it shorter next time.' : 'Stay off the wall. Cut level with the end.');
    if (this.strands.every(z => z.cut)) { this.phase = 'widen'; this.swapAt = .9; }
  }
  stub(q, e) { const r = new Rope(this.sim.stage.root, 8, .3 + e, .03, 0xf4e4d6), z = q.root.z; r.pin = [q.root, null]; r.lay(t => ({ x: q.root.x - q.side * t * (.3 + e), y: q.y, z })); q.stub = r; }
  onOpen(i) { i.hold = null; const q = this.held; if (q && q.held === i) this.drop(q); }
  update(dt) {
    this.coach(dt); const s = this.sim, v = this.v; v.update(dt); if (this.phase === 'widen') return this.widen(dt); const h = this.held;
    if (h) {
      const d = dist(h.root, h.held), out = h.held.x * h.side < this.g / 2 - .1; h.taut = out ? d / h.len : 0; this.step = h.taut > .9 ? 2 : 1;
      if (h.taut > 1.45) { s.lapse('yank', 'Pulled too hard on the wall'); this.drop(h); h.held = null; s.i[s.N].hold = null; this.flash('It slipped. Pull only until the strand is straight.'); return; }
      this.hint = this.note?.text || (h.taut > .9 ? h.taut > 1.22 ? 'That is enough pull. Cut it level with the end.' : 'Straight. Now cut it level with the end of the vessel.' : out ? 'Draw it out until it is straight.' : 'Draw it past the cut end, along the vessel.');
    } else { this.step = 0; this.hint = this.note?.text || 'Close the forceps on the free end of a strand, clear of the wall.'; }
  }
  widen(dt) {
    const s = this.sim, v = this.v, n = this.next(); if (this.swapAt > 0) { this.swapAt -= dt; this.hint = 'All strands trimmed. Your assistant hands you a second pair of forceps.'; if (this.swapAt <= 0) for (const k of 'LR') s.tool(k, 'forceps'); return; }
    if (n < 0) { this.done = true; return; } const side = n ? 1 : -1; this.step = 3; let best = null;
    for (const k of 'LR') {
      const i = s.i[k], e = i.x > 0 ? 1 : -1, m = i.x > 0 ? 1 : 0, deep = e * i.x - this.g / 2, off = Math.abs(angDiff(i.yaw + Math.PI, e > 0 ? 0 : Math.PI)), y = Math.abs(i.y); i.off = off;
      if (!i.in) { if (this.inGap(i)) { i.ready = i.closed && off < rad(50); i.was = true; } else { if (i.was && i.ready && deep > 0 && deep < .7 && y < this.R * .7) { i.in = e; i.shut = true; } i.was = false; } if (i.in || !this.inGap(i)) i.why = ''; else i.why = !i.closed ? 'Close the tips before they go in.' : off >= rad(50) ? 'Turn the tips in line with the vessel.' : 'Now slide the closed tips into the opening.'; }
      else {
        if (deep < -.03) { i.in = 0; i.was = true; if (!this.got[m]) this.wide[m] = 0; continue; } if (y > this.R * .78 && !i.scraped) { i.scraped = true; s.lapse('lining', 'Tips scraped the inner lining'); } if (y < this.R * .6) i.scraped = false;
        if (!i.closed && deep > .12 && !this.got[m]) { this.wide[m] = Math.min(1, this.wide[m] + dt / 1.1); if (this.wide[m] >= 1) { this.got[m] = true; this.flash('That end is wider now. Close the tips and draw them out.'); } }
      }
      if (i.in || i.was) best = i;
    }
    for (const m of [0, 1]) { const w = damp(v.neck[m], this.got[m] ? .8 : this.wide[m], 9, dt); if (Math.abs(w - v.neck[m]) > .001) { v.neck[m] = w; v.dirty = true; } }
    const i = best; if (i?.in && !this.got[i.in > 0 ? 1 : 0]) { this.step = i.closed ? 3 : 4; const deep = i.in * i.x - this.g / 2; this.hint = this.note?.text || (deep < .15 ? 'A little deeper.' : i.closed ? 'Open the tips gently to stretch the ring.' : 'Hold them open.'); }
    else this.hint = this.note?.text || i?.why || `Bring closed tips to the ${n ? 'right' : 'left'} end from inside the gap.`;
  }
  sync(dt) {
    for (const q of this.strands) { q.stub?.step(dt, this.floor); const h = q.held; if (q.cut || !h && !(q.moving > 0)) continue; if (!h) q.moving -= dt; /* strands nobody has touched stay as they lie */ q.ropes.forEach((r, j) => { if (h) { r.pin[1] = { x: h.x, y: h.y + r.w * .25, z: h.z }; const d = Math.hypot(r.pin[0].x - h.x, r.pin[0].y - h.y, r.pin[0].z - h.z); r.len = Math.max(r.full, d * 1.004); } r.step(dt, this.floor); }); }
    this.scraps = this.scraps.filter(c => { const i = c.by, on = i.closed && !i.hold && c.t === 0; if (on) for (const r of c.ropes) r.pin = [null, { x: i.x, y: i.y, z: i.z }]; else { if (!c.t) for (const r of c.ropes) r.pin = [null, null]; c.t += dt; } for (const r of c.ropes) { r.step(dt, this.floor); r.mesh.material.transparent = true; r.mesh.material.opacity = clamp(1 - c.t / .7, 0, 1); } if (c.t < .7) return true; for (const r of c.ropes) r.remove(); return false; });
  }
  progress() { return Math.min(1, (this.cuts.length + (this.held ? .4 : 0) + this.wide[0] + this.wide[1]) / 8); }
  draw() {
    if (!this.sim.guides) return; const g = this.st, s = this.sim, h = this.held, z = this.v.zc + this.R;
    if (this.phase === 'trim') {
      if (!h) { const n = s.i[s.N], q = this.strands.filter(q => !q.cut).sort((a, b) => dist(a.ropes[1].p[13], n) - dist(b.ropes[1].p[13], n))[0]; if (q) g.ring(q.ropes[1].p[13], .17, INK, { w: 2.5 }); return; }
      const x = h.side * (this.g / 2 - .08), t = clamp(h.taut, 0, 1), y = lerp(h.root.y, h.held.y, clamp(.38 / Math.max(.4, Math.abs(h.held.x - h.root.x)), 0, 1)); g.ring(h.held, .3, t > .9 ? GO : INK, { w: 5, frac: t }); if (t > .9) { g.line([{ x, y: y - .32, z }, { x, y: y + .32, z }], '#fff', 5); g.line([{ x, y: y - .32, z }, { x, y: y + .32, z }], INK, 2.5); }
    } else if (!(this.swapAt > 0)) { const n = this.next(); if (n < 0) return; const e = n ? 1 : -1; if (this.wide[n] > 0) { const i = 'LR'.split('').map(k => s.i[k]).find(i => i.in === e); if (i) g.ring(i, .3, GO, { w: 6, frac: this.wide[n] }); } else { const z = this.v.zc; g.arrow({ x: -e * .35, y: 0, z }, { x: e * (this.g / 2 - .08), y: 0, z }, INK, 3); } }
  }
  after(dt) { this.v.update(dt); }
  report() {
    const c = this.cuts, m = this.sim.metrics; return { rows: [['Strands cut level', `${c.filter(q => q.ok).length} of ${c.length}`], ['Average length left', `${f2(avg(c.map(q => q.left)))} mm`], ['Touches on the wall', String(m.count('wall') + m.count('nick'))]],
      table: { head: ['Strand', 'End', 'Length left'], rows: c.map((q, i) => [String(i + 1), q.side < 0 ? 'Left' : 'Right', `${f2(q.left)} mm`, q.ok]) },
      tips: [m.count('wall') > 0 && 'Hold only the loose outer layer, or the vessel through its opening. Forceps marks on the wall start clots.', m.count('nick') > 0 && 'Bring the scissors to the end of the vessel, not over it, and close only on the strand.', m.count('stub') > 0 && 'Draw the strand straight along the vessel first. Then the cut end shows you where to cut.', m.count('yank') > 0 && 'Pull only until the strand is straight. More than that strains the wall.', m.count('lining') > 0 && 'Keep the tips in the middle of the opening and in line with the vessel.'] };
  }
}

/* Is the join open? Empty a short segment beyond it and watch it fill */
export class Patency extends Exercise {
  static id = 'flow'; static title = 'Patency test'; static mag = 25; static tools = { D: 'forceps', N: 'forceps' };
  static goal = 'Find out whether a finished join is open. Empty a short segment beyond it, let go on the side of the join, and watch it fill.';
  static steps = ['Close one forceps just past the join', 'Close the other right beside it', 'Stroke the blood away along the vessel', 'Open the first forceps and watch', 'Close on the ring with your answer'];
  H = 8;
  build() {
    const s = this.sim; this.o = s.D === 'R' ? 1 : -1; this.R = .62; this.focus = this.R * 1.6; s.stage.setView(8, this.focus, true); this.round = 0; this.log = [];
    const n = Math.random() < .5 ? 2 : 1; this.truth = [0, 1, 2].map(i => i < n); for (let i = 2; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [this.truth[i], this.truth[j]] = [this.truth[j], this.truth[i]]; } this.setUp(); // at least one open and one blocked
  }
  setUp() {
    this.v?.obj.removeFromParent(); const s = this.sim, R = this.R, v = this.v = new Vessel(s, { R, gap: .16, tilt: 0, len: 8, clampAt: 9, clamps: false, rows: 72, pow: 1.2 });
    for (let i = 0; i < 8; i++) { const th = i * rad(45) + rad(8 + Math.random() * 6); v.addStitch({ side: 1, in: .17, out: .17, thIn: th, thOut: th + (Math.random() - .5) * .12, theta: th }); } for (const q of v.stitches) q.k = 1;
    v.roll = v.rollTo = Math.random(); v.state = x => this.wall(x); this.pins = []; this.level = 1; this.phase = 'empty'; this.wait = 0; this.answered = 0; this.dirtyA = true; v.shape(); v.only = this.o; /* only the wall beyond the join ever changes */
  }
  // Positions along the blood stream: 0 is the join, positive is beyond it.
  u(i) { return this.o * i.x; }
  wall(x) {
    const u = this.o * x; let pinch = 0, empty = 0; for (const p of this.pins) pinch = Math.max(pinch, p.k * Math.exp(-(((u - p.u) / (this.R * .3)) ** 2)));
    if (this.span) { const [a, b] = this.span, w = .1; empty = (1 - this.level) * clamp((u - a) / w + .5, 0, 1) * clamp((b - u) / w + .5, 0, 1); } return { pinch, empty };
  }
  surf(x, y) { return this.v.surf(x, y); }
  restZ(i) { return Math.abs(i.y) < this.R * 1.5 ? this.v.zc : .1; }
  spin(i) { return Math.abs(i.y) < this.R * 1.7 && !(this.phase === 'answer' && !i.hold) ? Math.PI / 2 : 0; } // one tip under the vessel, one over it
  want() { const s = this.sim, p = this.pins.filter(p => p.by); if (this.phase === 'answer') return null; if (this.phase === 'watch') return null; if (!p.length) return s.N; if (p.length === 1) return p[0].by.k === s.N ? s.D : s.N; return this.enough() ? this.first().by.k : this.last().by.k; }
  first() { return this.pins.filter(p => p.by).sort((a, b) => a.u - b.u)[0]; }
  last() { return this.pins.filter(p => p.by).sort((a, b) => b.u - a.u)[0]; }
  enough() { const [a, b] = this.span || [0, 0]; return b - a > 1.5 && this.level < .42; }
  letGo(i) { const p = this.pins.find(p => p.by === i); if (p) p.by = null; i.hold = null; i.zt = null; i.lock = false; if (this.phase === 'empty') { this.span = null; this.level = 1; } }
  onClose(i) {
    const s = this.sim, R = this.R, u = this.u(i); if (this.wait > 0) return;
    if (this.phase === 'answer') { for (const r of this.rings()) if (dist(i, r) < .62) return this.answer(r.open); }
    if (Math.abs(i.y) > R * 1.25 || Math.abs(i.x) > 3.7 || this.phase !== 'empty') return;
    if (Math.abs(u) < R * .42) { s.lapse('join', 'Forceps closed on the join itself'); return; } if (u < 0) { this.flash('Close beyond the join, on the side the blood runs to.'); return; }
    const mate = this.pins.find(p => p.by); if (mate && Math.abs(mate.u - u) < .12) return; if (!mate && u > 1.5) this.flash('Closer to the join leaves you more room to stroke.');
    const p = { by: i, u, k: 0, y0: i.hy }; i.hold = p; i.holdGap = .1; i.lock = true; this.pins.push(p); if (mate) { this.trapped = Math.abs(mate.u - u); this.span = [Math.min(mate.u, u), Math.max(mate.u, u)]; this.level = 1; this.d0 = this.trapped; }
  }
  onOpen(i) {
    const p = i.hold; if (!p || !p.by) return; const s = this.sim, both = this.pins.filter(q => q.by).length === 2, first = both && this.first() === p, was = this.enough(); p.by = null; i.hold = null; i.zt = null; i.lock = false; i.ox = i.x - i.hx; i.oy = i.y - i.hy;
    if (this.phase !== 'empty' || !both) { if (this.phase === 'empty') this.span = null; return; }
    if (first && was) { this.phase = 'watch'; this.seen = 0; this.stroke = this.span[1] - this.span[0]; this.left = this.level; return; }
    if (!first && this.span[1] - this.span[0] > .9) { s.lapse('order', 'Opened the far forceps first: blood ran back and proved nothing'); this.flash('Let go on the side of the join first.'); } else this.flash('Stroke the blood further along before you open the first forceps.'); this.back = true;
  }
  update(dt) {
    this.coach(dt); const s = this.sim, v = this.v, R = this.R; v.update(dt);
    for (const p of this.pins) { p.k = damp(p.k, p.by ? 1 : 0, 16, dt); const i = p.by; if (!i || !i.live) continue;
      const o = this.pins.find(q => q !== p && q.by); let u = clamp(this.u({ x: i.hx }), R * .45, 3.45); if (o) u = p.u > o.u ? Math.max(u, o.u + .14) : Math.min(p.u0 ?? p.u, u, o.u - .14); if (!o || p === this.last()) p.u = damp(p.u, u, 20, dt);
      const y = i.hy - p.y0; if (Math.abs(y) > R * 1.7 && !p.pulled) { p.pulled = true; s.lapse('drag', 'Vessel pulled sideways'); } if (Math.abs(y) < R) p.pulled = false; i.x = this.o * p.u; i.y = damp(i.y, clamp(y, -R * .3, R * .3), 14, dt); i.zt = v.zc; }
    this.pins = this.pins.filter(p => p.by || p.k > .02); const held = this.pins.filter(p => p.by);
    if (this.phase === 'empty') {
      if (held.length === 2) { this.span = [this.first().u, this.last().u]; this.level = clamp(this.d0 / Math.max(.1, this.span[1] - this.span[0]), .06, 1); }
      else if (this.back) { this.level = damp(this.level, 1, 12, dt); if (this.level > .96) { this.back = false; this.span = null; this.level = 1; } } else if (!held.length) this.span = null;
      const n = held.length, len = this.span ? this.span[1] - this.span[0] : 0; this.step = n < 2 ? n : this.enough() ? 3 : 2;
      this.hint = this.note?.text || (n === 0 ? 'Close one forceps on the vessel, just past the join.' : n === 1 ? 'Keep it closed. Close the other forceps right beside it, further along.' : this.enough() ? 'The segment is empty. Open the forceps nearest the join.' : this.d0 > .75 && len > 1.5 ? 'Blood stayed in between. Let go and start with the two forceps side by side.' : 'Keep both closed and stroke the second one along, away from the join.');
    } else if (this.phase === 'watch') {
      this.step = 3; const open = this.truth[this.round]; this.seen += dt; this.level = open ? damp(this.level, 1, 9, dt) : Math.min(this.left + .16, this.level + dt * .035); this.hint = 'Watch the empty segment.'; if (this.seen > 1.6) this.phase = 'answer';
    } else if (this.phase === 'answer') {
      this.step = 4; if (!held.length && !this.wait) this.level = damp(this.level, this.truth[this.round] ? 1 : Math.max(this.level, .4), 2, dt); this.hint = this.note?.text || (this.wait > 0 ? this.said : 'Is the join open or blocked? Close on your answer.');
      if (this.wait > 0 && (this.wait -= dt) <= 0) { for (const k of 'LR') if (s.i[k].hold) this.letGo(s.i[k]); this.round++; if (this.round >= 3) this.done = true; else { this.span = null; this.setUp(); this.flash('Next vessel.'); } return; }
    }
    if (this.pins.length || this.span || this.dirtyA) { v.dirty = true; this.dirtyA = !!(this.pins.length || this.span); }
  }
  rings() { return [{ x: -1.35, y: 2.35, z: .02, open: true, text: 'Open' }, { x: 1.35, y: 2.35, z: .02, open: false, text: 'Blocked' }]; }
  answer(open) {
    const t = this.truth[this.round], ok = open === t; if (!ok) this.sim.lapse('answer', t ? 'Called an open join blocked' : 'Called a blocked join open'); this.log.push({ t, open, ok, stroke: this.stroke, left: this.left });
    this.said = `${ok ? 'Right' : 'No'}. ${t ? 'It filled at once, so the join is open.' : 'It stayed empty, so the join is blocked. Take it apart, clear the clot and join it again.'}`; this.wait = 2.8; this.pick = open;
  }
  progress() { return Math.min(1, (this.round + (this.wait > 0 ? 1 : (this.step || 0) / 5)) / 3); }
  draw() {
    const g = this.st, o = this.o, z = this.v.zc; g.arrow({ x: -o * 3, y: 1.15, z }, { x: -o * 1.5, y: 1.15, z }, INK, 3); g.label({ x: -o * 2.25, y: 1.4, z }, 'Blood flow');
    if (this.phase === 'answer') { for (const r of this.rings()) { const on = this.wait > 0 && this.pick === r.open; g.ring(r, .62, on ? r.open === this.truth[this.round] ? GO : BAD : INK, { w: on ? 6 : 2.5, fill: 'rgba(255,255,255,.88)' }); g.label(r, r.text, INK, 0, 17); } return; }
    if (!this.sim.guides || this.phase !== 'empty') return; const p = this.pins.filter(p => p.by), top = z + this.R; if (!p.length) g.ring({ x: o * .72, y: 0, z: top }, .3, '#fff', { w: 3 }); else if (p.length === 1) g.ring({ x: o * (p[0].u + .34), y: 0, z: top }, .26, '#fff', { w: 3 });
    else if (!this.enough()) { const b = this.span[1]; g.arrow({ x: o * (b + .25), y: this.R * 1.5, z }, { x: o * Math.min(3.6, b + 1.3), y: this.R * 1.5, z }, INK, 3); } else g.ring({ x: o * this.span[0], y: 0, z: top }, .34, GO, { w: 4 });
  }
  after(dt) { this.v.update(dt); }
  report() {
    const l = this.log, m = this.sim.metrics; return { rows: [['Right answers', `${l.filter(q => q.ok).length} of 3`], ['Average length emptied', `${avg(l.map(q => q.stroke)).toFixed(1)} mm`], ['Blood left behind', `${(avg(l.map(q => q.left)) * 100).toFixed(0)}%`]],
      table: { head: ['Vessel', 'The join was', 'You said'], rows: l.map((q, i) => [String(i + 1), q.t ? 'Open' : 'Blocked', q.open ? 'Open' : 'Blocked', q.ok]) },
      tips: [m.count('answer') > 0 && 'An open join fills the empty segment at once. A slow trickle, or nothing, means it is blocked.', m.count('order') > 0 && 'Open the forceps nearest the join first. If the far one opens first, the segment fills from the wrong end.', m.count('join') > 0 && 'Keep the forceps off the stitches. Squeezing the join can start a clot.', m.count('drag') > 0 && 'Stroke along the vessel. Pulling it sideways strains the stitches.', 'Do not repeat this test more often than you need. Each squeeze harms the lining a little.'] };
  }
}

/* Turn the ends of a nerve until they match, then stitch only the outer layer */
export class Nerve extends Suturing {
  static id = 'nerve'; static title = 'Nerve repair'; static mag = 25;
  static goal = 'Roll the loose end until the surface vessels line up, then join the outer layer with four stitches. Small bites spare the fibres.';
  static steps = ['Roll the loose end until the surface vessels line up', 'Grip the needle just behind its middle', 'Hold the point still over the entry spot', 'Push along the curve until the point is out', 'Take it on the far side and draw the thread through'];
  H = 8; cfg = { H: 8, R: 1, gap: .28, nr: 1.45, nt: .1, aim: .24, turn: true, sites: [0, 180, 90, 270].map(rad) };
  where = 'Bring the point over the outer layer, just beside the cut edge.'; lost = 'Take the needle again behind the edge.'; tearText = 'Needle dragged sideways and tore the outer layer'; words = { wide: 'Bite too deep: it can catch the fibres', shallow: 'Bite too close to the edge' };
  tissue() { const c = this.cfg, v = new Vessel(this.sim, { R: c.R, gap: c.gap, tilt: this.o * rad(28), len: 8.8, clampAt: 2.9, nerve: true }); this.end = -this.o; this.ix = this.end > 0 ? 1 : 0; this.off = (Math.random() < .5 ? 1 : -1) * rad(44 + Math.random() * 22); v.roll1(1 - this.ix, 0); v.roll1(this.ix, this.off); this.good = 0; return v; }
  get shown() { return this.lined ? this.step + 1 : 0; }
  want() { return this.lined ? super.want() : this.sim.N; }
  onClose(i) {
    if (this.lined || i.k === this.sim.D) return super.onClose(i); const t = this.v.to(i), d = this.end * t.s, R = this.cfg.R; if (Math.abs(t.y) > R * .97 || Math.abs(t.s) > 2.2) return;
    if (d < this.cfg.gap / 2 + .05) { this.flash('Take the loose end just behind its cut edge.'); return; } i.hold = this.v; i.holdGap = .04; i.lock = true; this.grip = { by: i, s: t.s, y: t.y, h: this.v.to({ x: i.hx, y: i.hy }).y, a: this.off };
  }
  onOpen(i) { if (this.grip?.by === i) this.unhand(i); else super.onOpen(i); }
  letGo(i) { if (this.grip?.by === i) this.unhand(i); else super.letGo(i); }
  unhand(i) { this.grip = null; i.hold = null; i.lock = false; i.zt = null; i.ox = i.x - i.hx; i.oy = i.y - i.hy; }
  prelude(dt) {
    if (this.lined) return false; const g = this.grip, v = this.v, R = this.cfg.R; this.step = 0;
    if (g && g.by.live) { const y = clamp(g.y + v.to({ x: g.by.hx, y: g.by.hy }).y - g.h, -R * .9, R * .9), was = this.off; this.off = g.a + Math.asin(clamp(y / R, -1, 1)) - Math.asin(clamp(g.y / R, -1, 1)); if (was !== this.off) v.roll1(this.ix, this.off); const p = v.from(g.s, y); g.by.x = p.x; g.by.y = p.y; g.by.zt = p.z + .01; }
    const e = Math.abs(angDiff(this.off, 0)); this.good = e < rad(9) ? this.good + dt : 0; if (e < rad(9) && !g) this.good += dt * .5;
    if (this.good > .9) { this.lined = true; this.rest = e; if (g) this.unhand(g.by); this.flash('The surface vessels line up. Now stitch the outer layer.'); return false; }
    this.hint = this.note?.text || (e < rad(9) ? 'That matches. Hold it there.' : g ? 'Roll it across the nerve until the red surface vessels meet.' : `Take the outer layer of the ${this.end < 0 ? 'left' : 'right'} end with the forceps and roll it.`); return true;
  }
  draw() {
    if (this.lined) return super.draw(); if (!this.sim.guides) return; const g = this.st, v = this.v, R = this.cfg.R, y = a => v.from(this.end * (this.cfg.gap / 2 + .75), Math.sin(a) * R); // where to hold it, and which way to roll
    if (!this.grip) g.ring(v.from(this.end * (this.cfg.gap / 2 + .75), clamp(Math.sin(this.off) * .5, -.5, .5) * R), .24, INK, { w: 2.5 }); const s = Math.sign(this.off), e = Math.abs(this.off); if (e > rad(9)) { const x = this.end * (this.cfg.gap / 2 + 1.35), P = Array.from({ length: 9 }, (_, i) => v.from(x, Math.sin(lerp(.75, -.75, i / 8) * s) * R)); g.line(P.slice(0, 8), INK, 3); g.arrow(P[7], P[8], INK, 3); }
  }
  progress() { return this.lined ? .15 + .85 * super.progress() : .15 * (1 - Math.min(1, Math.abs(this.off) / 1.4)); }
  finishUp() { const a = this.recs.map(r => ((r.theta % 6.28319) + 6.28319) % 6.28319).sort((x, y) => x - y); this.gaps = a.map((t, i) => deg(i ? t - a[i - 1] : t + 6.28319 - a.at(-1))); for (const q of this.gaps) if (q > 125) this.sim.lapse('space', 'Gap between stitches too wide'); this.thread.remove(); this.needle.drop(); this.needle.obj.visible = false; this.done = true; }
  report() { const r = this.recs, m = this.sim.metrics; return { rows: [['Rotation left over', `${deg(this.rest).toFixed(0)}°`], ['Clean stitches', `${r.filter(q => q.ok).length} of ${r.length}`], ['Average bite', `${f2(avg(r.flatMap(q => [q.in, q.out])))} mm (aim ${f2(this.ideal)})`]], table: this.table(), tips: [m.count('wide') > 0 && 'Stay in the outer layer. A deep bite can catch the fibres inside.', m.count('space') > 0 && 'Place the first two stitches opposite each other, then one halfway on each side.', ...this.baseTips().slice(1)] }; }
}

/* Join the end of one vessel to an opening in the side of another */
export class EndToSide extends Anastomosis {
  static id = 'side'; static title = 'End-to-side join'; static mag = 25; static steps = STEPS;
  static goal = 'Join a branch to an opening in the side of a 2 mm vessel. Stitch both ends of the opening first, then one wall, then flip the branch and stitch the other.';
  H = 8; cfg = { H: 8, nr: 1.45, nt: .1, sites: [-90, 90, 0, 37, -37, 180, 143, 217].map((f, i) => ({ f: rad(f), flip: i === 1, lean: i < 5 ? -1 : 1 })) }; // lean: the branch lies away from the wall being stitched
  where = 'Bring the point over either edge, just beside the gap.'; lost = 'Take the needle again behind the edge.';
  tissue() { return new Branch(this.sim, { tilt: this.o * rad(28), o: this.o, gap: .3, sites: this.cfg.sites }); }
  turnTo() { this.v.go(this.i); if (this.i === 5) this.flash('Your assistant flips the branch over. Now the other wall.'); }
  finishUp() {
    this.flowing = 0; this.thread.remove(); this.needle.drop(); this.needle.obj.visible = false; const q = this.recs.map(r => ({ r, p: this.v.edge(r.theta), f: ((r.theta % 6.28319) + 6.28319) % 6.28319 })).sort((a, b) => a.f - b.f); let holes = 0;
    this.gaps = q.map((a, i) => { const b = q[(i + 1) % q.length]; return { g: Math.hypot(a.p.x - b.p.x, a.p.y - b.p.y), mid: a.f + (((b.f - a.f) + 6.28319) % 6.28319) / 2 }; });
    for (const z of this.gaps) { if (z.g > 1.12) { this.sim.lapse('space', 'Gap between stitches too wide'); holes++; z.leak = z.mid; } else if (z.g < .32) this.sim.lapse('space', 'Two stitches too close together'); }
    for (const r of this.recs) if (r.torn || Math.min(r.in, r.out) < this.ideal * .42) { this.gaps.push({ leak: r.theta }); holes++; } this.holes = holes; this.v.leanTo = 1;
  }
  flow(dt) {
    const t = this.flowing += dt; this.step = 9; this.hint = t < 1.4 ? 'Clamps off.' : this.holes ? `Blood is leaking from ${this.holes} ${this.holes > 1 ? 'places' : 'place'}.` : 'Blood fills the branch and the join is dry.';
    this.v.flow(dt, t); if (t > 1.8 && !this.leaked) { this.leaked = true; for (const q of this.gaps) if (q.leak !== undefined) this.v.leak(q.leak); } if (t > 6) this.done = true;
  }
  report() { const r = super.report(), g = this.gaps.filter(q => q.g).map(q => q.g); r.rows[2] = ['Spacing', `${span(Math.min(...g), Math.max(...g))} mm (aim 0.75)`]; if (r.tips[0]) r.tips[0] = 'Stitch both ends of the opening first, then the middle of each wall. That keeps the spacing even.'; return r; }
}
