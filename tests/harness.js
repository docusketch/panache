// A small in-page test harness. Tests use only what src/board.js exports, the board's DOM and real input sent by
// tests/run.mjs through the DevTools protocol.
import { board, prepare } from '../src/board.js'

const tests = [], cleanups = []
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
  ' ': { code: 'Space', windowsVirtualKeyCode: 32, text: ' ' },
}
const keyInfo = key => KEYS[key] ?? { code: `Key${key.toUpperCase()}`, windowsVirtualKeyCode: key.toUpperCase().charCodeAt(0), text: key }
export const keyDown = key => cdp('Input.dispatchKeyEvent', { type: 'keyDown', key, ...keyInfo(key) })
export const keyUp = key => { const { text, ...info } = keyInfo(key); return cdp('Input.dispatchKeyEvent', { type: 'keyUp', key, ...info }) }
export const press = async key => { await keyDown(key); await keyUp(key) }
export const type = async text => { for (const ch of text) await press(ch) }

const mouse = (type, x, y, extra = {}) => cdp('Input.dispatchMouseEvent', { type, x, y, ...extra })
export const move = (x, y, held = false) => mouse('mouseMoved', x, y, held ? { button: 'left', buttons: 1 } : {})
export const click = async (x, y) => {
  await move(x, y)
  await mouse('mousePressed', x, y, { button: 'left', buttons: 1, clickCount: 1 })
  await mouse('mouseReleased', x, y, { button: 'left', buttons: 0, clickCount: 1 })
}
// A slow drag: the hand stops before it lets go, so the camera throws nothing after it.
export const drag = async (x, y, dx, dy, steps = 6) => {
  await move(x, y)
  await mouse('mousePressed', x, y, { button: 'left', buttons: 1, clickCount: 1 })
  for (let i = 1; i <= steps; i++) { await move(x + dx * i / steps, y + dy * i / steps, true); await frames(1) }
  await sleep(150)
  await mouse('mouseReleased', x + dx, y + dy, { button: 'left', buttons: 0, clickCount: 1 })
}
// modifiers: 2 is Ctrl.
export const wheel = (x, y, deltaX, deltaY, modifiers = 0) => mouse('mouseWheel', x, y, { deltaX, deltaY, modifiers })

// Puts another tab in front of this one, so the page is really hidden and stops painting.
export async function hideTab() {
  await cdp('hideTab')
  const end = performance.now() + 5000
  while (!document.hidden) {
    assert(performance.now() < end, 'The tab stayed visible')
    await sleep(50)
  }
}
export const showTab = () => cdp('showTab')

// ---- Time ----

export const sleep = ms => new Promise(r => setTimeout(r, ms))
export const frames = async n => { for (let i = 0; i < n; i++) await new Promise(requestAnimationFrame) }
// Until the camera has stopped moving.
export async function settle(cam) {
  const until = performance.now() + 3000
  await frames(2)
  while (cam.moving) {
    assert(performance.now() < until, 'The camera kept moving for 3 s')
    await frames(1)
  }
  await frames(1)
}
// Until the camera has rested (onRest) and its sheet is down again, so a click reaches what is under it.
export const rested = async cam => { await settle(cam); await sleep(450) }
export async function until(check, label, ms = 2000) {
  const end = performance.now() + ms
  while (!check()) {
    assert(performance.now() < end, `Timed out waiting for ${label}`)
    await frames(1)
  }
}

// ---- Boards ----

export const solid = (id, x, y, color, size = [200, 150]) =>
  ({ id, x, y, width: size[0], height: size[1], html: `<div style="width:100%;height:100%;background:${color}"></div>` })

// A board in a positioned box of the stage. Destroyed and removed after the test.
export async function mount(frames, { left = 20, top = 20, width = 560, height = 420, ...options } = {}) {
  const view = document.createElement('main')
  view.style.cssText = `position:absolute;left:${left}px;top:${top}px;width:${width}px;height:${height}px;background:#ddd`
  document.getElementById('stage').append(view)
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

// Where a world point of a board is in the window.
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
    const started = performance.now()
    const result = { name }
    try {
      await Promise.race([fn(), sleep(15000).then(() => { throw Error('Timed out after 15 s') })])
      if (errors.length) throw errors[0] instanceof Error ? errors[0] : Error(String(errors[0]))
      result.ok = true
    } catch (e) {
      if (e instanceof Skip) result.skipped = e.message
      else { result.ok = false; result.error = e?.stack ?? String(e) }
    } finally {
      for (const cleanup of cleanups.splice(0)) {
        try { cleanup() } catch (e) { if (result.ok) { result.ok = false; result.error = `Cleanup: ${e.stack}` } }
      }
      document.activeElement?.blur()
      removeEventListener('error', onError)
      removeEventListener('unhandledrejection', onError)
      await sleep(50)
    }
    result.ms = Math.round(performance.now() - started)
    results.push(result)
    log.textContent += `${result.skipped ? 'skip' : result.ok ? 'ok  ' : 'FAIL'}  ${name}\n`
  }
  return results
}
