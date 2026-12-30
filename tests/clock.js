// A clock that moves only when a test moves it. It replaces every timer the page has, so nothing in a test waits for
// real time, and a slow machine gives the same result as a fast one. Import it before anything that sets a timer.
// Painting, scrolling, image decoding and input stay real.
const FRAME = 1000 / 60
const nextPaint = requestAnimationFrame.bind(window)
export const realTimeout = setTimeout.bind(window)

let now = 1000, lastId = 0, idle = [], working
const timers = new Map(), callbacks = new Map()

performance.now = () => now
// An iframe has its own Event, and passes its events to the camera.
const stampEvents = ({ Event }) => Object.defineProperty(Event.prototype, 'timeStamp', { get: () => now, configurable: true })
stampEvents(window)
document.addEventListener('load', e => { if (e.target.contentDocument) stampEvents(e.target.contentWindow) }, true)
window.setTimeout = (run, ms = 0) => { timers.set(++lastId, { at: now + ms, run }); return lastId }
window.clearTimeout = id => { timers.delete(id) }
window.requestAnimationFrame = run => { callbacks.set(++lastId, run); return lastId }
window.cancelAnimationFrame = id => { callbacks.delete(id) }
window.requestIdleCallback = run => { idle.push(run) }

// One frame: the timers that are due, then animation callbacks, then idle work.
export function tick() {
  now += FRAME
  const due = [...timers].filter(([, t]) => t.at <= now).sort((a, b) => a[1].at - b[1].at || a[0] - b[0])
  for (const [id, { run }] of due) if (timers.delete(id)) run()
  const frame = [...callbacks.values()]
  callbacks.clear()
  for (const run of frame) run(now)
  const spare = idle
  idle = []
  if (spare.length) working = Promise.all(spare.map(run => run()))
}

// Runs idle work, and the idle work that schedules, to the end.
export async function finishIdleWork() {
  do { tick(); await working } while (idle.length)
}

// Let the browser do its real work: paint, or in a hidden tab, which never paints, take one turn of the event loop.
export const breathe = () => new Promise(done => {
  if (!document.hidden) return nextPaint(done)
  const { port1, port2 } = new MessageChannel()
  port1.onmessage = () => { port1.close(); done() }
  port2.postMessage(null)
})

// The timers and animation callbacks still waiting to run. Forgets them, so one test cannot disturb the next.
export function takePending() {
  const left = [...[...timers.values()].map(t => `a timer due in ${Math.round(t.at - now)} ms`), ...[...callbacks].map(() => 'an animation callback')]
  timers.clear()
  callbacks.clear()
  idle = []
  return left
}
