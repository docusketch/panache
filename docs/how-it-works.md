# From preview to live HTML

Open the [type specimens](../index.html). Before you click **Arial**, the orange print is pixels on one canvas. Once you click it, the browser owns a real button. After you choose **Italic** and press Escape, the same button is still in the document, but inert until you return.

## Preparing a board

`board(view, await prepare(frames), options)` returns the board controls used below. The optional third argument accepts `onSelect(frame)` to follow selection changes (no frame when deselected) and `renderer: '2d'` to force Canvas 2D.

`prepare(frames)` groups matching dimensions and markup (or preview URL). It renders each design once with up to four jobs in flight. Distinct designs share a target of 24 million pixels, capped at 2× density and 2,048 pixels per side. This limits preview resolution, not total memory. The overview fits inside 3,072 × 3,072 pixels.

## Moving the camera

`camera.js` turns wheel, pointer, touch and keyboard input into one translation and scale per animation frame. `camera.css` clips the viewport without creating a scroll container. To zoom around a cursor, the camera keeps the same world point under that cursor as the scale changes.

`board.js` uses the overview at a distance. Closer in, it skips frames outside the viewport and uploads each visible design to WebGL only when first needed. Canvas 2D uses the same source images if WebGL 2 is unavailable or loses its context. Live HTML sits above the canvas. The renderer omits its preview or clears its rectangle from the overview so transparent areas don't show stale pixels. Use non-overlapping frames.

## Keeping changes

`canvas.focus(frame)` takes a frame object from the current scene. Selection mounts the HTML and calls `mount(node)` if provided. Merely visiting a frame is temporary. A click inside, an input event, scrolling or an embedded iframe keeps that node connected after deselection. Background scripts and timers can still run.

`canvas.update(await prepare(nextFrames))` preserves a live node when its ID, markup and dimensions match. Moving it is safe. A replacement mount callback alone won't rerun on a preserved node. Use a new ID to force a fresh instance. Keep persistent application state outside the board.

`canvas.cam.glide(canvas.fit())` returns to the whole board. Wheel routing on live content defaults to click-to-enter. Set `canvas.cam.scroll` to `'hover'` for hover routing or `'off'` for board-only panning. These settings don't activate previews.

## Bringing an existing design

Give each frame a stable ID, nonnegative coordinates and dimensions in CSS pixels. Attach behavior in `mount(node)`. In a framework, create the board inside an empty, sized container after mount and call `canvas.destroy()` on teardown.

Previews use HTML-in-Canvas where available and SVG for self-contained markup elsewhere. For scripts, external styles or embedded pages, supply a `preview` image URL from the same origin or a server that allows CORS. Only same-origin iframes can pass gestures to the camera.

The overview is visual. Provide keyboard navigation with `canvas.focus(frame)` as in the demo, and keep essential content accessible outside the canvas.
