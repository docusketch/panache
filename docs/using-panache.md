# Build with Panache

Keep your design in HTML. Panache draws previews while you explore the board and activates the real HTML when you select a frame.

## Start with two frames

Keep the three files in [src](../src/) together. Save this as `index.html` beside `src/` in your own project. Run `python3 -m http.server 8000` there and open `http://localhost:8000/`. No build step is required.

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

## Bring your own HTML

- Give each independently interactive design a stable ID and non-overlapping bounds in CSS pixels. Start at nonnegative coordinates. Grouping a whole row into one frame keeps every neighbor live after one edit.
- Use trusted markup only. Attach behavior in `mount(node)` and scope selectors to `node`. See the [type demo](../index.html) for a working button and keyboard-accessible frame picker, and [mixed frames](../examples/frames.js) for different sizes.
- For embedded pages, scripts or external styles, supply a matching `preview` image URL. Use the same origin or a server that allows CORS. Only same-origin iframes can forward gestures to the camera.
- In a framework, create the board once in an empty, positioned container with a defined size. Call `canvas.update(await prepare(nextFrames))` when designs change and `canvas.destroy()` on teardown. Keep saved data outside the board if it must survive a reload.

See [how Panache keeps changes](how-it-works.md) and [how to compare performance](research.md).
