// The exercises, in the order in which they are learned. The suturing pad is an extra and has a button of its own.
import { Steady, Beads, Clock, Stitch, Knot, Anastomosis } from './exercises.js';
import { Prepare, Patency, EndToSide, Nerve } from './micro.js';
import { Glove, PadSimple, PadVertical, PadHorizontal, PadRunning } from './skin.js';

export const GROUPS = [
  ['Control', [Steady, Beads, Clock]],
  ['First stitches', [Glove, Stitch, Knot]],
  ['Vessels and nerve', [Prepare, Anastomosis, Patency, EndToSide, Nerve]],
];
export const PAD = [PadSimple, PadVertical, PadHorizontal, PadRunning];
export const EXERCISES = [...GROUPS.flatMap(g => g[1]), ...PAD];
