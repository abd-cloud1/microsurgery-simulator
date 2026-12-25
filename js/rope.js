// Suture thread: a verlet chain of points with a changing length, drawn as a thin tube.
import { T, damp } from './scene.js';
import { LOOK } from './theme.js';

export class Rope {
  constructor(parent, n, len, radius, color = 0x15161c, scale = 1) {
    this.n = n; this.k = scale; // larger scenes fall at the same speed on screen
    this.len = len; this.r = radius;
    this.p = Array.from({ length: n }, () => ({ x: 0, y: 0, z: 0, a: 0, b: 0, c: 0 }));
    this.pin = [null, null]; this.sides = 6; const m = this.m = (n - 1) * 3 + 1; this.q = Array.from({ length: m }, () => ({ x: 0, y: 0, z: 0 }));
    const g = this.geo = new T.BufferGeometry(), k = this.sides, I = [];
    this.pos = new T.BufferAttribute(new Float32Array(m * k * 3), 3).setUsage(T.DynamicDrawUsage);
    this.nor = new T.BufferAttribute(new Float32Array(m * k * 3), 3).setUsage(T.DynamicDrawUsage);
    g.setAttribute('position', this.pos); g.setAttribute('normal', this.nor);
    for (let i = 0; i < m - 1; i++) for (let j = 0; j < k; j++) { const a = i * k + j, b = i * k + (j + 1) % k; I.push(a, b, a + k, b, b + k, a + k); }
    g.setIndex(I);
    this.mesh = new T.Mesh(g, new T.MeshStandardMaterial({ color, roughness: .35, metalness: 0 }));
    this.mesh.castShadow = true; this.mesh.frustumCulled = false; parent.add(this.mesh);
  }
  lay(fn, exact) { this.p.forEach((q, i) => { const v = fn(i / (this.n - 1)); q.x = q.a = v.x; q.y = q.b = v.y; q.z = q.c = v.z || 0; });
    if (exact) { this.draw(); return; } let l = 0; for (let i = 1; i < this.n; i++) l += Math.hypot(this.p[i].x - this.p[i - 1].x, this.p[i].y - this.p[i - 1].y, this.p[i].z - this.p[i - 1].z);
    const o = this.p[0], k = this.len / (l || 1); for (const q of this.p) { q.x = q.a = o.x + (q.x - o.x) * k; q.y = q.b = o.y + (q.y - o.y) * k; } this.draw(); } // stretch the curve to the thread's length so it starts without kinks
  step(dt, floor) { // fixed steps, so the thread behaves the same on a 60 Hz and a 144 Hz screen
    this.slacken(dt); this.acc = Math.min(.05, (this.acc || 0) + dt); while (this.acc >= 1 / 60) { this.acc -= 1 / 60; this.tick(1 / 60, floor); }
    for (const [k, i] of [[0, 0], [1, this.n - 1]]) if (this.pin[k]) set(this.p[i], this.pin[k]);
    this.draw();
  }
  slacken(dt) { // when it gets room between its two ends, a thread swings out in one wide curve instead of crumpling into small waves
    const [o, e] = this.pin; if (!o || !e) { this.taut = 0; return; } const x = e.x - o.x, y = e.y - o.y, d = Math.hypot(x, y), L = this.len, t = d / L; if (this.taut - t > .1 * dt) this.loose = .35; this.taut = t; if (!(this.loose > 0) || d > L * .93 || d < L * .1) return; this.loose -= dt;
    const u = y / d, v = -x / d, P = this.p, n = this.n - 1, at = P.map(p => (p.x - o.x) * u + (p.y - o.y) * v), sum = at.reduce((a, b) => a + b, 0) / n, side = Math.abs(sum) > .02 * L ? Math.sign(sum) : v < 0 ? 1 : -1, A = .48 * Math.sqrt(L * L - d * d) * side, k = 1 - Math.exp(-14 * dt);
    P.forEach((p, i) => { const s = (A * Math.sin(i / n * Math.PI) - at[i]) * k; p.x += u * s; p.a += u * s; p.y += v * s; p.b += v * s; });
  }
  tick(dt, floor) {
    const P = this.p, n = this.n, L = this.len / (n - 1), sub = 2, h = Math.min(dt, .033) / sub;
    for (let s = 0; s < sub; s++) {
      for (const q of P) {
        const f = floor(q.x, q.y) + this.r, low = q.z <= f + .004 * this.k, k = low ? .55 : .93;
        const vx = (q.x - q.a) * k, vy = (q.y - q.b) * k, vz = (q.z - q.c) * .9;
        q.a = q.x; q.b = q.y; q.c = q.z;
        q.x += vx; q.y += vy; q.z += vz - 26 * h * h * this.len ** .5 * this.k ** .5;
        if (q.z < f) this.out(q, f, floor);
      }
      for (let it = 0; it < 14; it++) {
        if (this.pin[0]) set(P[0], this.pin[0]); if (this.pin[1]) set(P[n - 1], this.pin[1]);
        for (let i = 0; i < n - 1; i++) link(P[i], P[i + 1], L, i === 0 && this.pin[0] ? 0 : 1, i === n - 2 && this.pin[1] ? 0 : 1);
        for (let i = 0; i < n - 2; i++) link(P[i], P[i + 2], L * 1.9, 1, 1, .25); // keeps nylon springy
        for (let i = 0; i < n - 5; i++) link(P[i], P[i + 5], L * 4, 1, 1, .25);
        for (let i = 0; i < n - 14; i++) link(P[i], P[i + 14], L * 8, 1, 1, .05); // and lets small loops open again
      }
      if (this.pin[0]) set(P[0], this.pin[0]); if (this.pin[1]) set(P[n - 1], this.pin[1]);
    }
  }
  out(q, f, floor) { // the shortest way out of the tissue: up from flat ground, sideways from a steep wall. It loses its speed into the tissue, so nothing bounces, and clings to it, so that it lies still on a slope
    const h = this.r * 2, u = (floor(q.x - h, q.y) - floor(q.x + h, q.y)) / (2 * h), v = (floor(q.x, q.y - h) - floor(q.x, q.y + h)) / (2 * h), m = Math.hypot(u, v, 1), x = u / m, y = v / m, z = 1 / m, up = f - floor(q.x, q.y);
    let a = q.x - q.a, b = q.y - q.b, c = q.z - q.c; const s = Math.min(0, a * x + b * y + c * z); a -= s * x; b -= s * y; c -= s * z; const g = Math.max(0, 1 + 1.4 * s / (Math.hypot(a, b, c) || 1)); a *= g; b *= g; c *= g; q.x = q.a + a; q.y = q.b + b; q.z = q.c + c; const d = Math.max(0, floor(q.x, q.y) + up - q.z) * z; q.x += d * x; q.y += d * y; q.z += d * z; q.a = q.x - a; q.b = q.y - b; q.c = q.z - c;
  }
  draw() {
    const S = this.p, P = this.q, n = this.m, last = this.n - 1, k = this.sides;
    for (let i = 0; i < n; i++) { // Catmull-Rom between the simulated points
      const s = Math.min(last - 1, Math.floor(i / 3)), t = i / 3 - s, a = S[Math.max(0, s - 1)], b = S[s], c = S[s + 1], d = S[Math.min(last, s + 2)], t2 = t * t, t3 = t2 * t;
      const w0 = (-t3 + 2 * t2 - t) / 2, w1 = (3 * t3 - 5 * t2 + 2) / 2, w2 = (-3 * t3 + 4 * t2 + t) / 2, w3 = (t3 - t2) / 2, q = P[i];
      q.x = a.x * w0 + b.x * w1 + c.x * w2 + d.x * w3; q.y = a.y * w0 + b.y * w1 + c.y * w2 + d.y * w3; q.z = a.z * w0 + b.z * w1 + c.z * w2 + d.z * w3;
    }
    const A = this.pos.array, N = this.nor.array;
    for (let i = 0; i < n; i++) {
      const u = P[Math.max(0, i - 1)], v = P[Math.min(n - 1, i + 1)];
      let tx = v.x - u.x, ty = v.y - u.y, tz = v.z - u.z; const l = Math.hypot(tx, ty, tz) || 1; tx /= l; ty /= l; tz /= l;
      let ax = -ty, ay = tx, m = Math.hypot(ax, ay); if (m < 1e-3) { ax = 1; ay = 0; m = 1; } ax /= m; ay /= m;
      const bx = -tz * ay, by = tz * ax, bz = tx * ay - ty * ax;
      for (let j = 0; j < k; j++) {
        const a = j / k * 6.28318, c = Math.cos(a), s = Math.sin(a), o = (i * k + j) * 3, nx = ax * c + bx * s, ny = ay * c + by * s, nz = bz * s;
        N[o] = nx; N[o + 1] = ny; N[o + 2] = nz; A[o] = P[i].x + nx * this.r; A[o + 1] = P[i].y + ny * this.r; A[o + 2] = P[i].z + nz * this.r;
      }
    }
    this.pos.needsUpdate = this.nor.needsUpdate = true;
  }
  glow(to, dt) { const m = this.mesh.material; m.emissive.setHex(LOOK.lit); m.emissiveIntensity = dt ? damp(m.emissiveIntensity, to, 16, dt) : to; } // something that lights up can be taken hold of
  nearest(x, y) { let d = 1e9, i = 0; this.p.forEach((q, j) => { const e = Math.hypot(q.x - x, q.y - y); if (e < d) { d = e; i = j; } }); return { d, i, t: i / (this.n - 1) }; }
  remove() { this.mesh.removeFromParent(); this.geo.dispose(); this.mesh.material.dispose(); }
}
function set(q, v) { q.x = v.x; q.y = v.y; q.z = v.z; }
function link(a, b, L, wa, wb, soft) { // soft: only keeps a and b from coming closer than L, with this share of the full force
  const x = b.x - a.x, y = b.y - a.y, z = b.z - a.z, d = Math.hypot(x, y, z) || 1e-6;
  if (soft && d >= L) return; const w = wa + wb; if (!w) return;
  const k = (d - L) / d / w * (soft || 1);
  a.x += x * k * wa; a.y += y * k * wa; a.z += z * k * wa; b.x -= x * k * wb; b.y -= y * k * wb; b.z -= z * k * wb;
}
