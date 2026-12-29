# Panache benchmarks

On an M4 Pro, raw HTML and Panache both reached 70 fps on four boards. The biggest difference was the calendar grid: 13.1 fps with raw HTML and 70 with Panache. [Run the six comparisons](#run-the-six-comparisons) on your own hardware.

## What changes with the content?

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

## The original phone experiment

We ran the same six-second zoom from 3% to 100% and back on an earlier board of 362 phone designs. At the widest view, every group was visible, so mounting only nearby groups helped little.

| Rendering strategy | Average fps | Longest gap | Gaps over 20 ms |
| --- | ---: | ---: | ---: |
| Live HTML | 12 | 525 ms | 70 / 70 |
| Nearby groups only | 15 | 76 ms | 92 / 93 |
| Canvas 2D tiles | 110 | 26 ms | 1 / 661 |
| WebGL 2 tiles | 120 | 17 ms | 0 / 720 |

One run per strategy, Chrome 159 on an Apple M4 Pro, 1,974 × 1,064 CSS pixels at 2×. These are animation callback timings from the original tiled board. The included benchmark uses a different scene and generates previews from HTML.

## Why keep changed frames live?

Replacing a scrolled frame with its original preview made it look as if the design had reset. Freezing a newer image fixed that but created a different problem. In four software-rendered Chrome trials at 200 interacted frames, the median browser memory footprint was 984 MiB live, 887 MiB with 1× snapshots and 1,551 MiB with 2× snapshots. The 1× text visibly sharpened on re-entry. These were Linux process memory measurements, not JavaScript heap sizes.

We also tried `content-visibility: auto` without snapshots. On an M4 Pro at 2,926 × 1,438 and 2× density, both versions averaged 70 fps on a zoom tour and a close pan. Neither had a callback gap over 20 ms. All 200 frames retained their edits, buttons and scroll positions. Chrome skipped 32 at rest when zoomed in and none in the full overview. A matched manual memory reading was 282 MB live and 297 MB with automatic skipping. One pair can't establish a memory benefit. We kept the simpler live behavior.

## Run the six comparisons

Run `python3 -m http.server 8000` from the repository root and open `http://localhost:8000/benchmarks/`. Choose **Run all six** (about two minutes) or pick a scene and choose **Run comparison**. Leave the tab visible and the window unchanged. **Copy results** exports the completed pairs as Markdown.

| Scene | Frames | What the camera moves across |
| --- | ---: | --- |
| Mixed designs | 400 | 16 layouts, including tickets, chat threads and product cards |
| Type specimens | 400 | Posters and type samples with varied fonts and sizes |
| Charts | 400 | Inline SVG bars and line plots |
| Forms | 400 | Native checkboxes and editable notes |
| Calendars | 400 | Dense CSS grids of dates and labels |
| Repeated placements | 1,000 | Three designs reused across the board |

Each pass starts fresh, discarding edits. Raw HTML mounts every frame. Panache prepares previews. The route measures navigation before any interaction, not typing or scrolling inside frames. Setup includes two animation frames after mounting. Painting may continue into the one-second warm-up. Both passes use the same camera to pan and zoom from overview to 100% and back over six seconds. The selected mode runs last. Switch modes and repeat to check for an order effect.

The route sets the camera position directly, so it bypasses zoom prediction. To check [predictive loading](how-it-works.md#moving-the-camera), choose Type specimens and pinch toward a design away from the center without clicking it. Watch the small text as you approach 100%, then compare it with the text after you stop.

Append `?autorun=all` to run the suite on load or `?scene=charts&renderer=2d&autorun=1` for one Canvas 2D comparison. After `body[data-done]` appears, read `window.panacheBench.results`. A full suite has 12 rows. Software WebGL can be slower than raw HTML. Inspect previews up close too: the same 24-megapixel budget is shared by all distinct designs.

Compare runs at the same viewport, display refresh rate and pixel ratio. Record the browser and hardware. The 95th percentile is the gap that 95% of callbacks met or beat. The worst gap can reveal a hitch hidden by a high average. These timings don't prove the GPU presented every frame. Watch for text sharpening or controls jumping after motion stops, and test the actual content you plan to ship.
