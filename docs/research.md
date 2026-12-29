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

Serve the project, open [Benchmark](../benchmarks/index.html) and run it with the tab visible. It warms up for one second and measures six seconds of motion from overview to 100% and back. It repeats three designs across 1,000 positions. It does **not** simulate 1,000 distinct live applications or reproduce the earlier experiments.

Compare runs at the same viewport, display refresh rate and pixel ratio. Record the browser and hardware. The 95th percentile is the gap that 95% of callbacks met or beat. The worst gap can reveal a hitch hidden by a high average. These timings don't prove the GPU presented every frame. Watch for text sharpening or controls jumping after motion stops, and test the actual content you plan to ship.
