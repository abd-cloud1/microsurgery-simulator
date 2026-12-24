// The microscope view: camera, light, background sheet, instruments and a 2D overlay for guides.
// World units are millimetres. x runs right, y runs away from the operator, z runs up to the lens.
import * as T from '../vendor/three.min.js';
import { LOOK } from './theme.js';

export const rad = d => d * Math.PI / 180;
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const damp = (a, b, rate, dt) => lerp(a, b, 1 - Math.exp(-rate * dt));
export const angDiff = (a, b) => { let d = (a - b) % (2 * Math.PI); if (d > Math.PI) d -= 2 * Math.PI; if (d < -Math.PI) d += 2 * Math.PI; return d; };

const TILT = rad(27), FOV = 14;

export class Stage {
  constructor(canvas, overlay) {
    this.canvas = canvas; this.overlay = overlay; this.g = overlay.getContext('2d');
    const r = this.renderer = new T.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    r.outputColorSpace = T.SRGBColorSpace;
    r.toneMapping = T.NeutralToneMapping; r.toneMappingExposure = .94;
    r.shadowMap.enabled = true; r.shadowMap.type = T.PCFShadowMap;
    this.scene = new T.Scene();
    this.scene.environment = studio(r);
    this.scene.environmentIntensity = .55;
    this.cam = new T.PerspectiveCamera(FOV, 1, .5, 900);
    const key = this.key = new T.DirectionalLight(LOOK.key, 2.35);
    key.castShadow = true; key.shadow.mapSize.set(2048, 2048); key.shadow.radius = 5; key.shadow.normalBias = .02;
    this.scene.add(key, key.target, new T.HemisphereLight(0xffffff, LOOK.bounce, .75));
    this.sheet = new T.Mesh(new T.PlaneGeometry(400, 400), new T.MeshPhysicalMaterial({ map: sheetTexture(r), roughness: .7, clearcoat: .12, clearcoatRoughness: .5, envMapIntensity: .25 }));
    this.sheet.receiveShadow = true; this.scene.add(this.sheet);
    this.root = new T.Group(); this.scene.add(this.root);
    this.inst = { L: new Instrument('L'), R: new Instrument('R') };
    this.scene.add(this.inst.L.obj, this.inst.R.obj);
    this.top = 2; this.H = 8; this.H1 = 8; this.focus = 0; this.px = 1;
    this.ray = new T.Raycaster(); this.v = new T.Vector3(); this.place();
  }
  setView(H, focus = 0, snap = false) { this.H1 = H; this.focus = focus; if (snap) this.H = H; this.place(); }
  place() {
    const D = this.H / 2 / Math.tan(rad(FOV / 2));
    this.cam.position.set(0, -D * Math.sin(TILT), this.focus + D * Math.cos(TILT));
    this.cam.up.set(0, 1, 0); this.cam.lookAt(0, 0, this.focus); this.cam.updateMatrixWorld();
    const s = this.H * .9, c = this.key.shadow.camera;
    c.left = c.bottom = -s; c.right = c.top = s; c.near = .1; c.far = this.H * 6; c.updateProjectionMatrix();
    this.key.position.set(-this.H * .9, this.H * 1.1, this.H * 2.4);
    this.key.shadow.normalBias = this.H * .003;
  }
  resize() {
    const w = Math.max(200, this.canvas.clientWidth), d = Math.min(devicePixelRatio || 1, 2), q = Math.min(d, this.top);
    if (this.w === w && this.d === d && this.q === q) return;
    this.w = w; this.d = d; this.q = q;
    this.renderer.setPixelRatio(q); this.renderer.setSize(w, w, false);
    this.overlay.width = this.overlay.height = Math.round(w * d);
  }
  // Watches the frame rate and draws a coarser picture on slow machines. A step that does not help is taken back.
  pace(ms) {
    if (this.settled || ms > 1000) return; const q = this.gaps; q.push(ms); this.span += ms; if (this.span < 1800 || q.length < 6) return;
    const a = q.sort((x, y) => x - y)[q.length >> 1]; this.gaps = []; this.span = 0; // the middle value, so one hitch does not count
    if (this.was && a > this.was.a * .88) { this.detail(this.was.top); this.settled = true; return; }
    if (a < 26 || this.q <= .75) { this.was = null; return; }
    this.was = { a, top: this.top }; this.detail(this.q > 1.5 ? 1.5 : this.q > 1 ? 1 : .75);
  }
  gaps = []; span = 0;
  detail(top) { this.top = top; const s = this.key.shadow, m = top > 1 ? 2048 : 1024; if (s.mapSize.x !== m) { s.mapSize.set(m, m); s.map?.dispose(); s.map = null; } }
  clear() {
    this.root.traverse(o => { o.geometry?.dispose(); if (o.material && !o.material.keep) o.material.dispose(); });
    this.root.clear();
  }
  // screen pixels -> point on the plane z = h
  unproject(px, py, h = 0) {
    this.v.set(px / this.w * 2 - 1, 1 - py / this.w * 2, .5).unproject(this.cam);
    const o = this.cam.position, k = (h - o.z) / (this.v.z - o.z);
    return { x: o.x + (this.v.x - o.x) * k, y: o.y + (this.v.y - o.y) * k };
  }
  // The hand steers a point in the picture, on the plane in focus. along() is that point at height z on the same line of sight,
  // and flat() is the way back, so a tip that climbs over something stays where the eye expects it.
  along(p, z) { const c = this.cam.position, k = (z - c.z) / (this.focus - c.z); return { x: c.x + (p.x - c.x) * k, y: c.y + (p.y - c.y) * k, z }; }
  flat(p) { const c = this.cam.position, k = (this.focus - c.z) / ((p.z || 0) - c.z); return { x: c.x + (p.x - c.x) * k, y: c.y + (p.y - c.y) * k }; }
  project(p) { this.v.set(p.x, p.y, p.z || 0).project(this.cam); return { x: (this.v.x + 1) / 2 * this.w, y: (1 - this.v.y) / 2 * this.w }; }
  begin(dt) {
    this.resize();
    if (Math.abs(this.H - this.H1) > 1e-3) { this.H = damp(this.H, this.H1, 7, dt); this.place(); }
    this.g.setTransform(this.d, 0, 0, this.d, 0, 0); this.g.clearRect(0, 0, this.w, this.w);
    this.mm = this.w / this.H;
  }
  render() { this.renderer.render(this.scene, this.cam); }

  // ---- overlay helpers, all in millimetres ----
  ring(p, r, color, { w = 2, frac = 1, dash, fill } = {}) {
    const g = this.g, c = this.project(p), R = r * this.mm;
    g.beginPath(); g.ellipse(c.x, c.y, R, R * Math.cos(TILT), 0, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * frac);
    g.setLineDash(dash || []); if (fill) { g.fillStyle = fill; g.fill(); }
    if (color) { g.strokeStyle = color; g.lineWidth = w; g.stroke(); } g.setLineDash([]);
  }
  dot(p, px, color, halo) {
    const g = this.g, c = this.project(p);
    if (color === LOOK.go) halo = LOOK.ink; // pale on pale would not show
    if (halo) { g.beginPath(); g.arc(c.x, c.y, px + 2, 0, 7); g.fillStyle = halo; g.fill(); }
    g.beginPath(); g.arc(c.x, c.y, px, 0, 7); g.fillStyle = color; g.fill();
  }
  line(ps, color, w = 2, dash) {
    const g = this.g; g.beginPath();
    ps.forEach((p, i) => { const c = this.project(p); i ? g.lineTo(c.x, c.y) : g.moveTo(c.x, c.y); });
    g.setLineDash(dash || []); g.lineCap = g.lineJoin = 'round'; g.strokeStyle = color; g.lineWidth = w; g.stroke(); g.setLineDash([]);
  }
  arrow(a, b, color, w = 3) {
    this.line([a, b], color, w);
    const p = this.project(a), q = this.project(b), t = Math.atan2(q.y - p.y, q.x - p.x), g = this.g;
    g.beginPath(); for (const s of [-1, 1]) { g.moveTo(q.x, q.y); g.lineTo(q.x - 11 * Math.cos(t + s * .5), q.y - 11 * Math.sin(t + s * .5)); } g.stroke();
  }
  label(p, text, color = LOOK.ink, dy = 0, size = 14) {
    const g = this.g, c = this.project(p); g.font = `600 ${size}px "Barlow Semi Condensed","Arial Narrow",sans-serif`;
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = color; g.fillText(text, c.x, c.y + dy);
  }
}

function studio(renderer) {
  const s = new T.Scene(), box = new T.BoxGeometry();
  const add = (c, i, p, k) => { const m = new T.Mesh(box, new T.MeshBasicMaterial({ color: new T.Color(c).multiplyScalar(i) })); m.position.set(...p); m.scale.set(...k); s.add(m); };
  const room = new T.Mesh(box, new T.MeshBasicMaterial({ color: LOOK.room, side: T.BackSide })); room.scale.setScalar(24); s.add(room);
  add(0xffffff, 9, [0, 0, 10], [7, 7, .2]); add(0xffffff, 5, [-10, 3, 4], [.2, 10, 3]); add(0xe8f4ff, 3.5, [10, -2, 3], [.2, 7, 5]);
  add(LOOK.floor, .8, [0, 0, -11], [22, 22, .2]); add(0xffffff, 2.6, [-6, 11, 2.5], [5, .2, 11]); add(0xffffff, 2.2, [6, 11, 2.5], [5, .2, 11]); add(0xffffff, 1.1, [0, 11.4, 2], [22, .2, 12]);
  const g = new T.PMREMGenerator(renderer), t = g.fromScene(s, .03).texture; g.dispose(); return t;
}

function sheetTexture(renderer) {
  const c = document.createElement('canvas'); c.width = c.height = 1024; const g = c.getContext('2d'), k = 1024 / 10;
  g.fillStyle = LOOK.sheet; g.fillRect(0, 0, 1024, 1024);
  for (let i = 0; i < 5000; i++) { g.fillStyle = `rgba(${LOOK.flecks[Math.random() < .5 ? 0 : 1]},.05)`; g.fillRect(Math.random() * 1024, Math.random() * 1024, 3, 3); }
  for (let i = 0; i <= 10; i++) {
    const big = i % 5 === 0; g.fillStyle = LOOK.grid[big ? 0 : 1]; const w = big ? 4 : 2.5;
    g.fillRect(i * k - w / 2, 0, w, 1024); g.fillRect(0, i * k - w / 2, 1024, w);
  }
  const t = new T.CanvasTexture(c); t.wrapS = t.wrapT = T.RepeatWrapping; t.repeat.set(40, 40); t.colorSpace = T.SRGBColorSpace;
  t.anisotropy = renderer.capabilities.getMaxAnisotropy(); return t;
}

// Smooth solid through a list of cross-sections {x,y,z,w,h}; e sets how square the section is.
export function loft(secs, n = 16, e = .7) {
  const P = [], I = [], f = v => Math.sign(v) * Math.abs(v) ** e;
  secs.forEach(s => { for (let i = 0; i < n; i++) { const a = i / n * 2 * Math.PI; P.push(s.x, s.y + f(Math.cos(a)) * s.w, s.z + f(Math.sin(a)) * s.h); } });
  for (let k = 0; k < secs.length - 1; k++) for (let i = 0; i < n; i++) { const a = k * n + i, b = k * n + (i + 1) % n; I.push(a, b, a + n, b, b + n, a + n); }
  const end = (k, flip) => { const s = secs[k], c = P.length / 3; P.push(s.x, s.y, s.z); for (let i = 0; i < n; i++) { const a = k * n + i, b = k * n + (i + 1) % n; flip ? I.push(c, a, b) : I.push(c, b, a); } };
  end(0, true); end(secs.length - 1, false);
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(P, 3)); g.setIndex(I); g.computeVertexNormals(); return g;
}

// Jeweller's forceps (left) or needle holder (right). Tip at the origin, body along +x.
class Instrument {
  constructor(side) {
    this.side = side; this.obj = new T.Group(); this.tilt = new T.Group(); this.obj.add(this.tilt); this.setKind(side === 'R' ? 'holder' : 'forceps');
  }
  setKind(kind) { // holder, forceps or scissors
    if (this.kind === kind) return; this.kind = kind; this.tilt.clear(); this.blades = null;
    const gold = () => new T.MeshStandardMaterial({ color: LOOK.holder, metalness: 1, roughness: .3 }), steel = () => new T.MeshStandardMaterial({ color: LOOK.forceps, metalness: 1, roughness: .28 });
    const part = (raw, s, mat, at, e) => { const m = new T.Mesh(loft(raw.map(([x, w, h, z, y = 0]) => ({ x, y: s * (w * .98 + y), z, w, h })), 16, e), mat); m.castShadow = m.receiveShadow = true; const piv = new T.Group(); piv.position.x = at; m.position.x = -at; piv.add(m); this.tilt.add(piv); return piv; };
    const mat = kind === 'forceps' ? steel() : gold();
    if (kind === 'scissors') { // short pointed blades on a joint, sprung handles behind it
      const b = steel(); this.blades = [1, -1].map(s => part([[0, .012, .012, s * .012], [.3, .05, .02, s * .018], [1, .085, .026, s * .024], [2.3, .13, .04, s * .03], [2.9, .12, .06, 0]], s, b, 2.4, .8));
      const j = new T.Mesh(new T.CylinderGeometry(.13, .13, .2, 20), mat); j.rotation.x = Math.PI / 2; j.position.set(2.5, 0, .03); j.castShadow = true; this.tilt.add(j);
    }
    this.prongs = [1, -1].map(s => part(kind === 'holder'
      ? [[0, .035, .05, .02], [.05, .062, .085, .01], [.5, .085, .11, -.03], [1.6, .14, .17, -.05], [4, .3, .33, .05], [9, .62, .6, .3], [20, 1.25, 1.1, .5], [45, 1.7, 1.5, .5], [90, 1.9, 1.7, .5]]
      : kind === 'forceps' ? [[0, .018, .028, 0], [.06, .034, .046, 0], [.6, .05, .075, 0], [2, .1, .14, 0], [5, .24, .28, 0], [11, .55, .5, 0], [24, 1.05, .8, 0], [50, 1.5, 1, 0], [90, 1.6, 1.1, 0]]
        : [[2.2, .08, .1, 0], [3, .11, .15, 0], [5.4, .2, .25, 0, .06], [11, .45, .45, 0, .3], [24, .9, .75, 0, .5], [50, 1.4, 1, 0, .3], [90, 1.6, 1.1, 0]], s, mat, 45));
  }
  get rest() { return rad(this.kind === 'holder' ? 35 : 39); } // how steeply it is held when nothing is in the way
  // gap: distance between the tips in mm (before scale). tilt: how steeply it is held
  pose(x, y, z, yaw, gap, scale, tilt = this.rest) {
    this.obj.position.set(x, y, z); this.obj.rotation.z = yaw; this.obj.scale.setScalar(scale);
    this.tilt.rotation.y = -tilt; const g = this.blades ? .04 + gap * .12 : gap;
    if (this.blades) { const a = Math.atan(gap * 1.15 / 2 / 2.4); this.blades[0].rotation.z = -a; this.blades[1].rotation.z = a; }
    this.prongs[0].rotation.z = -g / 2 / 45; this.prongs[1].rotation.z = g / 2 / 45;
  }
}

export { T };
