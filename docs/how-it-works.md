# From preview to live HTML

Serve the repository [over HTTP](using-panache.md#start-with-two-frames) and open the root page. Click **Arial**, choose **Italic** and press Escape. The same button stays in the document, but it's inert until you return.

## Preparing a board

`board(view, await prepare(frames), options)` returns the board controls used below, listed with the options in the [board reference](using-panache.md#board-reference). Panache always draws with Canvas 2D: it ignores the older `renderer` option and calls `onRenderer('2d')` once for code that checks.

`prepare(frames)` groups matching dimensions and markup (or preview URL). It renders one initial preview per design with up to four jobs in flight. Distinct designs share a target of 24 million pixels, capped at 2× density and 2,048 pixels per side. The overview fits inside 3,072 × 3,072 pixels.

Shrinking an image by more than half in one draw skips pixels and breaks up small text. Panache therefore halves each preview and the overview up front, repeatedly, until its longer side is 128 pixels or less, and draws the smallest copy that covers the pixels on screen. The copies add roughly a third to the memory of each preview they are made for. Pass what `prepare` returns to `board` or `update` as it is: its contents can change between versions. Nothing is filtered again during a move.

With HTML-in-Canvas, `prepare` waits for each `<img>` and `background-image` photo and keeps its file in memory with the previews. Chrome drops a photo that no element uses, so without this, HTML inserted by a zoom or pan could appear without its photos until they downloaded again. Only the files are kept: Chrome still frees decoded pixels when it needs the memory. The files go when `update` replaces the scene or `destroy` runs, unless your code still holds the old scene.

While idle, the board renders sharper previews one at a time, up to 2× and 2,048 pixels per side. Visible designs take priority, starting near the center or where the pointer pauses in the overview. Camera movement cancels pending upgrades. Repeated placements share an upgrade, and distant upgrades make room for nearby ones. The extra cache holds at most eight million pixels plus their smaller copies, not counting the original previews or live HTML.

## Moving the camera

`camera.js` turns wheel, pointer, touch and keyboard input into one translation and scale per animation frame. `scroll.js` decides whether a wheel gesture belongs to the board or to content that scrolls. `camera.css` clips the viewport without creating a scroll container. To zoom around a cursor, the camera keeps the same world point under that cursor as the scale changes.

`board.js` draws previews on one Canvas 2D canvas: the overview at a distance and, closer in, only visible designs. Live HTML sits above the canvas, which omits its preview or clears its rectangle from the overview so transparent areas don't show stale pixels. Use non-overlapping frames.

`drawOver` paints on that same canvas while the board shows only previews. When any live HTML exists, including an edited frame that stays live after you zoom out, it paints on a second canvas above the HTML, the size of the view. The board picks the canvas on every draw, so lines never drop behind HTML that a zoom or pan has just inserted.

`glass.js` handles live frames that use `backdrop-filter` or an SVG filter, `filter: url(…)`. Where the browser can draw HTML into a canvas, the frame's HTML sits in a canvas of its own, which the browser repaints when the content changes. A camera move only transforms the finished picture. The preview stands in until the first paint, and a new size waits for the next one, so the frame is never blank.

At rest the canvas gets the pixels its zoom needs, up to three for each CSS pixel and 4,096 on its longer side, so text in it softens past 150% on a 2× display, or sooner in a very large frame. A 393 × 852 phone takes about 5 MB at 2× and 12 MB at 3×. A changed frame that stays live drops to one pixel for each CSS pixel while it's out of view or the board is below 40% zoom, and looks soft on the way back until the camera rests.

The HTML never moves back out, because that would lose undo history, selections and scroll positions. Scrolling inside such a frame therefore repaints it. The exceptions are a frame that adds an iframe, because Chrome 159 can crash there, and one the browser fails to draw. Those become plain HTML for good, and the browser works their glass out again in every frame. The switch keeps selections and scroll positions but clears undo history.

When you zoom in, Panache predicts the viewport at reading size around your pointer or pinch. For a glide it knows the destination. It prepares up to eight nearby designs as inert HTML before the first zoom paint, without selecting them or calling `mount`.

At the start of a pan at 40% zoom or closer, Panache prepares up to eight designs in the next viewport along your direction of travel. During a gesture the canvas draws existing previews and never generates new images.

After 200 ms of stillness, Panache fills in visible HTML at 75% zoom or closer, or from 40% if the preview would stretch. It releases untouched frames outside the detail view. Frames with a supplied preview or an iframe wait for selection. Text outside the prediction can still look soft during motion.

## Keeping changes

`canvas.focus(frame)` takes a frame object from the current scene. Selection mounts the HTML and calls `mount(node)` if provided. Merely visiting a frame is temporary. A click inside, an input event, scrolling or an embedded iframe keeps that node connected after deselection. Background scripts and timers can still run.

`canvas.update(await prepare(nextFrames))` preserves a live node when its ID, markup and dimensions match. Moving it is safe. A replacement mount callback alone won't rerun on a preserved node. Use a new ID to force a fresh instance. Keep persistent application state outside the board.

`canvas.cam.glide(canvas.fit())` returns to the whole board. Wheel routing on live content defaults to click-to-enter. Set `canvas.cam.scroll` to `'hover'` for hover routing or `'off'` for board-only panning. These settings don't activate previews.

Previews use HTML-in-Canvas where available. Elsewhere, including Safari and Firefox, they go through an SVG image, which sees only the frame's own markup. See [bringing your own HTML](using-panache.md#bring-your-own-html) for embedded pages and custom previews.

The overview is visual. Provide keyboard navigation with `canvas.focus(frame)` as in the demo, and keep essential content accessible outside the canvas.
