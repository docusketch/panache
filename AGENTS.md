# Adapting Panache

- Start with `index.html` for behavior in `mount(node)` or `examples/frames.js` for mixed-size designs. Keep the four files in `src/` together and load `camera.css` once. Serve the folder over HTTP; no build step is required.
- Give the board a positioned, empty container with a defined size. In a framework, create the board after mount and call `destroy()` on teardown. Update the scene when designs change, not on every camera movement.
- Give each independently interactive design its own stable ID and non-overlapping bounds. Grouping a whole row into one frame keeps all its neighbors live after one scroll.
- Only insert trusted HTML. Supply a preview image for embedded pages and designs that need scripts or external styles. Attach events in `mount`, scoped to the supplied node. Repeated designs can be live simultaneously.
- Keep content rules in the designs. Use the shared camera for gestures. Keep DOM measurement, markup changes and preview generation out of `onMove`.
- Test with two frames: edit or scroll one, visit the other, zoom out and return. Check that the first frame still shows the change. Repeat with `{ renderer: '2d' }` as the third argument to `board`. For rendering changes compare the same route in `benchmarks/` before and after.
