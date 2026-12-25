// Plays every exercise with a scripted operator, right- and left-handed,
// through real mouse and key events and through simulated webcam hands, and fails if one cannot be finished or does not show and save its result.
// Then ties every knot by hand at the two harder levels, and some wrong on purpose. Then checks a dropped needle, the button that draws the needle out,
// that instruments stay out of the tissue and glide over it calmly, the choice of level, and the two menus.
// Needs Playwright (npm i --no-save playwright) and the site running (npm start). Run: node tests/play.mjs
import { chromium } from 'playwright'; import fs from 'node:fs';
const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] }), p = await b.newPage(); let bad = 0;
const say = (good, ...t) => { if (!good) bad++; console.log(good ? 'ok  ' : 'FAIL', ...t); };
p.on('pageerror', e => { bad++; console.log(e.message); });
await p.goto(process.env.URL || 'http://localhost:8123/'); await p.waitForFunction(() => window.tenoh); for (const f of ['operators.js', 'webcam.js', 'mouse.js']) await p.evaluate(fs.readFileSync(new URL(f, import.meta.url), 'utf8'));
const ids = process.argv[2]?.split(',') || await p.evaluate(() => [...document.querySelectorAll('[data-id]')].map(b => b.dataset.id)), needles = ids.filter(i => !['steady', 'beads', 'knot', 'prep', 'flow'].includes(i)); // or name some: node tests/play.mjs stitch,knot
for (const how of ['mouse', 'webcam']) for (const lefty of [false, true]) for (const id of ids) {
  const r = await p.evaluate(([id, o]) => runBot(id, o), [id, how === 'mouse' ? { lefty, mouse: true } : { lefty, webcam: .003 }]); r.done &&= await p.evaluate(id => !document.getElementById('result').hidden && JSON.parse(localStorage.getItem('tenoh.log')).at(-1).id === id, id); say(r.done, id, lefty ? 'left' : 'right', how, `${r.t}s`, r.lapses.join(' '), r.fail || '');
}
// At the two harder levels every knot is tied by hand, and has to come out square.
const tied = await p.evaluate(async ids => (await import('./js/list.js')).EXERCISES.filter(e => e.tied && ids.includes(e.id)).map(e => e.id), ids), tie = (id, o) => p.evaluate(([id, o]) => { const r = runBot(id, o), e = tenoh.sim.ex; return { ...r, names: (e.knots || [e.knot.result]).map(k => k.name), kept: JSON.parse(localStorage.getItem('tenoh.log')).at(-1) }; }, [id, o]);
for (const level of [1, 2]) for (const how of ['mouse', 'webcam']) for (const id of tied) {
  const lefty = (level === 1) === (how === 'webcam'), r = await tie(id, { level, lefty, ...(how === 'mouse' ? { mouse: true } : { webcam: .003 }) }); say(r.done && r.names.length && r.names.every(n => n === 'Square') && r.kept.id === id && r.kept.level === level, 'tied by hand', id, `level ${level}`, lefty ? 'left' : 'right', how, `${r.t}s`, `${r.names.length} knots`, r.lapses.join(' '), r.fail || '');
}
// Without guidance a knot can go wrong. It has to be called what it is.
if (tied.includes('knot')) for (const [o, name, lapse] of [[{ granny: true }, 'Granny', 'granny'], [{ count: [1, 1, 1] }, 'Single first throw', 'count'], [{ count: [2, 2, 1] }, 'Extra turn', 'count'], [{ pull: 1.7 }, 'Too tight', 'strangle']]) {
  const r = await tie('knot', { level: 2, lefty: false, mouse: true, ...o }); say(r.done && r.names[0] === name && r.lapses.some(l => l.startsWith(lapse)), 'wrong knot', name, r.names.join(), r.lapses.join(' '), r.fail || '');
}
// Drawing the needle out can be left to the button, or to a pinch on it.
for (const [ask, o] of [['press', { ask: true }], ['pinch', { ask: 'pinch', webcam: .003 }]]) for (const id of needles) {
  const r = await p.evaluate(([id, o]) => { const r = runBot(id, { lefty: false, ...o }); return { ...r, told: /Drawn out for you/.test(document.getElementById('result').textContent), help: tenoh.sim.ex.helped }; }, [id, o]); say(r.done && r.help > 0 && r.told, 'drawn out by', ask, id, `${r.help} times`, r.lapses.join(' '), r.fail || '');
}
// A needle that is let go must lie flat, inside the view, and be easy to take again.
for (const id of needles) for (const far of [0, .55]) {
  const r = await p.evaluate(([id, far]) => {
    document.getElementById('lefty').checked = false; document.getElementById('lefty').onchange(); window.__manual = true; tenoh.go(id); const s = tenoh.sim, f = tenoh.stage, nd = s.ex.needle, at = f.flat(nd.at(.57)), c = { L: { live: true, x: -.4 * s.H, y: .3 * s.H, roll: 0, closed: false, grip: 1 }, R: { live: true, x: at.x, y: at.y, roll: 0, closed: false, grip: 1 } };
    window.__bot = () => ({ L: { ...c.L }, R: { ...c.R } }); let t = 0; const run = n => { for (let i = 0; i < n; i++) tenoh.step(.016, t += 16); };
    s.ex.lined = true; run(20); c.R.closed = true; run(20); const first = nd.by?.k === 'R'; c.R.x = far * s.H; c.R.y = 0; run(40); c.R.closed = false; run(60); const m = f.flat(nd.seen(.5)), flat = Math.abs(nd.seen(0).z - nd.seen(1).z) < .05 * s.H, seen = Math.hypot(m.x, m.y) < s.H * .45;
    const g = f.flat(nd.at(.57)); c.R.x = g.x; c.R.y = g.y; run(20); c.R.closed = true; run(20); return { first, flat, seen, again: nd.by?.k === 'R' };
  }, [id, far]); const good = r.first && r.flat && r.seen && r.again; say(good, 'dropped needle', id, far ? 'at the edge' : 'in the middle', good ? '' : JSON.stringify(r));
}
// Both instruments sweep over the whole view. The tip has to stay where the hand is, and never sink into what lies under it.
for (const id of ids) {
  const r = await p.evaluate(id => {
    window.__manual = true; tenoh.go(id); const { stage, sim } = tenoh, H = sim.H, home = k => ({ live: true, x: (k === 'L' ? -.46 : .46) * H, y: -.4 * H, roll: 0, closed: false, grip: 1 }), c = { L: home('L'), R: home('R') }; let off = 0, deep = 0, t = 0; window.__bot = () => ({ L: { ...c.L }, R: { ...c.R } });
    for (const k of 'LR') {
      for (const x of [-.32, -.2, -.1, -.03, .03, .1, .2, .32]) for (let y = -.36; y < .37; y += .015) {
        c[k].x = x * H; c[k].y = y * H; for (let n = 0; n < 7; n++) tenoh.step(.016, t += 16); const i = sim.i[k], f = stage.flat(i), a = i.yaw + i.aim, w = sim.ex.astride ? i.gap * sim.k / 2 : 0; if (!sim.ex.astride) off = Math.max(off, Math.hypot(f.x - c[k].x, f.y - c[k].y) / H); // open forceps settle astride the vessel, so there each jaw counts
        for (const s of [-w, w]) deep = Math.max(deep, ((sim.ex.solid?.(i.x - Math.sin(a) * s, i.y + Math.cos(a) * s) ?? 0) - i.z) / H);
      } c[k] = home(k);
    } window.__bot = null; return { off, deep };
  }, id); say(r.off < .005 && r.deep < .005, 'stays out of the tissue', id, `${(r.off * 100).toFixed(1)}% off the hand, ${(r.deep * 100).toFixed(1)}% deep`);
}
// Two hands wander over the whole view, opening and closing. No part of an instrument that holds nothing but the needle may cut into tissue or a clamp, and none may swing up or jump in the picture.
for (const id of ids) {
  const r = await p.evaluate(id => {
    window.__manual = true; tenoh.go(id); const { stage, sim } = tenoh, { H, ex } = sim, was = {}, h = {}, m = { deep: 0, swing: 0, jump: 0 }; let seed = 7, t = 0; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;
    for (const k of 'LR') h[k] = { x: (k === 'R' ? .24 : -.24) * H, y: -.14 * H, t: 1, next: 1 + rnd(), closed: false };
    window.__bot = () => { const c = {}; for (const k of 'LR') { const q = h[k]; if (q.t >= 1) { const a = rnd() * 6.28, d = Math.sqrt(rnd()) * .46 * H; q.from = [q.x, q.y]; q.to = [Math.cos(a) * d, Math.sin(a) * d]; q.T = Math.max(.25, Math.hypot(q.to[0] - q.x, q.to[1] - q.y) / H / (.3 + rnd() * .9)); q.t = 0; } q.t = Math.min(1, q.t + .016 / q.T); const e = q.t ** 3 * (10 - 15 * q.t + 6 * q.t ** 2); q.x = q.from[0] + (q.to[0] - q.from[0]) * e; q.y = q.from[1] + (q.to[1] - q.from[1]) * e; if ((q.next -= .016) < 0) { q.closed = !q.closed; q.next = .4 + rnd() * 1.5; } c[k] = { live: true, x: q.x, y: q.y, roll: 0, closed: q.closed, grip: 1 }; } return c; };
    for (let n = 0; n < 1900 && !ex.done; n++) { tenoh.step(.016, t += 16); for (const k of 'LR') {
      const i = sim.i[k], s = i.slip, a = i.yaw + i.aim, c = Math.cos(a), d = Math.sin(a), w = i.gap * sim.k / 2, z = i.z + s.z, P = stage.cam.position, last = (was[k]?.last || []).slice(-2); let cut = 0; const far = Math.hypot(P.x - i.x - s.x, P.y - i.y - s.y, P.z - z);
      if (!ex.enters?.(i) && !(i.hold && (i.hold !== ex.needle || ex.needle.age < .3))) for (const o of [-w, w]) for (let e = 0; e < 5 * sim.k; e += .2 * sim.k) { const x = i.x + s.x + c * e - d * o, y = i.y + s.y + d * e + c * o, top = Math.min(...[[.03, 0], [-.03, 0], [0, .03], [0, -.03]].map(([u, v]) => Math.max(ex.solid?.(x + u, y + v) || 0, ex.v?.rig?.(x + u, y + v) || 0))); if (top) cut = Math.max(cut, (top - z - e * Math.tan(i.tilt)) / H); } last.push(cut); if (last.length > 2) m.deep = Math.max(m.deep, Math.min(...last)); // for three steps on end
      if (was[k]) { m.swing = Math.max(m.swing, Math.abs(i.tilt - was[k].tilt) * 57.3); m.jump = Math.max(m.jump, Math.abs(was[k].far / far - 1)); } was[k] = { tilt: i.tilt, far, last };
    } } window.__bot = null; return m;
  }, id); say(r.deep < .01 && r.swing < 2 && r.jump < .05, 'glides over the tissue', id, `${(r.deep * 100).toFixed(1)}% deep, swings ${r.swing.toFixed(1)}° and grows ${(r.jump * 100).toFixed(1)}% in a step`);
}
// The level: easy for a new visitor, shown beside an exercise that has knots, and remembered.
{
  await p.evaluate(() => { localStorage.clear(); window.__manual = false; }); await p.goto('about:blank'); await p.goto((process.env.URL || 'http://localhost:8123/') + '#stitch'); await p.waitForFunction(() => window.tenoh); const now = () => p.evaluate(() => [tenoh.sim.level, document.querySelector('#levelNow b').textContent, document.getElementById('levelNow').hidden].join());
  const good = [await now() === '0,Beginner,false', (await p.click('#levelNow'), await p.locator('#levels').isVisible()), (await p.click('#levels [value="2"]'), await now() === '2,Advanced,false'), (await p.reload(), await p.waitForFunction(() => window.tenoh), await now() === '2,Advanced,false'), (await p.evaluate(() => tenoh.go('beads')), await p.locator('#levelNow').isHidden())]; say(good.every(Boolean), 'choice of level', good.every(Boolean) ? '' : good.join());
  await p.evaluate(() => { localStorage.clear(); }); await p.goto('about:blank'); await p.goto(process.env.URL || 'http://localhost:8123/'); await p.waitForFunction(() => window.tenoh); for (const f of ['operators.js', 'webcam.js', 'mouse.js']) await p.evaluate(fs.readFileSync(new URL(f, import.meta.url), 'utf8'));
}
// The list of exercises, the suturing pad behind its own button, and the way back.
for (const w of [1440, 1000, 390]) {
  await p.setViewportSize({ width: w, height: 860 }); await p.evaluate(() => { window.__manual = false; tenoh.go('steady'); }); const at = () => p.evaluate(() => tenoh.sim.ex.constructor.id), pick = async id => { if (w < 1201) await p.click('#browse'); await p.click(`#tabs [data-id=${id}]`); return await at() === id && (w > 1200 || await p.locator('#tabs').isHidden()); };
  const good = [await pick('flow'), await p.locator('#patterns').isHidden(), (await p.click('#pad'), await at() === 'pad-simple'), (await p.click('#patterns [data-id=pad-running]'), await at() === 'pad-running'), (await p.click('#pad'), await at() === 'flow'), await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth)]; say(good.every(Boolean), 'menus', `${w} wide`, good.every(Boolean) ? '' : good.join());
}
await b.close(); process.exit(bad ? 1 : 0);
