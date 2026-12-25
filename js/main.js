// Ten-Oh, a microsurgical skills trainer. © Abdullah Itayem.
// Page wiring: picks the exercise, runs the clock, shows coaching, results and history.
import { LOOK } from './theme.js';
import { Stage } from './scene.js';
import { Sim } from './sim.js';
import { EXERCISES, GROUPS, PAD } from './list.js';
import { PointerInput } from './input.js';
import { HandInput, loadTracker } from './hands.js';

const $ = id => document.getElementById(id), esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const store = { get(k, d) { try { return JSON.parse(localStorage.getItem('tenoh.' + k)) ?? d; } catch { return d; } }, set(k, v) { try { localStorage.setItem('tenoh.' + k, JSON.stringify(v)); } catch { } } };
const clock = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const LEVELS = ['Beginner', 'Intermediate', 'Advanced'], lvl = h => h.level ?? (h.id === 'knot' ? 1 : 0); // runs from before there were levels: stitches were tied for you, and the knot exercise gave guidance
const mags = {}, MAGS = [10, 16, 25, 40], links = () => document.querySelectorAll('button[data-id]'), view = m => 200 / m; // ×40 shows a 5 mm field, ×10 a 20 mm field

let stage, sim, pointer, hands = new HandInput(), Ex = EXERCISES[0], cam = false, history = store.get('log', []);
const old = store.get('set', {}), set = Object.assign({ level: 0, guides: true, lefty: false, toggle: false, smooth: .5, travel: .5, view: 'front', v: 2 }, old.v === 2 ? old : { ...old, smooth: .5, travel: .5, v: 2 }); // version 2 has a new filter, so older slider positions no longer fit

try { stage = new Stage($('gl'), $('ov')); } catch (e) { $('loading').dataset.why = 1; $('loading').textContent = 'This browser cannot draw 3D graphics. Turn on hardware acceleration, or try a current version of Chrome, Edge, Firefox or Safari.'; throw e; }
sim = new Sim(stage); pointer = new PointerInput($('field'), stage); pointer.holds = k => !!sim.i?.[k].hold; pointer.onSwap = () => grip();

// ---- choosing an exercise: a list beside the microscope, or a page of its own where there is no room for that
const eye = id => `<span class="eyelet"><img src="views/${id}.jpg" alt="" width="240" height="240" decoding="async"></span>`; // a small round view of the exercise. The ring round it fills as the runs get cleaner
$('sets').innerHTML = GROUPS.map(([name, list]) => `<div role="group" aria-label="${name}"><h3>${name}</h3>${list.map(e => `<button type="button" data-id="${e.id}">${eye(e.id)}<span>${e.title}<small></small></span></button>`).join('')}</div>`).join('');
$('patterns').innerHTML = PAD.map(e => `<button type="button" data-id="${e.id}">${e.title}</button>`).join('');
let micro = GROUPS[0][1][0]; // where to go back to from the suturing pad
const rings = () => $('browse').style.setProperty('--done', document.querySelector(`button[data-id="${Ex.id}"]`).style.getPropertyValue('--done') || 0); // the bar shows the same ring as the list
const open = id => { Ex = EXERCISES.find(e => e.id === id); begin(); if (location.hash !== '#' + id) try { window.history.replaceState(null, '', '#' + id); } catch { } };
const browse = on => { $('tabs').classList.toggle('open', on); $('browse').setAttribute('aria-expanded', on); document.documentElement.classList.toggle('browsing', on); if (on) ($('tabs').querySelector('[aria-current=true]') || $('close')).focus(); else if (document.activeElement?.closest?.('#tabs')) $('browse').focus(); };
document.addEventListener('click', e => { const b = e.target.closest('button[data-id]'); if (b) { open(b.dataset.id); browse(false); } });
$('browse').onclick = () => browse(!$('tabs').classList.contains('open')); $('close').onclick = () => browse(false); $('tabs').addEventListener('keydown', e => { if (e.key === 'Escape') browse(false); });
$('pad').onclick = () => { open(PAD.includes(Ex) ? micro.id : PAD[0].id); browse(false); };
addEventListener('hashchange', () => { const x = EXERCISES.find(e => '#' + e.id === location.hash); if (x && x !== Ex) { Ex = x; begin(); } });

function begin() {
  sim.handed = set.lefty ? 'L' : 'R'; sim.guides = set.guides; sim.level = set.level; sim.camera = cam;
  const ex = new Ex(), p = sim.start(ex); pointer.reset(ex.H, p); pointer.active = sim.D; pointer.active = ex.want() || sim.D; pointer.height = stage.focus;
  $('result').hidden = true; document.querySelector('.report')?.remove(); $('title').textContent = Ex.title; $('goal').textContent = Ex.goal.replace(/(\d) mm/g, '$1\u00a0mm'); showLevel();
  $('mag').innerHTML = (Ex.mags || MAGS).map(m => `<option value="${m}">×${m}</option>`).join(''); $('mag').value = mags[Ex.id] || Ex.mag; if (mags[Ex.id]) stage.setView(view(mags[Ex.id]), stage.focus, true); $('lastLapse').textContent = ''; for (const b of document.querySelectorAll('.turn')) b.hidden = !ex.cfg?.turn;
  const pad = PAD.includes(Ex); if (!pad) micro = Ex; $('patterns').hidden = !pad; $('pad').setAttribute('aria-pressed', pad); $('padText').textContent = pad ? 'Back to microsurgery' : 'Suturing pad'; $('pad').firstChild.src = `views/${(pad ? micro : PAD[0]).id}.jpg`; $('here').innerHTML = `${eye(Ex.id)}<span><small>${pad ? 'Suturing pad' : GROUPS.find(g => g[1].includes(Ex))[0]}</small>${Ex.title}</span>`;
  for (const b of links()) { const on = b.dataset.id === Ex.id, n = $('tabs'); b.setAttribute('aria-current', on); if (on && n.contains(b)) { const a = b.getBoundingClientRect(), r = n.getBoundingClientRect(); if (a.top < r.top || a.bottom > r.bottom) n.scrollTop += a.top - r.top - (r.height - a.height) / 2; } } rings(); grip(); // scroll the list of exercises only, never the page
}
const showLevel = () => { $('steps').innerHTML = sim.ex.steps.map(s => `<li>${s}</li>`).join(''); $('levelNow').hidden = !Ex.tied; $('levelNow').querySelector('b').textContent = LEVELS[set.level]; };
sim.moving = k => cam || k === pointer.active;
sim.onLapse = t => { $('lastLapse').textContent = t; };
sim.finish = ex => {
  const m = sim.metrics, r = ex.outcome(), kind = cam ? 'webcam' : 'mouse', low = ex.low ?? 0, prev = history.filter(h => h.id === Ex.id && h.input === kind && lvl(h) === low), rec = { id: Ex.id, at: Date.now(), time: +m.time.toFixed(1), lapses: m.lapses.length, path: Math.round(m.path), moves: m.moves, input: kind, ...(ex.low === undefined ? {} : { level: low }), ...(ex.helped ? { help: ex.helped } : {}) };
  history.push(rec); history = history.slice(-400); store.set('log', history); drawLog();
  const best = prev.length && prev.every(h => better(rec, h)), list = PAD.includes(Ex) ? PAD : EXERCISES.slice(0, -PAD.length), next = list[list.indexOf(Ex) + 1], codes = [...new Set(m.lapses.map(l => l.text))].map(t => `${t}${m.lapses.filter(l => l.text === t).length > 1 ? ` ×${m.lapses.filter(l => l.text === t).length}` : ''}`);
  if (ex.helped) r.rows.splice(2, 0, ['Drawn out for you', `${ex.helped} ${ex.helped > 1 ? 'times' : 'time'}`]);
  $('result').innerHTML = `<h2>${best ? low ? `Your best ${LEVELS[low]} run yet` : 'Your best run yet' : 'Finished'}</h2><dl>${[['Time', clock(m.time)], ['Lapses', m.lapses.length], ...r.rows.slice(0, ex.knots ? 4 : 3)].map(([a, b]) => `<dt>${esc(a)}</dt><dd>${esc(b)}</dd>`).join('')}</dl><div class="row"><button type="button" id="again">Do it again</button>${next ? '<button type="button" id="next" class="main">Next exercise</button>' : ''}</div><button type="button" id="peek" class="plain">See your work</button>`;
  $('result').hidden = false; $('result').classList.remove('peek'); $('peek').onclick = () => { const on = $('result').classList.toggle('peek'); $('peek').textContent = on ? 'Back to the result' : 'See your work'; sim.aside = on; /* the instruments step out of the way */ }; $('again').onclick = begin; if (next) $('next').onclick = () => open(next.id);
  const tips = r.tips.filter(Boolean).slice(0, 3), el = document.createElement('div'); el.className = 'report';
  el.innerHTML = `<div><h2>How it went</h2><ul>${(tips.length ? tips : [ex.helped ? 'No lapses. Next time, draw the needle out yourself.' : ex.low < 2 ? `Clean run. ${ex.low ? 'Try it at the Advanced level, without guidance.' : 'Ready to tie the knots yourself? Choose the Intermediate level in Settings.'}` : 'Clean run. Repeat it with the guide marks off, or bring the time down without adding lapses.']).map(t => `<li>${esc(t)}</li>`).join('')}</ul>${codes.length ? `<p class="lapse">${codes.map(esc).join('. ')}.</p>` : ''}${r.table ? `<div class="scroll"><table><thead><tr>${r.table.head.map(h => `<th>${h}</th>`).join('')}</tr></thead><tbody>${r.table.rows.map(q => `<tr>${q.slice(0, -1).map((c, i) => `<td${i === 0 && !q.at(-1) ? ' class="bad"' : ''}>${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>` : ''}</div><figure><canvas width="440" height="440"></canvas><figcaption>Path of the tips: ${LOOK.trailWords}. ${m.moves} separate movements.</figcaption></figure>`;
  document.querySelector('.scope').append(el); trail(el.querySelector('canvas'), m);
};
const cost = r => +r.lapses + (+r.help || 0), better = (a, b) => cost(a) < cost(b) || cost(a) === cost(b) && a.time < b.time; // a needle drawn out for you weighs as much as a lapse
function trail(c, m) { const g = c.getContext('2d'), k = 440 / sim.H; g.lineWidth = 2; g.lineJoin = 'round'; for (const [s, col] of Object.entries(LOOK.trail)) { g.strokeStyle = col; g.beginPath(); m.side[s].trail.forEach(([x, y], i) => { const q = [220 + x * k, 220 - y * k]; i ? g.lineTo(...q) : g.moveTo(...q); }); g.stroke(); } }

const tally = r => [+r.lapses || !+r.help ? `${+r.lapses} ${+r.lapses === 1 ? 'lapse' : 'lapses'}` : '', +r.help ? `${+r.help} drawn out` : ''].filter(Boolean);
const named = h => EXERCISES.find(e => e.id === h.id)?.tied ? LEVELS[lvl(h)] || '' : ''; // only stitches and knots have levels
function drawLog() {
  for (const b of links()) { // one third of the ring for finishing, two for no more than two lapses, all of it for none
    const r = history.filter(h => h.id === b.dataset.id), n = Math.min(...r.map(cost)), t = b.querySelector('small'); b.style.setProperty('--done', !r.length ? 0 : n ? n > 2 ? 1 / 3 : 2 / 3 : 1); if (!t) continue;
    const top = Math.max(...r.map(lvl)), q = r.length && r.filter(h => lvl(h) === top).reduce((a, c) => better(c, a) ? c : a); t.innerHTML = q ? `<span>${named(q) && top ? named(q) : 'Best'} ${clock(+q.time)},</span> <span>${tally(q).join(',</span> <span>')}</span>` : ''; // at the hardest level done so far
  }
  rings(); const has = history.length > 0; $('log').hidden = $('csv').hidden = $('wipe').hidden = !has; $('logEmpty').hidden = has; if (!has) { $('trend').innerHTML = ''; return; }
  const by = EXERCISES.map(e => { const l = history.findLast(q => q.id === e.id); return { e, r: l ? history.filter(h => h.id === e.id && h.input === l.input && lvl(h) === lvl(l)) : [] }; }).filter(q => q.r.length); // like with like
  $('trend').innerHTML = by.map(({ e, r }) => { const b = r.reduce((a, c) => better(c, a) ? c : a), l = r.slice(-14), mx = Math.max(...l.map(q => q.time)); return `<div><h3>${e.title}</h3><b>${clock(b.time)}</b> <span>best by ${[esc(b.input), named(b), ...tally(b)].filter(Boolean).join(', ')}</span><div class="dots" role="img" aria-label="Time of the last ${l.length} runs">${l.map(q => `<i style="height:${(q.time / mx * 100).toFixed(0)}%"></i>`).join('')}</div></div>`; }).join('');
  $('log').tBodies[0].innerHTML = history.slice(-12).reverse().map(h => `<tr><td>${esc(EXERCISES.find(e => e.id === h.id)?.title || h.id)}</td><td>${new Date(h.at).toLocaleString([], { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</td><td>${h.input === 'webcam' ? 'Webcam' : 'Mouse'}</td><td>${named(h) || '–'}</td><td>${clock(h.time)}</td><td>${+h.lapses}${+h.help ? ` <small>and ${+h.help} drawn out</small>` : ''}</td><td>${+h.path} mm</td><td>${+h.moves}</td></tr>`).join('');
}
$('csv').onclick = async () => { const t = ['exercise,finished,seconds,lapses,tip_travel_mm,movements,control,drawn_out_for_you,level', ...history.map(h => [h.id, new Date(h.at).toISOString(), h.time, h.lapses, h.path, h.moves, h.input, h.help || 0, named(h).toLowerCase()].join())].join('\n'); try { await navigator.clipboard.writeText(t); $('csv').textContent = 'Copied'; } catch { $('csv').textContent = 'Copying is blocked here'; } setTimeout(() => $('csv').textContent = 'Copy as CSV', 1800); };
$('wipe').onclick = () => { if ($('wipe').dataset.sure) { history = []; store.set('log', history); drawLog(); delete $('wipe').dataset.sure; $('wipe').textContent = 'Clear history'; } else { $('wipe').dataset.sure = 1; $('wipe').textContent = 'Press again to clear'; setTimeout(() => { delete $('wipe').dataset.sure; $('wipe').textContent = 'Clear history'; }, 3000); } };

// ---- settings
const save = () => { store.set('set', set); pointer.toggle = set.toggle; hands.smooth = set.smooth; hands.travel = set.travel; hands.mode = set.view; sim.guides = set.guides; $('kHold').textContent = set.toggle ? 'Click' : 'Hold click'; $('kDo').textContent = set.toggle ? 'close, click again to open' : 'close the jaws'; $('camView').className = `view ${set.view}`; };
for (const id of ['guides', 'lefty', 'toggle']) { $(id).checked = set[id]; $(id).onchange = () => { set[id] = $(id).checked; save(); if (id === 'lefty') begin(); }; }
for (const r of document.getElementsByName('level')) { r.checked = +r.value === set.level; r.onchange = () => { set.level = sim.level = +r.value; save(); if (sim.started && !sim.ex.done) showLevel(); else begin(); }; } // a run that has begun goes on: the next knot follows the new level
$('levelNow').onclick = () => { $('settings').open = true; const r = $('levels').querySelector(':checked'); r.focus({ preventScroll: true }); $('settings').scrollIntoView({ block: 'nearest', behavior: 'smooth' }); };
for (const id of ['smooth', 'travel']) { $(id).value = set[id]; $(id).oninput = () => { set[id] = +$(id).value; save(); }; }
$('view').value = set.view; $('view').onchange = () => { set.view = $('view').value; save(); if (cam) recal(); };
$('mag').onchange = () => { mags[Ex.id] = +$('mag').value; stage.setView(view(mags[Ex.id]), stage.focus); };
$('restart').onclick = begin; $('turnL').onclick = () => turnClamp(-1); $('turnR').onclick = () => turnClamp(1);
const turnClamp = d => { const e = sim.ex; if (e.v && !e.needle?.pass && !e.pend && e.flowing === undefined) e.v.rollTo += d * Math.PI / 8; };

// ---- the small button that has the needle drawn out, once its point is through
const assist = () => { if (!sim.ex.offer || !sim.ex.assist) return; sim.ex.assist(); $('field').focus({ preventScroll: true }); };
$('assist').onclick = assist; addEventListener('keydown', e => { if (e.key.toLowerCase() === 'f' && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey && !e.target.closest?.('input,select,textarea')) assist(); });
let sized = ''; document.fonts?.ready.then(() => sized = '');
function offer() {
  const b = $('assist'), o = sim.ex.done ? null : sim.ex.offer, key = stage.w + (cam ? 'webcam' : 'mouse');
  if (sized !== key) { sized = key; b.querySelector('kbd').textContent = cam ? 'Pinch' : 'F'; b.hidden = false; sim.badge = { w: b.offsetWidth / stage.w, h: b.offsetHeight / stage.w }; b.hidden = !o; } // the exercise finds a free place for the button, so it needs its size
  if (b.hidden === !!o) b.hidden = !o; if (!o) return;
  const p = stage.project({ ...o, z: stage.focus }); b.style.left = `${p.x / stage.w * 100}%`; b.style.top = `${p.y / stage.w * 100}%`; b.classList.toggle('eager', !!sim.ex.eager);
}

// ---- touch buttons
const grip = () => { $('tGrip').textContent = pointer.h[pointer.active].closed ? 'Open jaws' : 'Close jaws'; };
$('tSwap').onclick = () => { pointer.swap(); grip(); }; $('tGrip').onclick = () => { const h = pointer.h[pointer.active]; h.closed = !h.closed; grip(); };
for (const [id, d] of [['tLeft', 1], ['tRight', -1]]) { let t; const stop = () => clearInterval(t); $(id).onpointerdown = () => { stop(); pointer.turn(d * .05); t = setInterval(() => pointer.turn(d * .05), 40); }; $(id).onpointerup = $(id).onpointerleave = $(id).onpointercancel = stop; }

// ---- webcam
const camUI = on => { cam = on; $('camOn').hidden = on; $('camOff').hidden = $('camCal').hidden = $('camView').hidden = !on; $('keys').hidden = $('legend').hidden = on; $('touch').classList.toggle('off', on); $('camPick').hidden = !on || $('camSel').options.length < 2; $('camOff').textContent = 'Use the mouse'; };
const WHY = {
  NotAllowedError: 'The camera is blocked. Allow it for this page in your browser’s site settings, reload the page and try again. If it is still blocked, check the camera permission in your computer’s privacy settings. You can carry on with the mouse.',
  NotFoundError: 'No camera was found. Plug one in and try again, or carry on with the mouse.',
  NotReadableError: 'Another program is using the camera. Close it and try again, or carry on with the mouse.',
  OverconstrainedError: 'That camera is not available. Try again, or carry on with the mouse.',
  OldBrowser: 'This browser is too old for hand tracking. Update it, or carry on with the mouse.',
  TypeError: 'Hand tracking could not be downloaded. Check your connection and try again, or carry on with the mouse.',
};
let attempt = 0, fresh = false; // a new camera starts the exercise again; a new calibration does not
async function startCam(deviceId) {
  const b = $('camOn'), me = ++attempt, stale = () => me !== attempt, say = t => { b.textContent = t; $('camMsg').textContent = t; };
  if (cam) { camUI(false); begin(); } b.disabled = true; $('camInfo').textContent = INFO; $('camOff').hidden = false; $('camOff').textContent = 'Cancel';
  try {
    say('Allow the camera'); const s = hands.start($('video'), deviceId); await s; if (stale()) return;
    $('camView').hidden = false; say('Loading hand tracking'); await loadTracker(p => { if (!stale()) say(p < 1 ? `Loading hand tracking, ${Math.round(p * 100)}%` : 'Starting hand tracking'); }); if (stale()) return;
    const list = (await navigator.mediaDevices.enumerateDevices()).filter(d => d.kind === 'videoinput'), cur = hands.stream?.getVideoTracks()[0].getSettings().deviceId; if (stale()) return;
    if (!hands.running) throw Object.assign(new Error('The camera stopped'), { name: 'NotFoundError' });
    $('camSel').replaceChildren(...list.map((d, i) => new Option(d.label || `Camera ${i + 1}`, d.deviceId, false, d.deviceId === cur)));
    camUI(true); fresh = true; recal(); begin(); $('camInfo').textContent = 'Pinch thumb and first finger to close the jaws. Tilt the hand to turn the instrument.';
  } catch (e) {
    if (stale()) return; attempt++; console.error(e); hands.stop(); camUI(false);
    $('camInfo').textContent = WHY[e.name] || (/^Could not load/.test(e.message) ? WHY.TypeError : 'Hand tracking could not start in this browser. You can carry on with the mouse.');
  }
  b.disabled = false; b.textContent = 'Use my webcam';
}
function leaveCam(why) { attempt++; const was = cam; hands.stop(); camUI(false); $('camOn').disabled = false; $('camOn').textContent = 'Use my webcam'; if (was && why && !sim.ex.done) { // the camera failed: keep the work and hand over to the mouse
    sim.camera = false; sim.recentre(); pointer.reset(sim.H, { L: { x: sim.i.L.hx, y: sim.i.L.hy }, R: { x: sim.i.R.hx, y: sim.i.R.hy } }); pointer.active = sim.ex.want() || sim.D; grip();
  } else if (was) begin(); $('camInfo').textContent = why || INFO; }
const recal = () => { hands.calibrate(); ui(); scrollTo(0, 0); }; // bring the microscope and the camera picture back into view
const INFO = $('camInfo').textContent;
$('camOn').onclick = () => startCam(); $('camSel').onchange = () => startCam($('camSel').value); $('camCal').onclick = recal; $('camOff').onclick = () => leaveCam();
hands.onEnd = () => leaveCam('The camera stopped. Turn it on again to go back to hand control.'); hands.onFail = () => leaveCam('Hand tracking stopped working. Try the webcam again, or carry on with the mouse.');
hands.onCal = () => { if (fresh || sim.ex.done) begin(); else sim.recentre(); fresh = false; $('camInfo').textContent = hands.shaky ? 'Your hands look unsteady to this camera. Rest your elbows or wrists on the table, add light from the front, or raise Steadiness in Settings.' : 'Pinch thumb and first finger to close the jaws. Tilt the hand to turn the instrument.'; };
if (!navigator.mediaDevices?.getUserMedia) { $('camOn').hidden = true; $('camInfo').textContent = 'This browser gives no camera access, so steer with the mouse or your finger.'; }
const SLOW = ['', 'Open them wider, with the gap facing the camera.', 'Touch thumb to first finger on both hands.'];
const CAL = ['Hold both hands up, relaxed, where you want to work.', 'Open your thumb and first finger on both hands.', 'Now pinch both hands and hold.'];
let lost = 0;
function drawCam(now) {
  const c = $('camOv'), g = c.getContext('2d'), W = c.width = 480, a = hands.aspect, H = c.height = Math.round(W * .75), k = Math.max(W / a, H), ox = (W - k * a) / 2, oy = (H - k) / 2;
  for (const s of 'LR') {
    const h = hands.hand[s]; if (!h.lm) continue; const P = h.lm.map(p => [ox + p.x * k, oy + (1 - p.y) * k]);
    g.strokeStyle = 'rgba(255,255,255,.75)'; g.lineWidth = 2; g.beginPath(); for (const [i, j] of [[0, 1], [1, 2], [2, 3], [3, 4], [0, 5], [5, 6], [6, 7], [7, 8], [5, 9], [9, 13], [13, 17], [0, 17]]) { g.moveTo(...P[i]); g.lineTo(...P[j]); } g.stroke();
    for (const i of [4, 8]) { g.beginPath(); g.arc(...P[i], h.closed ? 9 : 6, 0, 7); g.fillStyle = h.closed ? LOOK.accent : '#fff'; g.fill(); }
    g.font = '600 20px "Barlow Semi Condensed",sans-serif'; g.fillStyle = '#fff'; g.fillText(s === 'L' ? 'Left' : 'Right', P[0][0] - 16, P[0][1] + 24);
  }
  const f = hands.phase, L = now - hands.hand.L.seen < 400, R = now - hands.hand.R.seen < 400;
  if (f) { g.fillStyle = LOOK.accent; g.fillRect(0, H - 6, W * (f.i + Math.min(1, f.t / 1.5)) / 3, 6); }
  if (L && R) lost = 0; else lost ||= now;
  $('camMsg').textContent = !L && !R && now - lost > 6000 ? 'Still no hands. Try more light on them and a plain background.' : !L || !R ? L || R ? `I can only see your ${L ? 'left' : 'right'} hand.` : 'Bring both hands into the picture.' : f ? f.tip ? f.tip : f.wait > 4 ? SLOW[f.i] || CAL[f.i] : CAL[f.i] : 'Both hands tracked.';
}

// ---- main loop
let last = 0, uiT = 0;
const HAND = k => { const a = sim.i.L.kind, b = sim.i.R.kind; return Ex.id === 'steady' || a === b ? `the ${k === 'L' ? 'left' : 'right'} hand` : { holder: 'the needle holder', forceps: 'the forceps', scissors: 'the scissors' }[sim.i[k].kind]; }, TOUCH = matchMedia('(pointer:coarse)').matches;
// What to do now. With one pointer for two instruments, people also need to be told when to change hands.
function coach(e) {
  if (sim.i[sim.D].auto) return 'Watch how the needle follows its own curve on the way out.'; if (cam && !hands.ready) return $('camMsg').textContent || 'Hold both hands up in front of the camera.'; if (e.done) return '';
  if (cam) return lost && last - lost > 600 ? $('camMsg').textContent : e.hint; const w = e.want();
  return w && w !== pointer.active ? `${e.hint} ${TOUCH ? 'Tap “Other hand”' : 'Press Space'} to change to ${HAND(w)}.` : e.hint;
}
function commands(dt, now) {
  if (window.__bot) return window.__bot(dt, sim);
  if (cam) { if (!hands.ready) return { L: null, R: null }; return { L: hands.read('L', sim.H, now), R: hands.read('R', sim.H, now) }; }
  pointer.tick(dt); return { L: pointer.read('L'), R: pointer.read('R') };
}
function calRing() { // calibration, shown where the eyes already are
  const f = hands.phase, H = stage.H; if (!f) return; stage.ring({ x: 0, y: 0 }, H * .2, LOOK.faint, { w: 8 }); stage.ring({ x: 0, y: 0 }, H * .2, LOOK.go, { w: 8, frac: Math.min(1, f.t / 1.5) });
  stage.label({ x: 0, y: 0 }, ['Relax', 'Open', 'Pinch'][f.i], LOOK.ink, -10, 30); stage.label({ x: 0, y: 0 }, `Step ${f.i + 1} of 3`, LOOK.ink, 20, 16);
}
function step(dt, now) {
  stage.begin(dt); const c = commands(dt, now); if (cam && !hands.ready) { sim.i.L.live = sim.i.R.live = false; for (const k of 'LR') stage.inst[k].obj.visible = false; calRing(); } else sim.update(dt, c);
  if (cam && hands.ready && !sim.ex.done) for (const k of 'LR') { const i = sim.i[k], m = Math.hypot(i.hx, i.hy), r = stage.H * .46; if (i.live && m > stage.H * .5) stage.dot({ x: i.hx / m * r, y: i.hy / m * r, z: stage.focus }, 8, '#fff', LOOK.ink); } // a tip that has left the view
  if (!cam && !sim.ex.done && !window.__bot) { const i = sim.i[pointer.active]; if (!i.hold) stage.ring({ x: i.x, y: i.y, z: i.z }, .035 * stage.H, 'rgba(255,255,255,.8)', { w: 1.5 }); }
}
function ui() {
  const e = sim.ex, m = sim.metrics; $('coach').textContent = coach(e); document.querySelector('.cam').classList.toggle('first', cam && !hands.ready); $('vTime').textContent = clock(m.time); $('vLapse').textContent = m.lapses.length; $('vPath').textContent = `${Math.round(m.path)} mm`;
  $('prog').style.width = `${(e.done ? 1 : e.progress()) * 100}%`; [...$('steps').children].forEach((l, i) => l.classList.toggle('on', i === e.shown && !e.done));
}
function frame(now) {
  requestAnimationFrame(frame); if (window.__manual) return; // Small steps, so the clock keeps true time on a slow machine.
  const gap = now - last, dt = gap > 1000 ? .016 : gap / 1000 || .016, n = Math.ceil(dt / .05); last = now;
  if (cam) { hands.poll(now); drawCam(now); } for (let i = 0; i < n; i++) step(dt / n, now); offer(); stage.render(); if (!cam || hands.ready) stage.pace(gap);
  if (now - uiT > 90) { uiT = now; ui(); }
}
window.tenoh = { sim, stage, hands, pointer, step, ui, offer, render: () => stage.render(), go: id => { Ex = EXERCISES.find(e => e.id === id); begin(); } };
$('gl').addEventListener('webglcontextlost', e => { e.preventDefault(); $('coach').textContent = 'The graphics stopped. Reload the page to carry on.'; });
save(); drawLog(); const h0 = EXERCISES.find(e => '#' + e.id === location.hash); if (h0) Ex = h0; begin(); $('loading').remove(); requestAnimationFrame(frame);
