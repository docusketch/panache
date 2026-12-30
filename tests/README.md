# Tests

Browser tests for `src/`, through the public interface only: `prepare`, `board` and the board's DOM, driven with real keyboard, mouse and wheel input. No packages and no build step.

```sh
node tests/run.mjs          # every test
node tests/run.mjs zoom     # tests whose name contains "zoom"
```

The runner needs Node 22 or later and Chrome or Chromium. It looks for `google-chrome`, `chromium` and the usual macOS paths; set `CHROME` to use another. It serves this folder on a free local port, opens `tests/index.html` in headless Chrome, and passes the page's requests for input and screenshots (DevTools `Input.*` and `Page.captureScreenshot` only) to the browser. A test can also hide its tab behind another with `hideTab` and bring it back with `showTab`.

The tests cover keyboard isolation between two boards, teardown, panning, zoom, state kept in changed frames through visits, zoom-out and `update`, the previews the canvas draws at overview and detail scales, fine detail in small previews, marks drawn over previews and live HTML, and previews prepared while the tab is hidden. They assert positions, selections, DOM and canvas pixels, never frame rates.

Add a test to `board.test.js` with `test(name, async () => …)`. Make boards with `mount(frames, options)` from `harness.js`; the harness destroys them after each test and fails a test on any uncaught error.
