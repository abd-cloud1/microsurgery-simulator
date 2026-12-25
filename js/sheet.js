// A flat piece of tissue with a cut in it: a latex glove, or a silicone skin pad in three layers.
// It answers the same questions as the vessel (where is the edge, how high is the surface), so the stitching works on both.
import { T, clamp, lerp, damp, angDiff } from './scene.js';
import { drawn } from './vessel.js';

const NY = 96, SKIN = { top: ['#cf9672', '#e2b08e', '#b9805e'], bands: [[.1, '#c98d69'], [.34, '#e7b7a0'], [.72, '#e6bd55'], [1, '#a5312f']], rough: .62, coat: .12 }, GLOVE = { top: ['#dcc697', '#ead9b2', '#c6ab76'], bands: [[1, '#c3a872']], rough: .5, coat: .25 };
const rgb = h => { const c = new T.Color(h); return [c.r, c.g, c.b]; };

export class Sheet {
  // W, L: half width and half length. slit: half length of the cut. gap: how far it gapes. thick: height of the sheet.
  constructor(sim, { W, L, slit, gap, thick, tilt, skin, spread, aim }) {
    Object.assign(this, { sim, W, L, slit, gap, zc: thick, thick, spread }); this.tilt = this.tiltTo = tilt; this.half = slit * .97; this.near = aim * 1.1; this.focus = thick; this.k = []; this.dent = null; this.dirty = true; this.turning = false;
    const look = skin ? SKIN : GLOVE; this.skin = skin; this.obj = new T.Group(); this.obj.rotation.z = tilt; sim.stage.root.add(this.obj);
    const mat = new T.MeshPhysicalMaterial({ map: surface(skin, look.top), roughness: look.rough, clearcoat: look.coat, clearcoatRoughness: .4, side: T.DoubleSide }), wall = new T.MeshPhysicalMaterial({ vertexColors: true, roughness: .5, clearcoat: .5, clearcoatRoughness: .3, side: T.DoubleSide });
    this.E = Array.from({ length: 25 }, (_, i) => W * (i / 24) ** 2.1); // distance from the cut edge, close together near it
    this.D = []; let d0 = 0; for (const [d, c] of look.bands) { this.D.push([d0, rgb(c)], [(d0 + d) / 2, rgb(c)], [d, rgb(c)]); d0 = d; } // depth in the wall of the cut, with sharp layer borders
    this.sides = [-1, 1].map(side => {
      const top = grid(this.E.length, NY + 1, side > 0), cut = grid(this.D.length, NY + 1, side < 0), uv = []; this.E.forEach(e => { for (let j = 0; j <= NY; j++) uv.push(side * e / (skin ? 26 : 4) + .5, (j / NY * 2 - 1) * L / (skin ? 26 : 4)); });
      top.setAttribute('uv', new T.Float32BufferAttribute(uv, 2)); const col = []; this.D.forEach(([, c]) => { for (let j = 0; j <= NY; j++) col.push(...c); }); cut.setAttribute('color', new T.Float32BufferAttribute(col, 3));
      const a = new T.Mesh(top, mat), b = new T.Mesh(cut, wall); a.castShadow = a.receiveShadow = b.receiveShadow = true; b.castShadow = true; a.frustumCulled = b.frustumCulled = false; this.obj.add(a, b);
      const skirt = grid(this.D.length, 2, side > 0), P = skirt.attributes.position.array, C = []; this.D.forEach(([d, c], i) => { for (let j = 0; j < 2; j++) { P.set([side * W, (j * 2 - 1) * L, thick * (1 - d)], (i * 2 + j) * 3); C.push(...c); } }); skirt.setAttribute('color', new T.Float32BufferAttribute(C, 3)); skirt.computeVertexNormals(); const s = new T.Mesh(skirt, wall); s.castShadow = s.receiveShadow = true; this.obj.add(s);
      return { side, top, cut };
    });
    if (skin) { const f = new T.Mesh(new T.PlaneGeometry(gap * 2, slit * 2.1), new T.MeshPhysicalMaterial({ color: 0x8c2427, roughness: .35, clearcoat: .7 })); f.position.z = thick * .04; f.receiveShadow = true; this.obj.add(f); }
    this.shape();
  }
  to(p) { const c = Math.cos(this.tilt), n = Math.sin(this.tilt); return { s: p.x * c + p.y * n, y: -p.x * n + p.y * c }; }
  from(s, y, z) { const c = Math.cos(this.tilt), n = Math.sin(this.tilt); return { x: s * c - y * n, y: s * n + y * c, z: z ?? this.top(s, y) }; }
  close(y) { let w = 0; for (const t of this.k) w += t.k * Math.exp(-(((y - t.y) / t.w) ** 2)); return Math.min(1, w); }
  gapAt(y) { const q = y / this.slit; return q * q >= 1 ? 0 : this.gap * Math.sqrt(1 - q * q) * (1 - .95 * this.close(y)); }
  top(s, y) { if (Math.abs(s) > this.W || Math.abs(y) > this.L) return 0; const g = this.gapAt(y); return this.thick * (Math.abs(s) < g / 2 - .01 * this.gap && g > this.gap * .25 ? .45 : 1); }
  surf(x, y) { const p = this.to({ x, y }); return this.top(p.s, p.y); }
  clear(x, y, r = 0) { const z = this.surf(x, y); return z && z + r; }
  siteY(site) { return site; }
  angleAt(y) { return y; }
  shape() {
    const { thick: z0, L, gap } = this, d = this.dent, soft = this.W * .4, bump = this.sim.H * .045, rd = this.sim.H * .035;
    for (const { side, top, cut } of this.sides) {
      const P = top.attributes.position.array, Q = cut.attributes.position.array; let o = 0;
      const G = [], K = []; for (let j = 0; j <= NY; j++) { const y = (j / NY * 2 - 1) * L; G.push(this.gapAt(y) / 2); K.push(this.close(y)); }
      for (const e of this.E) for (let j = 0; j <= NY; j++) {
        const y = (j / NY * 2 - 1) * L, s = side * (e + G[j] * Math.exp(-e / soft)); let z = z0 + z0 * (this.skin ? .07 : .15) * K[j] * Math.exp(-((e / bump) ** 2)) - z0 * .05 * (G[j] / gap) * Math.exp(-e / (bump * .5));
        if (d) { const q = Math.hypot(s - d.s, y - d.y) / rd; z -= d.k * this.sim.H * .012 * Math.exp(-q * q); }
        P[o] = s; P[o + 1] = y; P[o + 2] = z; o += 3;
      }
      o = 0; for (const [dep] of this.D) for (let j = 0; j <= NY; j++) { Q[o] = side * G[j] * (1 - .72 * dep); Q[o + 1] = (j / NY * 2 - 1) * L; Q[o + 2] = dep ? z0 * (1 - dep) : P[j * 3 + 2]; if (G[j] < 1e-4) Q[o + 2] = Math.min(Q[o + 2], z0 * .8); o += 3; }
      for (const g of [top, cut]) { g.attributes.position.needsUpdate = true; g.computeVertexNormals(); }
    }
  }
  press(s, y, k) { if (!k && !this.dent) return; this.dent = k ? { s, y, k } : null; this.dirty = true; }
  update(dt) {
    const t = damp(this.tilt, this.tiltTo, 4, dt); this.turning = Math.abs(this.tiltTo - t) > .03; this.tilt = t; this.obj.rotation.z = t;
    if (drawn(this.k, dt)) this.dirty = true; if (this.dirty) { this.shape(); this.dirty = false; }
  }
  // ---- finished stitches. A path is a list of [across, along, height]; the first point and the last dip into the tissue. Those with a knot
  // hand back their parts, so that they can be shown as the knot is tied.
  thread(path, knot) {
    const t = .0046 * this.sim.H, black = new T.MeshStandardMaterial({ color: 0x15161c, roughness: .35 }), z = this.thick * (this.skin ? 1.05 : 1.1), g = new T.Group(), v = ([s, y, h]) => new T.Vector3(s, y, z + h * t), ends = new T.Group(); let m;
    g.add(new T.Mesh(new T.TubeGeometry(new T.CatmullRomCurve3(path.map(v)), 28, t, 8), black), ends);
    if (knot) {
      const c = v(knot); m = new T.Mesh(new T.SphereGeometry(t * 2.5, 14, 10), black); m.position.copy(c); m.scale.set(1.25, 1.1, .8); g.add(m);
      for (const q of [1, -1]) { const L = this.sim.H * .035, e = new T.CatmullRomCurve3([c, new T.Vector3(c.x + q * L * .25, c.y + L * .35, c.z + t * 2), new T.Vector3(c.x + q * L * .7, c.y + L * .95, c.z + t * 1.2)]); ends.add(new T.Mesh(new T.TubeGeometry(e, 10, t * .9, 6), black)); }
    }
    g.traverse(o => { o.castShadow = true; }); this.obj.add(g); return { obj: g, knot: m, ends };
  }
  pull(y, w = this.spread) { const k = { y, k: 0, w }; this.k.push(k); return k; }
  addStitch(r) { const a = r.side * r.in, b = -r.side * r.out; return { ...this.thread([[a, r.y, -2], [a * .86, lerp(r.y, r.yo, .07), 1.6], [0, (r.y + r.yo) / 2, 2.4], [b * .86, lerp(r.y, r.yo, .93), 1.6], [b, r.yo, -2]], [a * .72, lerp(r.y, r.yo, .14), 2.6]), st: this.pull((r.y + r.yo) / 2) }; }
  addVertical(r, q) { // two bites in one line; the thread shows as a short loop on each side of the closed edge
    const a = r.side * r.in, a2 = r.side * q.out, b = -r.side * r.out, b2 = -r.side * q.in, near = this.thread([[a, r.y, -2], [lerp(a, a2, .25), lerp(r.y, q.yo, .25), 1.7], [lerp(a, a2, .75), lerp(r.y, q.yo, .75), 1.7], [a2, q.yo, -2]], [lerp(a, a2, .5), lerp(r.y, q.yo, .5), 2.8]);
    near.obj.add(this.thread([[b, r.yo, -2], [lerp(b, b2, .25), lerp(r.yo, q.y, .25), 1.6], [lerp(b, b2, .75), lerp(r.yo, q.y, .75), 1.6], [b2, q.y, -2]]).obj); return { ...near, st: this.pull((r.y + q.y) / 2) };
  }
  addHorizontal(r, q) { // two bites side by side; the thread lies along the edge on each side
    const a = r.side * r.in, a2 = r.side * q.out, b = -r.side * r.out, b2 = -r.side * q.in, near = this.thread([[a, r.y, -2], [lerp(a, a2, .15), lerp(r.y, q.yo, .15), 1.7], [lerp(a, a2, .85), lerp(r.y, q.yo, .85), 1.7], [a2, q.yo, -2]], [lerp(a, a2, .5), lerp(r.y, q.yo, .5), 2.8]);
    near.obj.add(this.thread([[b, r.yo, -2], [lerp(b, b2, .15), lerp(r.yo, q.y, .15), 1.6], [lerp(b, b2, .85), lerp(r.yo, q.y, .85), 1.6], [b2, q.y, -2]]).obj); return { ...near, st: this.pull((r.y + q.y) / 2) };
  }
  addRun(prev, r, last) { // the slanting part of a running stitch, from the last exit over the edge to this entry
    const a = -prev.side * prev.out, b = r.side * r.in, m = t => [lerp(a, b, t), lerp(prev.yo, r.y, t), 1.6 + 1.2 * Math.sin(t * Math.PI)]; this.thread([[a, prev.yo, -2], m(.12), m(.5), m(.88), [b, r.y, -2]]); const st = this.pull(r.y); return last && { ...this.thread([[-r.side * r.out, r.yo, -2], [-r.side * r.out * .9, r.yo + .3, 1], [-r.side * r.out * .8, r.yo + .5, 1.6]], [-r.side * r.out * .8, r.yo + .5, 2]), st };
  }
}

function grid(rows, cols, flip) {
  const g = new T.BufferGeometry(), I = []; g.setAttribute('position', new T.BufferAttribute(new Float32Array(rows * cols * 3), 3));
  for (let i = 0; i < rows - 1; i++) for (let j = 0; j < cols - 1; j++) { const a = i * cols + j, b = a + cols; flip ? I.push(a, b, a + 1, a + 1, b, b + 1) : I.push(a, a + 1, b, a + 1, b + 1, b); } g.setIndex(I); return g;
}
const made = {};
function surface(skin, [base, light, dark]) { // drawn once for each kind of sheet
  if (made[skin]) return made[skin]; const c = document.createElement('canvas'); c.width = c.height = 1024; const g = c.getContext('2d'); g.fillStyle = base; g.fillRect(0, 0, 1024, 1024);
  for (let i = 0; i < 220; i++) { const x = Math.random() * 1024, y = Math.random() * 1024, r = 30 + Math.random() * 90, q = g.createRadialGradient(x, y, 0, x, y, r); q.addColorStop(0, (Math.random() < .5 ? light : dark) + '2e'); q.addColorStop(1, base + '00'); g.fillStyle = q; g.fillRect(x - r, y - r, 2 * r, 2 * r); }
  if (skin) { g.lineWidth = 1; for (let i = 0; i < 2600; i++) { const x = Math.random() * 1024, y = Math.random() * 1024, a = (Math.random() < .5 ? .6 : -.7) + Math.random() * .3, l = 6 + Math.random() * 12; g.strokeStyle = dark + '3a'; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke(); } for (let i = 0; i < 1800; i++) { g.fillStyle = dark + '55'; g.fillRect(Math.random() * 1024, Math.random() * 1024, 1.6, 1.6); } }
  const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.wrapS = t.wrapT = T.RepeatWrapping; t.anisotropy = 8; return made[skin] = t;
}
