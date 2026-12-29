# What we measured

## Why draw previews?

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

## Run the included benchmark

Serve the project, open [Benchmark](../benchmarks/index.html) and select **Run comparison**. Keep the tab visible. The default scene generates 400 distinct designs from 16 layouts. The other scene places three designs 1,000 times, so Panache can reuse previews. Neither scene reproduces the phone experiment above.

Each pass builds a fresh board, discarding any edits. Live HTML mounts every frame. Panache prepares previews and mounts frames on interaction. Setup includes two animation frames after mounting, but some painting may continue into the one-second warm-up. Both passes then use the same camera to pan and zoom from overview to 100% and back over six seconds. The selected mode runs last. Switch modes and repeat to check for an order effect.

Choose **Copy results** to share the table. Append `?renderer=2d` to compare Canvas 2D against live HTML instead. Software WebGL can be slower than either on a machine without GPU acceleration. Inspect previews up close too: the same 24-megapixel budget is shared by all distinct designs.

Compare runs at the same viewport, display refresh rate and pixel ratio. Record the browser and hardware. The 95th percentile is the gap that 95% of callbacks met or beat. The worst gap can reveal a hitch hidden by a high average. These timings don't prove the GPU presented every frame. Watch for text sharpening or controls jumping after motion stops, and test the actual content you plan to ship.
