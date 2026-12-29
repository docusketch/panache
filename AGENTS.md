# Working on Panache

- Building a canvas in another project? Follow [Using Panache](docs/using-panache.md).
- Keep `src/` usable as plain browser modules without a build step or runtime dependencies. Keep design-specific behavior in examples.
- Route gestures through `camera.js`. Keep layout reads, DOM changes and preview generation out of `onMove`.
- Preserve interacted frames through pan, zoom and deselection. Detaching a node can reset nested scroll positions or reload an iframe.
- Run `node tests/run.mjs` for runtime changes. See [test requirements](tests/README.md). For rendering changes compare the [same benchmark](docs/research.md) before and after on the same machine.
