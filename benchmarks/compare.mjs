#!/usr/bin/env node
// Compares the speed of two versions of src/ in Chrome: another checkout's, and this one's. Needs Node 22 or later;
// no packages. Run it on a machine with a GPU.
//
//   node benchmarks/compare.mjs ../panache-before                      four runs of each version on every tour
//   node benchmarks/compare.mjs ../panache-before --tours board,input  some of the tours
//   node benchmarks/compare.mjs ../panache-before --headed             in a window, at the size and rate of the display
//   node benchmarks/compare.mjs .                                      this version against itself: the noise
import { spawn } from 'node:child_process'
import { access, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { extname, join, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'

const { values: options, positionals: [other] } = parseArgs({ allowPositionals: true, options: {
  runs: { type: 'string', default: '4' }, tours: { type: 'string', default: 'board,lines,input' },
  headed: { type: 'boolean', default: false }, json: { type: 'string' },
} })
if (!other) throw Error('Name the checkout to compare with: node benchmarks/compare.mjs <folder>')
const here = fileURLToPath(new URL('..', import.meta.url)), sleep = ms => new Promise(r => setTimeout(r, ms))
await access(join(other, 'src/board.js'))

// ---- /before/ and /after/ serve this checkout's benchmark, each with its own src/ ----

const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml' }
const server = createServer(async (req, res) => {
  const [, side, ...rest] = decodeURIComponent(new URL(req.url, 'http://x').pathname).split('/')
  const root = resolve(side === 'before' && rest[0] === 'src' ? other : here)
  const path = resolve(root, rest.join('/').replace(/\/$/, '/index.html'))
  try {
    if (!path.startsWith(root + sep)) throw Error('outside')
    const body = await readFile(path)
    res.writeHead(200, { 'content-type': types[extname(path)] ?? 'application/octet-stream', 'cache-control': 'no-store' }).end(body)
  } catch { res.writeHead(404).end() }
})
await new Promise(r => server.listen(0, '127.0.0.1', r))

// The trace events that costs() reads.
const TASK = /^RunTask$/, GC = /^(MinorGC|MajorGC)$/
const SCRIPT = /^(EventDispatch|FireAnimationFrame|FunctionCall|TimerFire|FireIdleCallback|RunMicrotasks)$/
const LAYOUT = /^(UpdateLayoutTree|Layout|PrePaint|Paint|Layerize|Commit)$/
const READ = new RegExp([TASK, GC, SCRIPT, LAYOUT, /^(bench:.*|GPUTask|BeginMainThreadFrame|DroppedFrame)$/].map(r => r.source).join('|'))

// ---- Chrome: a new one for every run, so no run inherits another's memory or caches ----

const chrome = process.env.CHROME ?? (process.platform === 'darwin' ? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' : 'google-chrome')
async function browse(url, use) {
  const profile = await mkdtemp(join(tmpdir(), 'panache-bench-'))
  const child = spawn(chrome, ['--remote-debugging-port=0', `--user-data-dir=${profile}`, '--no-first-run',
    '--no-default-browser-check',
    // Beside its results the board is then 2,506 CSS pixels wide, as in the README. Headless Chrome still uses the GPU on a Mac.
    ...options.headed ? ['--kiosk'] : ['--headless=new', '--window-size=2926,1582', '--force-device-scale-factor=2'],
    ...process.platform === 'linux' ? ['--no-sandbox'] : [],
    'about:blank',
  ], { stdio: ['ignore', 'ignore', 'pipe'] })
  const exited = new Promise(r => child.on('exit', r))
  let ws
  try {
    const endpoint = await new Promise((ok, no) => {
      let log = ''
      child.stderr.on('data', d => { log += d; const m = log.match(/listening on (ws:\S+)/); if (m) ok(m[1]) })
      child.on('error', no)
      child.on('exit', code => no(Error(`Chrome exited (${code}):\n${log}`)))
    })
    ws = new WebSocket(endpoint)
    await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = () => no(Error('No DevTools connection')) })
    let next = 0
    const calls = new Map(), events = new Map()
    ws.onmessage = ({ data }) => {
      const m = JSON.parse(data), call = calls.get(m.id)
      if (!call) return events.get(m.method)?.(m.params)
      calls.delete(m.id)
      m.error ? call.no(Error(m.error.message)) : call.ok(m.result)
    }
    ws.onclose = () => { for (const { no } of calls.values()) no(Error('Chrome closed during a run')) }
    const send = (method, params = {}, sessionId) => new Promise((ok, no) => {
      calls.set(++next, { ok, no })
      ws.send(JSON.stringify({ id: next, method, params, sessionId }))
    })
    const { targetInfos } = await send('Target.getTargets')
    const { sessionId } = await send('Target.attachToTarget', { targetId: targetInfos.find(t => t.type === 'page').targetId, flatten: true })
    const page = (method, params) => send(method, params, sessionId)
    const evaluate = async expression => {
      const { result, exceptionDetails: e } = await page('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })
      if (e) throw Error(e.exception?.description ?? e.text)
      return result.value
    }
    // Kept as it arrives, and only what costs() reads: a whole trace can be too long for one string.
    const trace = []
    events.set('Tracing.dataCollected', ({ value }) => { for (const e of value) if (READ.test(e.name)) trace.push(e) })
    await send('Tracing.start', { transferMode: 'ReportEvents', traceConfig: {
      recordMode: 'recordUntilFull', traceBufferSizeInKb: 600_000,
      includedCategories: ['blink.user_timing', 'devtools.timeline', 'disabled-by-default-devtools.timeline', 'disabled-by-default-devtools.timeline.frame', 'v8'],
      excludedCategories: ['*'],
    } })
    await page('Page.enable')
    const loaded = new Promise(r => events.set('Page.loadEventFired', r))
    await page('Page.navigate', { url: `http://127.0.0.1:${server.address().port}${url}` })
    await loaded
    const found = await use(page, evaluate)
    const complete = new Promise(r => events.set('Tracing.tracingComplete', r))
    await send('Tracing.end')
    await complete
    for (const f of found) Object.assign(f, costs(trace, `bench:${f.name}`, f.frames))
    return found
  } finally {
    ws?.close()
    child.kill()
    await exited
    await rm(profile, { recursive: true, force: true, maxRetries: 5 }).catch(() => {})
  }
}

// What the stretches of a trace measured under this name cost, per frame drawn. Pacing hides work that still fits in
// a display frame, so this is where a slower version shows first.
function costs(trace, name, frames) {
  const spans = [], open = new Map()
  let pid, tid
  for (const e of trace) {
    if (e.name !== name) continue
    const id = e.id ?? e.id2?.local
    if (e.ph === 'b') { open.set(id, e.ts); ({ pid, tid } = e) }
    if (e.ph === 'e') spans.push([open.get(id), e.ts])
  }
  if (!spans.length) throw Error(`The trace has no ${name}`)
  const inside = e => spans.some(([from, to]) => e.ts >= from && e.ts < to)
  const main = trace.filter(e => e.ph === 'X' && e.pid === pid && e.tid === tid && inside(e)).sort((a, b) => a.ts - b.ts)
  // Time covered by these events, counting nested ones once.
  const covered = names => {
    let total = 0, end = 0
    for (const e of main) {
      if (!names.test(e.name)) continue
      total += Math.max(0, e.ts + e.dur - Math.max(e.ts, end))
      end = Math.max(end, e.ts + e.dur)
    }
    return total / 1000
  }
  const gpu = trace.filter(e => e.ph === 'X' && e.name === 'GPUTask' && inside(e)).reduce((sum, e) => sum + e.dur / 1000, 0)
  const count = n => trace.filter(e => e.name === n && e.pid === pid && inside(e)).length
  // Not animation callbacks: the page and the camera each ask for their own, so one frame can run several.
  const traced = count('BeginMainThreadFrame'), each = ms => ms / traced
  // A full trace buffer or a busy browser can lose events, which would pass for a cheaper version.
  if (Math.abs(traced / frames - 1) > .1) throw Error(`${name}: the trace has ${traced} frames and the page counted ${frames}`)
  return {
    traced,
    main: each(covered(TASK)),
    script: each(covered(SCRIPT)),
    layout: each(covered(LAYOUT)),
    gc: covered(GC), gpu: each(gpu),
    lost: count('DroppedFrame'),
  }
}

// ---- The tours ----

const tour = query => async (page, evaluate) => {
  const passes = await evaluate(`new Promise((ok, no) => {
    const check = () => {
      if (!document.body.dataset.done) return
      const run = panacheBench.runs[0]
      if (run?.unpainted.length) return no(Error('Panache left glass to the browser in: ' + run.unpainted.join(', ')))
      run ? ok(run.passes.map(p => ({ name: p.mode, fps: p.fps, onTime: p.onTime, p50: p.p50, p99: p.p99, worst: p.worst, setup: p.setup, drift: p.drift, size: p.size, frames: p.gaps.length })))
        : no(Error(document.getElementById('lead').textContent))
    }
    new MutationObserver(check).observe(document.body, { attributes: true }); check()
  })`)
  for (const p of passes) if (p.drift > 2) throw Error(`${query}: ${p.name} ended ${p.drift} px off the route`)
  return passes
}

// The tours above send wheel events straight to the board. This one uses the browser's own mouse, keyboard and wheel
// input, for the motion they leave out: flicks that glide, eased keys and mouse wheels, clicks that fly to a design,
// and the wheel over content that scrolls.
async function input(page, evaluate) {
  await evaluate(`new Promise(ok => { const ready = () => document.getElementById('run').disabled ? setTimeout(ready, 50) : ok(); ready() })`)
  await evaluate(`{
    const gaps = window.benchGaps = {}, still = () => new Promise(ok => {
      let n = 0
      const look = () => { n = panacheBench.canvas.cam.moving ? 0 : n + 1; n > 3 ? ok() : requestAnimationFrame(look) }
      look()
    })
    let name = null, last = 0, start = 0
    const tick = t => { if (name && last) gaps[name].push(t - last); last = name ? t : 0; requestAnimationFrame(tick) }
    requestAnimationFrame(tick)
    window.benchStart = n => { gaps[n] ??= []; name = n; start = performance.now() }
    window.benchStop = async () => { await still(); performance.measure('bench:' + name, { start, end: performance.now() }); name = null }
  }`)
  const [x, y, size] = await evaluate(`(() => {
    const r = document.querySelector('main').getBoundingClientRect(), { vw, vh } = panacheBench.canvas.cam
    return [r.left + r.width / 2, r.top + r.height / 2, { vw, vh, dpr: devicePixelRatio }]
  })()`)
  const mouse = (type, px, py, more = {}) => page('Input.dispatchMouseEvent', { type, x: px, y: py, ...more })
  const wheel = (deltaY, modifiers = 0) => mouse('mouseWheel', x, y, { deltaX: 0, deltaY, modifiers })
  const click = async () => {
    await mouse('mouseMoved', x, y)
    await mouse('mousePressed', x, y, { button: 'left', buttons: 1, clickCount: 1 })
    await mouse('mouseReleased', x, y, { button: 'left', clickCount: 1 })
  }
  const place = async (s, at) => {
    await evaluate(`{ const { cam, fit } = panacheBench.canvas, { x, y } = fit(); cam.place(${s}, ${at ?? 'x, y'}) }`)
    await sleep(900)
  }
  const cam = () => evaluate(`(({ x, y, s }) => ({ x, y, s }))(panacheBench.canvas.cam)`)
  const measured = async (name, act) => { await evaluate(`benchStart('${name}')`); await act(); await evaluate('benchStop()') }
  const check = (ok, what) => { if (!ok) throw Error(`Input tour: ${what}`) }

  await place(.35)
  let from = await cam()
  for (const dir of [1, -1, -1, 1]) {
    await mouse('mouseMoved', x, y)
    await measured('flick', async () => {
      await mouse('mousePressed', x, y, { button: 'left', buttons: 1, clickCount: 1 })
      for (let i = 1; i <= 8; i++) { await mouse('mouseMoved', x + dir * i * 35, y + dir * i * 12, { button: 'left', buttons: 1 }); await sleep(12) }
      await mouse('mouseReleased', x + dir * 280, y + dir * 96, { button: 'left', clickCount: 1 })
    })
    if (dir === 1 && from) check((await cam()).x - from.x > 350, 'a flick did not glide past its drag')
    from = null
  }

  await place(.35)
  from = await cam()
  for (const [key, windowsVirtualKeyCode] of [['ArrowRight', 39], ['ArrowLeft', 37]]) {
    await measured('keys', async () => {
      const code = { windowsVirtualKeyCode, key, code: key }
      for (let i = 0; i < 14; i++) { await page('Input.dispatchKeyEvent', { type: 'rawKeyDown', autoRepeat: i > 0, ...code }); await sleep(33) }
      await page('Input.dispatchKeyEvent', { type: 'keyUp', ...code })
    })
    const now = await cam()
    check(Math.abs(now.x - from.x) > 500, `${key} did not pan`)
    from = now
  }

  await place(.1)
  for (const dir of [-1, 1]) await measured('notches', async () => {
    for (let i = 0; i < 9; i++) { await wheel(dir * 100, 2); await sleep(110) }
    if (dir < 0) check((await cam()).s > .5, 'the mouse wheel did not zoom')
  })

  // Click a phone on the overview to fly to it, then fly back out.
  const phones = await evaluate(`import(new URL('phones.js', location)).then(m => m.phones().map(f => [f.x + f.width / 2, f.y + f.height / 2]))`)
  const glide = async phone => { await place(.12, phones[phone].join()); await measured('glide', click) }
  for (const phone of [40, 150, 260]) {
    await glide(phone)
    check((await cam()).s > .5, 'a click did not fly to the phone')
    await sleep(500)
    await measured('glide', () => evaluate(`{ const { cam, fit } = panacheBench.canvas; cam.glide(fit()) }`))
  }

  for (const mode of ['enter', 'hover']) {
    await evaluate(`panacheBench.canvas.cam.scroll = '${mode}'`)
    await glide(20)
    await sleep(900)
    if (mode === 'enter') await click()
    else { await mouse('mouseMoved', x + 3, y); await mouse('mouseMoved', x, y) }
    await sleep(300)
    from = await cam()
    const top = () => evaluate(`Math.max(...[...document.querySelectorAll('main .cam-world *')].map(el => el.scrollTop))`)
    const was = await top()
    await measured('content', async () => { for (let i = 0; i < 80; i++) { await wheel(i < 40 ? 6 : -4); await sleep(12) } })
    const now = await cam()
    check(await top() > was && now.x === from.x && now.y === from.y, `the wheel did not stay with content in ${mode} mode`)
  }
  const gaps = await evaluate('benchGaps')
  return Object.entries(gaps).map(([name, all]) => {
    const sorted = all.toSorted((a, b) => a - b), at = p => sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))]
    return { name, size, frames: all.length, fps: 1000 * all.length / all.reduce((a, b) => a + b, 0), p50: at(.5), p99: at(.99), worst: at(1) }
  })
}

// ---- Both versions take turns, so a machine that warms up or slows down affects them alike ----

const tours = {
  board: { url: '?autorun=1&order=canvas', run: tour('board') },
  lines: { url: '?lines&autorun=1&order=plain,over', run: tour('lines') },
  input: { url: '', run: input },
  glass: { url: '?glass&autorun=1', run: tour('glass') },
}
const labels = { canvas: '762-design tour', plain: 'Flow map', over: 'Flow map, drawOver', none: 'No glass', frost: 'Frosted, Panache', frostLive: 'Frosted, browser', lens: 'Lens, Panache', lensLive: 'Lens, browser', flick: 'Flick', keys: 'Arrow keys', notches: 'Mouse wheel zoom', glide: 'Click to fly', content: 'Wheel over content' }
const metrics = [
  ['Average FPS', 'fps', 1], ['Frames on time (%)', 'onTime', 1, 100], ['Median gap (ms)', 'p50', 1], ['99th percentile gap (ms)', 'p99', 1], ['Longest pause (ms)', 'worst', 1],
  ['Main thread per frame (ms)', 'main', 2], ['Script per frame (ms)', 'script', 3], ['Style, layout and paint per frame (ms)', 'layout', 3],
  ['Garbage collection (ms)', 'gc', 1], ['GPU process per frame (ms)', 'gpu', 2], ['Frames Chrome dropped', 'lost', 0], ['Setup (ms)', 'setup', 0],
]
const all = []
try {
  for (const name of options.tours.split(',')) {
    for (let i = 0; i < options.runs * 2; i++) {
      const side = (i + (i >> 1)) % 2 ? 'after' : 'before' // before, after, after, before, before, …
      for (const f of await browse(`/${side}/benchmarks/${tours[name].url}`, tours[name].run)) all.push({ side, ...f })
      console.error(`${name}: run ${i + 1} of ${options.runs * 2} (${side})`)
      if (options.json) await writeFile(options.json, JSON.stringify(all, null, 1))
    }
  }
} finally { server.close() }

const { vw, vh, dpr } = all[0].size
console.log(`${vw} × ${vh} CSS pixels at ${dpr}×. Median of ${options.runs} runs each, with the lowest and highest.`)
for (const name of new Set(all.map(f => f.name))) {
  console.log(`\n| ${labels[name]} | Before | After |\n| --- | ---: | ---: |`)
  for (const [label, key, digits, scale = 1] of metrics) {
    const cell = side => {
      const v = all.filter(f => f.name === name && f.side === side).map(f => f[key] * scale).sort((a, b) => a - b), n = v.length
      return `${((v[n - 1 >> 1] + v[n >> 1]) / 2).toFixed(digits)} (${v[0].toFixed(digits)}–${v[n - 1].toFixed(digits)})`
    }
    if (all.some(f => f.name === name && f[key] != null)) console.log(`| ${label} | ${cell('before')} | ${cell('after')} |`)
  }
}
