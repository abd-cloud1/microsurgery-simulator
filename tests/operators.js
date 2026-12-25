// Scripted operators that use the same commands a person's hands produce.
window.makeBot = (id, o = {}) => {
  const { sim } = tenoh, D = () => sim.D, N = () => sim.N, c = {}; for (const k of 'LR') c[k] = { live: true, x: sim.i[k].x, y: sim.i[k].y, roll: 0, closed: false, grip: 1 };
  // Everything is judged in the picture, as a person would: flat() is where a point appears.
  const V = (o.v || .5), jit = o.jit || 0, flat = p => tenoh.stage.flat(p), slow = o.webcam !== undefined, miss = () => (Math.random() + Math.random() + Math.random() - 1.5) * 1.15 * (o.err || 0) * sim.H; // err: how badly this operator aims
  function* go(k, x, y, v = V) { for (let n = 0; n < 900; n++) { const dx = x - c[k].x, dy = y - c[k].y, d = Math.hypot(dx, dy), s = v * sim.H * .016; if (d <= s) { c[k].x = x; c[k].y = y; return; } c[k].x += dx / d * s; c[k].y += dy / d * s; yield; } }
  function* wait(t) { for (let i = 0; i < t / .016; i++) yield; }
  // Bring the tip, or the point of a needle in it, to p. With find, p is looked up again as it moves.
  function* aim(k, p, nd, v = V) { const ex = miss(), ey = miss(), at = typeof p === 'function' ? p : () => p; for (let n = 0; n < 900; n++) { const t = flat(nd ? nd.tip : sim.i[k]), q = flat(at()), dx = q.x + ex - t.x, dy = q.y + ey - t.y, d = Math.hypot(dx, dy); if (d < sim.H * (slow ? .006 : .0025)) return; const s = Math.min(d * (slow ? .06 : .3), v * sim.H * .016); c[k].x += dx / d * s; c[k].y += dy / d * s; yield; } }
  function* jaws(k, on) { c[k].closed = on; yield* wait(slow ? .35 : .15); }
  function* regrab(e, k = D()) { const nd = e.needle; yield* jaws(k, false); if (o.ask && e.offer !== undefined) { while (nd.pass && !e.offer) yield; if (o.ask === 'pinch') { const n = N(); yield* aim(n, () => ({ x: e.offer?.x ?? 0, y: e.offer?.y ?? 0, z: tenoh.stage.focus })); yield* jaws(n, true); yield* jaws(n, false); } else e.assist(); while (nd.pass || e.pend) yield; if (o.ask === 'pinch') yield* go(N(), -e.o * sim.H * .3, sim.H * .12); return; } for (let t = 0; t < 6; t++) { yield* aim(k, () => nd.at(nd.showing() || .17)); yield* jaws(k, true); if (nd.by) return; yield* jaws(k, false); } }
  function* through(e) { // drive, regrip, draw out
    const nd = e.needle, k = D(), p = nd.pass, ux = Math.cos(p.yaw), uy = Math.sin(p.yaw);
    for (let t = 0; t < 4; t++) {
      for (let n = 0; n < 500 && nd.pass && p.th < p.tc + .75 && !p.stuck; n++) { c[k].x += ux * sim.H * .003; c[k].y += uy * sim.H * .003; yield; }
      if (!nd.pass || nd.showing()) break; yield* jaws(k, false); yield* aim(k, nd.at(.93)); yield* jaws(k, true); p.stuck = false; // not far enough yet: grip further back
    }
    yield* regrab(e); for (let n = 0; n < 900 && nd.pass; n++) { c[k].x += ux * sim.H * .004; c[k].y += uy * sim.H * .004; yield; }
  }
  function* take(nd, k, u) { for (let t = 0; t < 6; t++) { yield* jaws(k, false); yield* aim(k, () => nd.at(u)); yield* jaws(k, true); if (nd.by) return; } }
  // Tie by hand: the forceps take the long thread and wind it round the needle holder, which then takes the short end. Both draw apart.
  // o.granny: always wind the same way. o.count: turns in each throw. o.first: the direction of the first throw.
  function* tie(e) {
    const h = e.knot, d = D(), n = N(), u = sim.H / 8, over = { ...h.c, x: h.c.x + (e.o || (d === 'R' ? 1 : -1)) * .12 * u }; let tries = 0; yield* jaws(d, false); yield* jaws(n, false);
    while (h.phase !== 'cut') {
      if (tries++ > 9) { window.botFail = `knot not finished: ${h.phase}, ${h.throws.length} throws, ${h.loops} of ${h.need} turns: ${h.hint}`; return; }
      yield* aim(d, over); if (h.phase === 'free') { yield* aim(n, () => h.off.p[Math.min(40, Math.max(4, Math.round(.3 * sim.H / h.off.len * 43)))]); yield* jaws(n, true); if (h.phase === 'free') { yield* jaws(n, false); continue; } }
      const turns = o.count?.[h.throws.length] || h.need, way = o.granny ? 1 : h.way || o.first || 1; let a = Math.atan2(c[n].y - c[d].y, c[n].x - c[d].x);
      for (let q = 0; q < 900 && h.phase === 'wind' && h.w * way < turns * 6.283 - .3; q++) { a += way * .06; yield* go(n, c[d].x + Math.cos(a) * .9 * u, c[d].y + Math.sin(a) * .9 * u, .9); yield; }
      for (let t = 0; t < 4 && h.phase === 'wind'; t++) { yield* aim(d, () => h.grip); yield* jaws(d, true); if (h.phase === 'wind') yield* jaws(d, false); } if (h.phase !== 'pull') continue;
      const p = flat(sim.i[d]), q = flat(sim.i[n]), m = Math.hypot(p.x - q.x, p.y - q.y) || 1, ux = (p.x - q.x) / m, uy = (p.y - q.y) / m, to = o.pull || 1.05; for (let t = 0; t < 700 && h.phase === 'pull' && h.tight < to; t++) { for (const [k, s] of [[d, 1], [n, -1]]) { c[k].x += ux * s * .012 * u; c[k].y += uy * s * .012 * u; } yield; }
      yield* wait(.4); yield* jaws(d, false);
    }
    while (e.knot === h && !e.done) yield; yield* jaws(n, false);
  }
  const S = {
    *steady() { const e = sim.ex; for (const k of [D(), N()]) { yield* go(k, e.spots[k].x, e.spots[k].y); while (e.step === (k === D() ? 0 : 1)) yield; } while (e.step === 2) yield; yield* aim(D(), e.path[0]); while (!e.on) yield; for (const p of e.path) yield* go(D(), p.x, p.y, .3); yield* aim(D(), e.path[120]); yield* wait(.3); },
    *beads() { const e = sim.ex; for (let t = 0; t < 24 && !e.done; t++) { const b = e.beads.find(b => !b.well), w = e.wells.find(w => !w.full), has = k => b.by === sim.i[k]; yield* aim(N(), () => b); yield* jaws(N(), true); if (!has(N())) { yield* jaws(N(), false); yield* wait(.6); continue; } yield* go(N(), -.2 * e.o, -.5); yield* wait(slow ? .4 : 0); for (let q = 0; q < 5 && !has(D()); q++) { yield* jaws(D(), false); yield* aim(D(), () => b); yield* jaws(D(), true); } yield* jaws(N(), false); if (has(D())) yield* aim(D(), { ...w, z: .31 }); yield* jaws(D(), false); } },
    *clock() {
      const e = sim.ex, nd = e.needle, k = D(); for (const q of e.eyes) {
        yield* take(nd, k, .57);
        for (let n = 0; n < 200 && !nd.pass; n++) { const d = Math.atan2(Math.sin(q.yaw - nd.yaw), Math.cos(q.yaw - nd.yaw)); if (Math.abs(d) < .03) break; c[k].roll += Math.max(-.04, Math.min(.04, d)); yield; }
        for (let t = 0; t < 6 && !nd.pass; t++) { yield* aim(k, { x: q.x - Math.cos(q.yaw) * 1.1, y: q.y - Math.sin(q.yaw) * 1.1, z: e.zc }, nd); for (let n = 0; n < 70 && !nd.pass; n++) { c[k].x += Math.cos(q.yaw) * .03; c[k].y += Math.sin(q.yaw) * .03; yield; } }
        if (!nd.pass) { window.botFail = `eye ${e.n} by ${nd.by?.k} u ${nd.u} roll ${c[k].roll} lt ${JSON.stringify(e.lastTip)} ${e.hint}`; return; } yield* through(e); if (e.done) return;
      }
    },
    *suture() { // any stitched exercise: a vessel, a nerve, a glove or the skin pad, with one pass or two for each stitch
      const e = sim.ex, nd = e.needle, k = D(), n = N(), rest = () => go(n, -e.o * sim.H * .3, sim.H * .12), total = e.cfg.sites.length * e.passes(); yield* rest();
      for (let i = 0; i < total; i++) {
        while (e.tying || e.v.turning) yield; yield* wait(.2); while (e.v.turning) yield; yield* take(nd, k, e.cfg.grip || .57);
        const q = e.plan(), side = q.side || e.o, want = e.v.tilt + (side > 0 ? Math.PI : 0) + (o.skew || 0);
        for (let q = 0; q < 200; q++) { const d = Math.atan2(Math.sin(want - nd.yaw), Math.cos(want - nd.yaw)); if (Math.abs(d) < .03) break; c[k].roll += Math.max(-.04, Math.min(.04, d)); yield; }
        const y = q.y + (o.dy || 0) * e.v.half * Math.sin(i * 2.3), g = e.v.gapAt(y) / 2, bite = q.aim * (o.bite || 1), p = e.v.from(side * (g + bite), y);
        for (let t = 0; t < 4 && !nd.pass; t++) { yield* aim(k, p, nd); for (let q = 0; q < 120 && !nd.pass; q++) yield; } if (!nd.pass) { window.botFail = `no entry at pass ${i}: ${e.hint}`; return; }
        if (o.help) { const f = e.v.from(-side * (g + q.aim), y); yield* aim(n, f); yield* wait(.3); }
        yield* through(e); if (o.help) yield* rest(); if (e.recs.length > i) continue; if (!e.pend) { window.botFail = `not through at pass ${i}: ${e.hint}`; return; }
        const u = { x: -Math.cos(e.v.tilt) * side, y: -Math.sin(e.v.tilt) * side }, t = e.thread, far = () => t.leg ? t.pulled > t.need * 1.12 : t.tail < (e.band()[0] + e.band()[1]) / 2;
        for (let q = 0; q < 900 && e.pend && !far(); q++) { c[k].x += u.x * sim.H * .004; c[k].y += u.y * sim.H * .004; yield; } for (let q = 0; q < 200 && e.pend; q++) yield;
        if (e.pend) { window.botFail = `not finished at pass ${i}: tail ${t.tail.toFixed(2)} pulled ${t.pulled.toFixed(2)} of ${t.need.toFixed(2)}`; return; }
        if (e.knot) { yield* tie(e); if (window.botFail) return; if (!e.done) yield* rest(); }
      }
    },
    *prep() {
      const e = sim.ex, d = D(), n = N(); let tries = 0; while (e.phase === 'trim') {
        if (tries++ > 14) { window.botFail = 'strands not trimmed: ' + e.hint; return; }
        const q = e.strands.find(q => !q.cut); yield* jaws(n, false); yield* aim(n, () => q.ropes[1].p[12]); yield* jaws(n, true); if (!e.held) continue; const h = e.held;
        for (let i = 0; i < 300 && !(h.taut > 1.02); i++) { c[n].x -= h.side * sim.H * .002; yield; } yield* wait(.1); const x = h.side * (e.g / 2 - .1), t = (x - h.root.x) / (h.held.x - h.root.x), p = { x, y: h.root.y + (h.held.y - h.root.y) * t, z: h.root.z + (h.held.z - h.root.z) * t };
        yield* aim(d, p); yield* jaws(d, true); yield* jaws(d, false); yield* go(d, e.o * 1.9, -1.9); yield* jaws(n, false);
      }
      while (e.swapAt > 0) yield; while (e.next() >= 0) {
        const m = e.next(), side = m ? 1 : -1, k = m ? 'L' : 'R', z = k === 'L' ? 'R' : 'L', at = x => ({ x, y: 0, z: e.v.zc }); yield* jaws(z, false); yield* go(z, z === 'L' ? -2.4 : 2.4, -2.2); yield* jaws(k, false); yield* aim(k, at(side * .3)); yield* jaws(k, true); yield* wait(.2);
        yield* aim(k, at(side * (e.g / 2 + .45)), null, .25); yield* wait(.3); if (!sim.i[k].in) { window.botFail = 'did not go in: ' + e.hint; return; } yield* jaws(k, false); for (let i = 0; i < 200 && !e.got[m]; i++) yield; yield* jaws(k, true); yield* aim(k, at(0), null, .3); yield* jaws(k, false); yield* go(k, k === 'L' ? -2.4 : 2.4, -2.2);
      }
    },
    *flow() {
      const e = sim.ex, d = D(), n = N(); let tries = 0; while (!e.done) {
        if (tries++ > 9) { window.botFail = 'not emptied: ' + e.hint; return; } const r = e.round, at = u => { const p = flat({ x: e.o * u, y: 0, z: e.v.zc }); return [p.x + miss(), p.y + miss()]; }; yield* jaws(d, false); yield* jaws(n, false); yield* go(d, e.o * 2.2, -1.6); yield* go(n, ...at(.75)); yield* jaws(n, true); yield* go(d, ...at(1.12)); yield* jaws(d, true); if (e.pins.length < 2) continue; yield* go(d, ...at(3.2), .2); yield* wait(.3); if (!e.enough()) continue;
        yield* jaws(n, false); while (e.phase === 'watch') yield; const open = o.wrong ? e.level < .6 : e.level > .6, q = e.rings().find(q => q.open === open); yield* aim(n, q); yield* jaws(n, true); yield* jaws(d, false); yield* jaws(n, false); while (!e.done && e.round === r) yield; yield* wait(.2); tries = 0;
      }
    },
    *nerve() {
      const e = sim.ex, n = N(); let turns = 0; while (!e.lined && turns++ < 6) {
        const w = Math.sign(e.off) * .5; yield* aim(n, e.v.from(e.end * (e.cfg.gap / 2 + .7), w)); yield* jaws(n, true); if (!e.grip) { window.botFail = 'end not held: ' + e.hint; return; }
        const ux = -Math.sin(e.v.tilt), uy = Math.cos(e.v.tilt); for (let i = 0; i < 260 && Math.abs(e.off) > .04; i++) { const s = -Math.sign(e.off) * .012; c[n].x += ux * s; c[n].y += uy * s; yield; } yield* wait(1.2); yield* jaws(n, false);
      }
      if (!e.lined) { window.botFail = 'not lined up ' + e.off; return; } yield* S.suture();
    },
    *knot() { yield* tie(sim.ex); }
  };
  const g = (S[id] || S.suture)(); let fin = false;
  return () => { if (!fin) { const r = g.next(); fin = r.done; window.botDone = fin; } const o2 = {}; for (const k of 'LR') o2[k] = { ...c[k], x: c[k].x + (Math.random() - .5) * jit * sim.H, y: c[k].y + (Math.random() - .5) * jit * sim.H }; return o2; };
};
window.runBot = (id, o, max = 400, snaps = []) => { window.__manual = true; window.botFail = null; window.botDone = false; window.loopNote = ''; if (o?.lefty !== undefined) { document.getElementById('lefty').checked = o.lefty; document.getElementById('lefty').onchange(); } const l = document.querySelector(`[name=level][value="${o?.level || 0}"]`); if (!l.checked) { l.checked = true; l.onchange(); } tenoh.go(id); window.__bot = null; let b = makeBot(id, o); if (o?.webcam !== undefined) b = viaWebcam(b, o.webcam); if (o?.mouse) b = viaMouse(b); window.__bot = b; let t = 0; while (t < max && !tenoh.sim.ex.done && !window.botFail) { tenoh.step(.016, performance.now()); t += .016; if (window.botDone && !tenoh.sim.ex.done && t > (window.tEnd ??= t + 14)) break; } window.tEnd = undefined; const m = tenoh.sim.metrics, e = tenoh.sim.ex; const r = { id, done: e.done, t: +m.time.toFixed(1), step: e.step, prog: +e.progress().toFixed(2), hint: e.hint, fail: window.botFail, note: window.loopNote, lapses: m.lapses.map(l => l.code + '@' + l.t.toFixed(0)), path: Math.round(m.path), moves: m.moves }; if (e.done) r.rep = e.outcome(); return r; };
