# Ten-Oh, a microsurgical skills trainer

By **Abdullah Itayem**

![A 1 mm vessel in the microscope view](preview.jpg)

A microsurgery simulator that runs in the browser. You steer jeweller's forceps, a needle holder and scissors through a microscope view, with both hands on a webcam, or with a mouse or finger. What lights up can be taken hold of. The name comes from 10-0 suture.

**Status:** early practice tool. It has not been validated against real microsurgery, and a good score does not show clinical competence.

## Exercises

| Exercise | Field | What it trains |
| --- | --- | --- |
| **Control** | | |
| Steady tip | ×25 | Holding still, tracing a line |
| Bead transfer | ×16 | Grip control, passing between hands |
| Round the clock | ×16 | Turning and regripping a needle through nine eyes |
| **First stitches** | | |
| Glove suturing | ×25 | Five even stitches in latex, at changing angles |
| Single stitch | ×25 | Bite, symmetry and angle on a 2 mm vessel |
| Instrument tie | ×25 | Double first throw, alternating single throws, tension |
| **Vessels and nerve** | | |
| Vessel preparation | ×25 | Trimming the loose outer layer, widening the ends without touching the wall |
| Vessel anastomosis | ×40 | Eight stitches on a 1 mm artery, then a flow test |
| Patency test | ×25 | Emptying a segment beyond the join and reading how it fills |
| End-to-side join | ×25 | Both ends of the opening, one wall, then the other |
| Nerve repair | ×25 | Lining up the surface vessels, four stitches in the outer layer only |

### Levels

Chosen in Settings, and shown beside every exercise that has a knot.

| Level | The knots |
| --- | --- |
| Beginner (the default) | Every stitch is tied for you. The instrument tie exercise gives guidance |
| Intermediate | You tie every knot yourself: marks and hints show how often and which way to go round the needle holder |
| Advanced | You tie without guidance. A granny knot, a single first throw, an extra turn or too much pull counts as a lapse, and knots that slip leak in the flow tests |

A knot is a double first throw (surgeon's knot) and two single throws, each wound the other way from the one before, so that it lies as a square (reef) knot. The throws are laid flat for you, so crossing the hands is not judged.

Each run records time, technical lapses, tip travel and number of movements. History stays in the browser and can be copied as CSV. In the list, the ring round an exercise fills as the runs get cleaner: a third for finishing, two thirds for no more than two lapses, all of it for none. A needle drawn out for you counts as one.

Once the point of a needle is well out, a small button (or F, or a pinch on it) has the needle drawn out. The result says how often it was used, and each use weighs as much as a lapse when the best run is picked.

### Suturing pad

An extra for basic skin suturing, behind the button at the top right.

| Stitch | Field | What it trains |
| --- | --- | --- |
| Simple interrupted | ×3.5 | Even bites and spacing on skin |
| Vertical mattress | ×3.5 | Far on the way out, near on the way back, in one line |
| Horizontal mattress | ×3.5 | Two passes side by side |
| Running stitch | ×3.5 | Six passes with one thread, each loop drawn flat |

## Run it

It needs a current browser with WebGL 2. Hand tracking also needs WebAssembly SIMD (Chrome or Edge 91, Firefox 89, Safari 16.4 or later).

The site is static, with no build step. Serve the folder over HTTPS or localhost, because browsers only allow the camera there:

    npm start        # http://localhost:8123
    npm test         # calibration and hand-mapping checks
    node tests/play.mjs   # a scripted operator plays every exercise at every level, with real mouse events and through simulated webcam hands

The last one needs Playwright (`npm i --no-save playwright`) and the site running.

## How it fits together

| File | Role |
| --- | --- |
| `js/main.js` | Page, settings, results, history |
| `js/scene.js` | Microscope camera, light, instruments, guide marks |
| `js/hands.js` | Webcam tracking, calibration, pinch detection |
| `js/input.js` | Mouse, keyboard and touch control |
| `js/sim.js` | Gripping, the curved needle, the thread |
| `js/rope.js` | Thread physics |
| `js/vessel.js` | Vessel or nerve in a clamp, blood flow and leaks |
| `js/branch.js` | A branch on the side of a vessel |
| `js/sheet.js` | Flat tissue with a cut: latex or a skin pad |
| `js/exercises.js` | Control exercises, vessel stitches and the knot, and the stitching that all others share |
| `js/tie.js` | Tying a stitch by hand: winding, taking the short end, tension, and what the knot is worth |
| `js/micro.js` | Preparation, patency test, nerve and end-to-side |
| `js/skin.js` | Glove and suturing pad |
| `js/list.js` | The order and grouping of the exercises |
| `js/theme.js` | Colours of the microscope view |
| `js/metrics.js` | Motion measures and noise filter |
| `views/` | The round pictures in the list of exercises |

All sizes are in millimetres. To add an exercise, extend `Exercise` (or `Suturing`, for anything stitched) and add it to `js/list.js`.

## Where the targets come from

- Error list: Anastomosis Lapse Index, as used in [PMC11408545](https://pmc.ncbi.nlm.nih.gov/articles/PMC11408545/). Not detected here: caught back wall, partial-thickness stitch, thread in the lumen, edge overlap.
- Oblique stitch above 38°: [Hu et al., arXiv 2508.18836](https://arxiv.org/html/2508.18836v1).
- Bite of three needle thicknesses: [Stanford Microsurgery Essentials](https://plasticsurgery.stanford.edu/education/microsurgery/suturing.html).
- Three throws, and a surgeon's knot as the first throw: [Stanford Microsurgery Essentials](https://plasticsurgery.stanford.edu/education/microsurgery/suturing.html), which keeps the double throw for stay sutures on vessels. Here it is asked for in every knot, to practise it. Square and granny knots: [University of Bristol](https://www.bristol.ac.uk/media-library/sites/vetscience/documents/clinical-skills/Knots%20and%20Throws.pdf).
- Round the clock: adapted from [PMC6146574](https://pmc.ncbi.nlm.nih.gov/articles/PMC6146574).
- Order of training, latex glove first: [PMC8491592](https://pmc.ncbi.nlm.nih.gov/articles/PMC8491592/).
- Vessel handling and the patency test: [Stanford Microsurgery Essentials](https://plasticsurgery.stanford.edu/education/microsurgery/intraoperative.html).
- End-to-side order of stitches: [Wheeless' Textbook](https://www.wheelessonline.com/bones/hand/end-to-side/). Nerve alignment and outer-layer stitches: [the same](https://www.wheelessonline.com/nerves/epineural-nerve-repair).
- Skin: simple stitches 3 to 5 mm from the edge ([DermNet](https://pro.dermnetnz.org/procedures/suturing.html)); mattress stitches ([American Family Physician](https://www.aafp.org/pubs/afp/issues/2002/1215/p2231.html)).
- All other limits, such as wall tears, tension and stitch spacing, are design choices and still need calibration against experienced surgeons.

## Privacy

Video is processed in the browser and is never uploaded or stored. The site makes no requests to other servers.

## Citing and reuse

Itayem A. *Ten-Oh: a browser-based microsurgical skills trainer.* Version 0.6.0. See `CITATION.cff`.

© Abdullah Itayem. All rights reserved.

## Third-party parts

[three.js](https://threejs.org) 0.187 (MIT) and [MediaPipe Tasks Vision](https://github.com/google-ai-edge/mediapipe) 0.10.21 with its hand landmark model (Apache 2.0). See `vendor/NOTICE.md`. The Barlow and Marcellus typefaces are under the SIL Open Font License, in `fonts/`.
