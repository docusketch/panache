// A small in-page test harness. Tests use only what src/ exports, the DOM and real input sent by tests/run.mjs through
// the DevTools protocol. Time is simulated: it moves only through the helpers under Time.
import { breathe, finishIdleWork, realTimeout, takePending, tick } from './clock.js'
import { board, prepare } from '../src/board.js'
import { camera } from '../src/camera.js'

const tests = [], cleanups = [], density = Object.getOwnPropertyDescriptor(window, 'devicePixelRatio')
export const test = (name, fn) => tests.push({ name, fn })

class Skip extends Error {}
export const skip = reason => { throw new Skip(reason) }
export const assert = (ok, message) => { if (!ok) throw Error(message) }
const show = v => v instanceof Element
  ? `<${v.localName}${v.id ? '#' + v.id : ''}${v.style.left ? ` left:${v.style.left}` : ''}>`
  : JSON.stringify(v) ?? String(v)
export const equal = (actual, expected, label) =>
  assert(Object.is(actual, expected), `${label}: expected ${show(expected)}, got ${show(actual)}`)
export const near = (actual, expected, tolerance, label) =>
  assert(Math.abs(actual - expected) <= tolerance, `${label}: expected ${expected} ± ${tolerance}, got ${actual}`)

// ---- Real input ----

let seq = 0
const pending = new Map()
window.__cdpReply = (id, error, result) => {
  const p = pending.get(id)
  pending.delete(id)
  error ? p.no(Error(error)) : p.ok(result)
}
const cdp = (method, params) => new Promise((ok, no) => {
  if (!window.__cdp) return no(Error('Real input needs the runner: node tests/run.mjs'))
  pending.set(++seq, { ok, no })
  window.__cdp(JSON.stringify({ id: seq, method, params }))
})

const KEYS = {
  Escape: { code: 'Escape', windowsVirtualKeyCode: 27 },
  ArrowLeft: { code: 'ArrowLeft', windowsVirtualKeyCode: 37 },
  ArrowUp: { code: 'ArrowUp', windowsVirtualKeyCode: 38 },
  ArrowRight: { code: 'ArrowRight', windowsVirtualKeyCode: 39 },
  ArrowDown: { code: 'ArrowDown', windowsVirtualKeyCode: 40 },
  PageDown: { code: 'PageDown', windowsVirtualKeyCode: 34 },
  Tab: { code: 'Tab', windowsVirtualKeyCode: 9 },
  ' ': { code: 'Space', windowsVirtualKeyCode: 32, text: ' ' },
}
const keyInfo = key => KEYS[key] ?? { code: `Key${key.toUpperCase()}`, windowsVirtualKeyCode: key.toUpperCase().charCodeAt(0), text: key }
export const keyDown = key => cdp('Input.dispatchKeyEvent', { type: 'keyDown', key, ...keyInfo(key) })
export const keyUp = key => { const { text, ...info } = keyInfo(key); return cdp('Input.dispatchKeyEvent', { type: 'keyUp', key, ...info }) }
export const press = async key => { await keyDown(key); await keyUp(key) }
export const type = async text => { for (const ch of text) await press(ch) }

const mouse = (type, x, y, extra = {}) => cdp('Input.dispatchMouseEvent', { type, x, y, ...extra })
const BUTTONS = { left: 1, middle: 4 }
export const move = (x, y, held) => mouse('mouseMoved', x, y, held ? { button: held, buttons: BUTTONS[held] } : {})
export const mouseDown = (x, y, button = 'left') => mouse('mousePressed', x, y, { button, buttons: BUTTONS[button], clickCount: 1 })
export const mouseUp = (x, y, button = 'left') => mouse('mouseReleased', x, y, { button, buttons: 0, clickCount: 1 })
export const click = async (x, y) => { await move(x, y); await mouseDown(x, y); await mouseUp(x, y) }
// Moves a held button by (dx, dy), one step a frame.
export const pull = async (x, y, dx, dy, { button = 'left', steps = 6 } = {}) => {
  for (let i = 1; i <= steps; i++) { await move(x + dx * i / steps, y + dy * i / steps, button); await frames(1) }
}
// A slow drag: the hand stops before it lets go, so the camera throws nothing after it.
export const drag = async (x, y, dx, dy, button = 'left') => {
  await move(x, y)
  await mouseDown(x, y, button)
  await pull(x, y, dx, dy, { button })
  await sleep(150)
  await mouseUp(x + dx, y + dy, button)
}
export const CTRL = 2, SHIFT = 8
export const wheel = (x, y, deltaX, deltaY, modifiers = 0) => mouse('mouseWheel', x, y, { deltaX, deltaY, modifiers })
// Fingers on the screen: touch('touchStart' | 'touchMove', [x, y], ...), then touch('touchEnd').
export const touch = (type, ...points) =>
  cdp('Input.dispatchTouchEvent', { type, touchPoints: points.map(([x, y], id) => ({ x, y, id })) })

// Puts another tab in front of this one, so the page is really hidden and stops painting.
export async function hideTab() {
  await cdp('hideTab')
  if (!document.hidden) await new Promise(r => document.addEventListener('visibilitychange', r, { once: true }))
}
export const showTab = () => cdp('showTab')
// Frees what nothing uses, as the browser does whenever it likes.
export const collectGarbage = () => cdp('HeapProfiler.collectGarbage')

// ---- Time ----

// Moves the clock. Everything due happens in order, without waiting for real time.
export async function sleep(ms) {
  await breathe()
  for (let t = 0; t < ms; t += 1000 / 60) tick()
  await breathe()
}
// Moves the clock a frame at a time and lets the browser paint each one.
export const frames = async n => { for (let i = 0; i < n; i++) { tick(); await breathe() } }
// Until the camera has stopped moving.
export async function settle(cam) {
  const until = performance.now() + 3000
  await frames(2)
  while (cam.moving) {
    assert(performance.now() < until, 'The camera kept moving for 3 s')
    tick()
  }
  await frames(1)
}
// Until the board has finished sharpening previews.
export const idle = finishIdleWork
// Until the camera has rested (onRest) and its sheet is down again, so a click reaches what is under it.
export const rested = async cam => { await settle(cam); await sleep(450) }
// Until the browser has done something real, such as scrolling, for at most 3 s of real time.
export async function until(check, label) {
  const end = Date.now() + 3000
  while (!check()) {
    assert(Date.now() < end, `Timed out waiting for ${label}`)
    await frames(1)
  }
}

// ---- Boards ----

export const solid = (id, x, y, color, size = [200, 150]) =>
  ({ id, x, y, width: size[0], height: size[1], html: `<div style="width:100%;height:100%;background:${color}"></div>` })

function stageView({ left = 20, top = 20, width = 560, height = 420 }) {
  const view = document.createElement('main')
  view.style.cssText = `position:absolute;left:${left}px;top:${top}px;width:${width}px;height:${height}px;background:#ddd`
  document.getElementById('stage').append(view)
  return view
}

// Draws as a screen of this pixel density would, until the test ends.
export const setDensity = value => Object.defineProperty(window, 'devicePixelRatio', { value, configurable: true })

// A board in a positioned box of the stage. Destroyed and removed after the test.
export async function mount(frames, { left, top, width, height, ...options } = {}) {
  const view = stageView({ left, top, width, height })
  const t = {
    view, frames, selections: [], renderers: [], moves: 0,
    get selected() { return this.selections.at(-1) },
  }
  t.board = board(view, await prepare(frames), {
    ...options,
    onSelect: f => t.selections.push(f),
    onRenderer: r => t.renderers.push(r),
    onMove: () => t.moves++,
  })
  t.cam = t.board.cam
  let destroyed = false
  t.destroy = () => { if (!destroyed) { destroyed = true; t.board.destroy() } }
  cleanups.push(() => { t.destroy(); view.remove() })
  return t
}

// The camera alone over a 3000 x 2000 world of plain HTML, at 100% with the world's top left in the view's.
export function mountCamera(html = '', options = {}) {
  const view = stageView({}), world = document.createElement('div')
  world.style.cssText = 'width:3000px;height:2000px'
  world.innerHTML = html
  view.append(world)
  const t = { view, world, moves: 0, rests: 0 }
  t.cam = camera(view, world, { ...options, onMove: () => t.moves++, onRest: () => t.rests++ })
  t.cam.set({ x: 0, y: 0, s: 1 })
  cleanups.push(() => { t.cam.destroy(); view.remove() })
  return t
}

// Where a world point is in the window.
export const toScreen = (t, x, y) => {
  const r = t.view.getBoundingClientRect()
  return [r.left + t.cam.x + x * t.cam.s, r.top + t.cam.y + y * t.cam.s]
}
export const frameCentre = (t, id) => {
  const f = t.frames.find(f => f.id === id)
  return toScreen(t, f.x + f.width / 2, f.y + f.height / 2)
}
// A point of the board's background: its top left corner, outside the fitted world.
export const background = t => { const r = t.view.getBoundingClientRect(); return [r.left + 6, r.top + 6] }
export const centre = el => { const r = el.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2] }
export const camState = t => ({ x: t.cam.x, y: t.cam.y, s: t.cam.s })
export const sameCam = (t, before, label) => {
  const now = camState(t)
  assert(now.x === before.x && now.y === before.y && now.s === before.s, `${label}: camera moved from ${JSON.stringify(before)} to ${JSON.stringify(now)}`)
}

// The colour the board's 2D canvas shows at a point of the window: [r, g, b, a].
export function pixel(t, x, y) {
  const canvas = t.view.querySelector('canvas'), r = canvas.getBoundingClientRect()
  const k = canvas.width / r.width
  return [...canvas.getContext('2d').getImageData(Math.floor((x - r.left) * k), Math.floor((y - r.top) * k), 1, 1).data]
}
// The colour the browser really shows at a point of the window, with every layer composited: [r, g, b, a].
export async function shown(x, y) {
  const clip = { x: Math.floor(x), y: Math.floor(y), width: 1, height: 1, scale: 1 }
  const { data } = await cdp('Page.captureScreenshot', { format: 'png', clip })
  const image = new Image()
  image.src = `data:image/png;base64,${data}`
  await image.decode()
  const ctx = new OffscreenCanvas(1, 1).getContext('2d')
  ctx.drawImage(image, 0, 0)
  return [...ctx.getImageData(0, 0, 1, 1).data]
}
export const colour = (actual, expected, label) => assert(
  actual.every((v, i) => Math.abs(v - expected[i]) <= 8), `${label}: expected rgba(${expected}), got rgba(${actual})`)

// ---- Running ----

export async function run(grep) {
  const results = [], log = document.getElementById('log')
  for (const { name, fn } of tests) {
    if (grep && !name.includes(grep)) continue
    const errors = []
    const onError = e => errors.push(e.error ?? e.reason ?? e.message)
    addEventListener('error', onError)
    addEventListener('unhandledrejection', onError)
    const started = Date.now()
    const result = { name }
    try {
      // A real wait never ends here, because setTimeout runs on the simulated clock.
      await Promise.race([fn(), new Promise((_, no) => realTimeout(() => no(Error(
        'Timed out after 15 s. Time only moves through sleep, frames, settle, rested and until')), 15000))])
      if (errors.length) throw errors[0] instanceof Error ? errors[0] : Error(String(errors[0]))
      result.ok = true
    } catch (e) {
      if (e instanceof Skip) result.skipped = e.message
      else { result.ok = false; result.error = e?.stack ?? String(e) }
    } finally {
      for (const cleanup of cleanups.splice(0)) {
        try { cleanup() } catch (e) { if (result.ok) { result.ok = false; result.error = `Cleanup: ${e.stack}` } }
      }
      await breathe()
      const left = takePending()
      if (result.ok && left.length) { result.ok = false; result.error = `Left behind after destroy: ${left.join(', ')}` }
      document.activeElement?.blur()
      Object.defineProperty(window, 'devicePixelRatio', density)
      removeEventListener('error', onError)
      removeEventListener('unhandledrejection', onError)
    }
    result.ms = Math.round(Date.now() - started)
    results.push(result)
    log.textContent += `${result.skipped ? 'skip' : result.ok ? 'ok  ' : 'FAIL'}  ${name}\n`
  }
  return results
}
