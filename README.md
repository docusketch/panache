<p><picture><source media="(prefers-color-scheme: dark)" srcset="docs/readme-logo-dark.svg"><img src="docs/readme-logo.svg" alt="Panache" width="220"></picture></p>

**Panache** is a buttery-smooth canvas you can use to lay out interactive HTML frames.

If you love the **benefits of HTML prototyping** but miss having **a big canvas like Figma**, Panache might help.



## Usage

Just tell your agent to build your design artifacts with Panache. For example:


> Use [Panache](docs/using-panache.md) to build a canvas for exploring this idea. Put each option in its own frame, side by side, so I can compare them and click into any one.


## Benchmarks

Panache is very opinionated about performance but agnostic about most everything else.

We zoomed from 3% to 100% and back over six seconds on a board of 362 phone designs. Each approach used the same HTML and camera path.

| Rendering | Avg. FPS | Longest pause | Gaps over 20 ms |
| --- | ---: | ---: | ---: |
| Raw HTML | 24.9 | 71.5 ms | 149 of 150 |
| Virtualized HTML | 28.1 | 300.0 ms | 77 of 170 |
| Canvas 2D | 70.0 | 15.3 ms | 0 of 421 |
| Panache (WebGL 2) | 70.0 | 15.4 ms | 0 of 420 |

Here’s how average FPS changed with the content. Both Panache and its Canvas 2D fallback draw previews. Raw HTML kept up on simpler boards.

| Board | Raw HTML | Virtualized HTML | Canvas 2D | Panache (WebGL 2) |
| --- | ---: | ---: | ---: | ---: |
| 362 phone designs | 24.9 | 28.1 | 70.0 | 70.0 |
| 400 mixed designs | 69.5 | 69.5 | 70.0 | 70.0 |
| 400 type specimens | 69.3 | 69.7 | 70.0 | 70.0 |
| 400 charts | 70.0 | 70.0 | 70.0 | 70.0 |
| 400 forms | 69.8 | 70.0 | 70.0 | 70.0 |
| 400 calendars | 14.3 | 14.5 | 70.0 | 70.0 |
| 1,000 placements of three designs | 70.0 | 62.0 | 70.0 | 70.0 |

One run each in Chrome 159 on an Apple M4 Pro, 2,566 × 1,378 at 2×. FPS measures animation callbacks after warm-up. Setup took 1,306 ms for Panache versus 699 ms for raw HTML on the phone board. [Full results](docs/benchmark-m4-pro.md) · [Run it yourself](docs/research.md#run-the-four-way-comparison)

## License

Private review draft. No license granted yet.
