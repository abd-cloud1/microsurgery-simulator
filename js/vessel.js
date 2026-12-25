// A divided vessel or nerve held in an approximator clamp. Walls dimple under the needle and close as stitches are tied.
import { T, rad, clamp, lerp, damp, angDiff } from './scene.js';

const NU = 72, SIN = Array.from({ length: NU + 1 }, (_, j) => Math.sin(j / NU * 2 * Math.PI)), COS = Array.from({ length: NU + 1 }, (_, j) => Math.cos(j / NU * 2 * Math.PI));
function normals(g, rows, side) { // from the neighbours on the grid; round the wall they wrap, so no seam shows
  const P = g.attributes.position.array, N = g.attributes.normal.array, W = NU + 1;
  for (let i = 0, o = 0; i < rows; i++) for (let j = 0; j < W; j++, o += 3) {
    const l = (i * W + (j ? j - 1 : NU - 1)) * 3, r = (i * W + (j < NU ? j + 1 : 1)) * 3, u = (Math.max(0, i - 1) * W + j) * 3, v = (Math.min(rows - 1, i + 1) * W + j) * 3;
    const ax = P[r] - P[l], ay = P[r + 1] - P[l + 1], az = P[r + 2] - P[l + 2], bx = P[v] - P[u], by = P[v + 1] - P[u + 1], bz = P[v + 2] - P[u + 2], x = ay * bz - az * by, y = az * bx - ax * bz, z = ax * by - ay * bx, m = side / (Math.hypot(x, y, z) || 1); N[o] = x * m; N[o + 1] = y * m; N[o + 2] = z * m;
  } g.attributes.normal.needsUpdate = true;
}
export class Vessel {
  constructor(sim, { R, gap, tilt, len, clampAt, nerve = false, clamps = true, rows = 26, pow = 2.2 }) { // rows, pow: how finely the wall is divided along its length
    this.sim = sim; this.R = R; this.gap = gap; this.tilt = tilt; this.zc = R * 1.12; this.roll = 0; this.rollTo = 0; this.stitches = []; this.dirty = true;
    this.dent = null; this.front = -99; this.leaks = []; this.half = R * .93; this.near = R * .4; this.focus = R * 1.6;
    this.obj = new T.Group(); this.obj.rotation.z = tilt; this.obj.position.z = this.zc; sim.stage.root.add(this.obj);
    this.spin = new T.Group(); this.obj.add(this.spin);
    const wall = this.wall = R * .2, tex = nerve ? nerveTexture() : wallTexture(); this.neck = [0, 0]; this.twist = [0, 0]; this.nerve = nerve; // neck: how far each end is dilated. twist: how far each end is rolled about its own length
    this.mat = new T.MeshPhysicalMaterial({ map: tex, vertexColors: true, roughness: .42, clearcoat: .6, clearcoatRoughness: .25, side: T.DoubleSide, sheen: .3, sheenColor: new T.Color(nerve ? 0xfff0d0 : 0xffc0b0) });
    const prof = []; // [distance from cut edge, radius]
    for (let i = 0; i <= rows; i++) prof.push([len * (1 - i / rows) ** pow, R]);
    for (let i = 1; i <= 5; i++) { const a = i / 5 * Math.PI; prof.push([-Math.sin(a) * wall * .3, R - wall / 2 + Math.cos(a) * wall / 2]); }
    for (let i = 1; i <= 6; i++) prof.push([i / 6 * R * 2.4, R - wall]);
    this.prof = prof;
    this.tubes = [-1, 1].map(side => {
      const n = prof.length * (NU + 1), g = new T.BufferGeometry(), uv = [], I = [];
      prof.forEach(([d, r]) => { for (let j = 0; j <= NU; j++) uv.push(d / (R * 6) + (side > 0 ? .5 : 0), j / NU); });
      for (let i = 0; i < prof.length - 1; i++) for (let j = 0; j < NU; j++) { const a = i * (NU + 1) + j, b = a + NU + 1; side > 0 ? I.push(a, a + 1, b, a + 1, b + 1, b) : I.push(a, b, a + 1, a + 1, b, b + 1); }
      g.setAttribute('position', new T.BufferAttribute(new Float32Array(n * 3), 3)); g.setAttribute('color', new T.BufferAttribute(new Float32Array(n * 3).fill(1), 3)); g.setAttribute('normal', new T.BufferAttribute(new Float32Array(n * 3), 3));
      g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2)); g.setIndex(I);
      const m = new T.Mesh(g, this.mat); m.castShadow = m.receiveShadow = true; m.frustumCulled = false; this.spin.add(m); return { side, g };
    });
    this.clampAt = clampAt; this.jaws = []; if (nerve) this.bundles(); if (!clamps) { this.shape(); return; }
    const steel = new T.MeshStandardMaterial({ color: 0x8f979b, metalness: 1, roughness: .35 });
    for (const s of [-1, 1]) for (const top of [0, 1]) {
      const b = new T.Mesh(new T.CylinderGeometry(R * .2, R * .26, R * 5.2, 20), steel); b.scale.x = 1.5; b.position.set(s * clampAt, R * .9, top ? R * 1.02 : -R * .95); b.castShadow = b.receiveShadow = true; this.obj.add(b); if (top) this.jaws.push(b);
    }
    const bar = new T.Mesh(new T.CylinderGeometry(R * .2, R * .2, clampAt * 2 + R, 20), steel); bar.rotation.z = Math.PI / 2; bar.position.set(0, R * 3.3, 0); bar.castShadow = true; this.obj.add(bar);
    this.shape();
  }
  // The cut face of a nerve: fascicles that bulge a little out of their sheath
  bundles() {
    const { R } = this, mat = new T.MeshPhysicalMaterial({ color: 0xf6e3b8, roughness: .45, clearcoat: .5 }), pulp = new T.MeshStandardMaterial({ color: 0xd99a83, roughness: .7 });
    this.faces = [-1, 1].map(side => { const g = new T.Group(); const d = new T.Mesh(new T.CylinderGeometry(R * .84, R * .84, R * .1, 40), pulp); d.rotation.z = Math.PI / 2; g.add(d);
      for (const [a, q, r] of [[0, 0, .24], [.3, .52, .2], [1.3, .55, .24], [2.4, .53, .19], [3.4, .54, .23], [4.4, .52, .2], [5.4, .54, .22]]) { const m = new T.Mesh(new T.SphereGeometry(R * r, 20, 14), mat); m.scale.x = .55; m.position.set(-side * R * .06, Math.sin(a) * q * R, Math.cos(a) * q * R); m.castShadow = true; g.add(m); }
      this.spin.add(g); return { side, g }; });
  }
  // Roll one end about its own length. The surface pattern turns; the shape stays.
  roll1(i, a) {
    this.twist[i] = a; const uv = this.tubes[i].g.attributes.uv, A = uv.array; for (let k = 0; k < A.length / 2; k++) A[k * 2 + 1] = (k % (NU + 1)) / NU + .25 - a / 6.28319; uv.needsUpdate = true; if (this.faces) this.faces[i].g.rotation.x = -a;
  }
  // world <-> vessel frame (s along the vessel, y across it)
  to(p) { const c = Math.cos(this.tilt), n = Math.sin(this.tilt); return { s: p.x * c + p.y * n, y: -p.x * n + p.y * c }; }
  from(s, y, z) { const c = Math.cos(this.tilt), n = Math.sin(this.tilt); return { x: s * c - y * n, y: s * n + y * c, z: z ?? this.top(s, y) }; }
  top(s, y) { return Math.abs(y) < this.R ? this.zc + Math.sqrt(this.R ** 2 - y * y) : 0; }
  surf(x, y) { const p = this.to({ x, y }); return this.top(p.s, p.y); }
  // How high something r thick has to be at x, y to touch nothing: the vessel itself, and the clamp that holds it.
  clear(x, y, r = 0) { const { y: d } = this.to({ x, y }), q = this.R + r; return Math.abs(d) < q ? this.zc + Math.sqrt(q * q - d * d) : 0; }
  rig(x, y, r = 0) {
    if (!this.jaws.length) return 0; const { s, y: d } = this.to({ x, y }), R = this.R, bar = Math.abs(d - R * 3.3) < R * .2 + r && Math.abs(s) < this.clampAt;
    return Math.abs(Math.abs(s) - this.clampAt) < R * .39 + r && d > -R * 1.7 - r && d < R * 3.5 + r ? this.zc + R * 1.28 + r : bar ? this.zc + R * .2 + r : 0;
  }
  siteY(site) { return Math.sin(site + this.roll) * this.R; }
  gapAt() { return this.gap; }
  angleAt(y) { return angDiff(Math.asin(clamp(y / this.R, -1, 1)) - this.roll, 0); } // position round the wall, 0..360, independent of clamp rotation
  close(theta) { let w = 0; for (const t of this.stitches) w += t.k * Math.exp(-((angDiff(theta, t.theta) / .5) ** 2)); return Math.min(1, w); }
  // state(s), when set, says what forceps and blood do to the wall at one place along it. pinch: how near the tips are, slim: how narrow they
  // hold it, empty: how much blood is gone.
  shape() {
    const { R, gap, prof } = this, d = this.dent, warm = [1, 1, 1], red = [.86, .3, .27]; if (this.faces) { const w = Math.min(...[0, 1.57, 3.14, 4.71].map(a => this.close(a))); for (const f of this.faces) f.g.position.x = f.side * (gap / 2 * (1 - .8 * w) + R * .07); }
    const W = NU + 1, wall = SIN.map((_, j) => this.close(j / NU * 6.28319)), swell = 1 + (this.swell || 0) * .06;
    for (const { side, g } of this.tubes) {
      if (this.only && side !== this.only) continue; const P = g.attributes.position.array, C = g.attributes.color.array, wob = SIN.map((_, j) => .02 * Math.sin(j / NU * 18.85 + side)), neck = this.neck[side > 0 ? 1 : 0]; let o = 0;
      for (const [e, r0] of prof) {
        const st = this.state?.(side * (gap / 2 + e)), near = Math.exp(-((e / (R * .9)) ** 2)), k0 = r0 * swell * (1 + .24 * neck * Math.exp(-((Math.max(0, e) / (R * 1.3)) ** 2))), ky = st ? lerp(1 - .14 * st.empty, st.slim, st.pinch) : 1, kz = st ? lerp(1 - .5 * st.empty, 1.04, st.pinch) : 1, f0 = st ? 1 - Math.max(st.empty, st.pinch) : 0;
        for (let j = 0; j < W; j++, o += 3) {
          const w = wall[j]; let r = k0 * (1 + near * (wob[j] - .035 * w)); const s = side * (gap / 2 * (1 - w * near * .96) + e);
          if (d && d.side === side) { const q = Math.hypot(s - d.s, angDiff(j / NU * 6.28319, d.th) * R) / (R * .3); r -= d.k * R * .13 * Math.exp(-q * q); }
          P[o] = s; P[o + 1] = SIN[j] * r * ky; P[o + 2] = COS[j] * r * kz; const f = st ? f0 : clamp((this.front - s) / (R * 1.5), 0, 1); for (let c = 0; c < 3; c++) C[o + c] = lerp(warm[c], red[c], f);
        }
      }
      normals(g, prof.length, side); g.attributes.position.needsUpdate = g.attributes.color.needsUpdate = true;
    }
  }
  press(s, y, k) { const th = this.angleAt(y); if (!k && !this.dent) return; this.dent = k ? { s, th, side: Math.sign(s), k } : null; this.dirty = true; }
  addStitch(st) {
    const { R, gap } = this, g = new T.Group(), black = new T.MeshStandardMaterial({ color: 0x15161c, roughness: .35 }), t = .0046 * this.sim.H;
    const pt = (s, th, h) => new T.Vector3(s, Math.sin(th) * (R + h), Math.cos(th) * (R + h));
    const a = st.side * Math.max(.02, st.in), b = -st.side * Math.max(.02, st.out), m = (a + b) / 2;
    const curve = new T.CatmullRomCurve3([pt(a, st.thIn, -t), pt(a * .8, lerp(st.thIn, st.thOut, .1), t * 1.4), pt(m, st.theta, t * 1.6), pt(b * .8, lerp(st.thIn, st.thOut, .9), t * 1.4), pt(b, st.thOut, -t)]);
    g.add(new T.Mesh(new T.TubeGeometry(curve, 24, t, 8), black));
    const kn = new T.Mesh(new T.SphereGeometry(t * 2.6, 14, 10), black); kn.position.copy(pt(m, st.theta, t * 2.6)); kn.scale.set(1.3, 1, .8); g.add(kn);
    const ends = new T.Group(); g.add(ends); for (const q of [1, -1]) { const c = new T.CatmullRomCurve3([pt(m, st.theta, t * 3), pt(m + q * R * .1, st.theta + .16, t * 6), pt(m + q * R * .17, st.theta + .42, t * 7)]); ends.add(new T.Mesh(new T.TubeGeometry(c, 10, t * .9, 6), black)); }
    g.traverse(o => { o.castShadow = true; }); this.spin.add(g); st.k = 0; this.stitches.push(st); return { obj: g, knot: kn, ends, st };
  }
  update(dt) {
    const r = damp(this.roll, this.rollTo, 4, dt); this.turning = Math.abs(this.rollTo - r) > .03; this.roll = r; this.spin.rotation.x = -r;
    if (drawn(this.stitches, dt)) this.dirty = true;
    if (this.dirty) { this.shape(); this.dirty = false; }
    for (const l of this.leaks) l(dt);
  }
  flow(dt, t) { // blood runs from left to right once the clamps are off
    this.front = -this.clampAt * 1.6 + t * this.clampAt * 2.2; this.swell = clamp(t - .3, 0, 1) * (1 + .35 * Math.sin(t * 7)); this.dirty = true;
    for (const j of this.jaws) { j.position.z = damp(j.position.z, this.R * 2.6, 3, dt); j.position.y = damp(j.position.y, this.R * 3.4, 3, dt); }
  }
  leak(theta) { const th = () => theta + this.roll, R = this.R, y = Math.sin(th()) >= 0 ? 1 : -1; this.leaks.push(bleed(this.sim, R, this.from((Math.random() - .5) * R * .3, y * R * 1.25, .012), () => this.from((Math.random() - .5) * R * .1, Math.sin(th()) * R, this.zc + Math.cos(th()) * R), () => ({ ...this.from(0, Math.sin(th())), z: Math.cos(th()) }))); }
}

// Each stitch draws the edges together until its place in the list is full: all the way, or less while it is being tied. True if one moved.
export function drawn(list, dt) { let on = false; for (const s of list) { const to = s.full ?? 1; if (s.k !== to) { s.k = Math.abs(to - s.k) <= dt * 1.6 ? to : s.k + Math.sign(to - s.k) * dt * 1.6; on = true; } } return on; }

// Blood dripping from a hole. pool: where it collects. at(): the hole. out(): the direction it faces. Returns its own update.
export function bleed(sim, R, pool0, at, out) {
  const n = 26, geo = new T.SphereGeometry(R * .075, 10, 8), mat = new T.MeshPhysicalMaterial({ color: 0xa30d12, roughness: .15, clearcoat: 1 });
  const pool = new T.Mesh(new T.CircleGeometry(1, 40), new T.MeshPhysicalMaterial({ color: 0x8d0a10, roughness: .08, clearcoat: 1 })); pool.position.set(pool0.x, pool0.y, pool0.z); pool.scale.setScalar(.001); pool.receiveShadow = true; sim.stage.root.add(pool);
  const drops = Array.from({ length: n }, () => { const m = new T.Mesh(geo, mat); m.visible = false; m.castShadow = true; sim.stage.root.add(m); return { m, t: -Math.random() * 1.1 }; }); let age = 0;
  return dt => {
    age += dt; pool.scale.setScalar(R * .9 * (1 - Math.exp(-age * .8)));
    for (const d of drops) {
      d.t += dt; if (d.t < 0) continue; if (!d.v || d.t > .7) { d.t = 0; const p = at(), q = out(), sp = R * (2 + Math.random()); d.m.position.set(p.x, p.y, p.z); d.v = { x: q.x * sp + (Math.random() - .5) * R, y: q.y * sp + (Math.random() - .5) * R, z: q.z * sp + R * 1.6 }; d.m.visible = true; }
      d.v.z -= R * 14 * dt; d.m.position.x += d.v.x * dt; d.m.position.y += d.v.y * dt; d.m.position.z = Math.max(.02, d.m.position.z + d.v.z * dt);
    }
  };
}

let nerveTex;
function nerveTexture() { // ivory, with fine fibres along it and small vessels on the surface that show how it was turned
  if (nerveTex) return nerveTex; const c = document.createElement('canvas'); c.width = 1024; c.height = 512; const g = c.getContext('2d'); g.fillStyle = '#f0e0bd'; g.fillRect(0, 0, 1024, 512);
  for (let i = 0; i < 1500; i++) { g.strokeStyle = Math.random() < .5 ? 'rgba(255,250,232,.3)' : 'rgba(196,160,108,.2)'; g.lineWidth = 1 + Math.random() * 1.5; const x = Math.random() * 1024, y = Math.random() * 512, l = 40 + Math.random() * 130; g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + l / 2, y + (Math.random() - .5) * 7, x + l, y); g.stroke(); }
  for (let i = 0; i < 64; i++) { g.fillStyle = 'rgba(255,253,240,.13)'; g.fillRect(i * 16 + 3, 0, 6, 512); } g.lineCap = 'round';
  // u = 0 and u = 512 are the two cut edges, so every line crosses them at the same height
  const line = (y, w, amp, col) => { g.strokeStyle = col; g.lineWidth = w; g.beginPath(); for (let x = 0; x <= 1024; x += 8) { const q = y + amp * Math.sin(x / 512 * Math.PI * 4) + amp * .5 * Math.sin(x / 512 * Math.PI * 10); x ? g.lineTo(x, q) : g.moveTo(x, q); } g.stroke(); };
  line(384, 11, 5, 'rgba(178,34,42,.85)'); line(384, 4, 5, 'rgba(226,90,84,.7)'); line(150, 5, 6, 'rgba(178,34,42,.55)'); line(246, 3.5, 5, 'rgba(178,34,42,.45)');
  const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.wrapS = t.wrapT = T.RepeatWrapping; t.anisotropy = 8; return nerveTex = t;
}

let wallTex; // drawn once and shared by every vessel
export function wallTexture() {
  if (wallTex) return wallTex;
  const c = document.createElement('canvas'); c.width = 1024; c.height = 512; const g = c.getContext('2d');
  g.fillStyle = '#efb3a4'; g.fillRect(0, 0, 1024, 512);
  for (let i = 0; i < 260; i++) { const x = Math.random() * 1024, y = Math.random() * 512, r = 20 + Math.random() * 70, q = g.createRadialGradient(x, y, 0, x, y, r); q.addColorStop(0, Math.random() < .5 ? 'rgba(255,222,208,.22)' : 'rgba(214,112,104,.14)'); q.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = q; g.fillRect(x - r, y - r, 2 * r, 2 * r); }
  g.lineCap = 'round';
  const vein = (x, y, a, w, n) => { for (let i = 0; i < n; i++) { const nx = x + Math.cos(a) * 9, ny = y + Math.sin(a) * 9; g.strokeStyle = 'rgba(176,42,48,.42)'; g.lineWidth = w; g.beginPath(); g.moveTo(x, y); g.lineTo(nx, ny); g.stroke(); x = nx; y = ny; a += (Math.random() - .5) * .5; if (w > .9 && Math.random() < .09) vein(x, y, a + (Math.random() < .5 ? .8 : -.8), w * .6, n * .4); } };
  for (let i = 0; i < 15; i++) vein(Math.random() * 1024, Math.random() * 512, Math.random() < .5 ? .1 : Math.PI, 2.2, 46);
  for (let i = 0; i < 900; i++) { g.strokeStyle = 'rgba(255,240,232,.13)'; g.lineWidth = 1; const x = Math.random() * 1024, y = Math.random() * 512; g.beginPath(); g.moveTo(x, y); g.lineTo(x + (Math.random() - .5) * 8, y + 18 + Math.random() * 30); g.stroke(); }
  const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.wrapS = t.wrapT = T.RepeatWrapping; t.anisotropy = 8; return wallTex = t;
}
