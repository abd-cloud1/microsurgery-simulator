// Stitching flat tissue: a latex glove under the microscope, and a skin pad at normal size.
import { T, rad } from './scene.js';
import { Suturing, avg, f2, span } from './exercises.js';
import { Sheet } from './sheet.js';

// How evenly the stitches sit along the cut. Returns the smallest and the largest distance between neighbours.
function spacing(ex, ys, aim) {
  const a = [...ys].sort((p, q) => p - q), d = a.slice(1).map((y, i) => y - a[i]); if (!ex.spaced) { ex.spaced = true; for (const q of d) if (Math.abs(q - aim) > aim * .4) { ex.sim.lapse('space', q > aim ? 'Gap between stitches too wide' : 'Two stitches too close together'); } } return [Math.min(...d), Math.max(...d)];
}

export class Glove extends Suturing {
  static id = 'glove'; static title = 'Glove suturing'; static mag = 25;
  static goal = 'Close a cut in a latex glove with five even stitches. The card turns as you go, so you practise more than one angle.';
  static steps = ['Grip the needle just behind its middle', 'Hold the point still over the entry spot', 'Push along the curve until the point is out', 'Take it on the far side and draw the thread through'];
  H = 8; cfg = { H: 8, nr: 1.45, nt: .1, sites: [0, 1, -1, 2, -2], turns: [0, 32, 32, -30, -30] };
  where = 'Bring the point over the latex, just beside the cut.'; lost = 'Take the needle again behind the cut.'; tearText = 'Needle dragged sideways and tore the latex';
  tissue() { return new Sheet(this.sim, { W: 3.35, L: 3.5, slit: 2.75, gap: .36, thick: .12, tilt: this.o * rad(28), skin: false, spread: .62, aim: .3 }); }
  turnTo() { this.v.tiltTo = this.o * rad(28 + this.cfg.turns[this.i]); }
  finishUp() { this.gapRange = spacing(this, this.recs.map(r => (r.y + r.yo) / 2), 1); this.done = true; }
  report() { const r = this.recs, [a, b] = this.gapRange; return { rows: [['Clean stitches', `${r.filter(q => q.ok).length} of ${r.length}`], ['Spacing', `${span(a, b)} mm (aim 1.00)`], ['Average angle off square', `${avg(r.map(q => q.angle)).toFixed(0)}°`], ['Average bite', `${f2(avg(r.flatMap(q => [q.in, q.out])))} mm (aim ${f2(this.ideal)})`]], table: this.table(), tips: [this.sim.metrics.count('space') > 0 && 'Look at the whole cut before each stitch. Even spacing is planned, not corrected.', ...this.baseTips()] }; }
}

/* The suturing pad: skin at normal size, seen through loupes */
class Pad extends Suturing {
  static mag = 3.5; static mags = [2.5, 3.5, 4.5];
  H = 200 / 3.5; where = 'Bring the point over the skin, beside the edge of the cut.'; lost = 'Take the needle again behind the cut.'; tearText = 'Needle dragged sideways and tore the skin edge';
  biteTip = 'Aim for'; aimGap = 7; within = 1.8;
  tissue() { return new Sheet(this.sim, { W: 21, L: 35, slit: 18.5, gap: 2.4, thick: 6, tilt: this.o * rad(28), skin: true, spread: this.cfg.spread || 4.6, aim: this.cfg.aim }); }
  get count() { return this.cfg.sites.length; }
  mid(i) { const n = this.passes(), r = this.recs.slice(i * n, i * n + n); return avg(r.map(q => (q.y + q.yo) / 2)); }
  finishUp() { this.gapRange = spacing(this, Array.from({ length: this.count }, (_, i) => this.mid(i)), this.aimGap); this.done = true; }
  rows() { const r = this.recs, [a, b] = this.gapRange; return [['Clean passes', `${r.filter(q => q.ok).length} of ${r.length}`], ['Spacing', `${span(a, b, 1)} mm (aim ${+this.aimGap.toFixed(1)})`]]; }
  table() { const n = this.passes(); return { head: ['Stitch', 'Entry bite', 'Exit bite', 'Angle off square'], rows: this.recs.map((r, i) => [n > 1 ? `${Math.floor(i / n) + 1}, ${i % n ? 'back' : 'out'}` : String(i + 1), `${r.in.toFixed(1)} mm`, `${r.out.toFixed(1)} mm`, `${r.angle.toFixed(0)}°`, r.ok]) }; }
  tipsHere() { return []; }
  report() { const m = this.sim.metrics; return { rows: this.rows(), table: this.table(), tips: [...this.tipsHere(), m.count('space') > 0 && 'Look at the whole cut before each stitch. Even spacing is planned, not corrected.', ...this.baseTips()] }; }
}
export class PadSimple extends Pad {
  static id = 'pad-simple'; static title = 'Simple interrupted';
  static goal = 'Close a skin cut with five separate stitches. Start in the middle, take the same bite on both sides, and keep the spacing even.';
  static steps = ['Grip the needle two thirds back from its point', 'Hold the point still, 4 mm from the edge', 'Push along the curve until the point is out', 'Take it on the far side and draw the thread through'];
  cfg = { H: 200 / 3.5, nr: 13.5, nt: .95, grip: .66, draw: .12, ease: .5, aim: 4, sites: [0, 7, -7, 14, -14] };
  rows() { return [...super.rows(), ['Average bite', `${avg(this.recs.flatMap(q => [q.in, q.out])).toFixed(1)} mm (aim 4)`]]; }
}
const WAYS = ['Grip the needle two thirds back from its point', 'Make the first pass across the cut', 'Take the needle again, turned round', 'Make the second pass back to the first side', 'Draw the loop down until it lies flat'];
class Mattress extends Pad { // two passes for each stitch, out and back
  static steps = WAYS;
  passes() { return 2; }
  update(dt) { super.update(dt); const n = this.needle, on = n.pass || n.by; this.step = this.k ? this.pend ? 4 : !this.needle.pass && (!n.by || n.back !== this.backhand()) ? 2 : 3 : on ? 1 : 0; }
  tie(r) { const a = this.recs.at(-2), s = this.join(a, r); this.fasten(s, r, a.ok && r.ok); }
}
export class PadVertical extends Mattress {
  static id = 'pad-vertical'; static title = 'Vertical mattress';
  static goal = 'Place three vertical mattress stitches: far from the edge on the way out, close to the edge on the way back, both in one line.';
  cfg = { H: 200 / 3.5, nr: 13.5, nt: .95, grip: .66, draw: .12, ease: .5, aim: 5, sites: [0, 10, -10], spread: 6.4 }; aimGap = 10;
  plan() { const y = this.site(); return this.k ? { side: -this.o, aim: 1.5, y: this.recs.at(-1)?.y ?? y } : { side: this.o, aim: 5, y }; }
  join(a, b) { const s = this.v.addVertical(a, b), d = Math.abs((a.y + a.yo) / 2 - (b.y + b.yo) / 2); (this.off ??= []).push(d); if (d > 2) { this.sim.lapse('line', 'Near and far bites not in one line'); b.ok = false; } return s; }
  rows() { const r = this.recs, f = n => avg(r.filter((_, i) => i % 2 === n).flatMap(q => [q.in, q.out])).toFixed(1); return [...super.rows(), ['Far and near bite', `${f(0)} and ${f(1)} mm (aim 5 and 1.5)`]]; }
  tipsHere() { return [this.sim.metrics.count('line') > 0 && 'Bring the needle back in the same line as the first pass, so the edges turn out evenly.']; }
}
export class PadHorizontal extends Mattress {
  static id = 'pad-horizontal'; static title = 'Horizontal mattress';
  static goal = 'Place three horizontal mattress stitches: across the cut, 6 mm along the edge, then back to the side where you began.';
  cfg = { H: 200 / 3.5, nr: 13.5, nt: .95, grip: .66, draw: .12, ease: .5, aim: 5, sites: [0, 12, -12], spread: 6.6 }; aimGap = 12;
  plan() { const y = this.site(); return this.k ? { side: -this.o, aim: 5, y: (this.recs.at(-1)?.yo ?? y + 3) - 6 } : { side: this.o, aim: 5, y: y + 3 }; }
  join(a, b) { const s = this.v.addHorizontal(a, b), d = Math.abs((a.y + a.yo) / 2 - (b.y + b.yo) / 2); (this.off ??= []).push(d); if (d < 3.5 || d > 9) { this.sim.lapse('step', d < 3.5 ? 'The two passes sit too close together' : 'The two passes sit too far apart'); b.ok = false; } return s; }
  rows() { return [...super.rows(), ['Distance between passes', `${avg(this.off).toFixed(1)} mm (aim 6)`]]; }
  tipsHere() { return [this.sim.metrics.count('step') > 0 && 'Move about 6 mm along the edge before you come back. That distance spreads the tension.']; }
}
export class PadRunning extends Pad {
  static id = 'pad-running'; static title = 'Running stitch';
  static goal = 'Close the cut with one thread in six passes, always from the same side. Draw every loop flat before the next pass.';
  static steps = ['Grip the needle two thirds back from its point', 'Hold the point still over the entry spot', 'Push along the curve until the point is out', 'Take it on the far side and draw the loop flat'];
  cfg = { H: 200 / 3.5, nr: 13.5, nt: .95, grip: .66, draw: .12, ease: .5, aim: 4, sites: [14, 8.4, 2.8, -2.8, -8.4, -14], spread: 3.9 }; aimGap = 5.6;
  plan() { return { side: this.o, aim: 4, y: this.site() }; }
  tie(r) {
    const n = this.i, t = this.thread; if (!n) { this.fasten(this.v.addStitch(r), r, r.ok, { keep: true, text: 'Your assistant ties the first knot and leaves the long thread.' }); return; }
    const end = this.v.addRun(this.recs[n - 1], r, this.last); if (this.last) { this.fasten(end, r, r.ok, { loop: t.legs[0].rope, text: 'Your assistant ties off the end.' }); return; }
    for (const g of t.legs) g.rope.remove(); t.legs = []; this.flash('Good. Same again, a little further along.'); this.next();
  }
  get last() { return this.i === this.count - 1; }
  get standing() { return this.sim.level && this.last && this.thread.leg; } // the last loop is not drawn flat by someone who ties, because it serves as the short end
  onThrough(nd, p) { super.onThrough(nd, p); const g = this.standing; if (g) g.min = Math.min(g.from, Math.max(g.min, .4 * this.H)); }
  pulling(dt) { super.pulling(dt); if (this.standing && this.needle.by) this.hint = this.note?.text || (this.set ? 'Leave that loop standing. You tie with it.' : 'Draw the thread through, but leave the last loop standing.'); }
  reload() { if (!this.recs?.length) super.reload(); } // the same thread carries on
  rows() { return [...super.rows(), ['Loops drawn too tight', String(this.sim.metrics.count('tight'))]]; }
}
