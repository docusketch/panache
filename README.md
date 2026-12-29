# ![Panache](docs/panache.webp)

**Panache puts interactive HTML on a canvas you can pan and zoom.** Click into a design, edit a title or scroll a list. Zoom out and your changes stay in place.

Opinionated about performance, agnostic about content. Four files, plain JavaScript and CSS. No dependencies or build step.

## Try it

Run `python3 -m http.server 8000` from this folder and open [the demo](http://localhost:8000/). Click the orange print, then click **Italic**. **Esc** leaves the frame. The demo also zooms out so you can see the change.

Drag the background to pan. Pinch or scroll with ⌘ or Ctrl to zoom. The first click selects a frame. Click again to use a control or inside a list to scroll it.

## Bring your own HTML

Copy [src/](src/) and save this page beside it. Use trusted HTML only. Frames run in your page.

```html
<!doctype html>
<link rel="stylesheet" href="./src/camera.css">
<main style="position:fixed;inset:0;background:#eee"></main>
<script type="module">
  import { board, prepare } from './src/board.js'

  const frames = [
    { id: 'note', x: 0, y: 0, width: 220, height: 120,
      html: '<textarea rows="5">First draft</textarea>' },
    { id: 'votes', x: 240, y: 0, width: 180, height: 80,
      html: '<button>Votes: 0</button>',
      mount(node) {
        const button = node.querySelector('button')
        let votes = 0
        button.onclick = () => { button.textContent = `Votes: ${++votes}` }
      } },
  ]
  const canvas = board(document.querySelector('main'), await prepare(frames))
</script>
```

Panache draws previews with WebGL 2 or Canvas 2D. When it turns a preview into live HTML, it calls `mount(node)` with the frame’s root element. Frames you interact with stay mounted to preserve their state.

## Benchmark

Open [Benchmark](http://localhost:8000/benchmarks/) on the running demo. It pans and zooms across **1,000 previews of three designs**. Check the worst frame gap alongside average fps: one long pause can spoil an otherwise smooth run.

[Measurements and method](docs/research.md) · [How it works](docs/how-it-works.md) · [Agent guide](AGENTS.md)

## License

Private review draft. No license granted yet.
