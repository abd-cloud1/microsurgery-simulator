// Scripted operators that use the same commands a person's hands produce.
window.makeBot = (id, o = {}) => {
  const { sim } = tenoh, D = () => sim.D, N = () => sim.N, c = {}; for (const k of 'LR') c[k] = { live: true, x: sim.i[k].x, y: sim.i[k].y, roll: 0, closed: false, grip: 1 };
  const V = (o.v || .5), jit = o.jit || 0;
  function* go(k, x, y, v = V) { for (let n = 0; n < 900; n++) { const dx = x - c[k].x, dy = y - c[k].y, d = Math.hypot(dx, dy), s = v * sim.H * .016; if (d <= s) { c[k].x = x; c[k].y = y; return; } c[k].x += dx / d * s; c[k].y += dy / d * s; yield; } }
  function* wait(t) { for (let i = 0; i < t / .016; i++) yield; }
  function* tipTo(k, x, y, nd, v = V) { for (let n = 0; n < 900; n++) { const t = nd ? nd.tip : sim.i[k], dx = x - t.x, dy = y - t.y, d = Math.hypot(dx, dy); if (d < sim.H * (o.webcam !== undefined ? .006 : .0025)) return; const s = Math.min(d * (o.webcam !== undefined ? .06 : .3), v * sim.H * .016); c[k].x += dx / d * s; c[k].y += dy / d * s; yield; } }
  function* jaws(k, on) { c[k].closed = on; yield* wait(o.webcam !== undefined ? .35 : .15); }
  function* regrab(e, k = D()) { const nd = e.needle; yield* jaws(k, false); for (let t = 0; t < 4; t++) { const g = nd.at(.17); yield* tipTo(k, g.x, g.y); yield* jaws(k, true); if (nd.by) return; yield* jaws(k, false); } }
  function* through(e) { // drive, regrip, draw out
    const nd = e.needle, k = D(), p = nd.pass, ux = Math.cos(p.yaw), uy = Math.sin(p.yaw);
    for (let n = 0; n < 500 && nd.pass && p.th < p.tc + .75 && !p.stuck; n++) { c[k].x += ux * sim.H * .003; c[k].y += uy * sim.H * .003; yield; }
    yield* regrab(e); for (let n = 0; n < 900 && nd.pass; n++) { c[k].x += ux * sim.H * .004; c[k].y += uy * sim.H * .004; yield; }
  }
  const S = {
    *steady() { const e = sim.ex; for (const k of [D(), N()]) { yield* go(k, e.spots[k].x, e.spots[k].y); while (e.step === (k === D() ? 0 : 1)) yield; } while (e.step === 2) yield; yield* tipTo(D(), e.path[0].x, e.path[0].y); while (!e.on) yield; for (const p of e.path) yield* go(D(), p.x, p.y, .3); yield* tipTo(D(), e.path[120].x, e.path[120].y); yield* wait(.3); },
    *beads() { const e = sim.ex; for (const w of [...e.wells]) { const b = e.beads.find(b => !b.well); yield* tipTo(N(), b.x, b.y); yield* jaws(N(), true); yield* go(N(), -.2 * e.o, -.5); yield* wait(o.webcam !== undefined ? .4 : 0); yield* tipTo(D(), b.x, b.y); yield* jaws(D(), true); yield* jaws(N(), false); yield* tipTo(D(), w.x, w.y); yield* jaws(D(), false); } },
    *clock() {
      const e = sim.ex, nd = e.needle, k = D(); for (const q of e.eyes) {
        yield* jaws(k, false); const g = nd.at(.57); if (nd.state === 'held') { nd.by || 0; } const m = nd.at(.57); yield* tipTo(k, m.x, m.y); yield* jaws(k, true);
        for (let n = 0; n < 200 && !nd.pass; n++) { const d = Math.atan2(Math.sin(q.yaw - nd.yaw), Math.cos(q.yaw - nd.yaw)); if (Math.abs(d) < .03) break; c[k].roll += Math.max(-.04, Math.min(.04, d)); yield; }
        if (!nd.pass) yield* tipTo(k, q.x - Math.cos(q.yaw) * 1, q.y - Math.sin(q.yaw) * 1, nd); for (let n = 0; n < 300 && !nd.pass; n++) { c[k].x += Math.cos(q.yaw) * .03; c[k].y += Math.sin(q.yaw) * .03; yield; }
        if (!nd.pass) { window.botFail = `eye ${e.n} by ${nd.by?.k} u ${nd.u} roll ${c[k].roll} lt ${JSON.stringify(e.lastTip)} ${e.hint}`; return; } yield* through(e); if (e.done) return;
      }
    },
    *suture() {
      const e = sim.ex, nd = e.needle, k = D(), n = N(), g = e.cfg.gap / 2, id = e.ideal; yield* go(n, -e.o * sim.H * .3, sim.H * .12);
      for (let i = 0; i < e.cfg.sites.length; i++) {
        while (e.tying || e.v.turning) yield; yield* wait(.2); while (e.v.turning) yield; yield* jaws(k, false); const m = nd.at(.57); yield* tipTo(k, m.x, m.y); yield* jaws(k, true); const want = e.v.tilt + (e.o > 0 ? Math.PI : 0) + (o.skew || 0);
        for (let q = 0; q < 200; q++) { const d = Math.atan2(Math.sin(want - nd.yaw), Math.cos(want - nd.yaw)); if (Math.abs(d) < .03) break; c[k].roll += Math.max(-.04, Math.min(.04, d)); yield; }
        const y = Math.sin(e.site() + e.v.roll) * e.cfg.R + (o.dy || 0) * e.cfg.R * Math.sin(i * 2.3), bite = id * (o.bite || 1), p = e.v.from(e.o * (g + bite), y);
        yield* tipTo(k, p.x, p.y, nd); for (let q = 0; q < 120 && !nd.pass; q++) yield; if (!nd.pass) { window.botFail = 'no entry ' + e.hint; return; }
        if (o.help) { const f = e.v.from(-e.o * (g + id), y); yield* tipTo(n, f.x, f.y); yield* wait(.3); }
        yield* through(e); if (o.help) yield* go(n, -e.o * sim.H * .3, sim.H * .12);
        const u = { x: -Math.cos(e.v.tilt) * e.o, y: -Math.sin(e.v.tilt) * e.o }; for (let q = 0; q < 900 && e.pend && e.thread.tail > (e.band()[0] + e.band()[1]) / 2; q++) { c[k].x += u.x * sim.H * .004; c[k].y += u.y * sim.H * .004; yield; } for (let q = 0; q < 200 && e.pend; q++) yield;
        if (e.pend) { window.botFail = 'no tie: tail ' + e.thread.tail + ' ' + JSON.stringify(e.band()); return; }
      }
    },
    *knot() {
      const e = sim.ex, d = D(), n = N(); let dir = 1; while (!e.done) {
        const L = e.long.p[22]; yield* jaws(n, false); yield* jaws(d, false); yield* go(d, .2, .1); yield* tipTo(n, e.long.p[22].x, e.long.p[22].y); yield* jaws(n, true); if (e.phase !== 'wind') { window.botFail = 'no grab'; return; }
        let a = Math.atan2(sim.i[n].y - sim.i[d].y, sim.i[n].x - sim.i[d].x); const turns = e.need; for (let q = 0; q < 900 && Math.abs(e.w) < turns * 6.28 - .3; q++) { a += dir * .06; yield* go(n, sim.i[d].x + Math.cos(a) * .9, sim.i[d].y + Math.sin(a) * .9, .9); yield; }
        yield* tipTo(d, e.tail.x, e.tail.y); if (e.loops !== turns) window.loopNote = (window.loopNote || '') + ` loops ${e.loops}/${turns}`; yield* jaws(d, true); if (e.phase !== 'pull') { window.botFail = 'no tail ' + e.phase + ' ' + e.hint; return; }
        const s = Math.sign(sim.i[d].x - sim.i[n].x) || 1; for (let q = 0; q < 500 && e.phase === 'pull' && e.tight < 1; q++) { c[d].x += s * .02; c[n].x -= s * .02; yield; } for (let q = 0; q < 200 && e.phase === 'pull'; q++) yield; if (!o.granny) dir = -dir;
      }
    }
  };
  const g = S[id === 'stitch' || id === 'vessel' ? 'suture' : id](); let fin = false;
  return () => { if (!fin) { const r = g.next(); fin = r.done; window.botDone = fin; } const o2 = {}; for (const k of 'LR') o2[k] = { ...c[k], x: c[k].x + (Math.random() - .5) * jit * sim.H, y: c[k].y + (Math.random() - .5) * jit * sim.H }; return o2; };
};
window.runBot = (id, o, max = 400, snaps = []) => { window.__manual = true; window.botFail = null; window.botDone = false; window.loopNote = ''; if (o?.lefty !== undefined) { document.getElementById('lefty').checked = o.lefty; document.getElementById('lefty').onchange(); } tenoh.go(id); window.__bot = null; let b = makeBot(id, o); if (o?.webcam !== undefined) b = viaWebcam(b, o.webcam); if (o?.mouse) b = viaMouse(b); window.__bot = b; let t = 0; while (t < max && !tenoh.sim.ex.done && !window.botFail) { tenoh.step(.016, performance.now()); t += .016; if (window.botDone && !tenoh.sim.ex.done && t > (window.tEnd ??= t + 14)) break; } window.tEnd = undefined; const m = tenoh.sim.metrics, e = tenoh.sim.ex; const r = { id, done: e.done, t: +m.time.toFixed(1), step: e.step, prog: +e.progress().toFixed(2), hint: e.hint, fail: window.botFail, note: window.loopNote, lapses: m.lapses.map(l => l.code + '@' + l.t.toFixed(0)), path: Math.round(m.path), moves: m.moves }; if (e.done) r.rep = e.report(); return r; };
