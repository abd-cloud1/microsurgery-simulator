// Plays every exercise with a scripted operator, right- and left-handed,
// directly and through simulated webcam hands, and fails if one cannot be finished.
// Needs Playwright (npm i --no-save playwright) and the site running (npm start). Run: node tests/play.mjs
import { chromium } from 'playwright'; import fs from 'node:fs';
const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] }), p = await b.newPage(); let bad = 0;
p.on('pageerror', e => { bad++; console.log(e.message); });
await p.goto(process.env.URL || 'http://localhost:8123/'); await p.waitForFunction(() => window.tenoh); for (const f of ['operators.js', 'webcam.js']) await p.evaluate(fs.readFileSync(new URL(f, import.meta.url), 'utf8'));
for (const webcam of [undefined, .003]) for (const lefty of [false, true]) for (const id of ['steady', 'beads', 'clock', 'stitch', 'knot', 'vessel']) {
  const r = await p.evaluate(([id, o]) => runBot(id, o), [id, { lefty, webcam }]); if (!r.done) bad++; console.log(r.done ? 'ok  ' : 'FAIL', id, lefty ? 'left' : 'right', webcam ? 'webcam' : 'direct', `${r.t}s`, r.lapses.join(' '), r.fail || '');
}
await b.close(); process.exit(bad ? 1 : 0);
