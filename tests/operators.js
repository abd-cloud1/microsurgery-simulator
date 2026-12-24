// Scripted operators that use the same commands a person's hands produce.
window.makeBot = (id, o = {}) => {
  const { sim } = tenoh, D = () => sim.D, N = () => sim.N, c = {}; for (const k of 'LR') c[k] = { live: true, x: sim.i[k].x, y: sim.i[k].y, roll: 0, closed: false, grip: 1 };
  const V = (o.v || .5), jit = o.jit || 0;
  function* go(k, x, y, v = V) { for (let n = 0; n < 900; n++) { const dx = x - c[k].x, dy = y - c[k].y, d = Math.hypot(dx, dy), s = v * sim.H * .016; if (d <= s) { c[k].x = x; c[k].y = y; return; } c[k].x += dx / d * s; c[k].y += dy / d * s; yield; } }
  function* wait(t) { for (let i = 0; i < t / .016; i++) yield; }
  function* tipTo(k, x, y, nd, v = V) { for (let n = 0; n < 900; n++) { const t = nd ? nd.tip : sim.i[k], dx = x - t.x, dy = y - t.y, d = Math.hypot(dx, dy); if (d < sim.H * (o.webcam !== undefined ? .006 : .0025)) return; const s = Math.min(d * (o.webcam !== undefined ? .06 : .3), v * sim.H * .016); c[k].x += dx / d * s; c[k].y += dy / d * s; yield; } }
  function* jaws(k, on) { c[k].closed = on; yield* wait(o.webcam !== undefined ? .35 : .15); }
  function* regrab(e, k = D()) { const nd = e.needle; yield* jaws(k, false); for (let t = 0; t < 4; t++) { const g = nd.at(nd.showing() || .17); yield* tipTo(k, g.x, g.y); yield* jaws(k, true); if (nd.by) return; yield* jaws(k, false); } }
  function* through(e) { // drive, regrip, draw out
    const nd = e.needle, k = D(), p = nd.pass, ux = Math.cos(p.yaw), uy = Math.sin(p.yaw);
    for (let t = 0; t < 4; t++) {
      for (let n = 0; n < 500 && nd.pass && p.th < p.tc + .75 && !p.stuck; n++) { c[k].x += ux * sim.H * .003; c[k].y += uy * sim.H * .003; yield; }
      if (!nd.pass || nd.showing()) break; yield* jaws(k, false); const g = nd.at(.93); yield* tipTo(k, g.x, g.y); yield* jaws(k, true); p.stuck = false; // not far enough yet: grip further back
    }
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
    *suture() { // any stitched exercise: a vessel, a nerve, a glove or the skin pad, with one pass or two for each stitch
      const e = sim.ex, nd = e.needle, k = D(), n = N(), rest = () => go(n, -e.o * sim.H * .3, sim.H * .12), total = e.cfg.sites.length * e.passes(); yield* rest();
      for (let i = 0; i < total; i++) {
        while (e.tying || e.v.turning) yield; yield* wait(.2); while (e.v.turning) yield; yield* jaws(k, false); yield* wait(.1); const m = nd.at(e.cfg.grip || .57); yield* tipTo(k, m.x, m.y); yield* jaws(k, true);
        const q = e.plan(), side = q.side || e.o, want = e.v.tilt + (side > 0 ? Math.PI : 0) + (o.skew || 0);
        for (let q = 0; q < 200; q++) { const d = Math.atan2(Math.sin(want - nd.yaw), Math.cos(want - nd.yaw)); if (Math.abs(d) < .03) break; c[k].roll += Math.max(-.04, Math.min(.04, d)); yield; }
        const y = q.y + (o.dy || 0) * e.v.half * Math.sin(i * 2.3), g = e.v.gapAt(y) / 2, bite = q.aim * (o.bite || 1), p = e.v.from(side * (g + bite), y);
        yield* tipTo(k, p.x, p.y, nd); for (let q = 0; q < 120 && !nd.pass; q++) yield; if (!nd.pass) { window.botFail = `no entry at pass ${i}: ${e.hint}`; return; }
        if (o.help) { const f = e.v.from(-side * (g + q.aim), y); yield* tipTo(n, f.x, f.y); yield* wait(.3); }
        yield* through(e); if (o.help) yield* rest(); if (!e.pend) { window.botFail = `not through at pass ${i}: ${e.hint}`; return; }
        const u = { x: -Math.cos(e.v.tilt) * side, y: -Math.sin(e.v.tilt) * side }, t = e.thread, far = () => t.leg ? t.pulled > t.need * 1.12 : t.tail < (e.band()[0] + e.band()[1]) / 2;
        for (let q = 0; q < 900 && e.pend && !far(); q++) { c[k].x += u.x * sim.H * .004; c[k].y += u.y * sim.H * .004; yield; } for (let q = 0; q < 200 && e.pend; q++) yield;
        if (e.pend) { window.botFail = `not finished at pass ${i}: tail ${t.tail.toFixed(2)} pulled ${t.pulled.toFixed(2)} of ${t.need.toFixed(2)}`; return; }
      }
    },
    *prep() {
      const e = sim.ex, d = D(), n = N(); while (e.phase === 'trim') {
        const q = e.strands.find(q => !q.cut), p = q.ropes[1].p[13]; yield* jaws(n, false); yield* tipTo(n, p.x, p.y); yield* jaws(n, true); if (e.held !== q) { window.botFail = 'strand not taken: ' + e.hint; return; }
        for (let i = 0; i < 300 && !(q.taut > 1.02); i++) { c[n].x -= q.side * sim.H * .002; yield; } const x = q.side * (e.g / 2 - .1), t = (x - q.root.x) / (q.held.x - q.root.x); yield* tipTo(d, x, q.root.y + (q.held.y - q.root.y) * t); yield* jaws(d, true); if (!q.cut) { window.botFail = `not cut, taut ${q.taut}: ${e.hint}`; return; } yield* jaws(d, false); yield* go(d, e.o * 1.6, -1.9); yield* jaws(n, false);
      }
      while (e.swapAt > 0) yield; while (e.next() >= 0) {
        const m = e.next(), side = m ? 1 : -1, k = m ? 'L' : 'R', z = k === 'L' ? 'R' : 'L'; yield* go(z, z === 'L' ? -2.4 : 2.4, -2.2); yield* jaws(k, false); yield* go(k, 0, 0); while (sim.i[k].off > .5 && Math.abs(c[k].roll) < 1.6) { c[k].roll += (k === 'L' ? -1 : 1) * .03; yield; } yield* jaws(k, true); yield* wait(.2);
        yield* go(k, side * (e.g / 2 + .35), 0, .2); yield* wait(.3); if (!sim.i[k].in) { window.botFail = 'did not go in: ' + e.hint; return; } yield* jaws(k, false); for (let i = 0; i < 200 && !e.got[m]; i++) yield; yield* jaws(k, true); yield* go(k, 0, 0, .3); yield* jaws(k, false); yield* go(k, k === 'L' ? -2.4 : 2.4, -2.2);
      }
    },
    *flow() {
      const e = sim.ex, d = D(), n = N(); while (!e.done) {
        const r = e.round; yield* go(n, e.o * .75, 0); yield* jaws(n, true); yield* go(d, e.o * 1.12, 0); yield* jaws(d, true); if (e.pins.length < 2) { window.botFail = 'pins ' + e.pins.length + ' ' + e.hint; return; } yield* go(d, e.o * 3.2, 0, .2); yield* wait(.3); if (!e.enough()) { window.botFail = 'not emptied ' + e.level; return; }
        yield* jaws(n, false); while (e.phase === 'watch') yield; const open = o.wrong ? e.level < .6 : e.level > .6, q = e.rings().find(q => q.open === open); yield* go(n, q.x, q.y); yield* jaws(n, true); yield* jaws(d, false); yield* jaws(n, false); while (!e.done && e.round === r) yield; yield* wait(.2);
      }
    },
    *nerve() {
      const e = sim.ex, n = N(); let turns = 0; while (!e.lined && turns++ < 6) {
        const w = Math.sign(e.off) * .5, p = e.v.from(e.end * (e.cfg.gap / 2 + .7), w); yield* tipTo(n, p.x, p.y); yield* jaws(n, true); if (!e.grip) { window.botFail = 'end not held: ' + e.hint; return; }
        const ux = -Math.sin(e.v.tilt), uy = Math.cos(e.v.tilt); for (let i = 0; i < 260 && Math.abs(e.off) > .04; i++) { const s = -Math.sign(e.off) * .012; c[n].x += ux * s; c[n].y += uy * s; yield; } yield* wait(1.2); yield* jaws(n, false);
      }
      if (!e.lined) { window.botFail = 'not lined up ' + e.off; return; } yield* S.suture();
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
  const g = (S[id] || S.suture)(); let fin = false;
  return () => { if (!fin) { const r = g.next(); fin = r.done; window.botDone = fin; } const o2 = {}; for (const k of 'LR') o2[k] = { ...c[k], x: c[k].x + (Math.random() - .5) * jit * sim.H, y: c[k].y + (Math.random() - .5) * jit * sim.H }; return o2; };
};
window.runBot = (id, o, max = 400, snaps = []) => { window.__manual = true; window.botFail = null; window.botDone = false; window.loopNote = ''; if (o?.lefty !== undefined) { document.getElementById('lefty').checked = o.lefty; document.getElementById('lefty').onchange(); } tenoh.go(id); window.__bot = null; let b = makeBot(id, o); if (o?.webcam !== undefined) b = viaWebcam(b, o.webcam); if (o?.mouse) b = viaMouse(b); window.__bot = b; let t = 0; while (t < max && !tenoh.sim.ex.done && !window.botFail) { tenoh.step(.016, performance.now()); t += .016; if (window.botDone && !tenoh.sim.ex.done && t > (window.tEnd ??= t + 14)) break; } window.tEnd = undefined; const m = tenoh.sim.metrics, e = tenoh.sim.ex; const r = { id, done: e.done, t: +m.time.toFixed(1), step: e.step, prog: +e.progress().toFixed(2), hint: e.hint, fail: window.botFail, note: window.loopNote, lapses: m.lapses.map(l => l.code + '@' + l.t.toFixed(0)), path: Math.round(m.path), moves: m.moves }; if (e.done) r.rep = e.report(); return r; };
