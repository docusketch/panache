# Working on Panache

- Building a canvas in another project? Follow [Using Panache](docs/using-panache.md).
- Keep `src/` usable as plain browser modules without a build step or runtime dependencies. Keep design-specific behavior in the demo and benchmark pages.
- Route gestures through `camera.js`. Keep layout reads, DOM changes and preview generation out of `onMove`.
- Preserve interacted frames through pan, zoom and deselection. Detaching a node can reset nested scroll positions or reload an iframe.
- Do the testing yourself, and report the results instead of asking someone to check. Start a Mac satellite for what a Linux orb can't show: GPU speed, macOS Chrome and Safari. Leave to a person only what neither machine has, a physical trackpad or touchscreen and a display above 60 Hz, and say exactly what to try.
- For runtime changes, run `node tests/run.mjs` in the orb and on the Mac satellite. See [test requirements](tests/README.md).
- For changes to drawing, motion or input, [compare speed before and after](benchmarks/README.md#compare-two-versions-of-panache) on the Mac satellite. An orb has no GPU, so its frame rates don't count.
