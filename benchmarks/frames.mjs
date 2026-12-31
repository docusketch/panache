#!/usr/bin/env node
// Moves a Panache board in a real Chrome window and estimates the display refreshes it missed, from the times
// at which Chrome's trace says its frames were shown.
// The benchmark page times animation frame callbacks, which can stay on time while the GPU shows frames late.
// Needs Node 22 or later and Chrome; no packages. Run it on a machine with a GPU and leave its screen alone.
//
//   node benchmarks/frames.mjs name=url [name=url ...]
//     --runs 4          rounds; each plays every board once. Use an even number, so each order is matched by its reverse
//     --size 1728x1000  window size in CSS pixels
//     --scale 2         device pixel ratio
//     --select          click the frame in the middle first, keep it selected while panning and pinching near it, then
//                       scroll inside it
//     --json file       write every result; --trace dir keeps the raw traces
import { spawn } from 'node:child_process'
import { constants } from 'node:fs'
import { access, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { delimiter, join } from 'node:path'
import { parseArgs } from 'node:util'

const { values: opt, positionals } = parseArgs({ allowPositionals: true, options: {
  runs: { type: 'string', default: '4' }, size: { type: 'string', default: '1728x1000' }, scale: { type: 'string', default: '2' },
  select: { type: 'boolean' }, json: { type: 'string' }, trace: { type: 'string' },
} })
const boards = positionals.map(p => { const i = p.indexOf('='); return { name: p.slice(0, i), url: p.slice(i + 1) } })
if (!boards.length || boards.some(b => !b.name || !/^https?:/.test(b.url))) throw Error('Usage: node benchmarks/frames.mjs name=url [name=url ...]')
const chrome = await findChrome(), sleep = ms => new Promise(r => setTimeout(r, ms))
// Tracing costs time itself, so record only the marks and the displayed frames unless the whole trace is wanted.
const CATEGORIES = ['blink.user_timing', 'disabled-by-default-display.framedisplayed',
  ...opt.trace ? ['viz', 'gpu', 'cc', 'devtools.timeline', 'disabled-by-default-devtools.timeline.frame'] : []]

const results = []
for (let run = 0; run < +opt.runs; run++) {
  // Each pair of rounds plays one order and then its reverse, so drift over time favours no board.
  const order = boards.map((_, i) => boards[(i + (run >> 1)) % boards.length])
  if (run % 2) order.reverse()
  for (const board of order) {
    const r = { run: run + 1, ...await play(board, run) }
    const first = results[0] ?? r
    if (`${r.inner} ${r.dpr}` !== `${first.inner} ${first.dpr}`) throw Error(`${board.name} ran at ${r.inner.join(' × ')}, ${first.name} at ${first.inner.join(' × ')}`)
    if (Math.abs(r.refresh / first.refresh - 1) > .05) throw Error(`The display refreshed every ${r.refresh.toFixed(1)} ms for ${board.name} and every ${first.refresh.toFixed(1)} ms for ${first.name}`)
    results.push(r)
    console.error(`run ${run + 1} ${board.name}: ` + r.phases.map(p => `${p.name} ${p.fps.toFixed(0)} fps, longest ${p.longest.toFixed(0)} ms`).join(' | '))
  }
}
if (opt.json) await writeFile(opt.json, JSON.stringify(results))
report()

async function play({ name, url }, run) {
  const profile = await mkdtemp(join(tmpdir(), 'panache-frames-')), [width, height] = opt.size.split('x').map(Number)
  const browser = spawn(chrome, [
    '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--no-first-run', '--no-default-browser-check', '--mute-audio',
    '--disable-background-timer-throttling', '--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding',
    '--window-position=0,0', `--window-size=${width},${height + 88}`, `--force-device-scale-factor=${opt.scale}`,
    // A Chrome experiment, on in Chrome for Testing, holds page updates to 60 a second on faster displays.
    '--disable-features=ThrottleMainFrameTo60Hz',
    'about:blank',
  ], { stdio: ['ignore', 'ignore', 'pipe'] })
  const gone = new Promise(r => browser.on('exit', r))
  let ws
  try {
    const endpoint = await new Promise((ok, no) => {
      let log = ''
      browser.stderr.on('data', d => { const m = (log += d).match(/DevTools listening on (ws:\/\/\S+)/); if (m) ok(m[1]) })
      browser.on('exit', code => no(Error(`Chrome exited (${code}):\n${log}`)))
    })
    ws = new WebSocket(endpoint)
    await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = no })
    let next = 0
    const calls = new Map(), events = []
    let traced
    ws.onmessage = ({ data }) => {
      const m = JSON.parse(data)
      if (m.id) { const c = calls.get(m.id); calls.delete(m.id); m.error ? c.no(Error(m.error.message)) : c.ok(m.result) }
      else if (m.method === 'Tracing.dataCollected') for (const e of m.params.value) events.push(e)
      else if (m.method === 'Tracing.tracingComplete') traced(m.params)
    }
    const send = (method, params = {}, sessionId) => new Promise((ok, no) => { calls.set(++next, { ok, no }); ws.send(JSON.stringify({ id: next, method, params, sessionId })) })
    const { targetInfos } = await send('Target.getTargets')
    const { sessionId } = await send('Target.attachToTarget', { targetId: targetInfos.find(t => t.type === 'page').targetId, flatten: true })
    const page = (method, params) => send(method, params, sessionId)
    const run$ = async (fn, ...args) => {
      const { result, exceptionDetails: e } = await page('Runtime.evaluate', { expression: `(${fn})(...${JSON.stringify(args)})`, awaitPromise: true, returnByValue: true })
      if (e) throw Error(e.exception?.description ?? e.text)
      return result.value
    }
    await page('Page.navigate', { url })
    for (let i = 0; !await run$(() => !!document.querySelector('.cam-view canvas') && document.readyState === 'complete').catch(() => false); i++) {
      if (i > 240) throw Error(`${url} showed no Panache board`)
      await sleep(250)
    }
    await sleep(2000)
    await page('Page.bringToFront')
    await run$(driver)
    await run$(() => window.__drive.zoom(1, 800))
    await sleep(1500)
    const refresh = await run$(() => window.__drive.refresh())
    if (await run$(() => document.getAnimations().some(a => a.playState === 'running'))) console.error(`${name}: an animation is running, and its frames count as the board's`)
    if (opt.select) {
      const p = await run$(() => window.__drive.middle())
      for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) await page('Input.dispatchMouseEvent', { type, ...p, button: type === 'mouseMoved' ? 'none' : 'left', clickCount: 1 })
      await sleep(1500)
      if (!await run$(() => window.__drive.selected())) throw Error('No frame was selected')
      await run$(() => window.__drive.zoom(1, 500))
      await sleep(2000)
    } else await sleep(1000)
    await send('Tracing.start', { transferMode: 'ReportEvents', traceConfig: { includedCategories: CATEGORIES, recordMode: 'recordAsMuchAsPossible', traceBufferSizeInKb: 1e6 } })
    const info = await run$(select => window.__drive.tour(select), !!opt.select)
    // Scroll inside the selected frame with the browser's own gesture. The first click there hands it the wheel.
    if (opt.select) {
      const p = await run$(() => window.__drive.reselect())
      await sleep(1500)
      for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) await page('Input.dispatchMouseEvent', { type, ...p, button: type === 'mouseMoved' ? 'none' : 'left', clickCount: 1 })
      await sleep(800)
      const scroll = d => page('Input.synthesizeScrollGesture', { ...p, yDistance: d, speed: 800, gestureSourceType: 'mouse', preventFling: true })
      for (const d of [-500, 500]) {
        await run$(() => window.__drive.scrolling(true))
        await scroll(d)
        info.scrolled = Math.max(info.scrolled ?? 0, await run$(() => window.__drive.scrolling(false)))
        await sleep(500)
      }
      await sleep(800)
    }
    const done = new Promise(r => { traced = r })
    await send('Tracing.end')
    const { dataLossOccurred } = await done
    if (dataLossOccurred) throw Error('Chrome lost part of the trace')
    if (opt.trace) { await mkdir(opt.trace, { recursive: true }); await writeFile(join(opt.trace, `${name}-${run + 1}.json`), JSON.stringify(events)) }
    return { name, refresh, ...info, phases: measure(events) }
  } finally {
    ws?.close()
    browser.kill()
    await gone
    // Chrome's crash handler can outlive it and hold this pipe, which would keep Node running.
    browser.stderr.destroy()
    await rm(profile, { recursive: true, force: true, maxRetries: 5 }).catch(() => {})
  }
}

// Runs in the page. Sends wheel events to the board as a trackpad does, one step per animation frame, timed by the
// clock: a slow board takes the same path in the same time with fewer frames.
function driver() {
  const view = document.querySelector('.cam-view'), world = view.querySelector('.cam-world')
  let now = 0
  const tick = () => new Promise(r => requestAnimationFrame(t => r(now = t))), sleep = ms => new Promise(r => setTimeout(r, ms))
  const matrix = () => new DOMMatrix(world.style.transform)
  const wheel = init => {
    const r = view.getBoundingClientRect()
    view.dispatchEvent(new WheelEvent('wheel', { clientX: r.left + r.width / 2, clientY: r.top + r.height / 2, bubbles: true, cancelable: true, ...init }))
  }
  // At a constant speed every animation frame moves the board, so every display refresh owes a new frame.
  // reached: checks where a move ended, once the camera has applied its last step.
  let phase = null, faults = []
  const chained = () => performance.now() - now < 10
  async function move(ms, step, reached) {
    // A move that follows another carries on in the same frame. Waiting for the next one would drop a frame itself.
    const t0 = chained() ? now : await tick()
    if (phase) performance.mark(`move-start:${phase}`)
    // Frames count only if they show the board moving, so a move that leaves it still is an error.
    let steps = 0, moved = 0, was = world.style.transform
    for (let t = t0; t - t0 < ms; steps++) {
      step(Math.min(1, ((t = await tick()) - t0) / ms))
      if (world.style.transform !== was) { moved++; was = world.style.transform }
    }
    if (phase && moved < steps * .9 - 3) throw Error(`${phase}: the board moved in only ${moved} of ${steps} steps`)
    if (phase) performance.mark(`move-end:${phase}`)
    // The camera asked for the next animation frame first, so it has moved by the time this runs.
    requestAnimationFrame(() => { const fault = reached(matrix()); if (fault) faults.push(fault) })
  }
  // Where the last move was sent. One that follows at once starts there, before the camera has applied the last step.
  let end = null
  const pan = async (dx, dy, ms) => {
    const from = chained() ? end : matrix()
    let at = 0
    end = { e: from.e - dx, f: from.f - dy }
    const { e, f } = end
    await move(ms, k => { wheel({ deltaX: dx * (k - at), deltaY: dy * (k - at) }); at = k }, m =>
      Math.hypot(m.e - e, m.f - f) > 3 && `a pan of ${dx}, ${dy} px ended ${Math.round(m.e - e)}, ${Math.round(m.f - f)} px away from its target. The board may be too small`)
  }
  const zoom = async (to, ms) => {
    const total = Math.log(to / (chained() ? end.a : matrix().a))
    end = { a: to }
    let at = 0
    await move(ms, k => {
      const d = -100 * total * (k - at), n = Math.ceil(Math.abs(d) / 39)
      for (let i = 0; i < n; i++) wheel({ deltaY: d / n, ctrlKey: true })
      at = k
    }, m => Math.abs(m.a / to - 1) > .01 && `a pinch to ${to.toFixed(2)} ended at ${m.a.toFixed(2)}`)
  }
  const live = () => world.querySelectorAll(':scope > div').length
  const part = async (name, fn) => {
    phase = name
    faults = []
    await fn()
    phase = null
    await sleep(1200)
    if (faults.length) throw Error(`${name}: ${faults[0]}`)
  }
  window.__drive = {
    zoom,
    selected: () => !!world.querySelector(':scope > div:not([inert])'),
    // The time between animation frames while nothing moves: the display's own rate, whatever the board costs.
    async refresh() {
      const times = []
      for (let i = 0; i < 90; i++) times.push(await tick())
      return times.slice(1).map((t, i) => t - times[i]).sort((a, b) => a - b)[44]
    },
    // The point nearest the middle of the view that is well inside a live frame.
    middle() {
      const v = view.getBoundingClientRect(), x = v.left + v.width / 2, y = v.top + v.height / 2
      const inside = (at, from, to) => Math.max(from + 20, Math.min(to - 20, at))
      const points = [...world.querySelectorAll(':scope > div')].map(d => d.getBoundingClientRect())
        .map(r => ({ x: Math.round(inside(x, r.left, r.right)), y: Math.round(inside(y, r.top, r.bottom)) }))
        .sort((a, b) => Math.hypot(a.x - x, a.y - y) - Math.hypot(b.x - x, b.y - y))
      return points[0] ?? { x: Math.round(x), y: Math.round(y) }
    },
    async reselect() {
      const f = world.querySelector(':scope > div:not([inert])')
      const r = f.getBoundingClientRect(), v = view.getBoundingClientRect()
      return { x: Math.round((Math.max(r.left, v.left) + Math.min(r.right, v.right)) / 2), y: Math.round((Math.max(r.top, v.top) + Math.min(r.bottom, v.bottom)) / 2) }
    },
    scrolling(on) {
      if (on) { this.far = 0; world.addEventListener('scroll', this.note = e => { this.far = Math.max(this.far, e.target.scrollTop); performance.mark('scrolled') }, true) }
      else world.removeEventListener('scroll', this.note, true)
      performance.mark(`move-${on ? 'start' : 'end'}:Scroll in frame`)
      return this.far
    },
    async tour(select) {
      const fit = .9 * Math.min(view.clientWidth / world.offsetWidth, view.clientHeight / world.offsetHeight)
      const info = { inner: [innerWidth, innerHeight], dpr: devicePixelRatio, live: live(), selected: this.selected() }
      // Back and forth near the same frames, so no live HTML has to be made and a selection stays visible.
      await part('Pan nearby', async () => { for (const d of [1, -1, -1, 1]) await pan(400 * d, 60 * d, 700) })
      info.selectedAfter = this.selected()
      await part('Pinch', async () => { await zoom(.6, 900); await zoom(1.3, 1200); await zoom(1, 700) })
      if (!select) await part('Flicks', async () => { for (const d of [1, 1, -1, -1]) { await pan(1400 * d, 0, 700); await sleep(350) } })
      if (select) return info
      await zoom(fit, 900)
      await sleep(1500)
      await part('Whole board', async () => { for (const d of [1, -1, -1, 1]) await pan(400 * d, 60 * d, 700) })
      info.liveAfter = live()
      return info
    },
  }
}

// Frames from each move's start to the first one shown after it ended, by the time Chrome expected
// each to reach the display.
function measure(events) {
  events.sort((a, b) => a.ts - b.ts)
  const shown = events.filter(e => e.name === 'Display::FrameDisplayed').map(e => e.ts / 1000)
  const phases = new Map()
  for (const start of events.filter(e => e.name.startsWith('move-start:'))) {
    const name = start.name.slice(11), end = events.find(e => e.name === `move-end:${name}` && e.ts > start.ts)
    if (!phases.has(name)) phases.set(name, { name, gaps: [], delays: [] })
    // A scroll gesture owes frames only while the content moves, not before it starts or once it reaches the end.
    const ticks = events.filter(e => e.name === 'scrolled' && e.ts > start.ts && e.ts < end.ts).map(e => e.ts / 1000)
    const scroll = name === 'Scroll in frame'
    if (scroll && ticks.length < 2) continue
    const from = ticks[0] ?? start.ts / 1000, to = ticks.at(-1) ?? end.ts / 1000
    const first = shown.findIndex(t => t > from), last = shown.findIndex(t => t >= to)
    if (last < 0) throw Error(`${name}: Chrome recorded no frame after the move ended`)
    // Two frames can reach the display in one refresh. Only the later one is seen.
    const frames = shown.slice(first, last + 1).filter((t, i, a) => !(a[i + 1] - t < 4)), p = phases.get(name)
    if (frames.length < 2 && scroll) continue
    if (frames.length < 2) throw Error(`${name}: Chrome recorded ${frames.length} displayed frames`)
    p.delays.push(frames[0] - from)
    p.gaps.push(...frames.slice(1).map((t, i) => t - frames[i]))
  }
  if (!shown.length) throw Error('Chrome recorded no displayed frames')
  // A selected frame with nothing to scroll has no scrolling result.
  return [...phases.values()].filter(p => p.gaps.length).map(p => ({ ...p, fps: 1000 * p.gaps.length / p.gaps.reduce((a, b) => a + b, 0), longest: Math.max(...p.gaps) }))
}

function report() {
  // Every board is judged against the display's refresh interval, measured at rest.
  const interval = Math.min(...results.map(r => r.refresh))
  const { inner, dpr } = results[0]
  console.log(`${inner.join(' × ')} at ${dpr}×, ${opt.runs} runs, ${(1000 / interval).toFixed(0)} Hz${opt.select ? ', middle frame selected' : ''}\n`)
  const head = ['Missed refreshes', 'Missed, by run', 'Two or more in a row', 'Longest (ms)', 'Slowest start (ms)']
  console.log(`| Part | Board | ${head.join(' | ')} |\n| --- | --- |${' ---: |'.repeat(head.length)}`)
  for (const part of new Set(results.flatMap(r => r.phases.map(p => p.name)))) for (const { name } of boards) {
    const runs = results.filter(r => r.name === name).flatMap(r => r.phases.find(p => p.name === part) ?? [])
    if (!runs.length) { console.log(`| ${part} | ${name} |${' n/a |'.repeat(head.length)}`); continue }
    const gaps = runs.flatMap(p => p.gaps), dropped = g => g.reduce((a, x) => a + Math.max(0, Math.round(x / interval) - 1), 0)
    const cells = [`${(100 * dropped(gaps) / (gaps.length + dropped(gaps))).toFixed(1)}%`, runs.map(p => dropped(p.gaps)).join(', '),
      gaps.filter(g => g >= 2.5 * interval).length, Math.max(...gaps).toFixed(0), Math.max(...runs.flatMap(p => p.delays)).toFixed(0)]
    console.log(`| ${part} | ${name} | ${cells.join(' | ')} |`)
  }
}

async function findChrome() {
  if (process.env.CHROME) return process.env.CHROME
  const names = ['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser', 'chrome']
  const dirs = (process.env.PATH ?? '').split(delimiter)
  for (const p of [...names.flatMap(n => dirs.map(d => join(d, n))), '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/Applications/Chromium.app/Contents/MacOS/Chromium']) {
    try { await access(p, constants.X_OK); return p } catch {}
  }
  throw Error('No Chrome or Chromium found. Set CHROME to its executable.')
}
