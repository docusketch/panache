<p><picture><source media="(prefers-color-scheme: dark)" srcset="docs/readme-logo-dark.svg"><img src="docs/readme-logo.svg" alt="Panache" width="220"></picture></p>

**Panache** is a buttery-smooth canvas you can use to lay out interactive HTML frames.

If you love the **benefits of HTML prototyping** but miss having **a big canvas like Figma**, Panache might help.



## Usage

Just tell your agent to build your design artifacts with Panache. For example:


> Use [Panache](docs/using-panache.md) to build a canvas for exploring this idea. Put each option in its own frame, side by side, so I can compare them and click into any one.


## Benchmarks

Panache is very opinionated about performance but agnostic about most everything else.

We zoomed from 3% to 100% and back over six seconds on a [board of 362 phone designs](docs/research.md), first as plain HTML and then with tiled previews like the ones Panache draws.

| Canvas types | Avg. FPS | Longest pause | Frames over 20 ms |
| --- | ---: | ---: | ---: |
| Raw HTML | 12 | 525 ms | 70 of 70 |
| Raw HTML, virtualized | 15 | 76 ms | 92 of 93 |
| Tiled previews, Canvas 2D | 110 | 26 ms | 1 of 661 |
| **Panache** | **120** | **17 ms** | **0 of 720** |

One run each in Chrome 159 on an Apple M4 Pro, 1,974 × 1,064 at 2×, on an earlier version of the board.


## License

Private review draft. No license granted yet.
