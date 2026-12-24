// The exercises, in the order in which they are learned.
import { Steady, Beads, Clock, Stitch, Knot, Anastomosis } from './exercises.js';
import { Prepare, Patency, EndToSide, Nerve } from './micro.js';
import { Glove, PadSimple, PadVertical, PadHorizontal, PadRunning } from './skin.js';

export const GROUPS = [
  ['Control', [Steady, Beads, Clock]],
  ['First stitches', [Glove, Stitch, Knot]],
  ['Vessels and nerve', [Prepare, Anastomosis, Patency, EndToSide, Nerve]],
  ['Suturing pad', [PadSimple, PadVertical, PadHorizontal, PadRunning]],
];
export const EXERCISES = GROUPS.flatMap(g => g[1]);
