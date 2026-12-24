# Ten-Oh, a microsurgical skills trainer

By **Abdullah Itayem**

![A 1 mm vessel in the microscope view](preview.jpg)

A microsurgery simulator that runs in the browser. You steer a pair of jeweller's forceps and a needle holder through a microscope view, with both hands on a webcam, or with a mouse or finger. The name comes from 10-0 suture.

**Status:** early practice tool. It has not been validated against real microsurgery, and a good score does not show clinical competence.

## Exercises

| Exercise | Field | What it trains |
| --- | --- | --- |
| Steady tip | ×25 | Holding still, tracing a line |
| Bead transfer | ×16 | Grip control, passing between hands |
| Round the clock | ×16 | Turning and regripping a needle through nine eyes |
| Single stitch | ×25 | Bite, symmetry and angle on a 2 mm vessel |
| Instrument tie | ×25 | Double first throw, alternating single throws, tension |
| Vessel anastomosis | ×40 | Eight stitches on a 1 mm artery, then a flow test |

Each run records time, technical lapses, tip travel and number of movements. History stays in the browser and can be copied as CSV.

## Run it

It needs a current browser with WebGL 2. Hand tracking also needs WebAssembly SIMD (Chrome or Edge 91, Firefox 89, Safari 16.4 or later).

The site is static, with no build step. Serve the folder over HTTPS or localhost, because browsers only allow the camera there:

    npm start        # http://localhost:8123
    npm test         # calibration and hand-mapping checks
    node tests/play.mjs   # a scripted operator plays all six exercises, with real mouse events and through simulated webcam hands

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
| `js/vessel.js` | Vessel wall, clamp, blood flow and leaks |
| `js/exercises.js` | The six exercises and their scoring |
| `js/metrics.js` | Motion measures and noise filter |

All sizes are in millimetres. To add an exercise, extend `Exercise` in `js/exercises.js` and add it to `EXERCISES`.

## Where the targets come from

- Error list: Anastomosis Lapse Index, as used in [PMC11408545](https://pmc.ncbi.nlm.nih.gov/articles/PMC11408545/). Not detected here: caught back wall, partial-thickness stitch, thread in the lumen, edge overlap.
- Oblique stitch above 38°: [Hu et al., arXiv 2508.18836](https://arxiv.org/html/2508.18836v1).
- Bite of three needle thicknesses: [Stanford Microsurgery Essentials](https://plasticsurgery.stanford.edu/education/microsurgery/suturing.html).
- Round the clock: adapted from [PMC6146574](https://pmc.ncbi.nlm.nih.gov/articles/PMC6146574).
- All other limits, such as wall tears, tension and stitch spacing, are design choices and still need calibration against experienced surgeons.

## Privacy

Video is processed in the browser and is never uploaded or stored. The site makes no requests to other servers.

## Citing and reuse

Itayem A. *Ten-Oh: a browser-based microsurgical skills trainer.* Version 0.1.0, 2026. See `CITATION.cff`.

© 2026 Abdullah Itayem. No open-source licence has been chosen yet, so the code can be read but not reused without permission.

## Third-party parts

[three.js](https://threejs.org) 0.187 (MIT) and [MediaPipe Tasks Vision](https://github.com/google-ai-edge/mediapipe) 0.10.21 with its hand landmark model (Apache 2.0). See `vendor/NOTICE.md`. The Barlow typefaces are under the SIL Open Font License, in `fonts/OFL.txt`.
