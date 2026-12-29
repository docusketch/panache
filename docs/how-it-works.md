# From preview to live HTML

Serve the repository [over HTTP](using-panache.md#start-with-two-frames) and open the root page. Click **Arial**, choose **Italic** and press Escape. The same button stays in the document, but it's inert until you return.

## Preparing a board

`board(view, await prepare(frames), options)` returns the board controls used below. The optional third argument accepts `onSelect(frame)` to follow selection changes (no frame when deselected) and `renderer: '2d'` to force Canvas 2D.

`prepare(frames)` groups matching dimensions and markup (or preview URL). It renders one initial preview per design with up to four jobs in flight. Distinct designs share a target of 24 million pixels, capped at 2× density and 2,048 pixels per side. The overview fits inside 3,072 × 3,072 pixels.

While idle, the board renders sharper previews one at a time, up to 2× and 2,048 pixels per side. Visible designs take priority, starting near the center or where the pointer pauses in the overview. Camera movement cancels pending upgrades. Repeated placements share an upgrade, and distant upgrades make room for nearby ones. The extra cache holds at most eight million pixels, not counting GPU mipmaps, the original previews or live HTML.

## Moving the camera

`camera.js` turns wheel, pointer, touch and keyboard input into one translation and scale per animation frame. `camera.css` clips the viewport without creating a scroll container. To zoom around a cursor, the camera keeps the same world point under that cursor as the scale changes.

`board.js` uses the overview at a distance. Closer in, it draws only visible designs. Canvas 2D uses the same source images if WebGL 2 is unavailable or loses its context. Live HTML sits above the canvas. The renderer omits its preview or clears its rectangle from the overview so transparent areas don't show stale pixels. Use non-overlapping frames.

When you zoom in, Panache predicts the viewport at reading size around your pointer or pinch. For a glide it knows the destination. It prepares up to eight nearby designs as inert HTML before the first zoom paint, without selecting them or calling `mount`.

At the start of a pan at 40% zoom or closer, Panache prepares up to eight designs in the next viewport along your direction of travel. On longer pans, WebGL draws visible frames first, then uploads at most one upcoming texture per animation frame. It estimates the next eight frames of travel from the latest movement. This reuses existing previews without generating new images during a gesture.

After 200 ms of stillness, Panache fills in visible HTML at 75% zoom or closer, or from 40% if the preview would stretch. It releases untouched frames outside the detail view. Frames with a supplied preview or an iframe wait for selection. Text outside the prediction can still look soft during motion.

## Keeping changes

`canvas.focus(frame)` takes a frame object from the current scene. Selection mounts the HTML and calls `mount(node)` if provided. Merely visiting a frame is temporary. A click inside, an input event, scrolling or an embedded iframe keeps that node connected after deselection. Background scripts and timers can still run.

`canvas.update(await prepare(nextFrames))` preserves a live node when its ID, markup and dimensions match. Moving it is safe. A replacement mount callback alone won't rerun on a preserved node. Use a new ID to force a fresh instance. Keep persistent application state outside the board.

`canvas.cam.glide(canvas.fit())` returns to the whole board. Wheel routing on live content defaults to click-to-enter. Set `canvas.cam.scroll` to `'hover'` for hover routing or `'off'` for board-only panning. These settings don't activate previews.

Previews use HTML-in-Canvas where available and SVG for self-contained markup elsewhere. See [bringing your own HTML](using-panache.md#bring-your-own-html) for embedded pages and custom previews.

The overview is visual. Provide keyboard navigation with `canvas.focus(frame)` as in the demo, and keep essential content accessible outside the canvas.
