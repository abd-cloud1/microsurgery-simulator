// Tying a stitch by hand. The forceps wind the long end round the needle holder, the needle holder takes the short end, and both
// are drawn apart: twice round for the first throw, once for each of the next two, every time the other way round.
import { LOOK } from './theme.js';
import { rad, clamp, lerp, damp, angDiff } from './scene.js';
import { INK, GO, BAD, dist } from './sim.js';
import { Rope } from './rope.js';

const TAU = Math.PI * 2, THROWS = [2, 1, 1], SNUG = .8, TIGHT = 1.45, ease = t => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
const mix = (a, b, t) => ({ x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t), z: lerp(a.z, b.z, t) }), far3 = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
const unit = v => { const m = Math.hypot(...v) || 1; return v.map(q => q / m); }, cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], put = (p, v, k) => { p.x += v[0] * k; p.y += v[1] * k; p.z += v[2] * k; return p; };
const measure = P => P.reduce((s, p, i) => i ? s + far3(p, P[i - 1]) : 0, 0);
function spread(P, n) { // the same line as n evenly spaced points
  const d = [0]; for (let i = 1; i < P.length; i++) d.push(d[i - 1] + far3(P[i], P[i - 1])); const L = d.at(-1), out = []; let j = 0;
  for (let i = 0; i < n; i++) { const s = L * i / (n - 1); while (j < P.length - 2 && d[j + 1] < s) j++; out.push(mix(P[j], P[j + 1], clamp((s - d[j]) / (d[j + 1] - d[j] || 1), 0, 1))); } return out;
}
const lay = (rope, P) => { spread(P, rope.n).forEach((v, i) => { const q = rope.p[i]; q.x = q.a = v.x; q.y = q.b = v.y; q.z = q.c = v.z; }); rope.len = measure(P); }; // at rest, so nothing jumps

export class HandTie {
  // c: where the knot will lie. E, X: where the short and the long end leave the tissue. long, short: how the two ends lie now, from the tissue
  // outwards. end(): what the long end leads to. seam: the stitch, drawn once the first throw is down. loop: the short end is a loop, and
  // both its ends are in the tissue.
  // keep: the long end is not cut, because the stitching goes on with it.
  constructor(ex, { c, E, X, long, short, end, seam, loop = false, keep = false }) {
    const s = this.sim = ex.sim, H = this.H = s.H, line = n => new Rope(s.stage.root, n, 1, .0042 * H, undefined, Math.max(1, H / 12)); Object.assign(this, { ex, c, E, X, end, seam, loop, keep }); this.r = .0042 * H; this.u = H / 8;
    this.on = line(120); this.on.mesh.visible = false; this.off = line(44); lay(this.off, long); this.tail = line(26); lay(this.tail, short); this.E2 = short.at(-1); // the long end from the tissue to the forceps, the rest of it, and the short end
    this.throws = []; this.phase = 'free'; this.hint = ''; this.over = false; this.gone = 0; this.pay = this.off.len; this.fresh(); seam.obj.visible = seam.ends.visible = false; seam.st.full = 0;
  }
  fresh() { this.w = this.loops = this.tight = this.slide = this.snug = 0; this.last = null; this.let = {}; }
  get guided() { return this.sim.level < 2; } // the last level gives no help
  get need() { return THROWS[this.throws.length] || 1; }
  get way() { const p = this.throws.at(-1); return p ? -p.dir : 0; } // the direction this throw has to go: 1 anticlockwise, -1 clockwise, 0 either
  get right() { return this.loops === this.need && (!this.way || Math.sign(this.w) === this.way); }
  get root() { return this.throws.length ? this.c : null; } // once a throw is down, both ends come out of the knot
  get grip() { const p = this.tail.p; return p[this.loop ? p.length >> 1 : p.length - 2]; } // where the short end is taken
  get pair() { return this.loop ? 2 : 1; } // a loop is twice as much thread
  get busy() { return !!this.ex.needle?.by; }
  get away() { const s = this.sim, d = s.stage.flat(s.i[s.D]), c = s.stage.flat(this.c); return dist(d, c) > .2 * this.H; } // the needle holder is not over the stitch
  floor = (x, y) => this.ex.v.surf(x, y);

  // ---- what the instruments ask of the exercise
  restZ(i, p) { return Math.max(this.ex.v.clear(p.x, p.y, .04 * this.sim.k) + .014 * this.H, this.c.z + .016 * this.H); } // both stay level with the knot
  gape(i) { return i.k === this.sim.D && this.phase !== 'free' ? this.loops && this.sim.apart(i, this.grip) < .1 * this.H ? .3 : .18 : undefined; } // nearly closed, so that the thread lies round both jaws
  // The forceps pass over the needle holder, never through it: how high it is at x, y for something r thick.
  mate(i, x, y, r) {
    const s = this.sim; if (i.k !== s.N) return 0; const d = s.i[s.D], k = s.k, a = d.yaw + d.aim, c = Math.cos(a), n = Math.sin(a), e = (x - d.x) * c + (y - d.y) * n, o = Math.abs(-(x - d.x) * n + (y - d.y) * c), q = e / k;
    return d.live && q > -.12 && q < 12 && o < (d.gap / 2 + .12 + .1 * Math.max(0, q)) * k + r ? d.z + Math.max(0, e) * Math.tan(d.tilt) + (.085 + .055 * Math.max(0, q)) * k + r : 0;
  }
  lure(i) {
    const s = this.sim; if (i.k === s.N) { if (this.phase !== 'free') return null; const q = s.closest(i, this.off); if (q.d < s.near(i) && this.holdable(q.t)) i.sees = q; return q.p; }
    if (this.busy || this.phase !== 'wind' || !this.loops) return null; const g = this.grip; if (s.apart(i, g) < s.near(i) * 1.2) i.sees = g; return g;
  }
  holdable(t) { return t * this.off.len > .1 * this.H && t < .93; }
  want() { // the hand this step needs. Without guidance, people choose for themselves
    const s = this.sim; if (!this.guided || this.phase === 'cut') return null; if (this.busy || this.phase === 'pull') return s.D;
    return this.phase === 'wind' && this.right || this.away && Math.abs(this.w) < .7 ? s.D : s.N;
  }
  onClose(i) {
    const s = this.sim, held = i.hold; delete this.let[i.k]; if (held) return; // it had only seemed to open
    if (i.k === s.N) {
      if (this.phase !== 'free') return; const q = s.closest(i, this.off); if (q.d > s.near(i)) return; if (!this.holdable(q.t)) { this.ex.flash('Take the thread further from the stitch.'); return; }
      const P = this.off.p, j = clamp(Math.round(q.t * (P.length - 1)), 1, P.length - 2), was = P.slice(0, j + 1).map(p => ({ ...p })), rest = P.slice(j).map(p => ({ ...p })); i.hold = this.on; i.holdGap = .03; this.ex.note = null; this.fresh(); this.phase = 'wind'; lay(this.off, rest); this.pay = this.off.len; this.start(); this.morph(was);
    } else if (this.phase === 'wind' && !this.busy) {
      if (s.apart(i, this.grip) > s.near(i) * 1.2) return; if (!this.loops) { this.ex.flash('Wind the long thread round the needle holder first.'); return; }
      if (this.guided && !this.right) { this.ex.flash(this.loops < this.need ? 'Once more round first.' : this.astray); return; }
      const dir = Math.sign(this.w), prev = this.throws.at(-1); this.cur = { dir, loops: this.loops, hard: 0, tight: false };
      if (this.loops !== this.need) s.lapse('count', this.need === 2 ? this.loops < 2 ? 'First throw was not double' : 'Extra turn on the first throw' : 'Extra turn on a single throw'); if (prev && prev.dir === dir) s.lapse('granny', 'Wound the same way twice: a granny knot, which slips');
      this.phase = 'pull'; this.ex.note = null; i.hold = this.tail; i.holdGap = .03; this.d0 = clamp(dist(s.stage.flat(s.i.L), s.stage.flat(s.i.R)), .9 * this.u, 3 * this.u); this.tight = this.slide = this.snug = 0;
    } else if (this.guided && this.phase === 'free' && s.apart(i, this.grip) < s.near(i)) this.ex.flash('Take the long thread with the forceps first.');
  }
  onOpen(i) {
    if (this.busy && this.ex.needle.by === i) { this.ex.needle.release(i); return; }
    if (i.hold) this.let[i.k] = this.sim.camera ? .28 : 0; // a pinch that a camera loses for a moment is not a hand that opens
  }
  letGo(i) { if (this.ex.needle?.by === i) { this.ex.needle.release(i); return; } if (!i.hold) return; const pull = this.phase === 'pull'; if (i.k === this.sim.N) this.loosen(); else this.slack(); if (pull) this.seam.st.full = this.throws.length ? 1 : 0; }

  // ---- letting go, and finishing a throw
  release(i) {
    const s = this.sim, n = i.k === s.N; if (this.phase === 'pull') { if (this.tight >= SNUG) { this.lock(); if (n) this.loosen(); return; } s.lapse('letgo', 'Let go before the throw was snug'); this.ex.flash('Hold on until the throw is snug.'); this.slack(); if (n) this.loosen(); return; }
    if (n) { this.loosen(); if (Math.abs(this.w) > 1) this.ex.flash('The thread slipped off. Take it again.'); this.fresh(); }
  }
  loosen() { // the forceps let the long end fall
    const i = this.sim.i[this.sim.N]; if (i.hold !== this.on) return; i.hold = null; delete this.let[i.k]; const P = [...this.on.p.map(p => ({ ...p })), ...this.off.p.slice(1).map(p => ({ ...p }))]; lay(this.off, P); this.pay = this.off.len; this.on.mesh.visible = false; if (this.phase !== 'cut') this.phase = 'free';
  }
  slack() { // the needle holder lets the short end fall, and what was wound comes off
    const i = this.sim.i[this.sim.D]; if (i.hold === this.tail) i.hold = null; const T = this.tail; lay(T, T.p.map(p => ({ ...p }))); this.rest = clamp(T.len, .16 * this.H * this.pair, .36 * this.H * this.pair); const was = this.on.p.map(p => ({ ...p })); this.fresh(); this.phase = 'wind'; this.start(); this.morph(was); if (!this.throws.length) this.seam.st.full = 0;
  }
  lock() {
    const c = this.cur, s = this.sim; if (c.tight) s.lapse('strangle', 'Throw pulled too tight: it strangles the tissue'); this.throws.push(c); this.ex.low = Math.min(this.ex.low ?? 2, Math.max(1, s.level)); /* the run counts at the easiest level used in it */ const n = this.throws.length, m = this.seam;
    if (n === 1) { m.obj.visible = true; m.st.full = 1; this.ex.seamed?.(); } m.size ??= m.knot.scale.clone(); m.knot.scale.copy(m.size).multiplyScalar(.62 + n * .13); this.ex.v.press(0, 0, 0); this.slack();
    if (n >= THROWS.length) { this.phase = 'cut'; for (const k of 'LR') if (s.i[k].hold) s.i[k].hold = null; this.on.mesh.visible = false; lay(this.off, [...this.on.p, ...this.off.p.slice(1)]); m.ends.visible = true; this.tail.mesh.visible = false; return; }
    this.ex.flash(this.guided ? n === 1 ? 'The first throw is down. Now wind the other way.' : 'The knot is square. One more throw to lock it.' : `Throw ${n} is down.`);
  }
  get result() { // what the finished knot is worth
    const t = this.throws, square = t.every((q, i) => !i || q.dir !== t[i - 1].dir), double = t[0]?.loops >= 2, extra = t.some((q, i) => q.loops > THROWS[i]), tight = t.some(q => q.tight);
    return { ok: square && double && !extra && !tight, square, slips: !square || !double, name: !square ? 'Granny' : !double ? 'Single first throw' : extra ? 'Extra turn' : tight ? 'Too tight' : 'Square', throws: t };
  }

  // ---- every step
  start() { // where the forceps stand round the needle holder as they begin to wind, and how far the thread then is from touching it on either side
    const s = this.sim, d = s.i[s.D]; this.th = this.last = this.angle() ?? 0; const f = Math.PI / 2 - this.th + d.yaw + d.aim, turn = v => v - TAU * Math.ceil((v - .9) / TAU); this.lag = { 1: turn(1.5 * Math.PI - 1 - (f + 1)) + f, [-1]: turn(f - 1 + .5 * Math.PI - 1) - f };
  }
  angle() { const s = this.sim, a = s.stage.flat(s.i[s.N]), b = s.stage.flat(s.i[s.D]), x = a.x - b.x, y = a.y - b.y, r = Math.hypot(x, y); return r > .02 * this.H ? Math.atan2(y, x) : null; } // too close together, it means nothing
  follow() { const a = this.angle(); if (a === null) return 0; const e = angDiff(a, this.last); this.last = a; this.th += e; return e; }
  update(dt) {
    const s = this.sim, n = s.i[s.N], d = s.i[s.D], g = this.guided; for (const k in this.let) if ((this.let[k] -= dt) <= 0) { delete this.let[k]; this.release(s.i[k]); }
    if (this.phase === 'wind') { const e = this.follow(); if (!this.busy) this.w += e; const t = Math.abs(this.w) / TAU, n = Math.floor(t + .15); this.loops = Math.max(n, Math.min(this.loops, Math.floor(t + .6))); } // a turn stays on while the needle holder reaches across for the short end, and comes off only when it is clearly unwound
    if (this.phase === 'pull') {
      this.follow(); const t = this.tight = clamp((dist(s.stage.flat(n), s.stage.flat(d)) - this.d0) / (2 * this.u), 0, 2); this.slide = damp(this.slide, clamp(t / (SNUG * .92), 0, 1), 12, dt); this.cur.hard = t > TIGHT ? this.cur.hard + dt : 0; if (this.cur.hard > .2) this.cur.tight = true; /* a moment's jerk does not count */ this.snug = t >= SNUG ? this.snug + dt : 0;
      if (!this.throws.length) this.seam.st.full = clamp(t / SNUG, 0, 1); const p = this.ex.v.to(this.E); this.ex.v.press(p.s, p.y, clamp((t - 1.05) / .4, 0, 1)); /* the tissue gives in before the thread cuts */ if (this.snug > 1.6) this.lock();
    }
    if (this.phase === 'cut') { this.gone += dt; this.hint = 'Your assistant cuts the ends.'; if (this.gone > .9) this.over = true; return; }
    this.step = this.phase === 'pull' ? 3 : this.phase === 'free' ? 0 : this.right ? 2 : 1; if (!g) { this.hint = this.busy ? `${this.said} Now tie it.` : `Tie the knot. ${THROWS.length - this.throws.length} ${this.throws.length < 2 ? 'throws' : 'throw'} to go.`; return; }
    const turn = this.way > 0 ? 'anticlockwise' : 'clockwise';
    this.hint = this.busy ? `${this.said} Now tie it. Let go of the needle first.` : this.phase === 'pull' ? this.tight > TIGHT ? 'Too tight. Ease off.' : this.tight >= SNUG ? 'Snug. Open the needle holder.' : this.throws.length ? 'Draw your hands apart until the throw lies on the knot.' : 'Draw your hands apart until the edges meet.'
      : !s.camera && this.away && Math.abs(this.w) < .7 && !this.right ? 'Bring the needle holder over the stitch.' : this.phase === 'free' ? 'Take the long thread with the forceps.'
      : this.right ? d.closed ? 'Open the needle holder, then close it on the end of the short tail.' : this.loop ? 'Keep the thread on. Close the needle holder on the loop.' : 'Keep the thread on. Close the needle holder on the end of the short tail.' : this.astray || (this.loops ? 'Once more round.' : this.need === 2 ? 'Go over the needle holder and round its tip, twice.' : `Now go round the needle holder once, ${turn}.`);
  }
  get astray() { return this.way && this.w * this.way < -1.4 ? 'That is the same way as the last throw and makes a granny knot. Go back round.' : this.loops > this.need ? 'One turn too many. Go back round once.' : ''; }
  get progress() { return Math.min(1, (this.throws.length + (this.phase === 'pull' ? .7 : this.phase === 'wind' ? .1 + .4 * Math.min(1, this.loops / this.need) : 0)) / 3); }

  // ---- drawing the thread
  tip(i) { const s = i.slip; return { x: i.x + s.x, y: i.y + s.y, z: i.z + s.z }; }
  morph(was) { const now = this.wound(), old = spread(was, now.length); this.shift = old.map((p, i) => [p.x - now[i].x, p.y - now[i].y, p.z - now[i].z]); this.on.mesh.visible = true; } // from how it lay to how it will lie, without a jump
  // The long end between the tissue and the forceps: to the needle holder, round it as often as it was wound, and on to the forceps.
  // As the throw is pulled down, what is wound slides off the tip, along the short end, and closes at the knot.
  wound() {
    const s = this.sim, I = s.i[s.D], k = s.k, d = this.tip(I), n = this.tip(s.i[s.N]), o = this.root || this.X, q = this.phase === 'pull' ? this.slide : 0, dir = (this.phase === 'pull' ? this.cur.dir : Math.sign(this.w)) || 1, a = I.yaw + I.aim, M = this.on.n, P = [];
    const f = Math.PI / 2 - this.th + a, out = f + dir, wrap = this.lag[dir] - dir * f, on = this.phase === 'pull' ? 1 : ease((wrap + .7) / 1.1), W = Math.max(.15, wrap); // out: where on the needle holder the thread leaves it. wrap: how far round it lies
    let A = [Math.cos(a) * Math.cos(I.tilt), Math.sin(a) * Math.cos(I.tilt), Math.sin(I.tilt)]; const off = clamp(q / .25, 0, 1), down = ease((q - .2) / .8), C = mix(put({ ...d }, A, .62 * k * (1 - off)), { ...this.c, z: this.c.z + .02 * this.H }, down);
    if (q) { let B = unit([d.x - this.c.x, d.y - this.c.y, d.z - this.c.z]); if (B[0] * A[0] + B[1] * A[1] + B[2] * A[2] < 0) B = B.map(v => -v); A = unit(A.map((v, i) => lerp(v, B[i], down))); } const S = unit(cross([0, 0, 1], A)), U = cross(A, S);
    const ra = lerp((I.gap / 2 + .17) * k, 0, ease(q / .5)) + this.r * 1.5, rb = lerp(.115 * k, 0, ease(q / .5)) + this.r * 1.5, pitch = this.r * lerp(3.2, 2.2, down), ring = t => { const v = out + dir * W * (1 - t), p = { ...C }; put(p, A, (t - .5) * W / TAU * pitch + .02 * k); put(p, S, Math.cos(v) * ra); return put(p, U, Math.sin(v) * rb - .025 * k * (1 - down)); }, p0 = ring(0), p1 = ring(1);
    for (let i = 0; i < M; i++) {
      const t = i / (M - 1), sag = (u, L) => -.05 * L * Math.sin(u * Math.PI) * (1 - q); let p = mix(o, n, t); p.z += sag(t, far3(o, n)); if (on) { const g = i < 16 ? mix(o, p0, i / 16) : i > M - 17 ? mix(p1, n, (i - M + 17) / 16) : ring((i - 16) / (M - 33)); if (i < 16) g.z += sag(i / 16, far3(o, p0)); if (i > M - 17) g.z += sag((i - M + 17) / 16, far3(p1, n)); p = mix(p, g, on); }
      p.z = Math.max(p.z, this.ex.v.surf(p.x, p.y) + this.r); P.push(p);
    } return P;
  }
  sync(dt) {
    const s = this.sim, n = s.i[s.N], d = s.i[s.D], o = this.root, H = this.H, e = this.end(); this.off.glow(this.phase === 'free' && n.sees && !n.closed ? .5 : 0, dt); this.tail.glow(this.phase === 'wind' && d.sees && !d.closed ? .5 : 0, dt);
    if (this.phase === 'cut') { const m = this.off.mesh.material; if (!this.keep) { if (!m.transparent) m.needsUpdate = m.transparent = true; m.opacity = clamp(1 - this.gone / .35, 0, 1); } this.off.pin = [this.keep ? this.c : null, e]; if (this.keep) this.off.len = damp(this.off.len, Math.max(.45 * H, far3(this.c, e) * 1.18), 5, dt); this.off.step(dt, this.floor); return; }
    // the short end
    const T = this.tail, t0 = o || this.E; if (this.phase === 'pull') {
      const D = this.tip(d), P = T.p, l = P.length - 1; P.forEach((p, i) => { const t = i / l, u = this.loop ? 1 - Math.abs(2 * t - 1) : t, b = this.loop && t > .5 ? this.E2 : this.E, m = mix(mix(b, D, .3), this.c, this.slide), v = o ? mix(o, D, u) : u < .3 ? mix(b, m, u / .3) : mix(m, D, (u - .3) / .7), w = this.loop ? Math.sign(t - .5) * Math.sin(u * Math.PI) * .012 * H : 0; p.x = p.a = v.x; p.y = p.b = v.y + w; p.z = p.c = Math.max(v.z, this.ex.v.surf(v.x, v.y) + this.r); }); T.len = measure(P); T.draw();
    } else { if (this.rest) T.len = damp(T.len, this.rest, 5, dt); T.pin = [t0, this.loop ? o ? { x: o.x, y: o.y + .02 * H, z: o.z } : this.E2 : null]; T.step(dt, this.floor); }
    // the long end
    if (this.phase === 'free') { this.off.pin = [o || this.X, e]; this.pay = damp(this.pay, Math.max(.45 * H, e ? far3(this.off.pin[0], e) * 1.18 : 0), 5, dt); this.off.len = this.pay; this.off.step(dt, this.floor); return; }
    const P = this.wound(), k = Math.exp(-13 * dt); P.forEach((p, i) => { const g = this.on.p[i], h = this.shift?.[i]; if (h) { h[0] *= k; h[1] *= k; h[2] *= k; put(p, h, 1); } g.x = g.a = p.x; g.y = g.b = p.y; g.z = g.c = p.z; }); this.on.draw();
    const N = this.tip(n); this.off.pin = [N, e]; this.pay = damp(this.pay, e ? Math.max(.24 * H, far3(N, e) * 1.12) : this.pay, 8, dt); this.off.len = this.pay; this.off.step(dt, this.floor);
  }
  // ---- marks for those who want guidance
  draw() {
    const g = this.sim.stage, s = this.sim, H = this.H, u = this.u, d = s.i[s.D]; if (!s.guides || !this.guided || this.busy || this.phase === 'cut') return;
    if (this.phase === 'free' || this.phase === 'wind' && !s.camera && this.away && Math.abs(this.w) < .7) { if (!s.camera && this.away) { g.ring(this.c, .3 * u, INK, { w: 3 }); return; } const P = this.off.p, i = clamp(Math.round(.3 * H / this.off.len * (P.length - 1)), 1, P.length - 2); g.ring(P[i], .24 * u, INK, { w: 3 }); return; }
    if (this.phase === 'wind') {
      if (this.right) { g.ring(this.grip, .28 * u, GO, { w: 3 }); return; } const R = .115 * H, at = (a, r = R) => ({ x: d.x + Math.cos(a) * r, y: d.y + Math.sin(a) * r, z: d.z }), bad = !!this.astray, way = this.way || (Math.abs(this.w) > .5 ? Math.sign(this.w) : this.lean), arc = (a, b, n = 40) => Array.from({ length: n + 1 }, (_, i) => at(lerp(a, b, i / n))); // way: the shorter path over the needle holder, unless a direction is already chosen
      g.ring(d, R, LOOK.faint, { w: 2, dash: [5, 6] }); const a0 = this.th - this.w, go = bad ? Math.sign(this.w) * -1 : way; this.beat = performance.now() / 1400 % 1;
      if (Math.abs(this.w) > .1) g.line(arc(this.th, this.th - Math.sign(this.w) * Math.min(Math.abs(this.w) % TAU || TAU, TAU)), bad ? BAD : GO, 5);
      for (const q of [.55, 1.35]) { const a = this.th + go * (q + this.beat * .8), b = a + go * .22; g.arrow(at(a), at(b), bad ? BAD : INK, 3); }
      g.label({ x: d.x, y: d.y + R * 1.42, z: d.z }, `${Math.min(this.need, this.loops)} of ${this.need}`, INK);
    }
    if (this.phase === 'pull') { const z = g.focus, y = -.27 * H, at = t => ({ x: lerp(-1.3, 1.3, t / 2) * u, y, z }); g.line([at(0), at(2)], LOOK.band, 12); g.line([at(SNUG), at(TIGHT)], GO, 12); g.dot(at(this.tight), 8, this.tight > TIGHT ? BAD : INK, '#fff'); g.label({ x: 0, y, z }, 'Tension', INK, 22); }
  }
  get lean() { const s = this.sim, a = s.i[s.D]; return angDiff(a.yaw + a.aim, this.th) > 0 ? 1 : -1; } // towards the shaft of the needle holder first
  handBack(thread) { const P = this.off.p.map(p => ({ ...p })).reverse(); lay(thread.lead, P); thread.lead.mesh.visible = true; thread.leadLen = thread.lead.len; thread.X = { ...this.c }; } // the stitching goes on with the long end
  remove() { for (const r of [this.on, this.off, this.tail]) r.remove(); }
}
