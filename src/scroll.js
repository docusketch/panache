// Who a wheel gesture belongs to: the board, or content in the world that scrolls. The camera reports what happens to
// it and asks claims(e, f) before it takes a wheel event. An event from inside an iframe comes with that frame, f.

// Keep the same wheel owner through a flick's momentum tail, until this much silence.
const LATCH_MS = 180
// How long after a click a frame loading at its place is still entered.
const RETRY_MS = 3000
const MODES = ['off', 'enter', 'hover']

// Where an event is in this window, looking out of the frame whose document it came from.
export const windowPoint = (e, f) => {
  if (!f) return [e.clientX, e.clientY]
  const r = f.getBoundingClientRect(), k = r.width / f.offsetWidth
  return [r.left + e.clientX * k, r.top + e.clientY * k]
}

// A document scrolls by default. Other elements need an explicit scrollable overflow.
const allowsScroll = (overflow, root) => root ? !/hidden|clip/.test(overflow) : /auto|scroll/.test(overflow)
// Whether anything in the list can still scroll the way this wheel event points.
const room = (list, e) => {
  let dx = e.deltaX, dy = e.deltaY
  if (e.shiftKey && !dx) { dx = dy; dy = 0 }
  return list.some(({ el, x, y }) => (Math.abs(dy) >= Math.abs(dx)
    ? y && (dy > 0 ? el.scrollTop + el.clientHeight < el.scrollHeight - 1 : el.scrollTop > 0)
    : x && (dx > 0 ? el.scrollLeft + el.clientWidth < el.scrollWidth - 1 : el.scrollLeft > 0)))
}
// Whether something scrolls anywhere inside a box (a frame: inside its document). Read at a press only.
const scrollsWithin = (box) => {
  const doc = box.contentDocument, win = (doc ?? document).defaultView
  for (const el of (doc ?? box).querySelectorAll('*')) {
    if (el.scrollHeight <= el.clientHeight + 1 && el.scrollWidth <= el.clientWidth + 1) continue
    const s = win.getComputedStyle(el), top = el === doc?.documentElement
    if (allowsScroll(s.overflowY, top) && el.scrollHeight > el.clientHeight + 1) return true
    if (allowsScroll(s.overflowX, top) && el.scrollWidth > el.clientWidth + 1) return true
  }
  return false
}

// mode: what the wheel does over content that scrolls. 'enter' scrolls it after a press inside, 'hover' once the
// pointer has moved over it, and 'off' never. outline(rect) marks the box a press has entered, and outline(null) none.
export const scrollOwner = (world, mode, outline) => {
  // hovered: the mouse has really moved since the camera last did. entered: the box a press went into ('enter').
  let hovered = false, entered = null, wheelAt = -1e9, latched = false, chainOf = null, chainList = []
  // Where in the window a press landed, until the camera moves.
  let pressAt = null, retryUntil = 0

  // Cache scrollable ancestors, innermost first, until the target changes, a new gesture or a press.
  const chain = (target) => {
    if (target === chainOf) return chainList
    const list = [], doc = target.ownerDocument, win = doc.defaultView
    if (doc !== document || world.contains(target)) {
      for (let el = target; el && el !== world; el = el.parentElement) {
        const top = el === doc.documentElement, s = win.getComputedStyle(el), node = top ? doc.scrollingElement ?? el : el
        const x = allowsScroll(s.overflowX, top) && node.scrollWidth > node.clientWidth + 1
        const y = allowsScroll(s.overflowY, top) && node.scrollHeight > node.clientHeight + 1
        if (x || y) list.push({ el: node, x, y })
      }
    }
    chainOf = target; chainList = list
    return list
  }
  const nearestClip = (el) => {
    for (; el && el !== world; el = el.parentElement) {
      // Not the canvas that a glass frame is drawn into (glass.js): the browser clips it, the design doesn't.
      if (el.localName !== 'canvas' && /hidden|clip/.test(getComputedStyle(el).overflow)) return el
    }
    return null
  }
  const leave = () => {
    if (!entered) return
    entered = null
    outline(null)
  }
  const forget = () => {
    pressAt = null
    leave()
  }
  const enter = (target, f) => {
    chainOf = null
    // A press on a fixed bar can still enter the scrolling phone it belongs to.
    // Only scan descendants if the press didn't already identify a scroller.
    const scroller = f ? null : chain(target).at(-1)?.el
    const box = f ?? scroller ?? nearestClip(target)
    if (!box || !world.contains(box) || (!scroller && !scrollsWithin(box))) return leave()
    const root = nearestClip(box.parentElement) ?? box
    if (entered === root) return
    entered = root
    // Read as a press lands, when the camera is still.
    outline(root.getBoundingClientRect())
  }
  // What of the world is at a point of the window, under the sheet when that is up, and looking into a frame when
  // one is there: [element, frame].
  const at = (x, y) => {
    const el = document.elementsFromPoint(x, y).find((n) => world.contains(n))
    if (el?.tagName !== 'IFRAME' || !el.contentDocument) return [el, null]
    const r = el.getBoundingClientRect(), k = r.width / el.offsetWidth
    return [el.contentDocument.elementFromPoint((x - r.left) / k, (y - r.top) / k), el]
  }
  // A click can replace its own iframe. Schedule from pointerup so we can hit-test
  // after the click even if the old document disappears. Retry on iframe load for RETRY_MS.
  const reenter = (only = null) => {
    if (!pressAt || entered?.isConnected || (only && performance.now() > retryUntil)) return
    const [el, f] = at(...pressAt)
    if (only && f !== only) return
    leave()
    if (el) enter(el, f)
    // A frame can load twice, first empty: only entering ends the wait.
    if (entered) retryUntil = 0
    else if (!only) retryUntil = performance.now() + RETRY_MS
  }
  // Enter mode reserves the whole box. Hover mode needs room in the initial direction.
  // Once content owns a gesture, let the browser scroll it but swallow overscroll at the edge.
  const claims = (e, f) => {
    if (mode === 'off') return false
    const now = performance.now()
    if (now - wheelAt > LATCH_MS) {
      chainOf = null
      if (entered && !entered.isConnected) leave()
      latched = mode === 'enter' ? !!entered && entered.contains(f ?? e.target) : hovered && room(chain(e.target), e)
    }
    wheelAt = now
    if (!latched) return false
    if (!room(chain(e.target), e)) e.preventDefault()
    return true
  }

  return {
    get mode() { return mode },
    set mode(v) { if (MODES.includes(v)) { leave(); mode = v } },
    // Whether content takes this wheel event. If not, the camera does.
    claims,
    // A press on content, which enters what scrolls around it.
    pressed(e, f) {
      if (mode !== 'enter') return forget()
      pressAt = windowPoint(e, f)
      enter(e.target, f)
    },
    released() { if (pressAt) requestAnimationFrame(() => reenter()) },
    // A press on anything else.
    forget,
    // Escape.
    leave,
    pointerMoved() { hovered = true },
    // Content that slides under a still pointer must not acquire the next wheel gesture.
    cameraMoved() {
      hovered = false
      forget()
    },
    // Runs a camera move that follows the content: what was pressed is where it was, so it is looked for again there
    // (a click that made a prototype draw a taller screen).
    follow(move) {
      const p = pressAt
      move()
      if (p) { pressAt = p; requestAnimationFrame(() => reenter()) }
    },
    frameLoaded: reenter,
  }
}
