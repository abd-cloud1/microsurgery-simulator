// Puts a scripted operator behind a simulated webcam: its moves become noisy 30 Hz hand landmarks,
// go through calibration and tracking, and only then reach the instruments.
window.viaWebcam = (bot, noise = .002) => {
  const H0 = tenoh.hands.constructor, h = new H0(), { sim } = tenoh, S = .2, A = 4 / 3, base = { R: [.3, .62], L: [.7, .62] }; let now = 1000, n = 0, last;
  const gauss = () => (Math.random() + Math.random() + Math.random() - 1.5) * 1.15;
  const hand = (k, dx, dy, roll, gap) => { const p = Array.from({ length: 21 }, () => null), C = Math.cos(roll), Z = Math.sin(roll), put = (i, a, b) => { const u = a * C - b * Z, v = a * Z + b * C; p[i] = { x: base[k][0] - dx / A + (u * S + gauss() * noise) / A, y: base[k][1] - dy + v * S + gauss() * noise }; }; const m = k === 'R' ? 1 : -1;
    for (let i = 0; i < 21; i++) put(i, 0, -.5); put(0, 0, 0); put(5, .3 * m, -.95); put(9, 0, -1); put(17, -.4 * m, -.85); put(13, -.2 * m, -.95); put(2, .55 * m, -.45); put(4, .5 * m, -1.25); put(8, (.5 - gap * .7) * m, -1.25 - gap * .7); return p; };
  const pair = (r, l) => [hand('R', ...r), hand('L', ...l)], still = (g, s) => { for (let i = 0; i < s * 30; i++) { now += 33.3; h.feed(pair([0, 0, 0, g], [0, 0, 0, g]), .0333, now); } };
  h.calibrate(); still(.6, 1.7); still(1, 1.7); still(.15, 2.2); still(.7, .5); if (!h.ready) throw new Error('calibration did not finish');
  const gap = { L: .8, R: .8 };
  return dt => {
    const c = bot(dt); sim.camera = true;
    if (n++ % 2 === 0) { now += 32; const f = k => { gap[k] += ((c[k].closed ? .15 : .8) - gap[k]) * .45; const g = sim.H / h.travel, s = k === 'R' ? 1 : -1; return [(c[k].x - s * .24 * sim.H) / g, (c[k].y + .14 * sim.H) / g, c[k].roll / 1.15, gap[k]]; }; h.feed(pair(f('R'), f('L')), .032, now); }
    return last = { L: h.read('L', sim.H, now), R: h.read('R', sim.H, now) };
  };
};
