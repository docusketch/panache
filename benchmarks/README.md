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

## Compare ways to draw glass

Choose **Glass**, or open `/benchmarks/?glass=12`, to see what glass costs on your machine. It plays a 14-second tour close up over 40 phones with 12 glass controls each, in five ways:

- **No glass** is the floor: the same controls, nearly solid.
- **Frosted, Panache** and **Lens, Panache** use blur and an SVG lens, and Panache keeps each live phone in a canvas.
- **Frosted, browser** and **Lens, browser** leave the same phones as plain HTML, so the browser can work the effect out again in every frame.

Compare each column with **No glass** from the same run. If they all stay at 100%, choose more glass per phone and run it again: the page times animation frame callbacks, so it sees a slow GPU only once that holds up the next frame. More controls make blur cost more. The lens is one filter for each phone, so its cost hardly changes. Run it on a 120 Hz display if you can. For GPU time per frame, use `compare.mjs --tours glass`. The tour never clicks into a phone. To test panning with one selected and scrolling inside it, use `frames.mjs --select`.

One run on an Apple M4 Pro in Dia, which is built on Chrome 159, December 31, 2026, at 2,506 × 1,439 CSS pixels, 2× and 70 Hz, with 12 controls on each phone and up to 24 phones live at once:

| Metric | No glass | Frosted, Panache | Frosted, browser | Lens, Panache | Lens, browser |
| --- | ---: | ---: | ---: | ---: | ---: |
| Average FPS ↑ | 70.0 | 70.0 | 36.0 | 70.0 | 16.8 |
| On time, panning close up ↑ | 100.0% | 100.0% | 19.7% | 100.0% | 6.0% |
| On time, pinching ↑ | 100.0% | 100.0% | 31.7% | 100.0% | 9.5% |
| On time, whole board right after zooming out ↑ | 100.0% | 100.0% | 0.0% | 100.0% | 0.0% |
| Missed display frames ↓ | 0 / 752 | 0 / 754 | 365 / 752 | 0 / 753 | 583 / 767 |
| Longest pause (ms) ↓ | 15.4 | 15.4 | 43.9 | 15.4 | 114.3 |

Kept in a canvas, both kinds of glass matched no glass. The browser columns still miss frames on the whole board because the phones from close up stay live until the camera rests. The display ran at 70 Hz, so this doesn't show how much room is left at 120 Hz.

Safari can't keep glass in a canvas, so its Panache and browser columns run the same code and differ only by chance. One run of Safari 27.0.1 on a Mac at 2,468 × 1,476, 2× and 71 Hz kept 98.7–99.7% of frames on time with frosted glass and 98.2% with none. Don't use Safari's lens columns: Safari 27.3 on a virtual Mac hid the lens controls and shifted the content. Its previews also leave out the frosted blur, though live phones show it.

## Compare two versions of Panache

`compare.mjs` runs the same tours on another checkout's `src/` and on this one's, taking turns, with a new Chrome for every run. It needs a machine with a GPU, Node 22 or later and Chrome. From an Amp orb, use a Mac satellite:

1. Check out the old version where the Mac can mirror it: `git worktree add --detach ../repos/before origin/main`.
2. Start the Mac with `mac_sidecar`, `sync_paths: [".", "../repos/before"]`.
3. In `mac_shell`, run `node benchmarks/compare.mjs ../repos/before`. Four runs of each version on every tour take about 16 minutes, so send the output to a file and check on it. Run nothing else on the Mac meanwhile.
4. Remove the old version: `git worktree remove ../repos/before`.

There are four tours. The first three run unless you pick some with `--tours board,input`.

- `board` is the 762-design tour with Canvas 2D alone.
- `lines` is the flow map with no lines and with `drawOver`.
- `input` uses the browser's own mouse, keyboard and wheel input for the motion those two leave out: flicks that glide, held arrow keys, mouse wheel zooms, clicks that fly to a phone, and the wheel over content that scrolls. It fails if any of them doesn't move what it should.
- `glass` is the glass tour in all five ways.

Read the cost per frame first: time on the main thread, in scripts, in style, layout and paint, and in the GPU process, from a Chrome trace. Frame rates hide extra work until it no longer fits in a display frame. Call a version slower only when its range lies outside the other's, and run `node benchmarks/compare.mjs .` to see how far apart two runs of the same code land.

On a Mac satellite, three runs are enough to see 0.25 ms of extra script per frame on every tour that moves the board. Arrow keys need more: any run of either version can land about a third higher in everything, GPU included, so use `--tours input --runs 20` before blaming the code. The satellite draws at 60 Hz and has a virtual GPU, so compare its numbers only with each other.

`compare.mjs` drives Chrome only. Safari draws previews through SVG, which Chrome never does, so after changing previews also open `/benchmarks/?autorun=1&order=canvas` in Safari on both versions with `safaridriver`. Check that both boards are the same size. If Safari stops opening, start a new satellite.

## Estimate missed display refreshes

The benchmark page times animation frame callbacks, which can stay on time while the GPU shows frames late. `frames.mjs` moves any Panache board in a real Chrome window and reads from Chrome's trace when each frame was due on the display.

```sh
node benchmarks/frames.mjs before=http://localhost:8000/a.html after=http://localhost:8000/b.html --runs 6
```

It pans near the same frames, pinches, flicks across the board and pans the whole board. With `--select` it clicks a frame near the middle, then pans, pinches and scrolls inside it. It needs Node 22 or later, Chrome and a GPU. Leave the screen alone while it runs, use an even number of runs, and only compare boards within one command. The comment at the top of the file lists the options.

- The times are Chrome's predictions, so read the results as estimates. As a check, blocking a page for 40 ms twice a second raised its missed refreshes from 0.3–1.2% to 2.7–4.0%.
- The board must be large enough to pan about 2,800 pixels sideways at 100%. On a smaller one it stops with an error.
- The wait before a move's first frame isn't in the percentage. It has its own column.
- It counts every frame the window shows. It stops if a pan or pinch doesn't end where it was sent, and warns if a CSS animation is running, because those frames would hide the board's missed ones.
- It turns off `ThrottleMainFrameTo60Hz`, a Chrome experiment that holds pages to 60 updates a second. A browser with that experiment on will show fewer frames than this.

To see what glass costs on the display and not only in callbacks, run `frames.mjs` on your own board with it on and off.

### Test a large window at 120 Hz

A Mac satellite's own display stops at 60 Hz, which hides some costs. Start the virtual display in [display.m](display.m) first, and go on once its log ends in `120.0 Hz`:

```sh
clang -fobjc-arc -framework Foundation -framework CoreGraphics benchmarks/display.m -o /tmp/display
nohup /tmp/display 120 >/tmp/display.log 2>&1 &
```

`layers.html` is a board to test there: 114 phones with headings and section backgrounds in an HTML layer under the canvas, and lines over the phones. Add `?bare` to leave the HTML layer out. To compare two versions of Panache, serve this checkout's benchmark with both versions of `src/`, where `<old>` is a checkout of the old version:

```sh
mkdir -p /tmp/pair/before /tmp/pair/after
cp -R <old>/src benchmarks /tmp/pair/before/ && cp -R src benchmarks /tmp/pair/after/
python3 -m http.server 8000 -d /tmp/pair >/dev/null 2>&1 &
node benchmarks/frames.mjs before=http://localhost:8000/before/benchmarks/layers.html after=http://localhost:8000/after/benchmarks/layers.html --runs 6 --size 2506x1439
```

The report's first line should say 120 Hz, give or take one. On December 31, 2026, `layers.html` missed an estimated 16.7% of refreshes panning nearby, 19.1% pinching, 10.3% in flicks and 1.2% panning the whole board. That was six runs in Chrome 159 on a virtual Apple M6, at 2,506 × 1,292 CSS pixels, 2× and 120 Hz. A virtual Mac shares its GPU, so use these numbers for comparisons, not as what a real Mac misses.

An invisible one-pixel `backdrop-filter` over the board cut the pinching figure to 2.3%. Panache leaves it out: it relies on how Chrome happens to combine layers, and Michael couldn't feel a difference side by side on his own Mac.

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
