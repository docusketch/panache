<p><picture><source media="(prefers-color-scheme: dark)" srcset="docs/readme-logo-dark.svg"><img src="docs/readme-logo.svg" alt="Panache" width="220"></picture></p>

**Panache** is a buttery-smooth canvas you can use to lay out your designs in HTML.

If you love the **benefits of HTML prototyping** but miss having **a big canvas like Figma**, Panache is for you.

![An island travel design board panning and zooming on a Panache canvas](docs/isola.svg)

## Usage

Give your agent the GitHub URL and tell it what you want to explore. For example:

> Use Panache (https://github.com/docusketch/panache) to build a canvas for exploring this idea. Put each option in its own frame, side by side, so I can compare them and click into any one.

Put anything you want on the canvas. Frames, text, images, custom HTML controls, whatever. Panache is very opinionated about performance but agnostic about most everything else.

See more in the [guide for agents](docs/using-panache.md).

## Why this exists

1. We're making tons of artifacts to explore and share work. I prefer my artifacts to be simple documents, source-controlled in a repo.
2. Contemporary agents are great at creating tons of design variations. This is great for quickly finding a global maximum.
3. Two-dimensional canvases are awesome for visualizing these variations and seeing the whole "landscape" of exploration.
4. HTML prototyping is awesome. Agents are great at HTML and CSS and JavaScript. You can build control surfaces right next to the frames they're controlling to tweak and adjust designs in really powerful ways.
5. But tools like Figma and Paper make it hard if not impossible to build custom design tool UI.
6. And building a performant 2D canvas in HTML can be challenging.
7. So this implementation reference helps agents start with a great foundation for new design artifacts.

## Benchmarks

| Metric | Raw HTML | Virtualized HTML | Panache |
| --- | ---: | ---: | ---: |
| Average FPS ↑ (higher is better) | 17.6–19.3 | 33.3–35.6 | **70.0** |
| Missed display frames ↓ (lower is better) | 3,565 / 4,843 | 2,522 / 5,024 | **0 / 4,806** |
| Frames on time ↑ | 3.6–3.9% | 83.2–87.0% | **100.0%** |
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

<details>
<summary>Testing details</summary>

- **Machine:** Apple M4 Pro, Chrome 159, December 29, 2026
- **Display:** 2,506 × 1,439 CSS pixels at 2× and 70 Hz
- **Runs:** four, in three different orders
- **Workload:** the same 21-second trackpad tour of 762 distinct designs for all three approaches
- **Reading the table:** ranges span the lowest and highest run, and counts are totals over all four runs. ↑ means higher is better, ↓ means lower is better, and **bold** marks the best result in each row, including ties.

[Run the benchmark yourself](benchmarks/README.md#run-the-benchmark) or read [what makes the comparison fair](benchmarks/README.md#what-makes-the-comparison-fair).

</details>

## License

Copyright © 2026 DocuSketch.

Licensed under the [MIT License](LICENSE).
