<p><picture><source media="(prefers-color-scheme: dark)" srcset="docs/readme-logo-dark.svg"><img src="docs/readme-logo.svg" alt="Panache" width="220"></picture></p>

**Panache** is a buttery-smooth canvas you can use to lay out interactive HTML frames.

If you love the **benefits of HTML prototyping** but miss having **a big canvas like Figma**, Panache might help.



## Usage

Give your agent the GitHub URL and tell it what you want to explore. For example:

> Use Panache (https://github.com/docusketch/panache) to build a canvas for exploring this idea. Put each option in its own frame, side by side, so I can compare them and click into any one.

See more in the [guide for agents](docs/using-panache.md)

## Benchmarks

Panache is very opinionated about performance but agnostic about most everything else.

[The benchmark](benchmarks/) plays one 21-second trackpad tour of 762 distinct designs: long, fast pans with reversals, pinches from the whole board to reading size and back, and live HTML taking over from previews. It runs raw HTML, virtualized HTML and Panache's Canvas 2D on the same route in random order, then reports missed display frames, pauses and main-thread stalls. See [how it works and how to run it](docs/research.md#run-the-benchmark).

### Results on an M4 Pro

Four runs on an Apple M4 Pro in Chrome 159, December 29, 2026, at 2,506 × 1,439 CSS pixels, 2× and 70 Hz, in three different orders. Ranges span the lowest and highest run. Counts are totals over all four runs. ↑ Higher is better. ↓ Lower is better. **Bold** marks the best result in each row, including ties.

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

Canvas 2D drew a new frame on every 70 Hz refresh during motion in all four runs. At this refresh rate the benchmark can't show how much headroom it has left.

### Earlier results

These tables come from the retired four-way suite on an M4 Pro (December 29, 2026): a six-second sweep on separate boards, with WebGL 2 as a fourth renderer. They aren't comparable with the current benchmark.

↑ Higher is better. ↓ Lower is better. **Bold** marks the best result in each row, including ties. Gaps over 20 ms are shown as a fraction of all frame gaps.

#### 400 calendars

| Metric | Raw HTML | Virtualized HTML | Canvas 2D | Panache (WebGL 2) |
| --- | ---: | ---: | ---: | ---: |
| Average FPS ↑ (higher is better) | 14.3 | 14.5 | **70.0** | **70.0** |
| Longest pause (ms) ↓ (lower is better) | 72.4 | 85.7 | **15.3** | **15.3** |
| Gaps over 20 ms ↓ | 85 / 86 | 87 / 88 | **0 / 421** | **0 / 420** |
| Median gap (ms) ↓ | 71.4 | 71.4 | **14.3** | **14.3** |
| 95th percentile gap (ms) ↓ | 71.9 | 72.3 | **15.0** | **15.0** |
| Longest warm-up pause (ms) ↓ | 96.1 | 71.5 | 14.6 | **14.3** |
| Setup (ms) ↓ | **159** | 183 | 1,441 | 1,444 |
| Preview generation (ms) ↓ | – | – | **1,415** | 1,419 |
| Elements at overview | 17,635 | 17,635 | – | – |
| Fewest mounted frames | 400 | 336 | – | – |

<details>
<summary>362 phone designs</summary>

| Metric | Raw HTML | Virtualized HTML | Canvas 2D | Panache (WebGL 2) |
| --- | ---: | ---: | ---: | ---: |
| Average FPS ↑ (higher is better) | 24.9 | 28.1 | **70.0** | **70.0** |
| Longest pause (ms) ↓ (lower is better) | 71.5 | 300.0 | **15.3** | 15.4 |
| Gaps over 20 ms ↓ | 149 / 150 | 77 / 170 | **0 / 421** | **0 / 420** |
| Median gap (ms) ↓ | 42.8 | 14.9 | **14.3** | **14.3** |
| 95th percentile gap (ms) ↓ | 43.0 | 85.8 | **14.9** | 15.1 |
| Longest warm-up pause (ms) ↓ | 54.7 | 385.6 | 15.2 | **14.3** |
| Setup (ms) ↓ | 699 | **591** | 1,305 | 1,306 |
| Preview generation (ms) ↓ | – | – | **1,278** | 1,281 |
| Elements at overview | 49,904 | 49,904 | – | – |
| Fewest mounted frames | 362 | 68 | – | – |

</details>

<details>
<summary>400 mixed designs</summary>

| Metric | Raw HTML | Virtualized HTML | Canvas 2D | Panache (WebGL 2) |
| --- | ---: | ---: | ---: | ---: |
| Average FPS ↑ (higher is better) | 69.5 | 69.5 | **70.0** | **70.0** |
| Longest pause (ms) ↓ (lower is better) | 28.6 | 42.8 | **15.3** | 15.4 |
| Gaps over 20 ms ↓ | 3 / 418 | 2 / 417 | **0 / 420** | **0 / 420** |
| Median gap (ms) ↓ | **14.3** | **14.3** | **14.3** | **14.3** |
| 95th percentile gap (ms) ↓ | 14.9 | **14.4** | 15.0 | 15.2 |
| Longest warm-up pause (ms) ↓ | **14.4** | 28.5 | **14.4** | 14.7 |
| Setup (ms) ↓ | 71 | **57** | 1,443 | 1,445 |
| Preview generation (ms) ↓ | – | – | 1,419 | **1,418** |
| Elements at overview | 5,646 | 5,646 | – | – |
| Fewest mounted frames | 400 | 265 | – | – |

</details>

<details>
<summary>400 type specimens</summary>

| Metric | Raw HTML | Virtualized HTML | Canvas 2D | Panache (WebGL 2) |
| --- | ---: | ---: | ---: | ---: |
| Average FPS ↑ (higher is better) | 69.3 | 69.7 | **70.0** | **70.0** |
| Longest pause (ms) ↓ (lower is better) | 71.5 | 42.8 | **15.3** | **15.3** |
| Gaps over 20 ms ↓ | 1 / 416 | 1 / 418 | **0 / 420** | **0 / 420** |
| Median gap (ms) ↓ | **14.3** | **14.3** | **14.3** | **14.3** |
| 95th percentile gap (ms) ↓ | **14.4** | **14.4** | 15.1 | 15.0 |
| Longest warm-up pause (ms) ↓ | **14.3** | 14.7 | 14.8 | 14.9 |
| Setup (ms) ↓ | 45 | **43** | 1,443 | 1,443 |
| Preview generation (ms) ↓ | – | – | 1,419 | **1,418** |
| Elements at overview | 2,600 | 2,600 | – | – |
| Fewest mounted frames | 400 | 264 | – | – |

</details>

<details>
<summary>400 charts</summary>

| Metric | Raw HTML | Virtualized HTML | Canvas 2D | Panache (WebGL 2) |
| --- | ---: | ---: | ---: | ---: |
| Average FPS ↑ (higher is better) | **70.0** | **70.0** | **70.0** | **70.0** |
| Longest pause (ms) ↓ (lower is better) | **15.2** | 15.4 | 15.3 | 15.3 |
| Gaps over 20 ms ↓ | **0 / 421** | **0 / 420** | **0 / 420** | **0 / 420** |
| Median gap (ms) ↓ | **14.3** | **14.3** | **14.3** | **14.3** |
| 95th percentile gap (ms) ↓ | **14.4** | **14.4** | 15.0 | 15.0 |
| Longest warm-up pause (ms) ↓ | **14.3** | **14.3** | **14.3** | 14.4 |
| Setup (ms) ↓ | 53 | **43** | 1,443 | 1,442 |
| Preview generation (ms) ↓ | – | – | 1,418 | **1,417** |
| Elements at overview | 4,600 | 4,600 | – | – |
| Fewest mounted frames | 400 | 357 | – | – |

</details>

<details>
<summary>400 forms</summary>

| Metric | Raw HTML | Virtualized HTML | Canvas 2D | Panache (WebGL 2) |
| --- | ---: | ---: | ---: | ---: |
| Average FPS ↑ (higher is better) | 69.8 | **70.0** | **70.0** | **70.0** |
| Longest pause (ms) ↓ (lower is better) | 28.7 | **15.0** | 15.3 | 15.4 |
| Gaps over 20 ms ↓ | 1 / 419 | **0 / 420** | **0 / 421** | **0 / 421** |
| Median gap (ms) ↓ | **14.3** | **14.3** | **14.3** | **14.3** |
| 95th percentile gap (ms) ↓ | **14.4** | **14.4** | 15.0 | 15.1 |
| Longest warm-up pause (ms) ↓ | 42.8 | 14.5 | **14.3** | 14.4 |
| Setup (ms) ↓ | 56 | **43** | 1,443 | 1,443 |
| Preview generation (ms) ↓ | – | – | 1,418 | **1,417** |
| Elements at overview | 3,800 | 3,800 | – | – |
| Fewest mounted frames | 400 | 350 | – | – |

</details>

<details>
<summary>1,000 placements of three designs</summary>

| Metric | Raw HTML | Virtualized HTML | Canvas 2D | Panache (WebGL 2) |
| --- | ---: | ---: | ---: | ---: |
| Average FPS ↑ (higher is better) | **70.0** | 62.0 | **70.0** | **70.0** |
| Longest pause (ms) ↓ (lower is better) | **15.1** | 85.7 | 15.3 | 15.2 |
| Gaps over 20 ms ↓ | **0 / 420** | 20 / 372 | **0 / 420** | **0 / 421** |
| Median gap (ms) ↓ | **14.3** | **14.3** | **14.3** | **14.3** |
| 95th percentile gap (ms) ↓ | **14.4** | 28.6 | 14.8 | 15.0 |
| Longest warm-up pause (ms) ↓ | **14.3** | 85.7 | 14.6 | 14.9 |
| Setup (ms) ↓ | 142 | 150 | **27** | 29 |
| Preview generation (ms) ↓ | – | – | 7 | **3** |
| Elements at overview | 11,326 | 11,326 | – | – |
| Fewest mounted frames | 1,000 | 257 | – | – |

</details>

[Full earlier results](docs/benchmark-m4-pro.md) · [Run the current benchmark](docs/research.md#run-the-benchmark)

## License

Copyright © 2026 DocuSketch.

Licensed under the [MIT License](LICENSE).
