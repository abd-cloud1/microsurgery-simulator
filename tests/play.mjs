// Plays every exercise with a scripted operator, right- and left-handed,
// through real mouse and key events and through simulated webcam hands, and fails if one cannot be finished or does not show and save its result.
// Needs Playwright (npm i --no-save playwright) and the site running (npm start). Run: node tests/play.mjs
import { chromium } from 'playwright'; import fs from 'node:fs';
const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] }), p = await b.newPage(); let bad = 0;
p.on('pageerror', e => { bad++; console.log(e.message); });
await p.goto(process.env.URL || 'http://localhost:8123/'); await p.waitForFunction(() => window.tenoh); for (const f of ['operators.js', 'webcam.js', 'mouse.js']) await p.evaluate(fs.readFileSync(new URL(f, import.meta.url), 'utf8'));
const ids = process.argv[2]?.split(',') || await p.evaluate(() => [...document.querySelectorAll('#tabs button')].map(b => b.dataset.id)); // or name some: node tests/play.mjs stitch,knot
for (const how of ['mouse', 'webcam']) for (const lefty of [false, true]) for (const id of ids) {
  const r = await p.evaluate(([id, o]) => runBot(id, o), [id, how === 'mouse' ? { lefty, mouse: true } : { lefty, webcam: .003 }]); r.done &&= await p.evaluate(id => !document.getElementById('result').hidden && JSON.parse(localStorage.getItem('tenoh.log')).at(-1).id === id, id); if (!r.done) bad++; console.log(r.done ? 'ok  ' : 'FAIL', id, lefty ? 'left' : 'right', how, `${r.t}s`, r.lapses.join(' '), r.fail || '');
}
// A needle that is let go must lie flat, inside the view, and be easy to take again.
for (const id of ids.filter(i => !['steady', 'beads', 'knot', 'prep', 'flow'].includes(i))) for (const far of [0, .55]) {
  const r = await p.evaluate(([id, far]) => {
    document.getElementById('lefty').checked = false; document.getElementById('lefty').onchange(); window.__manual = true; tenoh.go(id); const s = tenoh.sim, nd = s.ex.needle, at = nd.at(.57), c = { L: { live: true, x: -.4 * s.H, y: .3 * s.H, roll: 0, closed: false, grip: 1 }, R: { live: true, x: at.x, y: at.y, roll: 0, closed: false, grip: 1 } };
    window.__bot = () => ({ L: { ...c.L }, R: { ...c.R } }); let t = 0; const run = n => { for (let i = 0; i < n; i++) tenoh.step(.016, t += 16); };
    s.ex.lined = true; run(20); c.R.closed = true; run(20); c.R.x = far * s.H; c.R.y = 0; run(40); c.R.closed = false; run(60); const m = nd.seen(.5), flat = Math.abs(nd.seen(0).z - nd.seen(1).z) < .05 * s.H, seen = Math.hypot(m.x, m.y) < s.H * .45;
    const g = nd.at(.57); c.R.x = g.x; c.R.y = g.y; run(20); c.R.closed = true; run(20); return { flat, seen, again: nd.by?.k === 'R' };
  }, [id, far]); const good = r.flat && r.seen && r.again; if (!good) bad++; console.log(good ? 'ok  ' : 'FAIL', 'dropped needle', id, far ? 'at the edge' : 'in the middle', good ? '' : JSON.stringify(r));
}
await b.close(); process.exit(bad ? 1 : 0);
