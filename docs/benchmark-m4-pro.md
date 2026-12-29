Historical results from the retired four-way suite: seven boards, a six-second sweep and WebGL 2. The current benchmark is described in [research.md](research.md#run-the-benchmark).

Panache benchmark · 2026-12-29 · seed 1
Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Safari/537.36
GPU: ANGLE (Apple, ANGLE Metal Renderer: Apple M4 Pro, Unspecified Version)
600 ms settle + 4 warm-up frames + 6 s timed route

| Scene | Rendering | Viewport | Setup ms | Previews ms | fps | p50 ms | p95 ms | Worst ms | Gaps > 20 ms | Warm-up worst ms | Overview elements | Min mounted frames |
| --- | --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 362 phone designs | Raw HTML (dom) | 2566 × 1378 @ 2× | 699 | – | 24.9 | 42.8 | 43.0 | 71.5 | 149 / 150 | 54.7 | 49904 | 362 |
| 362 phone designs | Virtualized HTML (dom) | 2566 × 1378 @ 2× | 591 | – | 28.1 | 14.9 | 85.8 | 300.0 | 77 / 170 | 385.6 | 49904 | 68 |
| 362 phone designs | Canvas 2D (2d) | 2566 × 1378 @ 2× | 1305 | 1278 | 70.0 | 14.3 | 14.9 | 15.3 | 0 / 421 | 15.2 | – | – |
| 362 phone designs | Panache (webgl) | 2566 × 1378 @ 2× | 1306 | 1281 | 70.0 | 14.3 | 15.1 | 15.4 | 0 / 420 | 14.3 | – | – |
| 400 mixed designs | Raw HTML (dom) | 2566 × 1378 @ 2× | 71 | – | 69.5 | 14.3 | 14.9 | 28.6 | 3 / 418 | 14.4 | 5646 | 400 |
| 400 mixed designs | Virtualized HTML (dom) | 2566 × 1378 @ 2× | 57 | – | 69.5 | 14.3 | 14.4 | 42.8 | 2 / 417 | 28.5 | 5646 | 265 |
| 400 mixed designs | Canvas 2D (2d) | 2566 × 1378 @ 2× | 1443 | 1419 | 70.0 | 14.3 | 15.0 | 15.3 | 0 / 420 | 14.4 | – | – |
| 400 mixed designs | Panache (webgl) | 2566 × 1378 @ 2× | 1445 | 1418 | 70.0 | 14.3 | 15.2 | 15.4 | 0 / 420 | 14.7 | – | – |
| 400 type specimens | Raw HTML (dom) | 2566 × 1378 @ 2× | 45 | – | 69.3 | 14.3 | 14.4 | 71.5 | 1 / 416 | 14.3 | 2600 | 400 |
| 400 type specimens | Virtualized HTML (dom) | 2566 × 1378 @ 2× | 43 | – | 69.7 | 14.3 | 14.4 | 42.8 | 1 / 418 | 14.7 | 2600 | 264 |
| 400 type specimens | Canvas 2D (2d) | 2566 × 1378 @ 2× | 1443 | 1419 | 70.0 | 14.3 | 15.1 | 15.3 | 0 / 420 | 14.8 | – | – |
| 400 type specimens | Panache (webgl) | 2566 × 1378 @ 2× | 1443 | 1418 | 70.0 | 14.3 | 15.0 | 15.3 | 0 / 420 | 14.9 | – | – |
| 400 charts | Raw HTML (dom) | 2566 × 1378 @ 2× | 53 | – | 70.0 | 14.3 | 14.4 | 15.2 | 0 / 421 | 14.3 | 4600 | 400 |
| 400 charts | Virtualized HTML (dom) | 2566 × 1378 @ 2× | 43 | – | 70.0 | 14.3 | 14.4 | 15.4 | 0 / 420 | 14.3 | 4600 | 357 |
| 400 charts | Canvas 2D (2d) | 2566 × 1378 @ 2× | 1443 | 1418 | 70.0 | 14.3 | 15.0 | 15.3 | 0 / 420 | 14.3 | – | – |
| 400 charts | Panache (webgl) | 2566 × 1378 @ 2× | 1442 | 1417 | 70.0 | 14.3 | 15.0 | 15.3 | 0 / 420 | 14.4 | – | – |
| 400 forms | Raw HTML (dom) | 2566 × 1378 @ 2× | 56 | – | 69.8 | 14.3 | 14.4 | 28.7 | 1 / 419 | 42.8 | 3800 | 400 |
| 400 forms | Virtualized HTML (dom) | 2566 × 1378 @ 2× | 43 | – | 70.0 | 14.3 | 14.4 | 15.0 | 0 / 420 | 14.5 | 3800 | 350 |
| 400 forms | Canvas 2D (2d) | 2566 × 1378 @ 2× | 1443 | 1418 | 70.0 | 14.3 | 15.0 | 15.3 | 0 / 421 | 14.3 | – | – |
| 400 forms | Panache (webgl) | 2566 × 1378 @ 2× | 1443 | 1417 | 70.0 | 14.3 | 15.1 | 15.4 | 0 / 421 | 14.4 | – | – |
| 400 calendars | Raw HTML (dom) | 2566 × 1378 @ 2× | 159 | – | 14.3 | 71.4 | 71.9 | 72.4 | 85 / 86 | 96.1 | 17635 | 400 |
| 400 calendars | Virtualized HTML (dom) | 2566 × 1378 @ 2× | 183 | – | 14.5 | 71.4 | 72.3 | 85.7 | 87 / 88 | 71.5 | 17635 | 336 |
| 400 calendars | Canvas 2D (2d) | 2566 × 1378 @ 2× | 1441 | 1415 | 70.0 | 14.3 | 15.0 | 15.3 | 0 / 421 | 14.6 | – | – |
| 400 calendars | Panache (webgl) | 2566 × 1378 @ 2× | 1444 | 1419 | 70.0 | 14.3 | 15.0 | 15.3 | 0 / 420 | 14.3 | – | – |
| 1,000 repeated placements | Raw HTML (dom) | 2566 × 1378 @ 2× | 142 | – | 70.0 | 14.3 | 14.4 | 15.1 | 0 / 420 | 14.3 | 11326 | 1000 |
| 1,000 repeated placements | Virtualized HTML (dom) | 2566 × 1378 @ 2× | 150 | – | 62.0 | 14.3 | 28.6 | 85.7 | 20 / 372 | 85.7 | 11326 | 257 |
| 1,000 repeated placements | Canvas 2D (2d) | 2566 × 1378 @ 2× | 27 | 7 | 70.0 | 14.3 | 14.8 | 15.3 | 0 / 420 | 14.6 | – | – |
| 1,000 repeated placements | Panache (webgl) | 2566 × 1378 @ 2× | 29 | 3 | 70.0 | 14.3 | 15.0 | 15.2 | 0 / 421 | 14.9 | – | – |
