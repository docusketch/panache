# Panache benchmarks

[The benchmark](#run-the-benchmark) plays one 21-second tour of 762 distinct designs with raw HTML, virtualized HTML and Panache's Canvas 2D.

## Run the benchmark

Run `python3 -m http.server 8000` from the repository root, open `http://localhost:8000/benchmarks/` and choose **Run benchmark**. It takes about two minutes. Keep the tab visible and leave the mouse, keyboard and window alone. Escape stops the run. **Copy results** exports every completed run as a Markdown table.

The board puts the 362 phone designs (49,904 elements) beside 400 mixed designs, 762 distinct designs in all. At overview the HTML modes hold 55,550 elements. Panache's 24-megapixel preview budget then gives about 0.4× preview density, so reading size depends on live HTML, as it would on a real board this size.

The tour is what a person does with a trackpad. It pinches from the whole board to 100%, 150% and 60%, pans up to 6,000 CSS pixels at a time with immediate reversals, goes eight rows down, crosses from phones into mixed designs and pinches back out. It holds still in between so live HTML can take over. Each frame sends one scroll and one pinch, as wheel events, to that mode's own camera. Zoom prediction, pan prefetching and live HTML at rest therefore run as they would by hand.

- Raw HTML mounts every frame and moves one parent with a CSS transform.
- Virtualized HTML starts with the same DOM. On every camera move it detaches groups more than one viewport away and reattaches them on return. Each phone group and each mixed design is a group.
- Canvas 2D runs `prepare` and `board`. The benchmark checks that the board reports `2d`.

## Compare ways to draw lines over frames

The 762-design tour has nothing above the board, so it can't show what lines cost. Choose **Lines over frames**, or open `/benchmarks/?lines`, after changing how previews or `drawOver` are drawn. It plays a 16-second tour of a flow map, 19 phones on a board of about 11,900 × 9,100 pixels with 60 lines between them, in four ways:

- **No lines** is the floor.
- **drawOver** is the supported way.
- **World-sized SVG** moves the same lines in one SVG above the board.
- **drawOver, medium smoothing** also raises `imageSmoothingQuality` on the board's canvas.

The tour pans the whole board, one section and single phones. The table reports frames on time for each, because the slow versions fail at different zooms and an average hides that. Compare each column with **No lines** from the same run.

Three runs in a Linux orb without a GPU, Chrome 159, December 30, 2026, at 1,308 × 939 CSS pixels, 2× and 60 Hz:

| Metric | No lines | drawOver | World-sized SVG | drawOver, medium smoothing |
| --- | ---: | ---: | ---: | ---: |
| Average FPS ↑ | 50.3–53.4 | 44.8–47.3 | 38.0–39.4 | 39.4–40.4 |
| On time, whole board ↑ | 64.7–84.1% | 40.9–61.0% | 74.5–80.7% | 4.2–5.2% |
| On time, one section ↑ | 100.0% | 99.2–100.0% | 13.8–25.8% | 99.2–100.0% |
| On time, reading size ↑ | 99.2–100.0% | 96.1–99.2% | 94.4–98.5% | 97.7–100.0% |
| On time, whole board right after zooming out ↑ | 67.7–83.4% | 16.7–24.3% | 11.3–14.3% | 0.0% |

Without a GPU, drawing the whole board at 2× already takes about a full 60 Hz frame before any lines, so `drawOver` misses frames there. It misses more right after zooming out, while live HTML is still up and the lines need the second canvas. The SVG pans well until the first zoom, then falls behind on one section and back at the whole board. At 1×, two runs of `drawOver` kept 99.9–100% of frames on time and the SVG 78–80%.

All four modes draw the same lines, halos included. The guide suggests skipping halos when zoomed out, which makes `drawOver` cheaper than it is here.

One earlier run on a Mac with an Apple GPU, at 2,506 × 1,439 CSS pixels, 2× and 70 Hz, kept every frame on time in all four modes. `drawOver` cost no frames there. Don't use that run to judge the SVG: it was drawn under live phones and clipped at the board's left edge, which has since been fixed. Timings also come from animation frame callbacks, which can stay on time while the GPU presents late, so comparing the four on a fast GPU takes a performance trace.

## Compare two versions of Panache

`compare.mjs` runs the same tours on another checkout's `src/` and on this one's, taking turns, with a new Chrome for every run. It needs a machine with a GPU, Node 22 or later and Chrome. From an Amp orb, use a Mac satellite:

1. Check out the old version where the Mac can mirror it: `git worktree add --detach ../repos/before origin/main`.
2. Start the Mac with `mac_sidecar`, `sync_paths: [".", "../repos/before"]`.
3. In `mac_shell`, run `node benchmarks/compare.mjs ../repos/before`. Four runs of each version on every tour take about 16 minutes, so send the output to a file and check on it. Run nothing else on the Mac meanwhile.
4. Remove the old version: `git worktree remove ../repos/before`.

There are three tours. Pick some with `--tours board,input`.

- `board` is the 762-design tour with Canvas 2D alone.
- `lines` is the flow map with no lines and with `drawOver`.
- `input` uses the browser's own mouse, keyboard and wheel input for the motion those two leave out: flicks that glide, held arrow keys, mouse wheel zooms, clicks that fly to a phone, and the wheel over content that scrolls. It fails if any of them doesn't move what it should.

Read the cost per frame first: time on the main thread, in scripts, in style, layout and paint, and in the GPU process, from a Chrome trace. Frame rates hide extra work until it no longer fits in a display frame. Call a version slower only when its range lies outside the other's, and run `node benchmarks/compare.mjs .` to see how far apart two runs of the same code land.

On a Mac satellite, three runs are enough to see 0.25 ms of extra script per frame on every tour that moves the board. Arrow keys need more: any run of either version can land about a third higher in everything, GPU included, so use `--tours input --runs 20` before blaming the code. The satellite draws at 60 Hz and has a virtual GPU, so compare its numbers only with each other.

`compare.mjs` drives Chrome only. Safari draws previews through SVG, which Chrome never does, so after changing previews also open `/benchmarks/?autorun=1&order=canvas` in Safari on both versions with `safaridriver`. Check that both boards are the same size. If Safari stops opening, start a new satellite.

## What the benchmarks can't catch

No design or page chrome here uses `backdrop-filter`, so neither benchmark shows what blur costs. Blur adds GPU work to every frame of a move, and a frame callback can stay on time while that work grows. See [bringing your own HTML](../docs/using-panache.md#bring-your-own-html) for measurements. To check a board for it, record a performance trace and compare GPU time with the blur on and off.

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

## Why Panache uses Canvas 2D

An earlier tiled prototype drew with WebGL 2, which reached 120 fps against 110 for Canvas 2D on an M4 Pro. On this 762-design tour, a blind comparison of the two found no difference: both averaged 70 fps on a 70 Hz display and 119.7–119.9 fps at 120 Hz. Without a GPU, Chrome runs WebGL on the CPU, and Canvas 2D was three to four and a half times as fast in a Linux orb. Panache now draws with Canvas 2D alone.

## Why keep changed frames live?

Replacing a scrolled frame with its original preview made it look as if the design had reset. Freezing a newer image fixed that but created a different problem. In four software-rendered Chrome trials at 200 interacted frames, the median browser memory footprint was 984 MiB live, 887 MiB with 1× snapshots and 1,551 MiB with 2× snapshots. The 1× text visibly sharpened on re-entry. These were Linux process memory measurements, not JavaScript heap sizes.

We also tried `content-visibility: auto` without snapshots. On an M4 Pro at 2,926 × 1,438 and 2× density, both versions averaged 70 fps on a zoom tour and a close pan. Neither had a callback gap over 20 ms. All 200 frames retained their edits, buttons and scroll positions. Chrome skipped 32 at rest when zoomed in and none in the full overview. A matched manual memory reading was 282 MB live and 297 MB with automatic skipping. One pair can't establish a memory benefit. We kept the simpler live behavior.
