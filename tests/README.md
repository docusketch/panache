# Tests

Browser tests for `src/`, through the public interface only: `prepare`, `board`, `camera` and the DOM, driven with real keyboard, mouse, wheel and touch input. No packages and no build step.

```sh
node tests/run.mjs          # every test
node tests/run.mjs zoom     # tests whose name contains "zoom"
```

The runner needs Node 22 or later and Chrome or Chromium. It looks for `google-chrome`, `chromium` and the usual macOS paths; set `CHROME` to use another. It serves this folder on a free local port, opens `tests/index.html` in headless Chrome, and passes the page's requests for input, screenshots and garbage collection (DevTools `Input.*`, `Page.captureScreenshot` and `HeapProfiler.collectGarbage` only) to the browser. Each `/once/` URL serves a photo the first time and 404 after that, so a test can tell whether the page kept it. A test can also hide its tab behind another with `hideTab` and bring it back with `showTab`.

`camera.test.js` covers what the camera promises on its own: touch, pinch and wheel, drags and flicks, who scrolls content and iframes, keyboard focus, resizing and teardown. `board.test.js` covers the rest: selection, keyboard isolation between two boards, the keyboard staying with a board whose frame redraws itself, HTML prepared ahead of a pan or zoom, photos kept in it, state kept through visits and `update`, previews at every scale, on large boards, in hidden tabs and without HTML-in-Canvas, fine detail in small previews, marks drawn over previews and live HTML, and glass that follows its content. They assert positions, selections, DOM and canvas pixels, never frame rates. Safari's pinch events are the one input the tests make up, because Chrome has none.

## Add a test

Write `test(name, async () => …)` and name it after the behavior someone would notice. Make boards with `mount(frames, options)` and bare cameras with `mountCamera(html, options)` from `harness.js`. The harness destroys them after each test, and fails a test on any uncaught error or on any timer or animation callback left behind.

Time is simulated by `clock.js` and moves only when a test moves it:

- `frames(n)` and `sleep(ms)` move it by an amount, without a real wait.
- `settle(cam)` runs until the camera stops, and `rested(cam)` until live HTML is in place and can be clicked.
- `idle()` runs until previews are sharp.
- `until(check, label)` waits for something the browser does in real time, such as scrolling content.

A plain `setTimeout` in a test never fires, so the test times out.

Before you trust a new test, break the behavior in `src/` and check that it fails. A line that runs without its result being checked is not tested.
