# Build with Panache

Keep your design in HTML. Panache draws previews while you explore the board and activates the real HTML when you select a frame.

## Start with two frames

Keep the files in [src](../src/) together. Save this as `index.html` beside `src/` in your own project. Run `python3 -m http.server 8000` there and open `http://localhost:8000/`. No build step is required.

```html
<!doctype html>
<meta charset="utf-8">
<link rel="stylesheet" href="./src/camera.css">
<main tabindex="0" aria-label="Design options" style="position:fixed;inset:0"></main>
<script type="module">
  import { board, prepare } from './src/board.js'

  const frames = ['Ivory', 'Coral'].map((name, i) => ({
    id: name, x: i * 344, y: 0, width: 320, height: 240,
    html: `<article style="height:100%;display:grid;place-items:center;background:${i ? '#ff957d' : '#f4f3ea'}">
      <label><input type="checkbox"> ${name}</label>
    </article>`,
  }))
  const canvas = board(document.querySelector('main'), await prepare(frames))
</script>
```

Select Ivory, check its box, visit Coral, then zoom out. The check should remain visible. Return to Ivory and uncheck it.

## Board reference

`prepare(frames)` takes at least one frame and rejects an empty list, so show your own empty state and call `destroy()` when the last frame goes. Each frame has an `id`, `x`, `y`, `width`, `height` and `html`, and optionally `mount(node)` and `preview`. You can add your own fields.

`mount(node)` runs when a frame is selected, once for each copy of its live HTML. It runs again on a new `node` after `update` rebuilds the frame, or after the board has released a frame nobody changed.

`board(view, scene, options)` takes what `prepare` resolves to, and these options:

- `onSelect(frame)` runs when the selection changes, with no frame when it clears.
- `onMove(cam)` runs on every frame of a move, and once before `board` returns, so what you place in it starts in the right spot. Only set transforms in it.
- `drawOver(ctx, scale)` [draws lines over frames](#draw-lines-over-frames).

It returns:

- `focus(frame)` selects a frame and glides to it. Pass the object you last gave `prepare` for it, not its ID.
- `update(scene)` replaces every frame. A frame with the same ID, HTML and size keeps its live HTML. Any other is rebuilt, which loses text typed, focus and scrolling inside it.
- `fit()` returns the camera position that shows the whole board. Go there with `canvas.cam.glide(canvas.fit())`.
- `redraw()` runs `drawOver` again.
- `cam` is the camera, with its position in `x`, `y` and `s`. The wheel pans the board until you press inside content that scrolls. Set `canvas.cam.scroll = 'hover'` to scroll content in the selected frame once the pointer moves over it.
- `destroy()` removes the board.

The first click on a frame selects it, and only later clicks reach its controls. Escape deselects it but doesn't move the camera. To zoom out too, listen for Escape on the container, as the [demo](../index.html) does.

## Change every frame from one control

To let a control outside the board restyle the designs, build each frame's HTML from your own state, then prepare and update again. Changing a CSS variable or stylesheet on the page doesn't redraw previews. Replace the page body of the first example with this one.

```html
<main tabindex="0" aria-label="Design options" style="position:fixed;inset:0"></main>
<label style="position:fixed;left:16px;top:16px">Accent <input type="color" value="#1463ff"></label>
<script type="module">
  import { board, prepare } from './src/board.js'

  const accent = document.querySelector('input')
  const likes = { Ivory: 0, Coral: 0 } // kept here, so it survives a rebuilt frame
  const html = name => `<article style="height:100%;display:grid;place-items:center;background:#f4f3ea">
    <button style="padding:12px 20px;border:0;color:white;background:${accent.value}">${name}: ${likes[name]}</button>
  </article>`
  const frames = () => Object.keys(likes).map((name, i) => ({
    id: name, x: i * 344, y: 0, width: 320, height: 240, html: html(name),
    mount(node) {
      node.addEventListener('click', e => {
        if (!e.target.closest('button')) return
        likes[name]++
        node.innerHTML = html(name)
        stale = true // an update being prepared doesn't have this click yet
      })
    },
  }))
  const canvas = board(document.querySelector('main'), await prepare(frames()))

  // One prepare at a time, then again if anything changed meanwhile, so an older result never lands last.
  let stale = false, running = false
  async function refresh() {
    stale = true
    if (running) return
    running = true
    while (stale) {
      stale = false
      canvas.update(await prepare(frames()))
    }
    running = false
  }
  accent.addEventListener('input', refresh)
</script>
```

Click Ivory, then its button, and drag through the color picker. Both frames should follow the color, and Ivory should keep its count.

## Draw lines over frames

Pass `drawOver(ctx, scale)` to draw arrows, connectors or marks on top of the frames. Coordinates are the same world pixels as your frames. Panache calls it on every draw, keeps it in step with the camera and shows it over previews and live HTML alike, so draw each line once and don't track zoom or selection. Clicks pass through to the frames.

Replace the script above with this one. The arrow starts inside Ivory and ends at Coral. It stays on top while you zoom, pan and select either frame.

```html
<script type="module">
  import { board, prepare } from './src/board.js'

  const frames = ['Ivory', 'Coral'].map((name, i) => ({
    id: name, x: i * 480, y: 0, width: 320, height: 240,
    html: `<article style="height:100%;display:grid;place-items:center;background:${i ? '#ff957d' : '#f4f3ea'}">
      <label><input type="checkbox"> ${name}</label>
    </article>`,
  }))
  // Build paths once. drawOver runs on every frame of a pan or zoom.
  const line = new Path2D('M230 120H400V60H466'), head = new Path2D('M480 60l-14 -7v14z')
  const canvas = board(document.querySelector('main'), await prepare(frames), {
    drawOver(ctx, scale) {
      ctx.strokeStyle = ctx.fillStyle = '#1463ff'
      ctx.lineWidth = Math.max(3, 1.5 / scale) // 3 world pixels, but never thinner than 1.5 on screen
      ctx.stroke(line)
      ctx.fill(head)
    },
  })
</script>
```

Only draw in `drawOver`: no layout reads, DOM changes or new paths. Every stroke costs time on every frame, most of all with the whole board in view, so use `scale` to skip halos and other fine detail when zoomed out. When only the lines change, call `canvas.redraw()`.

Avoid two shortcuts that look right. Each dropped most frames at some zoom level when Chrome ran [without a GPU](../benchmarks/README.md#compare-ways-to-draw-lines-over-frames). A fast Mac can hide the cost:

- **Don't put an HTML or SVG layer the size of the board above the canvas.** It can pan smoothly until the first zoom, then the browser has to redraw that huge layer at each new scale. `drawOver` also drops frames without a GPU when the whole board is in view, but holds up at closer zooms.
- **Don't raise `imageSmoothingQuality` on the board's canvas.** The browser then filters the large previews again on every frame. Panache already keeps smaller copies of each preview, so small text stays as readable as its size allows.

Headings and labels between frames can be HTML in one layer under the canvas. Create the layer before the board, pass it to `direct(el)` from `camera.js` once, move it in `onMove(cam)` with `translate(${cam.x}px, ${cam.y}px) scale(${cam.s})` from a `0 0` transform origin, and `prepend` it to the container after `board()` returns. On a board of 19 phones that layer had no measurable cost at 60 Hz. At 120 Hz in a large window, Chrome on a Mac [can drop frames](../benchmarks/README.md#test-a-large-window-at-120-hz) while you pinch a board with one.

## Draw glass in frames

Write glass as ordinary CSS on the control itself: a translucent background, one `backdrop-filter` and a thin edge. There is nothing to configure. In Chrome and Edge, Panache draws a frame that uses `backdrop-filter` or an SVG filter into a canvas, so the effect is worked out when the frame changes and not again on every frame of a pan. A frame with an iframe stays plain HTML. If a design will embed a page later, give it a `preview` image, so that it's plain HTML from the start: switching while someone types clears their undo history.

Replace the [first script](#start-with-two-frames) with this one. The bar blurs the stripes behind it, and stays blurred while you pan and zoom.

```html
<script type="module">
  import { board, prepare } from './src/board.js'

  // Elsewhere, previews can leave the blur out, so text would show through sharp. Those browsers get a nearly solid bar.
  const drawsGlass = 'drawElementImage' in CanvasRenderingContext2D.prototype
  const frames = ['Ivory', 'Coral'].map((name, i) => ({
    id: name, x: i * 344, y: 0, width: 320, height: 240,
    html: `<style>
      .glass-demo { position:relative; height:100%; background:repeating-linear-gradient(45deg, #ff957d 0 20px, #f4f3ea 20px 40px) }
      .glass-demo .bar { position:absolute; inset:auto 16px 16px; padding:16px; border-radius:24px; font:600 16px system-ui; color:#191b1e;
        background:rgb(255 255 255 / .6); backdrop-filter:blur(12px) saturate(1.6); box-shadow:0 0 0 .5px rgb(0 0 0 / .1), 0 4px 14px rgb(0 0 0 / .1) }
      .glass-demo .bar.solid { background:rgb(255 255 255 / .97); backdrop-filter:none }
    </style>
    <article class="glass-demo"><div class="bar ${drawsGlass ? '' : 'solid'}">${name}</div></article>`,
  }))
  board(document.querySelector('main'), await prepare(frames))
</script>
```

- Put the blur in the frame's styles from the start. Panache looks for it once, in `prepare`, so glass added later by a script or a class is blurred the slow way.
- Avoid constant motion inside a glass frame, such as a video or a looping animation. Any change repaints the whole frame, blur included.
- In `mount(node)`, work within `node`. In a glass frame it sits inside the canvas, so don't rely on what its parents are.
- For glass that bends what is under it, [as Aave does](https://aave.com/design/building-glass-for-the-web), put `filter: url(#lens)` with an `feDisplacementMap` on the content and draw the controls over it. Panache keeps these frames in a canvas too. Use it only where `drawsGlass` above is true: Safari 27 hid the controls and shifted the content. Give each filter its own ID across the board and its map as a `data:` URL. [benchmarks/glass.js](../benchmarks/glass.js) builds one. To see what it costs on your machine, run the [glass benchmark](../benchmarks/README.md#compare-ways-to-draw-glass).

## Bring your own HTML

- Give each independently interactive design a stable ID and non-overlapping bounds in CSS pixels. Start at nonnegative coordinates. Grouping a whole row into one frame keeps every neighbor live after one edit.
- Put everything a frame needs in its `html`: inline styles or a `<style>` inside it, its own `font` and `color`, and photos as `<img>` elements with `data:` URLs (Safari can miss a large background photo). In Safari and Firefox a preview inherits nothing from the page and can't load stylesheets, web fonts or photos by URL. Chrome can draw all of these, so a board can look right there and lose them in Safari. To see what Safari gets, run `delete CanvasRenderingContext2D.prototype.drawElementImage` before `prepare` and look at the whole board zoomed out.
- Start every selector in a frame's `<style>` with a class only that design uses, such as `.option-a button`. A `<style>` applies to the whole page, so a bare `button` or a shared `.card` restyles the other frames too.
- Use trusted markup only. Attach behavior in `mount(node)` and scope selectors to `node`. See the [demo](../index.html) for a working button, a keyboard-accessible frame picker and frames of different sizes.
- Don't use `backdrop-filter` in page chrome that touches the board, such as a sticky top bar. The GPU has to blur what is behind it again on every frame of a move. On a flow map on an Apple M6 virtual machine, a blurred top bar took 3.6–4.3 ms of GPU work a frame zoomed out. Use a solid or translucent background.
- For embedded pages, scripts, or styles and photos you can't put in the frame, supply a matching `preview` image URL. Use the same origin or a server that allows CORS. Only same-origin iframes can forward gestures to the camera.
- Don't preload photos yourself. `prepare` waits for photos in `<img>` and `background-image` and [keeps their files](how-it-works.md#preparing-a-board) for as long as the board uses them. It doesn't do this for photos in `::before`, `::after` or CSS masks, or in frames with a `preview` or an iframe.
- In a framework, create the board once in an empty, positioned container with a defined size. Call `canvas.update(await prepare(nextFrames))` when designs change, [one at a time](#change-every-frame-from-one-control), and `canvas.destroy()` on teardown. If teardown comes while the first `prepare` is running, as in React's Strict Mode, don't create the board. Keep saved data outside the board if it must survive a reload.

## Use the camera without frames

For a map or diagram, call `camera()` directly. It needs only `camera.js`, `scroll.js` and `camera.css`, and draws no previews. Save this beside `src/` and serve it the same way.

```html
<!doctype html>
<meta charset="utf-8">
<link rel="stylesheet" href="./src/camera.css">
<main tabindex="0" aria-label="Order flow" style="position:fixed;inset:0">
  <div id="world" style="width:1200px;height:800px;background:#f4f3ea">
    <svg width="1200" height="800" style="position:absolute"><path d="M300 200L900 600" stroke="#555"/></svg>
    <button style="position:absolute;left:240px;top:170px;width:120px;height:60px">Order</button>
    <button style="position:absolute;left:840px;top:570px;width:120px;height:60px">Ship</button>
  </div>
  <div id="label" style="position:absolute;left:0;top:0;pointer-events:none;background:#f4f3ea">2 days</div>
</main>
<output style="position:fixed;right:16px;bottom:16px"></output>
<script type="module">
  import { camera, direct } from './src/camera.js'

  const world = document.querySelector('#world'), label = document.querySelector('#label')
  direct(label)
  const cam = camera(document.querySelector('main'), world, {
    press: target => !target.closest('button'),
    // Runs on every frame of a move: keep the label on the line at a constant size.
    onMove: cam => { label.style.transform = `translate(${cam.x + 600 * cam.s}px, ${cam.y + 400 * cam.s}px)` },
    // Runs once the camera stops.
    onRest: cam => { document.querySelector('output').textContent = `${Math.round(cam.s * 100)}%` },
  })
  cam.place(Math.min(1, .9 * cam.vw / 1200, .9 * cam.vh / 800), 600, 400)
  world.addEventListener('click', e => {
    const b = e.target.closest('button')
    if (b) cam.glide({ x: b.offsetLeft + 60, y: b.offsetTop + 30, s: Math.min(1.5, cam.vw / 800, cam.vh / 500) })
  })
</script>
```

Drag the background, pinch or Ctrl-scroll to zoom, then click Ship. The camera should glide to it, with the label still on the line.

- Give the view and the world, its child, their own sizes. The camera limits panning to the world's size, and absolutely positioned content does not add to it. When either size changes or the view moves on the page, call `cam.measure()`, then `cam.set({})` to run `onMove` again. Window resizes and page scrolling are handled.
- Return `false` from `press(target)` for anything that needs clicks or its own scrolling. By default every left-button press drags the camera. Touch ignores `press`: one finger always pans.
- In `onMove`, only set transforms, on elements you passed to `direct(el)` once. Layout reads and other DOM changes can make Chrome repaint the whole world, so save them for `onRest`.
- Choose what a plain wheel does over scrollable content with the `scroll` option or `cam.scroll`: `'enter'` (default) scrolls it after a press inside, `'hover'` scrolls it once the pointer moves over it, and `'off'` always pans.
- Pass each same-origin iframe in the world to the camera on every load, or wheel, pinch and middle-button drags over it never reach the camera. Touch inside an iframe never does. Add `iframe.addEventListener('load', () => cam.frame(iframe))` before setting `src`.
- Call `cam.destroy()` on teardown.

See [how Panache keeps changes](how-it-works.md) and [how to compare performance](../benchmarks/README.md).
