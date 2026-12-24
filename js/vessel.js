// A divided vessel held in an approximator clamp. Walls dimple under the needle and close as stitches are tied.
import { T, rad, clamp, lerp, damp, angDiff } from './scene.js';

const NU = 72;
export class Vessel {
  constructor(sim, { R, gap, tilt, len, clampAt }) {
    this.sim = sim; this.R = R; this.gap = gap; this.tilt = tilt; this.zc = R * 1.12; this.roll = 0; this.rollTo = 0; this.stitches = []; this.dirty = true;
    this.dent = null; this.front = -99; this.leaks = [];
    this.obj = new T.Group(); this.obj.rotation.z = tilt; this.obj.position.z = this.zc; sim.stage.root.add(this.obj);
    this.spin = new T.Group(); this.obj.add(this.spin);
    const wall = this.wall = R * .2, tex = wallTexture();
    this.mat = new T.MeshPhysicalMaterial({ map: tex, vertexColors: true, roughness: .42, clearcoat: .6, clearcoatRoughness: .25, side: T.DoubleSide, sheen: .3, sheenColor: new T.Color(0xffc0b0) });
    const prof = []; // [distance from cut edge, radius]
    for (let i = 0; i <= 26; i++) prof.push([len * (1 - i / 26) ** 2.2, R]);
    for (let i = 1; i <= 5; i++) { const a = i / 5 * Math.PI; prof.push([-Math.sin(a) * wall * .3, R - wall / 2 + Math.cos(a) * wall / 2]); }
    for (let i = 1; i <= 6; i++) prof.push([i / 6 * R * 2.4, R - wall]);
    this.prof = prof;
    this.tubes = [-1, 1].map(side => {
      const n = prof.length * (NU + 1), g = new T.BufferGeometry(), uv = [], I = [];
      prof.forEach(([d, r]) => { for (let j = 0; j <= NU; j++) uv.push(d / (R * 6) + (side > 0 ? .5 : 0), j / NU); });
      for (let i = 0; i < prof.length - 1; i++) for (let j = 0; j < NU; j++) { const a = i * (NU + 1) + j, b = a + NU + 1; side > 0 ? I.push(a, b, a + 1, a + 1, b, b + 1) : I.push(a, a + 1, b, a + 1, b + 1, b); }
      g.setAttribute('position', new T.BufferAttribute(new Float32Array(n * 3), 3)); g.setAttribute('color', new T.BufferAttribute(new Float32Array(n * 3).fill(1), 3));
      g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2)); g.setIndex(I);
      const m = new T.Mesh(g, this.mat); m.castShadow = m.receiveShadow = true; m.frustumCulled = false; this.spin.add(m); return { side, g };
    });
    this.clampAt = clampAt; this.jaws = [];
    const steel = new T.MeshStandardMaterial({ color: 0x8f979b, metalness: 1, roughness: .35 });
    for (const s of [-1, 1]) for (const top of [0, 1]) {
      const b = new T.Mesh(new T.CylinderGeometry(R * .2, R * .26, R * 5.2, 20), steel); b.scale.x = 1.5; b.position.set(s * clampAt, R * .9, top ? R * 1.02 : -R * .95); b.castShadow = b.receiveShadow = true; this.obj.add(b); if (top) this.jaws.push(b);
    }
    const bar = new T.Mesh(new T.CylinderGeometry(R * .2, R * .2, clampAt * 2 + R, 20), steel); bar.rotation.z = Math.PI / 2; bar.position.set(0, R * 3.3, 0); bar.castShadow = true; this.obj.add(bar);
    this.shape();
  }
  // world <-> vessel frame (s along the vessel, y across it)
  to(p) { const c = Math.cos(this.tilt), n = Math.sin(this.tilt); return { s: p.x * c + p.y * n, y: -p.x * n + p.y * c }; }
  from(s, y, z) { const c = Math.cos(this.tilt), n = Math.sin(this.tilt); return { x: s * c - y * n, y: s * n + y * c, z: z ?? this.top(s, y) }; }
  top(s, y) { return Math.abs(y) < this.R ? this.zc + Math.sqrt(this.R ** 2 - y * y) : 0; }
  surf(x, y) { const p = this.to({ x, y }); return this.top(p.s, p.y); }
  angleAt(y) { return angDiff(Math.asin(clamp(y / this.R, -1, 1)) - this.roll, 0); } // position round the wall, 0..360, independent of clamp rotation
  close(theta) { let w = 0; for (const t of this.stitches) w += t.k * Math.exp(-((angDiff(theta, t.theta) / .5) ** 2)); return Math.min(1, w); }
  shape() {
    const { R, gap, prof } = this, d = this.dent, warm = [1, 1, 1], red = [.86, .3, .27];
    for (const { side, g } of this.tubes) {
      const P = g.attributes.position.array, C = g.attributes.color.array; let o = 0;
      for (const [e, r0] of prof) for (let j = 0; j <= NU; j++) {
        const th = j / NU * 2 * Math.PI, w = this.close(th), near = Math.exp(-((e / (R * .9)) ** 2));
        let r = r0 * (1 - .035 * near * w + .02 * Math.sin(th * 3 + side) * near) * (1 + (this.swell || 0) * .06), s = side * (gap / 2 * (1 - w * near * .96) + e);
        if (d && d.side === side) { const q = Math.hypot(s - d.s, angDiff(th, d.th) * R) / (R * .3); r -= d.k * R * .13 * Math.exp(-q * q); }
        P[o] = s; P[o + 1] = Math.sin(th) * r; P[o + 2] = Math.cos(th) * r;
        const f = clamp((this.front - s) / (R * 1.5), 0, 1); for (let c = 0; c < 3; c++) C[o + c] = lerp(warm[c], red[c], f); o += 3;
      }
      g.attributes.position.needsUpdate = g.attributes.color.needsUpdate = true; g.computeVertexNormals();
      const N = g.attributes.normal.array; // hide the seam where the wall wraps round
      for (let i = 0; i < prof.length; i++) { const a = i * (NU + 1) * 3, b = a + NU * 3; for (let c = 0; c < 3; c++) N[a + c] = N[b + c] = (N[a + c] + N[b + c]) / 2; }
      g.computeBoundingSphere();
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
    for (const q of [1, -1]) { const c = new T.CatmullRomCurve3([pt(m, st.theta, t * 3), pt(m + q * R * .1, st.theta + .16, t * 6), pt(m + q * R * .17, st.theta + .42, t * 7)]); g.add(new T.Mesh(new T.TubeGeometry(c, 10, t * .9, 6), black)); }
    g.traverse(o => { o.castShadow = true; }); this.spin.add(g); st.k = 0; this.stitches.push(st);
  }
  update(dt) {
    const r = damp(this.roll, this.rollTo, 4, dt); this.turning = Math.abs(this.rollTo - r) > .03; this.roll = r; this.spin.rotation.x = -r;
    for (const s of this.stitches) if (s.k < 1) { s.k = Math.min(1, s.k + dt * 1.6); this.dirty = true; }
    if (this.dirty) { this.shape(); this.dirty = false; }
    for (const l of this.leaks) l(dt);
  }
  openClamps() { this.lift = true; }
  flow(dt, t) { // blood runs from left to right once the clamps are off
    this.front = -this.clampAt * 1.6 + t * this.clampAt * 2.2; this.swell = clamp(t - .3, 0, 1) * (1 + .35 * Math.sin(t * 7)); this.dirty = true;
    for (const j of this.jaws) { j.position.z = damp(j.position.z, this.R * 2.6, 3, dt); j.position.y = damp(j.position.y, this.R * 3.4, 3, dt); }
  }
  leak(theta) {
    const R = this.R, n = 26, geo = new T.SphereGeometry(R * .075, 10, 8), mat = new T.MeshPhysicalMaterial({ color: 0xa30d12, roughness: .15, clearcoat: 1 });
    const pool = new T.Mesh(new T.CircleGeometry(1, 40), new T.MeshPhysicalMaterial({ color: 0x8d0a10, roughness: .08, clearcoat: 1 }));
    const y0 = Math.sin(theta + this.roll) >= 0 ? 1 : -1, c = this.from((Math.random() - .5) * R * .3, y0 * R * 1.25, .012); pool.position.set(c.x, c.y, c.z); pool.scale.setScalar(.001); pool.receiveShadow = true; this.sim.stage.root.add(pool);
    const drops = Array.from({ length: n }, () => { const m = new T.Mesh(geo, mat); m.visible = false; m.castShadow = true; this.sim.stage.root.add(m); return { m, t: -Math.random() * 1.1 }; }); let age = 0;
    this.leaks.push(dt => {
      age += dt; pool.scale.setScalar(R * .9 * (1 - Math.exp(-age * .8))); const th = theta + this.roll;
      for (const d of drops) {
        d.t += dt; if (d.t < 0) continue; if (!d.v || d.t > .7) { d.t = 0; const p = this.from((Math.random() - .5) * R * .1, Math.sin(th) * R, this.zc + Math.cos(th) * R); d.m.position.set(p.x, p.y, p.z); const q = this.from(0, Math.sin(th)), sp = R * (2 + Math.random()); d.v = { x: q.x * sp + (Math.random() - .5) * R, y: q.y * sp + (Math.random() - .5) * R, z: Math.cos(th) * sp + R * 1.6 }; d.m.visible = true; }
        d.v.z -= R * 14 * dt; d.m.position.x += d.v.x * dt; d.m.position.y += d.v.y * dt; d.m.position.z = Math.max(.02, d.m.position.z + d.v.z * dt);
      }
    });
  }
}

let wallTex; // drawn once and shared by every vessel
function wallTexture() {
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
