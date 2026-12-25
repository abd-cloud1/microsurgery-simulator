// Webcam hand tracking. Everything runs in the browser: no frame leaves the computer.
import { OneEuro } from './metrics.js';
import { rad, clamp, angDiff } from './scene.js';

const at = p => new URL(p, import.meta.url).href;

async function fetchBytes(url, onBytes) {
  const r = await fetch(url); if (!r.ok) throw new Error(`Could not load ${url.split('/').pop()} (${r.status})`);
  if (!r.body) return new Uint8Array(await r.arrayBuffer());
  const rd = r.body.getReader(), parts = []; let n = 0;
  for (;;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); n += value.length; onBytes(value.length); }
  const out = new Uint8Array(n); let o = 0; for (const p of parts) { out.set(p, o); o += p.length; } return out;
}
// MediaPipe expects its two networks inside one uncompressed bundle, so put them together here.
function bundle(files) {
  const crcT = Uint32Array.from({ length: 256 }, (_, i) => { for (let k = 0; k < 8; k++) i = i & 1 ? 0xedb88320 ^ i >>> 1 : i >>> 1; return i >>> 0; });
  const crc = b => { let c = ~0; for (let i = 0; i < b.length; i++) c = crcT[(c ^ b[i]) & 255] ^ c >>> 8; return ~c >>> 0; };
  const out = [], dir = []; let off = 0; const enc = new TextEncoder();
  for (const [name, data] of files) {
    const nm = enc.encode(name), pad = (64 - (off + 30 + nm.length) % 64) % 64, extra = pad && pad < 4 ? pad + 64 : pad, c = crc(data);
    const h = new DataView(new ArrayBuffer(30)); [[0, 0x04034b50, 4], [4, 20, 2], [14, c, 4], [18, data.length, 4], [22, data.length, 4], [26, nm.length, 2], [28, extra, 2]].forEach(([o, v, s]) => s === 4 ? h.setUint32(o, v, true) : h.setUint16(o, v, true));
    const ex = new Uint8Array(extra); if (extra) { const d = new DataView(ex.buffer); d.setUint16(0, 0xd935, true); d.setUint16(2, extra - 4, true); }
    const d = new DataView(new ArrayBuffer(46)); [[0, 0x02014b50, 4], [4, 20, 2], [6, 20, 2], [16, c, 4], [20, data.length, 4], [24, data.length, 4], [28, nm.length, 2], [42, off, 4]].forEach(([o, v, s]) => s === 4 ? d.setUint32(o, v, true) : d.setUint16(o, v, true));
    dir.push(new Uint8Array(d.buffer), nm); out.push(new Uint8Array(h.buffer), nm, ex, data); off += 30 + nm.length + extra + data.length;
  }
  const size = dir.reduce((a, b) => a + b.length, 0), e = new DataView(new ArrayBuffer(22));
  e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true); e.setUint32(12, size, true); e.setUint32(16, off, true);
  const all = [...out, ...dir, new Uint8Array(e.buffer)], res = new Uint8Array(all.reduce((a, b) => a + b.length, 0)); let o = 0; for (const p of all) { res.set(p, o); o += p.length; } return res;
}

// The networks are stored as base64 text, because some hosts refuse to serve .tflite files.
const unpack = b => Uint8Array.from(atob(JSON.parse(new TextDecoder().decode(b)).base64), c => c.charCodeAt(0));
const TOTAL = 9574032 + 3119946 + 7305384;
let eyes = null, stamp = 0; // one tracker for each hand
const detect = (lm, src) => lm.detectForVideo(src, stamp = Math.max(stamp + 1, performance.now())); // the time must always move forward

// A drawn hand, to prove that tracking gives right answers on this computer before anyone relies on it.
function drawnHand() {
  const c = document.createElement('canvas'); c.width = 320; c.height = 240; const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, 320, 240); g.fillStyle = g.strokeStyle = '#d9a184'; g.lineCap = g.lineJoin = 'round';
  g.lineWidth = 10; g.beginPath(); g.moveTo(140, 240); for (const [x, y] of [[136, 190], [134, 146], [186, 146], [184, 190], [178, 240]]) g.lineTo(x, y); g.closePath(); g.fill(); g.stroke();
  for (const [w, x, y, a, b, u, v] of [[17, 134, 178, 112, 158, 98, 136], [15, 141, 140, 134, 100, 130, 70], [15, 156, 136, 155, 92, 155, 56], [15, 171, 139, 176, 98, 179, 68], [13, 184, 147, 196, 116, 203, 92]]) { g.lineWidth = w; g.beginPath(); g.moveTo(x, y); g.lineTo(a, b); g.lineTo(u, v); g.stroke(); }
  return c;
}
// Returns the milliseconds one picture takes, or throws if the hand is not found where it was drawn.
function selfTest(lm) {
  const c = drawnHand(); let ok = false, ms = 1e9;
  for (let i = 0; i < 4; i++) { const t = performance.now(), q = detect(lm, c).landmarks?.[0]; ms = Math.min(ms, performance.now() - t); ok ||= !!q && Math.hypot(q[12].x * 320 - 155, q[12].y * 240 - 56) < 25; }
  if (!ok) throw new Error('Hand tracking gave a wrong answer in its self-test'); return ms;
}
// Fixed-width SIMD is in Chrome 91, Firefox 89 and Safari 16.4 onward.
const SIMD = () => WebAssembly.validate(new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 10, 1, 8, 0, 65, 0, 253, 15, 253, 98, 11]));

const EYE = 448; let tiny;
// Follows one hand through a square window that stays centred on it and fills with it. A face, the other hand or clutter
// stays outside, and the hand is always large enough to be read well, however far away it is.
class Eye {
  constructor(lm) { this.lm = lm; this.c = Object.assign(document.createElement('canvas'), { width: EYE, height: EYE }); this.g = this.c.getContext('2d'); tiny ??= Object.assign(document.createElement('canvas'), { width: 12, height: 12 }); this.turn = 0; this.lit = -1e9; this.light = 128; this.forget(); }
  forget() { this.at = null; this.win = null; this.seen = -1e9; this.miss = 0; this.sure = 0; }
  // Where to look for a hand that is not being followed: a different window on its own side for each picture.
  search(w, h, left) {
    const c = Math.min(w, Math.max(h, w * .62)), x = left ? 0 : w - c, m = h * .68, out = left ? 0 : w - m, inn = left ? c - m : x, n = this.turn++;
    if (this.at && n % 3 === 0) { const r = this.at.palm * h * 6; return { x: this.at.x * w - r / 2, y: this.at.y * h - r / 2, m: r }; }
    return [{ x, y: (h - c) / 2, m: c }, { x: (out + inn) / 2, y: h - m, m }, { x: out, y: h - m, m }, { x: inn, y: h - m, m }, { x: (out + inn) / 2, y: h * .1, m }][n % 5];
  }
  paint(src, w, h, r, now) {
    const g = this.g, k = EYE / r.m, x = Math.max(0, r.x), y = Math.max(0, r.y), a = Math.min(w, r.x + r.m) - x, b = Math.min(h, r.y + r.m) - y; g.fillStyle = '#7d7d7d'; g.fillRect(0, 0, EYE, EYE); if (a < 4 || b < 4) return;
    const put = () => g.drawImage(src, x, y, a, b, (x - r.x) * k, (y - r.y) * k, a * k, b * k); put();
    // In poor light, add the picture to itself: a dark hand is hard for the tracker to find.
    if (now - this.lit > 500) { this.lit = now; const t = tiny.getContext('2d', { willReadFrequently: true }); t.drawImage(src, x, y, a, b, 0, 0, 12, 12); const p = t.getImageData(0, 0, 12, 12).data; let s = 0; for (let i = 0; i < p.length; i += 4) s += p[i] * .3 + p[i + 1] * .6 + p[i + 2] * .1; this.light = s / 144; }
    if (this.light < 80) { g.globalCompositeOperation = 'lighter'; put(); if (this.light < 45) put(); g.globalCompositeOperation = 'source-over'; }
  }
  // src: picture of w by h pixels; left: which side of the raw picture to search. Returns landmarks in whole-picture coordinates, or null.
  look(src, w, h, left, now, size) { // size: this hand's palm in calibration, when known
    const near = !!this.win && this.miss < 4 && now - this.seen < 1500, r = near ? this.win : this.search(w, h, left); this.paint(src, w, h, r, now);
    if (!near) this.sure = 0; this.miss++; const q = detect(this.lm, this.c).landmarks?.[0]; if (!q) return null;
    const P = q.map(p => ({ x: (r.x + p.x * r.m) / w, y: (r.y + p.y * r.m) / h })), A = w / h, d = (i, j) => Math.hypot((P[i].x - P[j].x) * A, P[i].y - P[j].y), palm = Math.max(d(0, 9), d(5, 17) * 1.35), x = (P[0].x + P[9].x + P[12].x) / 3, y = (P[0].y + P[9].y + P[12].y) / 3, o = this.at;
    if (palm < .05 || palm > .6 || size && (palm > size * 2 || palm < size * .45) || d(5, 17) < palm * .12 || near && (palm / o.palm > 1.8 || palm / o.palm < .55 || Math.hypot((x - o.x) * A, y - o.y) > o.palm * Math.min(3, 1.4 + (now - this.seen) / 250))) { this.g.fillRect(0, 0, EYE, EYE); detect(this.lm, this.c); return null; } // not this hand: make the tracker let go
    this.at = { x, y, palm: near ? o.palm + (palm - o.palm) * .1 : palm }; this.seen = now; this.miss = 0;
    // Move the window only when it has to, and then gently, so that it adds no movement of its own.
    const v = this.win = { ...r }, m = Math.min(h * 1.3, Math.max(h * .3, this.at.palm * h * 4.6)), cx = x * w - v.x - v.m / 2, cy = y * h - v.y - v.m / 2, off = Math.max(Math.hypot(cx, cy) / v.m, Math.abs(Math.log(m / v.m)) * .6);
    if (off > .13) this.move = true; else if (off < .03) this.move = false; if (this.move) { const n = v.m + (m - v.m) * .25; v.x += cx * .3 + (v.m - n) / 2; v.y += cy * .3 + (v.m - n) / 2; v.m = n; }
    return ++this.sure > 2 ? P : null; // a new find has to hold for three pictures before it steers anything
  }
}

export async function loadTracker(onProgress) {
  if (eyes) return eyes; if (!SIMD()) throw Object.assign(new Error('No WebAssembly SIMD'), { name: 'OldBrowser' }); let got = 0; const tick = n => { got += n; onProgress?.(Math.min(1, got / TOTAL)); };
  const [lib, wasm, a, b] = await Promise.all([import('../vendor/vision_bundle.js'), fetchBytes(at('../vendor/vision_wasm_internal.wasm'), tick), fetchBytes(at('../model/hand_detector.json'), tick), fetchBytes(at('../model/hand_landmarks_detector.json'), tick)]);
  const model = bundle([['hand_detector.tflite', unpack(a)], ['hand_landmarks_detector.tflite', unpack(b)]]);
  const files = { wasmLoaderPath: at('../vendor/vision_wasm_internal.js'), wasmBinaryPath: URL.createObjectURL(new Blob([wasm], { type: 'application/wasm' })) };
  const make = delegate => lib.HandLandmarker.createFromOptions(files, { canvas: document.createElement('canvas'), baseOptions: { modelAssetBuffer: model.slice(), delegate }, runningMode: 'VIDEO', numHands: 1, minHandDetectionConfidence: .4, minHandPresenceConfidence: .4, minTrackingConfidence: .4 });
  // The graphics chip is usually faster, but on some computers it fails or is only emulated. Keep whichever works best.
  let best = null, on, ms = 1e9;
  for (const d of ['GPU', 'CPU']) try { const lm = await make(d), t = selfTest(lm); if (t < ms) { best = lm; ms = t; on = d; loadTracker.used = `${d} ${t.toFixed(0)} ms`; } if (t < 30) break; } catch (e) { console.warn(`Hand tracking: ${d} not usable here.`, e); }
  if (!best) throw new Error('Hand tracking does not work in this browser');
  return eyes = { L: new Eye(best), R: new Eye(await make(on)) };
}

const newHand = () => ({ seen: 0, x: .5, y: .5, roll: 0, pinch: 1, fx: new OneEuro(), fy: new OneEuro(), fr: new OneEuro(.8, 1), fs: new OneEuro(.5, 2), n: 0, jit: .002, fresh: true, fp: new OneEuro(3, .5), closed: false, lm: null });

// Turns two sets of landmarks into two instrument commands.
export class HandInput {
  constructor() {
    this.hand = { L: newHand(), R: newHand() }; this.mode = 'front'; this.smooth = .5; this.travel = .5;
    this.cal = null; this.phase = null; this.t = 0; this.fails = 0; this.gen = 0; this.cost = 0; this.aspect = 4 / 3; this.running = false;
  }
  async start(video, deviceId) {
    this.stop(); const id = this.gen;
    const s = await navigator.mediaDevices.getUserMedia({ audio: false, video: { width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 }, ...(deviceId ? { deviceId: { exact: deviceId } } : { facingMode: 'user' }) } });
    if (id !== this.gen) { s.getTracks().forEach(t => t.stop()); throw new Error('Cancelled'); } // allowed after the person had already given up
    this.stream = s; this.video = video; video.srcObject = s; await video.play(); this.running = true; this.last = -1;
    s.getVideoTracks()[0].addEventListener('ended', () => { this.running = false; this.onEnd?.(); });
  }
  stop() { this.gen++; this.running = false; this.fails = 0; this.stream?.getTracks().forEach(t => t.stop()); this.stream = null; if (this.video) this.video.srcObject = null; for (const k of 'LR') this.hand[k] = newHand(); this.cal = null; this.phase = null; }
  calibrate() { this.cal = null; for (const k of 'LR') eyes?.[k].forget(); this.phase = { i: 0, t: 0, s: { L: [], R: [] }, home: null, open: null }; for (const k of 'LR') this.hand[k].closed = false; }
  get ready() { return !!this.cal; }

  poll(now) {
    const v = this.video; if (!this.running || !eyes || !v) return; if (v.paused) v.play().catch(() => { }); // browsers may pause it while the tab is hidden
    if (v.readyState < 2 || v.currentTime === this.last) return;
    this.last = v.currentTime; this.aspect = v.videoWidth / v.videoHeight || 4 / 3;
    let found; try { found = this.see(v, v.videoWidth, v.videoHeight, now); this.fails = 0; } catch (e) { if (++this.fails === 10) { console.error(e); eyes = null; this.onFail?.(); } return; }
    const dt = this.t ? Math.min(.25, (now - this.t) / 1000) : 1 / 30; this.t = now; this.feed(found, dt, now);
  }
  see(src, w, h, now) {
    // On a computer too slow for both hands in every picture, take them in turn.
    const t0 = performance.now(), which = this.cost > 45 ? this.odd = this.odd === 'L' ? 'R' : 'L' : 'LR';
    const out = {}; for (const k of which) { const p = eyes[k].look(src, w, h, (k === 'L') === (this.mode === 'over'), now, this.cal?.[k].palm); if (p) out[k] = p; }
    this.cost += ((performance.now() - t0) / which.length * 2 - this.cost) * .1;
    if (out.L && out.R) { // both on the same hand: the one that was nearer keeps it
      const A = w / h, g = (a, b) => Math.hypot((a[0].x - b[0].x) * A, a[0].y - b[0].y) + Math.hypot((a[9].x - b[9].x) * A, a[9].y - b[9].y);
      if (g(out.L, out.R) < eyes.L.at.palm * .5) { const f = k => { const l = this.hand[k]; return l.raw ? g(l.raw, out[k]) : (k === 'L') === (this.mode === 'over') ? out[k][9].x : 1 - out[k][9].x; }, k = f('L') <= f('R') ? 'R' : 'L'; delete out[k]; eyes[k].forget(); }
    }
    for (const k of 'LR') if (out[k]) this.hand[k].raw = out[k]; this.light = Math.min(eyes.L.light, eyes.R.light); return out;
  }
  // Facing the operator the picture is mirrored; from above it is not, and it may be upside down.
  feed(list, dt, now) {
    const one = lm => {
      const P = lm.map(p => ({ x: (this.mode === 'over' ? p.x : 1 - p.x) * this.aspect, y: this.mode === 'turned' ? p.y : 1 - p.y }));
      const d = (a, b) => Math.hypot(P[a].x - P[b].x, P[a].y - P[b].y), palm = Math.max(d(0, 9), d(0, 5), d(5, 17) * 1.35, 1e-3);
      // Where the fingertips meet, seen from the knuckles and turned upright. Calibration uses it to cancel the shift that pinching causes.
      const roll = Math.atan2((P[5].y + P[9].y + P[17].y) / 3 - P[0].y, (P[5].x + P[9].x + P[17].x) / 3 - P[0].x), mx = (P[4].x + P[8].x) / 2 - (P[2].x + P[5].x) / 2, my = (P[4].y + P[8].y) / 2 - (P[2].y + P[5].y) / 2, c = Math.cos(roll), s = Math.sin(roll);
      const tx = (P[4].x + P[8].x) / 2 - P[0].x, ty = (P[4].y + P[8].y) / 2 - P[0].y;
      return { arm: [tx * c + ty * s, ty * c - tx * s], off: [(mx * c + my * s) / palm, (my * c - mx * s) / palm], palm, x: (P[4].x + P[8].x) / 2, y: (P[4].y + P[8].y) / 2, cx: (P[0].x + P[9].x) / 2, cy: (P[0].y + P[9].y) / 2, roll, pinch: d(4, 8) / palm, lm: P };
    };
    const seen = Array.isArray(list) ? list.map(one) : []; let pair = {}; if (!Array.isArray(list)) for (const k in list) pair[k] = one(list[k]);
    if (seen.length >= 2) {
      const [a, b] = seen, L = this.hand.L, R = this.hand.R, D = (h, o) => Math.hypot(h.cx - o.cx, h.cy - o.cy);
      const known = L.cx !== undefined && R.cx !== undefined && now - L.seen < 400 && now - R.seen < 400;
      const ab = known ? D(L, a) + D(R, b) <= D(L, b) + D(R, a) : a.cx <= b.cx; pair = ab ? { L: a, R: b } : { L: b, R: a };
    } else if (seen.length === 1) {
      const o = seen[0], age = k => this.hand[k].cx === undefined ? 9 : Math.hypot(this.hand[k].cx - o.cx, this.hand[k].cy - o.cy);
      const dl = age('L'), dr = age('R'); pair = { [dl === 9 && dr === 9 ? (o.cx < this.aspect / 2 ? 'L' : 'R') : dl < dr ? 'L' : 'R']: o };
    }
    const all = dt; for (const k of 'LR') {
      const h = this.hand[k], o = pair[k], dt = h.seen && now - h.seen < 500 ? Math.max(.001, (now - h.seen) / 1000) : all; if (!o) { if (now - h.seen > 200) h.lm = null; continue; }
      if (now - h.seen > 500) { h.fx.reset(); h.fy.reset(); h.fr.reset(); h.fs.reset(); h.fp.reset(); h.fresh = true; }
      h.fx.min = h.fy.min = 3.2 * Math.exp(-2.6 * this.smooth); h.fx.beta = h.fy.beta = 9 - 8 * this.smooth; h.fx.snap = h.fy.snap = .012;
      h.pinch = h.fp.next(o.pinch, dt); h.off = o.off; h.arm = o.arm; h.palm = o.palm;
      h.rollRaw = h.rollRaw === undefined ? o.roll : h.rollRaw + angDiff(o.roll, h.rollRaw); const ro = h.fr.next(h.rollRaw, dt) - h.roll, rs = rad(3) * this.smooth; h.roll += h.fresh ? ro : Math.sign(ro) * Math.max(0, Math.abs(ro) - rs);
      const w = this.cal ? this.shift(this.cal[k], o.pinch, h.fs.next(h.rollRaw, dt)) : [0, 0]; // a steadied angle, or its noise would be levered out to the tip
      h.rx = o.x + w[0]; h.ry = o.y + w[1]; h.n++; const x = h.fx.next(h.rx, dt), y = h.fy.next(h.ry, dt), sp = Math.hypot(h.fx.dx, h.fy.dx);
      // How restless a hand that is trying to stay still looks to this camera, and a little slack to match: the tip
      // rests until the hand has clearly moved, then follows it exactly.
      if (sp < .08) h.jit += (Math.hypot(h.rx - x, h.ry - y) - h.jit) * Math.min(1, dt * 1.5); const slack = 2 * this.smooth * clamp(h.jit * 1.1, .0012, .0045);
      const ex = x - h.x, ey = y - h.y, e = Math.hypot(ex, ey), go = h.fresh ? 1 : e > slack ? 1 - slack / e : 0; h.fresh = false; h.x += ex * go; h.y += ey * go;

      h.cx = o.cx; h.cy = o.cy; h.lm = o.lm; h.seen = now;
      if (this.cal) { const c = this.cal[k], lo = c.shut + (c.open - c.shut) * .32, hi = c.shut + (c.open - c.shut) * .5; h.closed = h.closed ? h.pinch < hi : h.pinch < lo; }
    }
    this.now = now; if (this.phase) this.calStep(dt);
  }
  // Closing the fingers moves the point between them, and turning the hand swings it round the wrist.
  // Both would drag the instrument off target, so they are measured in calibration and taken back out.
  shift(c, pinch, roll) {
    const g = clamp((pinch - c.shut) / (c.open - c.shut || 1), 0, 1.3), a = -(c.offOpen[0] - c.offShut[0]) * g * c.palm, b = -(c.offOpen[1] - c.offShut[1]) * g * c.palm;
    const C = Math.cos(roll), S = Math.sin(roll), dc = Math.cos(c.home[2]) - C, ds = Math.sin(c.home[2]) - S, [u, v] = c.arm;
    return [a * C - b * S + u * dc - v * ds, a * S + b * C + u * ds + v * dc];
  }
  calStep(dt) {
    const f = this.phase, both = this.now - this.hand.L.seen < 700 && this.now - this.hand.R.seen < 700; if (!both) { f.t = Math.max(0, f.t - dt); return; }
    const L = this.hand.L, R = this.hand.R;
    if (f.i === 0) { // is the picture good enough to work with? Ask for a change, but not for ever
      const t = this.travel, lo = Math.min(L.y, R.y), hi = Math.max(L.y, R.y), p = [L.palm, R.palm], x = [L.x, R.x].map(v => v / this.aspect);
      f.tip = this.light < 40 ? 'It is too dark to follow your hands well. Add light from the front.' : Math.max(...p) > .36 ? 'Move back a little from the camera.' : Math.min(...p) < .09 ? 'Move closer to the camera.' : hi > 1.02 - t * .64 ? 'Lower your hands, or tilt the camera up.' : lo < t * .3 ? 'Raise your hands, or tilt the camera down.' : Math.min(...x) < .07 || Math.max(...x) > .93 ? 'Bring your hands closer together.' : Math.abs(L.x - R.x) < .4 ? 'Hold your hands a little further apart.' : ''; // x is in picture heights
      if (f.tip && (f.asked = (f.asked || 0) + dt) < 7) { f.t = 0; f.s = { L: [], R: [] }; return; } f.tip = '';
    }
    // Each pose has to look right before its timer runs.
    f.wait = f.t < .05 ? (f.wait || 0) + dt : 0;
    if (f.i === 2 && !(L.pinch < f.open.L * .62 && R.pinch < f.open.R * .62)) return;
    if (f.i === 1 && !(L.pinch > .35 && R.pinch > .35)) return;
    f.t += dt; if (f.t > .4) for (const k of 'LR') f.s[k].push([this.hand[k].x, this.hand[k].y, this.hand[k].roll, this.hand[k].pinch, ...this.hand[k].off, this.hand[k].palm, ...this.hand[k].arm]);
    if (f.t < 1.5) return;
    const med = (k, j) => { const a = f.s[k].map(v => v[j]).sort((x, y) => x - y); return a[a.length >> 1]; };
    if (f.i === 0) { const sd = k => { const v = f.s[k].map(q => q[1]); const g = v.slice(1).map((q, j) => Math.abs(q - v[j])).sort((a, b) => a - b); return g[g.length >> 1] || 0; }; this.shaky = Math.max(sd('L'), sd('R')) > .004; }
    if (f.i === 0) f.home = { L: [0, 1, 2, 3].map(j => med('L', j)), R: [0, 1, 2, 3].map(j => med('R', j)) }, f.arm = { L: [med('L', 7), med('L', 8)], R: [med('R', 7), med('R', 8)] };
    if (f.i === 1) { f.open = { L: med('L', 3), R: med('R', 3) }; f.off = { L: [med('L', 4), med('L', 5)], R: [med('R', 4), med('R', 5)] }; }
    if (f.i === 2) {
      this.cal = {}; for (const k of 'LR') {
        const c = this.cal[k] = { home: f.home[k], open: f.open[k], shut: med(k, 3), offOpen: f.off[k], offShut: [med(k, 4), med(k, 5)], palm: med(k, 6), arm: f.arm[k] }, g = clamp((c.home[3] - c.shut) / (c.open - c.shut || 1), 0, 1.3) * c.palm;
        c.arm = [0, 1].map(j => f.arm[k][j] - (c.offOpen[j] - c.offShut[j]) * g); const w = this.shift(c, c.home[3], c.home[2]); // wrist to closed fingertips
        c.home[0] += w[0]; c.home[1] += w[1]; this.hand[k].fx.reset(); this.hand[k].fy.reset(); this.hand[k].fresh = true;
      }
      this.phase = null; this.onCal?.(); return;
    }
    f.i++; f.t = 0; f.wait = 0; f.s = { L: [], R: [] };
  }
  // -> millimetre targets for the current exercise
  read(k, H, now) {
    const h = this.hand[k], c = this.cal?.[k]; if (!c) return null;
    const g = H / this.travel, sx = k === 'R' ? 1 : -1;
    const q = (x, y) => ({ x: sx * H * .24 + (x - c.home[0]) * g, y: -H * .14 + (y - c.home[1]) * g });
    return { live: now - h.seen < 900, raw: { ...q(h.rx, h.ry), n: h.n }, x: sx * H * .24 + (h.x - c.home[0]) * g, y: -H * .14 + (h.y - c.home[1]) * g, roll: clamp(angDiff(h.roll, c.home[2]) * 1.15, -rad(80), rad(80)), closed: h.closed, grip: clamp((h.pinch - c.shut) / (c.open - c.shut || 1), 0, 1) };
  }
}
