# Panache benchmarks

[The benchmark](#run-the-benchmark) plays one 21-second tour of 762 distinct designs with raw HTML, virtualized HTML and Panache's Canvas 2D. Everything under [Historical results](#historical-results) came from earlier suites, boards and renderers, including WebGL 2, and isn't comparable with it.

## Run the benchmark

Run `python3 -m http.server 8000` from the repository root, open `http://localhost:8000/benchmarks/` and choose **Run benchmark**. It takes about two minutes. Keep the tab visible and leave the mouse, keyboard and window alone. Escape stops the run. **Copy results** exports every completed run as a Markdown table.

The board puts the 362 phone designs (49,904 elements) beside 400 mixed designs, 762 distinct designs in all. At overview the HTML modes hold 55,550 elements. Panache's 24-megapixel preview budget then gives about 0.4× preview density, so reading size depends on live HTML, as it would on a real board this size.

The tour is what a person does with a trackpad. It pinches from the whole board to 100%, 150% and 60%, pans up to 6,000 CSS pixels at a time with immediate reversals, goes eight rows down, crosses from phones into mixed designs and pinches back out. It holds still in between so live HTML can take over. Each frame sends one scroll and one pinch, as wheel events, to that mode's own camera. Zoom prediction, pan prefetching and live HTML at rest therefore run as they would by hand.

- Raw HTML mounts every frame and moves one parent with a CSS transform.
- Virtualized HTML starts with the same DOM. On every camera move it detaches groups more than one viewport away and reattaches them on return. Each phone group and each mixed design is a group.
- Canvas 2D runs `prepare` and `board` with `renderer: '2d'`. The benchmark never creates a WebGL context.

## What makes the comparison fair

The tour is timed by the clock and moves the camera by relative amounts. A slower mode follows the same path in the same 21 seconds, so it draws fewer frames, and those missed frames count against it. Every mode ends on the same spot. A mode that ends more than 2 px off the route is flagged.

The modes run in random order, each on a freshly built board after an 800 ms pause and a 1.5 s settle. Previews render once before the first mode, so font, image and code caches start warm for all three. Real input is ignored during a run. Hiding the tab or resizing the window discards it.

Every mode is judged against the same display interval: the fastest median frame interval measured at rest during the run. A mode that was still busy while settling can't loosen its own standard, and it gets flagged. A rate under 100 Hz is also flagged, since it can't show a high refresh difference.

## What the numbers mean

All pacing metrics cover motion only. Holds are excluded unless a stall delays the next movement.

- Frames on time: gaps under 1.5 display intervals.
- Missed display frames: display refreshes that showed no new frame, out of all the refreshes during motion.
- Median, 95th and 99th percentile gaps, the longest pause and gaps over 50 ms.
- Long animation frames: main-thread stalls of 50 ms or more, as Chrome reports them.
- Setup: building the board, including Canvas 2D preview generation, timed separately from motion.

The results also chart every frame gap over the tour and break down the longest pause by part of the tour. Timings come from animation frame callbacks, which don't prove the GPU presented every frame. Compare runs at the same window size, refresh rate and pixel ratio.

## Canvas 2D kept every frame on an M4 Pro

Four runs on an Apple M4 Pro in Chrome 159, December 29, 2026, at 2,506 × 1,439 CSS pixels, 2× and 70 Hz, in three different orders. Ranges span the lowest and highest run. Counts are totals over all four runs.

| Metric | Raw HTML | Virtualized HTML | Canvas 2D |
| --- | ---: | ---: | ---: |
| Average FPS ↑ | 17.6–19.3 | 33.3–35.6 | **70.0** |
| Frames on time ↑ | 3.6–3.9% | 83.2–87.0% | **100.0%** |
| Missed display frames ↓ | 3,565 / 4,843 | 2,522 / 5,024 | **0 / 4,806** |
| Median gap (ms) ↓ | 43.0–57.1 | **14.3** | **14.3** |
| 95th percentile gap (ms) ↓ | 99.9–100.0 | 114.2–128.6 | **15.2** |
| 99th percentile gap (ms) ↓ | 100.9–114.2 | 272.3–300.0 | **15.3** |
| Longest pause (ms) ↓ | 101.0–157.4 | 458.1–614.3 | **15.3–15.4** |
| Gaps over 50 ms ↓ | 633 | 228 | **0** |
| Long animation frames ↓ | 44 (longest 94 ms) | 44 (longest 156 ms) | **0** |
| Setup (ms) ↓ | 927–1,093 | 977–1,058 | 2,739–2,764 |
| Preview generation (ms) | – | – | 2,713–2,739 |
| Elements at overview | 55,550 | 55,550 | – |
| Fewest mounted frames | – | 55 | – |
| Live HTML mounts per tour | – | – | 92 (29 at once) |

Canvas 2D drew a new frame on every refresh during motion, with no pause over 15.4 ms in any run. Raw HTML missed about three of every four refreshes and spent 43–57 ms on a typical frame. Virtualization kept most frames on time, but stalled for 458–614 ms while it reattached groups. Results barely changed with order: the runs differed by at most 1.7 fps for raw HTML and 2.3 fps for virtualized HTML. The display ran at 70 Hz, so these runs show no Canvas 2D headroom beyond 70 fps. A run at 120 Hz would show whether it has more.

## First results in a Linux orb

Two runs on December 29, 2026, in a two-vCPU Linux orb with headless Chrome 159 at 1,020 × 839, 2× and 60 Hz. Treat these as a check of the method, not of a Mac. The same mode moved by up to 14 fps depending on its place in the order, so compare several runs.

| Run, order | Raw HTML fps | Virtualized HTML fps | Canvas 2D fps | Longest pause, raw / virtualized / 2D (ms) |
| --- | ---: | ---: | ---: | ---: |
| 1: virtualized, raw, 2D | 35.0 | 29.6 | 57.4 | 1,200 / 1,117 / 267 |
| 2: 2D, virtualized, raw | 21.1 | 30.5 | 58.0 | 1,367 / 1,283 / 67 |

# Historical results

These sections describe earlier suites: a six-second sweep across seven boards, two-way tests, a tiled prototype and blind WebGL tours. Their numbers aren't comparable with the benchmark above.

### On the M4 Pro, previews helped most on calendars and phones

In the [December 29 four-way run](benchmark-m4-pro.md), both preview renderers averaged 70 fps on all seven boards with no timed gap over 20 ms. Raw HTML averaged 14.3 fps on calendars and 24.9 on phones, but at least 69.3 on the other five boards. This run shows no speed advantage for WebGL 2 over Canvas 2D. The earlier prototype’s 120 fps came from a different board and viewport.

Virtualization cut the mounted phone count from 362 to 68 during the sweep. Its median gap was 14.9 ms compared with 42.8 ms for raw HTML, but its longest pause reached 300 ms. On calendars, at least 336 of 400 frames stayed mounted and the two HTML approaches were within 0.2 fps.

The tradeoff was setup. Panache spent 1,281 of 1,306 ms generating phone previews. Reusing three designs across 1,000 placements took just 29 ms to set up, compared with 142 ms for raw HTML.

### Why did raw HTML look faster on the sample boards?

The 400 type specimens contain 2,600 elements. The new 362 phones contain 49,904, including scrollable lists, illustrations and controls. Holding the phone positions, sizes and camera fixed, replacing the interiors with a flat background and a label raised raw HTML from 27–30 to 39–42 fps. Rehearsing the full route for a second instead of warming up for four frames gave 23–28 fps on the full phones. These small control runs support a content effect. They don't show that the longer warm-up made HTML faster.

We also ran the original Brand Directions page in a separate four-vCPU Linux orb. It had 48,019 elements in the main world, including 4,730 SVGs and eight iframes. The board spanned 16,525 × 43,349 CSS pixels, about twice as tall as the new fixture. The live page reached 16–17 fps across three completed runs. Emptying the phone shells raised that to 23 fps. Hiding the world while retaining its DOM reached 60. The camera call itself took at most 0.4 ms at p95. Drawing the visible content matters, and matching element counts alone doesn't reproduce that board.

Both checks used headless Chrome 159 at 1,974 × 1,064 and 2×. We excluded incomplete browser automation runs. Neither check isolates the cause of the earlier Mac result.

### Four approaches on the phone board with software WebGL

One pass each on December 29, 2026, in a two-vCPU Linux orb at 1,974 × 1,064 and 2×, seed 1. WebGL 2 ran on the CPU via SwiftShader. The pause columns below exclude setup and warm-up.

| Rendering | Setup | Average fps | p95 gap | Worst gap | Gaps over 20 ms |
| --- | ---: | ---: | ---: | ---: | ---: |
| Raw HTML | 1,406 ms | 29.5 | 83.4 ms | 166.7 ms | 77 / 179 |
| Virtualized HTML | 1,483 ms | 18.5 | 183.3 ms | 616.7 ms | 43 / 117 |
| Canvas 2D | 1,928 ms | 43.2 | 33.4 ms | 66.7 ms | 94 / 260 |
| Panache (software WebGL 2) | 2,052 ms | 9.6 | 166.6 ms | 266.7 ms | 58 / 58 |

Virtualization reduced the mounted count from 362 to 52, then had to bring the other 310 phones back for the overview. Canvas 2D spent 1,856 ms of setup making previews. WebGL spent 1,829 ms on the same work.

### Earlier two-way tests on a Mac

One run per scene in Chrome 159 on an Apple M4 Pro, December 29, 2026. Board viewport: 2,566 × 1,378 CSS pixels at 2×. Seed 1, WebGL 2. These measurements predate automatic HTML detail on zoom. Each pair below is **raw HTML / Panache**.

| Scene | Setup (ms) | Worst warm-up gap (ms) | Timed fps | Worst timed gap (ms) |
| --- | ---: | ---: | ---: | ---: |
| Mixed designs | 76 / 1,457 | 127.6 / 15.3 | 70 / 70 | 15.4 / 15.4 |
| Type specimens | 55 / 1,443 | 86.7 / 15.4 | 70 / 70 | 15.4 / 15.4 |
| Charts | 57 / 1,444 | 28.6 / 15.3 | 70 / 70 | 15.4 / 15.4 |
| Forms | 57 / 1,443 | 86.7 / 15.3 | 70 / 70 | 15.4 / 15.4 |
| Calendars | 224 / 1,434 | 99.0 / 15.3 | 13.1 / 70 | 86.8 / 15.3 |
| Repeated placements | 196 / 28 | 43.8 / 15.3 | 69.8 / 70 | 28.5 / 15.3 |

Raw HTML uses the same optimized camera. It moves one parent with a CSS transform, so the browser can reuse painted content. The one-second warm-up covers the same route before timing begins. The timed average excludes those first pauses and the cost of generating previews. For 400 unique designs, previews alone took 1.41–1.42 seconds. Reusing three previews took 7 ms.

The calendar board has 17,635 HTML elements including frame wrappers, compared with 2,600 for type specimens. That difference is a clue, not proof of what slowed Chrome down. The test measures animation callbacks, not the sharpness of text or the number of frames actually displayed.

### Earlier two-way tests on Linux

On Linux, Canvas 2D reached 59.8–60 fps across all six boards. Chrome used SwiftShader for WebGL 2, which trailed raw HTML in every scene. The largest Canvas 2D gain came from the 1,000 placements: it reused three previews and recorded one gap over 20 ms, compared with 51 for raw HTML.

One run per renderer in headless Chrome 159 on a two-vCPU Linux orb, December 29, 2026. Board viewport: 920 × 598 CSS pixels at 2×. Seed 1. Each renderer ran against a fresh raw HTML baseline, raw first. Each pair is **raw HTML / Panache**. The Mac run above used a different viewport and an earlier version of Panache.

| Scene | Software WebGL setup (ms) | Software WebGL fps | Canvas 2D setup (ms) | Canvas 2D fps |
| --- | ---: | ---: | ---: | ---: |
| Mixed designs | 269 / 2,132 | 55.5 / 24.4 | 277 / 1,917 | 56.8 / 60 |
| Type specimens | 172 / 2,052 | 59.3 / 22.1 | 120 / 1,856 | 59 / 59.8 |
| Charts | 217 / 2,039 | 60 / 22.6 | 165 / 1,868 | 60 / 60 |
| Forms | 121 / 1,985 | 60 / 23 | 134 / 1,827 | 60 / 60 |
| Calendars | 319 / 2,019 | 60 / 20.1 | 310 / 1,841 | 60 / 60 |
| Repeated placements | 344 / 334 | 45.9 / 21.2 | 357 / 137 | 48.6 / 59.8 |

These two-way runs used a one-second rehearsal of the full route. The current benchmark uses the shorter warm-up from the phone experiment.

### The original phone experiment

We ran the same six-second zoom from 3% to 100% and back on an earlier board of 362 phone designs. At the widest view, every group was visible, so mounting only nearby groups helped little.

| Rendering strategy | Average fps | Longest gap | Gaps over 20 ms |
| --- | ---: | ---: | ---: |
| Live HTML | 12 | 525 ms | 70 / 70 |
| Nearby groups only | 15 | 76 ms | 92 / 93 |
| Canvas 2D tiles | 110 | 26 ms | 1 / 661 |
| WebGL 2 tiles | 120 | 17 ms | 0 / 720 |

One run per strategy, Chrome 159 on an Apple M4 Pro, 1,974 × 1,064 CSS pixels at 2×. These are animation callback timings from the original tiled board. The included benchmark uses a different scene and generates previews from HTML.

### Why WebGL 2 is the default

We chose WebGL 2 because it sustained higher frame rates on the original phone board and the same reviewer preferred it in two blind zoom tours. Canvas 2D was the simpler first choice. In the initial 2,926 × 1,436 test, both renderers averaged 70 fps with a worst gap of 15 ms. The smaller viewport in the six-second sweep above showed a difference: 120 fps for WebGL 2 versus 110 for Canvas 2D.

The blind tours replayed the same route in random order without showing renderer names or scores. The reviewer still noticed blur on zoom-out in the first tour. After the prototype started preparing multiple resolutions ahead of the zoom, the reviewer reported no visible blur. That fix was separate from the renderer choice.

The final tour went from 5% to 150% and back on the same M4 Pro at 1,974 × 1,064 and 2×. We counted only motion, excluding stops.

| Renderer | Average fps | Gaps over 20 ms | Longest gap |
| --- | ---: | ---: | ---: |
| WebGL 2 | 118 | 1 / 1,070 | 42 ms |
| Canvas 2D | 112 | 5 / 1,016 | 34 ms |

WebGL 2 had fewer slow intervals, but Canvas 2D had the shorter worst pause. These [original measurements](https://github.com/docusketch/artifacts/blob/701d507bef574a2d1d084c591917356f82ae407c/2026-12-28-canvas-research/results.json) and [blind comparisons](https://ampcode.com/threads/T-08839851-38ca-4bef-8943-ac49e65d001e) describe one reviewer and a tiled prototype. On the current library, both renderers reached 70 fps on all seven Mac boards. Canvas 2D was faster with software WebGL on Linux.

Panache falls back to Canvas 2D if WebGL 2 is unavailable or loses its context. To try it directly, pass `renderer: '2d'` in the [board options](how-it-works.md#preparing-a-board).

### Why keep changed frames live?

Replacing a scrolled frame with its original preview made it look as if the design had reset. Freezing a newer image fixed that but created a different problem. In four software-rendered Chrome trials at 200 interacted frames, the median browser memory footprint was 984 MiB live, 887 MiB with 1× snapshots and 1,551 MiB with 2× snapshots. The 1× text visibly sharpened on re-entry. These were Linux process memory measurements, not JavaScript heap sizes.

We also tried `content-visibility: auto` without snapshots. On an M4 Pro at 2,926 × 1,438 and 2× density, both versions averaged 70 fps on a zoom tour and a close pan. Neither had a callback gap over 20 ms. All 200 frames retained their edits, buttons and scroll positions. Chrome skipped 32 at rest when zoomed in and none in the full overview. A matched manual memory reading was 282 MB live and 297 MB with automatic skipping. One pair can't establish a memory benefit. We kept the simpler live behavior.
