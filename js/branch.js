// The end of one vessel joined to an opening in the side of another. The whole assembly turns so that the place
// to be stitched lies in the middle of the view, with the edge across the natural direction of the needle.
import { T, rad, clamp, lerp, damp, angDiff } from './scene.js';
import { wallTexture, bleed, drawn } from './vessel.js';

const NU = 72, NT = 34, A = .68, B = 1.32; // half width and half length of the opening
const smooth = t => t * t * (3 - 2 * t), TAU = Math.PI * 2;
export class Branch {
  constructor(sim, { tilt, o, gap, sites }) {
    Object.assign(this, { sim, tilt, o, gap, sites }); const R = this.R = 1; this.zc = R * 1.12; this.r = .54; this.half = .46; this.near = .34; this.focus = 1.75; this.k = []; this.front = -9; this.lean = this.leanTo = -1; this.leaks = []; this.dent = null; this.i = 0;
    const s = this.pose(0); this.ang = this.angTo = s.ang; this.at = { ...s.at }; this.atTo = s.at; this.turning = false;
    this.obj = new T.Group(); sim.stage.root.add(this.obj); this.main(); this.donor(); this.lips(); this.clamps(); this.shape(); this.place();
  }
  // ---- the outline of the opening. off: distance outwards from the middle of the gap
  edge(f, off = 0) { const nx = Math.cos(f) / A, ny = Math.sin(f) / B, m = Math.hypot(nx, ny); return { x: A * Math.cos(f) + nx / m * off, y: B * Math.sin(f) + ny / m * off, nx: nx / m, ny: ny / m }; }
  lie(x) { return this.zc + Math.sqrt(Math.max(0, this.R ** 2 - x * x)); } // height of the main vessel
  pose(i) { // how the assembly has to lie for site i
    const s = this.sites[i], p = this.edge(s.f), side = this.o * (s.flip ? -1 : 1), n = Math.atan2(p.ny, p.nx); return { ang: this.tilt + (side > 0 ? Math.PI : 0) - n, at: { x: p.x, y: p.y }, side };
  }
  go(i) { const s = this.pose(i); this.i = i; this.angTo = this.ang + angDiff(s.ang, this.ang); this.atTo = s.at; this.leanTo = this.sites[i].lean; this.turning = true; }
  get side() { return this.o * (this.sites[this.i].flip ? -1 : 1); } // the side on which the branch lies in the view
  // ---- frames: s across the edge and y along it, both from the site; assembly: x across the main vessel, y along it
  to(p) { const c = Math.cos(this.tilt), n = Math.sin(this.tilt); return { s: p.x * c + p.y * n, y: -p.x * n + p.y * c }; }
  from(s, y, z) { const c = Math.cos(this.tilt), n = Math.sin(this.tilt); return { x: s * c - y * n, y: s * n + y * c, z: z ?? this.top(s, y) }; }
  local(p) { const c = Math.cos(this.ang), n = Math.sin(this.ang); return { x: p.x * c + p.y * n + this.at.x, y: -p.x * n + p.y * c + this.at.y }; }
  world(p) { const c = Math.cos(this.ang), n = Math.sin(this.ang), x = p.x - this.at.x, y = p.y - this.at.y; return { x: x * c - y * n, y: x * n + y * c, z: p.z }; }
  height(q) {
    const f = Math.atan2(q.y / B, q.x / A), e = this.edge(f), d = (e.x - q.x) * e.nx + (e.y - q.y) * e.ny; if (d <= 0) return Math.max(this.lie(q.x) > this.zc + .01 ? this.lie(q.x) : 0, this.over(q));
    const j = Math.round((f + TAU) / TAU * NU) % NU, P = this.dn.attributes.position.array, W = NU + 1; let z0 = this.lie(q.x), d0 = 0; // climb the wall of the branch until it is as far in as the point asked for
    for (let k = 2; k < NT; k++) { const o = (k * W + j) * 3, dk = (e.x - P[o]) * e.nx + (e.y - P[o + 1]) * e.ny; if (dk >= d) return lerp(z0, P[o + 2], clamp((d - d0) / Math.max(1e-4, dk - d0), 0, 1)); if (dk < d0 - .02) break; z0 = P[o + 2]; d0 = dk; } return Math.max(z0, this.over(q));
  }
  over(q) { let z = 0; for (const c of this.mid) { const d = Math.hypot(q.x - c.x, q.y); if (d < this.r) z = Math.max(z, c.z + Math.sqrt(this.r ** 2 - d * d) * .75); } return z; }
  top(s, y) { return this.height(this.local(this.from(s, y, 0))); }
  surf(x, y) { return this.height(this.local({ x, y })); }
  clear(x, y, r = 0) { const z = this.surf(x, y); return z && z + r; }
  rig(x, y, r = 0) { const q = this.local({ x, y }); return Math.abs(Math.abs(q.y) - 3.15) < this.R * .33 + r && q.x > -this.R * 1.3 - r && q.x < this.R * 2.32 + r ? this.zc + this.R * 1.22 + r : 0; } // the clamps, as in vessel.js
  rise(cur, z) { const s = -cur.side * (cur.gap / 2 + cur.out), y = cur.y + Math.tan(cur.a) * (s - cur.side * (cur.in + cur.gap / 2)); return this.top(s, y) - z; }
  siteY() { return 0; }
  angleAt(y) { const f = this.sites[this.i].f, v = Math.hypot(A * Math.sin(f), B * Math.cos(f)); return f - this.side * y / v; }
  close(f) { let w = 0; const e = this.edge(f); for (const t of this.k) w += t.k * Math.exp(-((Math.hypot(e.x - t.x, e.y - t.y) / .42) ** 2)); return Math.min(1, w); }
  gapF(f) { return this.gap * (1 - .95 * this.close(f)); }
  gapAt(y) { return this.gapF(this.angleAt(y)); }
  // ---- meshes
  main() {
    const { R, zc } = this, L = 9, n = 80, g = new T.CylinderGeometry(R, R, L * 2, n, 60, true), P = g.attributes.position.array, uv = g.attributes.uv.array, hole = [], C = []; // runs along y; seen from above
    for (let i = 0; i < P.length / 3; i++) { const x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2]; uv[i * 2] = y / (R * 6); uv[i * 2 + 1] = Math.atan2(x, z) / TAU + .13; hole.push(...(z > .02 ? [x / 2.4 + .5, y / 4 + .5] : [Math.sign(x) / 2.4 + .5, 0])); C.push(1, 1, 1); P[i * 3 + 2] = z + zc; }
    for (let i = 0; i < g.index.array.length; i += 3) { const t = [0, 1, 2].map(k => g.index.array[i + k]), v = t.map(k => uv[k * 2 + 1]); if (Math.max(...v) - Math.min(...v) > .5) for (const k of t) if (uv[k * 2 + 1] < .5) uv[k * 2 + 1] += 1; }
    g.setAttribute('uv1', new T.Float32BufferAttribute(hole, 2)); g.setAttribute('color', new T.Float32BufferAttribute(C, 3));
    const c = document.createElement('canvas'); c.width = 768; c.height = 1280; const q = c.getContext('2d'); q.fillStyle = '#fff'; q.fillRect(0, 0, 768, 1280); q.fillStyle = '#000'; q.beginPath(); for (let i = 0; i <= 120; i++) { const e = this.edge(i / 120 * TAU, this.gap / 2); q.lineTo((e.x / 2.4 + .5) * 768, (.5 - e.y / 4) * 1280); } q.fill(); const alpha = new T.CanvasTexture(c); alpha.channel = 1; alpha.anisotropy = 8;
    const tex = wallTexture(), base = { map: tex, vertexColors: true, roughness: .42, clearcoat: .6, clearcoatRoughness: .25, side: T.DoubleSide, sheen: .3, sheenColor: new T.Color(0xffc0b0) };
    this.skin = new T.MeshPhysicalMaterial(base); const m = new T.Mesh(g, new T.MeshPhysicalMaterial({ ...base, alphaMap: alpha, alphaTest: .5 })); m.castShadow = m.receiveShadow = true; this.obj.add(m); this.mg = g;
  }
  grid(rows, mat) { const g = new T.BufferGeometry(), I = [], W = NU + 1; g.setAttribute('position', new T.BufferAttribute(new Float32Array(rows * W * 3), 3)); g.setAttribute('color', new T.BufferAttribute(new Float32Array(rows * W * 3).fill(1), 3)); g.setAttribute('uv', new T.BufferAttribute(new Float32Array(rows * W * 2), 2)); for (let i = 0; i < rows - 1; i++) for (let j = 0; j < NU; j++) { const a = i * W + j, b = a + W; I.push(a, a + 1, b, a + 1, b + 1, b); } g.setIndex(I); const m = new T.Mesh(g, mat); m.castShadow = m.receiveShadow = true; m.frustumCulled = false; this.obj.add(m); return g; }
  donor() { this.dn = this.grid(NT, this.skin); }
  lips() { this.lp = this.grid(5, Object.assign(this.skin.clone(), { polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })); }
  clamps() {
    const steel = new T.MeshStandardMaterial({ color: 0x8f979b, metalness: 1, roughness: .35 }); this.jaws = []; const R = this.R;
    for (const y of [-1, 1]) for (const top of [0, 1]) { const b = new T.Mesh(new T.CylinderGeometry(R * .17, R * .22, R * 3.6, 20), steel); b.rotation.z = Math.PI / 2; b.scale.x = 1.5; b.position.set(R * .5, y * 3.15, top ? this.zc + R * 1.0 : this.zc - R * .95); b.castShadow = b.receiveShadow = true; this.obj.add(b); if (top) this.jaws.push(b); }
    for (const y of [-1, 1]) { const b = new T.Mesh(new T.CylinderGeometry(R * .15, R * .15, R * 2.1, 16), steel); b.rotation.x = Math.PI / 2; b.position.set(R * 2.15, y * 3.15, this.zc); b.castShadow = true; this.obj.add(b); }
  }
  path(t) { // centre line of the branch: up out of the opening, then over to one side and down to the sheet
    const l = this.lean, a = 1 - Math.abs(l), z = this.lie(0), P = [[0, z - .05], [.5 * l, z + .34 + .5 * a], [2.1 * l, z + .5 + 1.6 * a], [6.2 * l, this.r * .8 + 6 * a]], u = 1 - t, w = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t], d = [-3 * u * u, 3 * u * u - 6 * u * t, 6 * u * t - 3 * t * t, 3 * t * t];
    let x = 0, y = 0, dx = 0, dz = 0; P.forEach(([px, pz], i) => { x += px * w[i]; y += pz * w[i]; dx += px * d[i]; dz += pz * d[i]; }); const m = Math.hypot(dx, dz) || 1; return { x, z: y, ex: dz / m, ez: -dx / m };
  }
  shape() {
    const W = NU + 1, P = this.dn.attributes.position.array, C = this.dn.attributes.color.array, U = this.dn.attributes.uv.array, Q = this.lp.attributes.position.array, K = this.lp.attributes.color.array, warm = [1, 1, 1], red = [.86, .3, .27]; this.mid = [];
    const G = Array.from({ length: W }, (_, j) => this.gapF(j / NU * TAU)), fillD = clamp((this.front - 6) / 5, 0, 1); let o = 0;
    for (let k = 0; k < NT; k++) {
      const t = k < 2 ? 0 : ((k - 2) / (NT - 3)) ** 1.55, c = this.path(t), w = smooth(clamp(t / .3, 0, 1)), full = clamp((this.front - 1 - t * 9) / 1.5, 0, 1), flat = lerp(.74, 1.02, full), wide = lerp(1.14, 1.04, full); if (k > 1 && k % 2) this.mid.push({ x: c.x, z: c.z });
      for (let j = 0; j <= NU; j++, o += 3) {
        const f = j / NU * TAU, g = G[j] / 2, e = this.edge(f, k === 0 ? -g - .13 : k === 1 ? -g - .06 : -g), z = this.lie(e.x) + (k === 0 ? .1 : k === 1 ? -.015 : .012); let x = e.x, y = e.y, h = z;
        if (w) { const q = this.r * flat * Math.cos(f); x = lerp(x, c.x + c.ex * q, w); y = lerp(y, this.r * wide * Math.sin(f), w); h = lerp(h, c.z + c.ez * q, w); }
        const d = this.dent; if (d) h -= d.k * .11 * Math.exp(-(((x - d.x) ** 2 + (y - d.y) ** 2) / .03));
        P[o] = x; P[o + 1] = y; P[o + 2] = h; const s = k < 2 ? .45 : 1; for (let i = 0; i < 3; i++) C[o + i] = lerp(warm[i], red[i], Math.max(full, 1 - s)) * (k < 2 ? .8 : 1); U[o / 3 * 2] = t * 1.6 + .3; U[o / 3 * 2 + 1] = j / NU;
      }
    }
    o = 0; for (let k = 0; k < 5; k++) for (let j = 0; j <= NU; j++, o += 3) { // the edge of the opening, which comes in to meet the branch as stitches close
      const f = j / NU * TAU, g = G[j] / 2, e = this.edge(f, k === 0 ? this.gap / 2 + .06 : k === 1 ? g + .035 : k === 2 ? g : k === 3 ? g - .02 : g + .02); Q[o] = e.x; Q[o + 1] = e.y; Q[o + 2] = this.lie(e.x) + [.002, .004, .002, -.05, -.2][k]; const s = k < 3 ? 0 : .6, u = clamp((this.front - e.y) / 1.5, 0, 1); for (let i = 0; i < 3; i++) K[o + i] = lerp(1, red[i], Math.max(s, u)); const V = this.lp.attributes.uv.array; V[o / 3 * 2] = e.y / 6; V[o / 3 * 2 + 1] = Math.asin(clamp(e.x, -1, 1)) / TAU + .13;
    }
    const M = this.mg.attributes; if (this.front > -8) { for (let i = 0; i < M.position.count; i++) { const u = clamp((this.front - M.position.getY(i)) / 1.5, 0, 1); M.color.setXYZ(i, lerp(1, red[0], u), lerp(1, red[1], u), lerp(1, red[2], u)); } M.color.needsUpdate = true; }
    for (const g of [this.dn, this.lp]) { for (const a of ['position', 'color', 'uv']) g.attributes[a].needsUpdate = true; g.computeVertexNormals(); const N = g.attributes.normal.array, n = N.length / 3 / W; for (let i = 0; i < n; i++) { const a = i * W * 3, b = a + NU * 3; for (let c = 0; c < 3; c++) N[a + c] = N[b + c] = (N[a + c] + N[b + c]) / 2; } }
  }
  place() { const c = Math.cos(this.ang), n = Math.sin(this.ang); this.obj.rotation.z = this.ang; this.obj.position.set(-(this.at.x * c - this.at.y * n), -(this.at.x * n + this.at.y * c), 0); }
  press(s, y, k) { if (!k && !this.dent) return; const p = this.local(this.from(s, y, 0)); this.dent = k ? { ...p, k } : null; this.dirty = true; }
  addStitch(st) {
    const black = new T.MeshStandardMaterial({ color: 0x15161c, roughness: .35 }), t = .0046 * this.sim.H, a = st.side * st.in, b = -st.side * st.out, ym = (st.y + st.yo) / 2, c = this.edge(st.theta); this.k.push({ x: c.x, y: c.y, k: 1 }); this.shape(); // measured with the edges together
    const pt = (s, y, h) => { const p = this.local(this.from(s, y, 0)); return new T.Vector3(p.x, p.y, this.height(p) + h); }, m = pt(0, ym, t * 1.8), g = new T.Group(); m.z = Math.max(m.z, this.lie(c.x) + t * 1.8);
    g.add(new T.Mesh(new T.TubeGeometry(new T.CatmullRomCurve3([pt(a, st.y, -t), pt(a * .75, lerp(st.y, st.yo, .1), t * 1.5), m, pt(b * .75, lerp(st.y, st.yo, .9), t * 1.5), pt(b, st.yo, -t)]), 24, t, 8), black));
    const kn = new T.Mesh(new T.SphereGeometry(t * 2.6, 14, 10), black); kn.position.copy(m); kn.position.z += t; kn.scale.set(1.2, 1.2, .8); g.add(kn);
    const ends = new T.Group(); g.add(ends); for (const q of [1, -1]) { const u = pt(q * .1, ym + .16, t * 5), w = pt(q * .16, ym + .3, t * 5); ends.add(new T.Mesh(new T.TubeGeometry(new T.CatmullRomCurve3([kn.position.clone(), u, w]), 10, t * .9, 6), black)); }
    g.traverse(q => { q.castShadow = true; }); this.obj.add(g); this.k.at(-1).k = 0; this.dirty = true; return { obj: g, knot: kn, ends, st: this.k.at(-1) };
  }
  update(dt) {
    this.ang = damp(this.ang, this.angTo, 4, dt); this.at.x = damp(this.at.x, this.atTo.x, 4, dt); this.at.y = damp(this.at.y, this.atTo.y, 4, dt); const l = this.lean; this.lean += clamp(this.leanTo - l, -dt * 1.5, dt * 1.5); if (l !== this.lean) this.dirty = true;
    this.turning = Math.abs(this.angTo - this.ang) > .02 || Math.hypot(this.at.x - this.atTo.x, this.at.y - this.atTo.y) > .02 || this.lean !== this.leanTo; this.place();
    if (drawn(this.k, dt)) this.dirty = true; if (this.dirty) { this.dirty = false; this.shape(); } for (const f of this.leaks) f(dt);
  }
  flow(dt, t) { this.front = -5 + t * 5; this.dirty = this.front < 16; for (const j of this.jaws) { j.position.z = damp(j.position.z, 3.4, 3, dt); j.position.x = damp(j.position.x, 4.6, 3, dt); } }
  leak(f) { const e = this.edge(f), out = () => { const c = Math.cos(this.ang), n = Math.sin(this.ang); return { x: e.nx * c - e.ny * n, y: e.nx * n + e.ny * c, z: .5 }; }, far = this.world({ x: e.x + e.nx * 1.5, y: e.y + e.ny * .7, z: .012 }); if (Math.abs(e.nx) < .5) Object.assign(far, this.world({ x: 1.35, y: e.y, z: .012 })); this.leaks.push(bleed(this.sim, .8, far, () => this.world({ x: e.x, y: e.y, z: this.lie(e.x) + .03 }), out)); }
}
