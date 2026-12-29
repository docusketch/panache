//   import { camera } from './camera.js'
//   const cam = camera(view, world, { onMove, onRest })
//
// view is the window onto the canvas, an element with a size of its own; world is its child, as large as its content.
// The camera owns every pan and zoom: two-finger pan and wheel, pinch and ⌘-scroll, drag on the background (anywhere
// with the middle button or Space), the glide after a drag, the arrow keys, and touch.
//
// Keep layout work out of the camera loop:
// - A pan or zoom is one change to the world's transform, once a frame. Nothing scrolls, and nothing is laid out.
//   The view is not even a box the browser could scroll (camera.css): if it were, every frame would change how far.
// - The world carries a paused animation that adds nothing. Chrome hands the transform of an element it counts as
//   animating straight to the compositor; without it every frame rebuilds the page's layer list.
// - The world has will-change, so a zoom scales what is already drawn instead of drawing it again at every scale
//   (drawn again each frame, a zoom ran at a third of the display's rate on a Mac). Above 100% it is drawn sharp
//   once the camera has rested.
// - Under that animation Chrome culls nothing, so a change to the page that rebuilds its layer list paints the whole
//   world. While the camera moves, change nothing but the transform of elements made direct() and text that keeps
//   its box: no class on the world, nothing that changes size, nothing that changes what takes the pointer. onMove
//   is for that little; everything else waits for onRest.
// - While the camera moves a sheet lies over the world, so nothing under a still cursor is hovered as it slides by.
//   The sheet is moved over the window and away, not switched: switching what takes the pointer is a rebuild.
// - The wheel is the camera's wherever the cursor is, also over something in the world that scrolls, until a press
//   inside such a thing enters it: then the wheel scrolls it, until the camera moves, a press lands outside it, or
//   Escape. The scroll option has two other ways: 'off', the wheel always pans, and 'hover', it scrolls what the mouse
//   has really moved onto since the camera last did.

// A pinch arrives as a Ctrl wheel with deltaY = -100 ln(step): this rate tracks the fingers one to one. ⌘-scroll and
// a mouse wheel send scroll distances, 100 a notch, so they get a quarter of it and ease to where they point: what
// is left shrinks to 1/e of itself in EASE_MS.
const PINCH = 0.01, WHEEL = 0.0025, EASE_MS = 47
// The glide after a drag, as tldraw's: speed falls 9% per 60 Hz frame, by elapsed time, and ends under 0.01 px/ms.
// A release slower than 0.1 px/ms does not glide.
const FRICTION = 0.09, GLIDE_MIN = 0.1, GLIDE_END = 0.01, GLIDE_MAX = 3
// After the last frame: the camera has rested (onRest), the sheet comes down, and the world is drawn sharp.
const REST_MS = 200, SHEET_MS = 400, SHARP_MS = 600
const KEY_STEP = 120
const SHEET_UP = 'translate(0px, 0px)', SHEET_DOWN = 'translate(-200000px, 0px)'
// A wheel gesture is over once the wheel has been quiet this long: whose it is (the camera's, or something in the
// world that scrolls) is decided as it begins and holds until then, so a flick's tail never changes hands.
const LATCH_MS = 180
// How long after a click a frame loading at its place is still entered.
const RETRY_MS = 3000
const SCROLLS = ['off', 'enter', 'hover']

// An element whose transform Chrome hands straight to the compositor: it carries a paused animation that adds nothing.
// For what an artifact moves along with the camera (a tab that follows a row, a marker).
export const direct = (el) => {
  const a = el.animate({ transform: ['none', 'none'] }, { duration: 1e9, composite: 'add' })
  a.pause()
  return a
}

// camera(view, world, options): the camera's state is { x, y, s }, the world drawn at translate(x, y) scale(s) from
// the view's top left corner.
//   min, max    the scale's limits
//   press       (target) => whether a left-button press there may start a drag (the background, not a control)
//               'defer' keeps the click on the original target unless the pointer moves more than 4 CSS pixels
//   onMove      (camera) after every frame the camera moved in
//   onRest      (camera) once it has been still for REST_MS
//   onGesture   () when a pan, zoom or drag by hand begins
//   onZoomStart (world point, viewport pixel) before a pinch, wheel zoom or glide to detail
//   scroll      what the wheel does over something in the world that scrolls: 'enter' (the default), it scrolls it
//               once a press inside has entered it; 'hover', it scrolls it once the mouse has really moved since the
//               camera last did; 'off', it pans the canvas all the same
export const camera = (view, world, { min = 0.03, max = 3, press = () => true, onMove = () => {}, onRest = () => {}, onGesture = () => {}, onZoomStart, scroll = 'enter' } = {}) => {
  const stop = new AbortController(), on = { signal: stop.signal }
  const reduced = matchMedia('(prefers-reduced-motion: reduce)')
  const c = { x: 0, y: 0, s: 1 }
  let vw = 0, vh = 0, rl = 0, rt = 0, W = 0, H = 0, dpr = 1

  const hadViewClass = view.classList.contains('cam-view')
  const hadTabIndex = view.hasAttribute('tabindex')
  view.classList.add('cam-view')
  if (!hadTabIndex) view.tabIndex = -1
  world.classList.add('cam-world')
  const lift = direct(world)
  world.style.willChange = 'transform'
  const sheet = document.createElement('div')
  sheet.className = 'cam-sheet'
  sheet.style.transform = SHEET_DOWN
  world.after(sheet)
  const sheetLift = direct(sheet)
  // The element that holds the pointer during a drag: it has no size, never changes, and its cursor is grabbing.
  const grip = document.createElement('div')
  grip.className = 'cam-grip'
  document.body.append(grip)

  // ---- The sheet ----

  let sheetUp = false, space = false, dragging = false, lastX = -1, lastY = -1
  const sheetSet = (up) => { if (sheetUp !== up) { sheetUp = up; sheet.style.transform = up ? SHEET_UP : SHEET_DOWN } }
  const lower = () => { if (!space && !dragging) sheetSet(false) }

  // ---- Scrolling inside the world: whose a wheel gesture is ----

  let mode = scroll
  // hovered: the mouse has really moved since the camera last did. entered: the box a press went into ('enter').
  let hovered = false, entered = null, wheelAt = -1e9, latched = false, chainOf = null, chainList = []
  // The ring around what has been entered: four bars (top, right, bottom, left), each a box that never changes and is
  // placed and stretched by its transform alone, as the sheet is moved. One box given a new size cost a paint of the
  // whole world at the press (250 ms on the measuring machine, against 17).
  const RING_OFF = 'translate(-200000px, 0px)', RING_W = 2, RING_GAP = 3, BAR = 100
  const bars = [0, 1, 2, 3].map(() => {
    const el = document.createElement('div')
    el.className = 'cam-ring'
    el.style.transform = RING_OFF
    return el
  })
  sheet.after(...bars)
  const barLifts = bars.map(direct)
  // l, t, w, h: the box to ring, in the view's own pixels; nothing: no ring.
  const ringAt = (l, t, w, h) => {
    const o = RING_GAP + RING_W, x0 = Math.round(l) - o, y0 = Math.round(t) - o, x1 = Math.round(l + w) + RING_GAP, y1 = Math.round(t + h) + RING_GAP
    const across = `scale(${(x1 + RING_W - x0) / BAR}, ${RING_W / BAR})`, down = `scale(${RING_W / BAR}, ${(y1 + RING_W - y0) / BAR})`
    const at = l === undefined ? null : [`translate(${x0}px, ${y0}px) ${across}`, `translate(${x1}px, ${y0}px) ${down}`, `translate(${x0}px, ${y1}px) ${across}`, `translate(${x0}px, ${y0}px) ${down}`]
    bars.forEach((el, i) => { el.style.transform = at ? at[i] : RING_OFF })
  }
  // What scrolls around an element of the world, innermost first, with the axes it has more content on. In a frame
  // the list ends with the frame's own document, when that scrolls. Read once per wheel gesture and per press.
  const chain = (target) => {
    if (target === chainOf) return chainList
    const list = [], doc = target.ownerDocument, win = doc.defaultView
    if (doc !== document || world.contains(target)) {
      for (let el = target; el && el !== world; el = el.parentElement) {
        const top = el === doc.documentElement, s = win.getComputedStyle(el), node = top ? doc.scrollingElement ?? el : el
        const may = (v) => (top ? !/hidden|clip/.test(v) : /auto|scroll/.test(v))
        const x = may(s.overflowX) && node.scrollWidth > node.clientWidth + 1, y = may(s.overflowY) && node.scrollHeight > node.clientHeight + 1
        if (x || y) list.push({ el: node, x, y })
      }
    }
    chainOf = target; chainList = list
    return list
  }
  // Whether anything in the list can still scroll the way this wheel event points.
  const room = (list, e) => {
    let dx = e.deltaX, dy = e.deltaY
    if (e.shiftKey && !dx) { dx = dy; dy = 0 }
    return list.some(({ el, x, y }) => (Math.abs(dy) >= Math.abs(dx)
      ? y && (dy > 0 ? el.scrollTop + el.clientHeight < el.scrollHeight - 1 : el.scrollTop > 0)
      : x && (dx > 0 ? el.scrollLeft + el.clientWidth < el.scrollWidth - 1 : el.scrollLeft > 0)))
  }
  // The box a press enters: what clips the outermost thing that scrolls around it (a phone around its scrolling page
  // and its bars; for a press in a frame, what clips the frame), or that thing itself when nothing clips it.
  const boxOf = (el) => {
    for (let p = el.parentElement; p && p !== world; p = p.parentElement) if (/hidden|clip/.test(getComputedStyle(p).overflow)) return p
    return el
  }
  const leave = () => {
    if (!entered) return
    entered = null
    ringAt()
  }
  // Whether something scrolls anywhere inside a box (a frame: inside its document). Read at a press only.
  const scrollsWithin = (box) => {
    const doc = box.contentDocument, win = (doc ?? document).defaultView
    for (const el of (doc ?? box).querySelectorAll('*')) {
      if (el.scrollHeight <= el.clientHeight + 1 && el.scrollWidth <= el.clientWidth + 1) continue
      const s = win.getComputedStyle(el), top = el === doc?.documentElement
      const may = (v) => (top ? !/hidden|clip/.test(v) : /auto|scroll/.test(v))
      if ((may(s.overflowY) && el.scrollHeight > el.clientHeight + 1) || (may(s.overflowX) && el.scrollWidth > el.clientWidth + 1)) return true
    }
    return false
  }
  const enter = (target, f) => {
    chainOf = null
    let box = f ?? chain(target).at(-1)?.el
    // What scrolls around the press is known to; a frame, or a box found below, is looked into.
    const known = !f && !!box
    if (!box) {
      // A press on a part that does not scroll itself (a phone's bar or dock) enters the box that clips it, when
      // something scrolls in there.
      for (box = target; box && box !== world && !/hidden|clip/.test(getComputedStyle(box).overflow); box = box.parentElement);
      if (box === world) box = null
    }
    if (!box || !world.contains(box) || !(known || scrollsWithin(box))) return leave()
    const root = boxOf(box)
    if (entered === root) return
    entered = root
    // Read as a press lands, when the camera is still.
    const r = root.getBoundingClientRect()
    ringAt(r.left - rl, r.top - rt, r.width, r.height)
  }
  // A click in the world can replace what is under it (a prototype that draws its next screen). Once the click has
  // been handled (the frame after the release: a frame that its own click removes never hears of that click), what
  // is then at the place of the press is entered, unless what was entered is still there: so the
  // ring never stays around something that is gone, and a screen that scrolls is entered when it follows one that
  // did not. A frame still loading there is entered when it has loaded (frame()), for RETRY_MS at most.
  // pressAt: where the last press that may enter landed, in the window; none once the camera has moved.
  let pressAt = null, retryUntil = 0
  // What of the world is at a point of the window, under the sheet when that is up, and looking into a frame when
  // one is there: [element, frame].
  const at = (x, y) => {
    const el = document.elementsFromPoint(x, y).find((n) => world.contains(n))
    if (el?.tagName !== 'IFRAME' || !el.contentDocument) return [el, null]
    const r = el.getBoundingClientRect(), k = r.width / el.offsetWidth
    return [el.contentDocument.elementFromPoint((x - r.left) / k, (y - r.top) / k), el]
  }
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
  const released = () => { if (pressAt) requestAnimationFrame(() => reenter()) }
  // Whether this wheel event belongs to something that scrolls in the world, not to the camera. f: the frame it came
  // from, if any. Left alone, the browser scrolls what is under the cursor; at its end the event is cancelled, so
  // nothing moves and nothing behind it scrolls either.
  const inside = (e, f) => {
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

  // ---- The frame: everything that has come in since the last one, applied once ----

  // Input waits here: a pan in px, a pan to ease in (the arrow keys), the log of the zoom still to apply about a
  // point of the view, a throw (the glide after a drag), and a tween to a target.
  let panX = 0, panY = 0, easeX = 0, easeY = 0, zoomLeft = 0, zoomEase = false, zx = 0, zy = 0, thrown = null, tween = null
  let raf = 0, last = 0, active = false, restTimer = 0, sheetTimer = 0, sharpTimer = 0
  const kick = () => { if (!raf) raf = requestAnimationFrame(frame) }
  const clampS = (s) => Math.min(max, Math.max(min, s))
  // The world's edge may come as far in as the window's centre.
  const clamp = () => {
    c.x = Math.min(vw / 2, Math.max(vw / 2 - W * c.s, c.x))
    c.y = Math.min(vh / 2, Math.max(vh / 2 - H * c.s, c.y))
  }
  // The world sits on whole screen pixels, as a scroll position would put it, so what is drawn stays crisp.
  const snap = (v) => Math.round(v * dpr) / dpr
  const write = () => { world.style.transform = `translate(${snap(c.x)}px, ${snap(c.y)}px) scale(${c.s})` }
  const zoomAbout = (s, px, py) => {
    c.x = px - (px - c.x) * (s / c.s); c.y = py - (py - c.y) * (s / c.s)
    c.s = s
  }
  const frame = (t) => {
    raf = 0
    const dt = Math.min(50, last ? t - last : 1000 / 60)
    last = t
    if (tween) {
      const k = tween.ms ? Math.min(1, (t - (tween.t0 ??= t)) / tween.ms) : 1, e = 1 - (1 - k) ** 3
      const { from, to } = tween
      c.s = from.s * (to.s / from.s) ** e
      c.x = vw / 2 - (from.x + (to.x - from.x) * e) * c.s
      c.y = vh / 2 - (from.y + (to.y - from.y) * e) * c.s
      if (k === 1) tween = null
    }
    if (thrown) {
      panX += thrown.ux * thrown.speed * dt; panY += thrown.uy * thrown.speed * dt
      thrown.speed *= (1 - FRICTION) ** (dt / (1000 / 60))
      if (thrown.speed < GLIDE_END) thrown = null
    }
    if (easeX || easeY) {
      const k = 1 - Math.exp(-dt / EASE_MS), done = Math.hypot(easeX, easeY) < 0.5
      const dx = done ? easeX : easeX * k, dy = done ? easeY : easeY * k
      panX += dx; panY += dy; easeX -= dx; easeY -= dy
    }
    c.x -= panX; c.y -= panY
    panX = panY = 0
    if (zoomLeft) {
      const step = zoomEase && Math.abs(zoomLeft) > 0.004 ? zoomLeft * (1 - Math.exp(-dt / EASE_MS)) : zoomLeft
      const s = clampS(c.s * Math.exp(step))
      // At a limit, what is left of the zoom is dropped.
      zoomLeft = s === min || s === max ? 0 : zoomLeft - step
      zoomAbout(s, zx, zy)
    }
    clamp()
    write()
    moved()
    if (tween || thrown || easeX || easeY || zoomLeft) raf = requestAnimationFrame(frame)
    else last = 0
  }
  // After a frame the camera moved in: the sheet is up, and the rest is counted from now. What was entered is left,
  // and the wheel is the camera's again until the mouse really moves.
  const moved = () => {
    sheetSet(true)
    hovered = false
    pressAt = null
    leave()
    clearTimeout(sheetTimer); sheetTimer = setTimeout(lower, SHEET_MS)
    clearTimeout(restTimer); restTimer = setTimeout(rest, REST_MS)
    clearTimeout(sharpTimer)
    onMove(api)
  }
  const rest = () => {
    // A drag that is held still has not rested.
    if (dragging || raf) { restTimer = setTimeout(rest, REST_MS); return }
    active = false
    zooming = false
    onRest(api)
    sharpTimer = setTimeout(sharpen, SHARP_MS - REST_MS)
  }
  // With will-change Chrome keeps the world as it was last drawn and scales that. Above 100% that is a stretch, so
  // once the camera has rested will-change is dropped for two frames: Chrome draws the world at the scale it is at,
  // and keeps that drawing when will-change is back. Back at 100% or below, the same step returns to the 100% drawing.
  let drawnAt = 1
  const sharpen = () => {
    const want = Math.max(1, c.s)
    if (Math.abs(Math.log(want / drawnAt)) < 0.05) return
    drawnAt = want
    world.style.willChange = ''
    requestAnimationFrame(() => requestAnimationFrame(() => { world.style.willChange = 'transform' }))
  }
  // A pan, zoom or drag by hand begins: whatever was gliding or tweening stops where it is.
  const gesture = () => {
    tween = thrown = null
    easeX = easeY = 0
    if (!active) { active = true; onGesture() }
  }

  // ---- Wheel: a two-finger pan, a mouse wheel, a pinch, ⌘-scroll ----

  let zooming = false
  const prepareZoom = () => {
    if (zooming || zoomLeft <= 0) return
    zooming = true
    onZoomStart?.(api.toWorld(zx, zy), { x: zx, y: zy })
  }

  // x, y: the cursor in the window's client coordinates (a frame's document reports its own; see frame()). f: the
  // frame the event came from.
  const wheel = (e, x = e.clientX, y = e.clientY, f = null) => {
    if (!e.ctrlKey && !e.metaKey && inside(e, f)) return
    e.preventDefault()
    gesture()
    if (e.ctrlKey || e.metaKey) {
      const d = e.deltaY * (e.deltaMode === 1 ? 16 : 1)
      const pinch = e.ctrlKey && !e.metaKey && e.deltaMode === 0 && Math.abs(d) < 40
      zoomLeft += -Math.max(-100, Math.min(100, d)) * (pinch ? PINCH : WHEEL)
      zoomEase = !pinch
      zx = x - rl; zy = y - rt
      prepareZoom()
    } else {
      // A line-mode wheel (a mouse on Firefox) counts 20 px a line; Shift turns a mouse wheel sideways.
      const k = e.deltaMode === 1 ? 20 : 1
      let dx = e.deltaX * k, dy = e.deltaY * k
      if (e.shiftKey && !dx) { dx = dy; dy = 0 }
      panX += dx; panY += dy
    }
    kick()
  }
  view.addEventListener('wheel', (e) => wheel(e), { passive: false, signal: stop.signal })
  // Safari's trackpad pinch arrives as gesture events, not as a wheel with Ctrl.
  let gs = 1
  view.addEventListener('gesturestart', (e) => { e.preventDefault(); gs = 1 }, on)
  view.addEventListener('gesturechange', (e) => {
    e.preventDefault()
    gesture()
    zoomLeft += Math.log(e.scale / gs); zoomEase = false
    gs = e.scale
    zx = e.clientX - rl; zy = e.clientY - rt
    prepareZoom()
    kick()
  }, on)

  // ---- Drag: the background with the left button, anywhere with the middle button or Space ----

  // f: the frame whose document the press came from; that document then holds the pointer, and the drag listens there
  // and moves by screen coordinates, which are the same in both documents.
  // A release outside the window can arrive with no pointerup (often for the middle button), so a drag also ends as
  // soon as anything shows the button is up: a move without it held, the capture lost, the window losing focus, the
  // tab hidden, or a new press.
  let endDrag = null, draggedAt = -1e9
  const down = (e, f = null) => {
    if (e.pointerType === 'touch') { if (!f) touchDown(e); return }
    endDrag?.()
    const drags = e.button === 1 || (e.button === 0 && (space || (!f && press(e.target))))
    // A press that is not the camera's enters what scrolls around it; any other press leaves it.
    if (mode === 'enter' && e.button === 0 && !drags) {
      const r = f?.getBoundingClientRect(), k = f ? r.width / f.offsetWidth : 1
      pressAt = f ? [r.left + e.clientX * k, r.top + e.clientY * k] : [e.clientX, e.clientY]
      enter(e.target, f)
    } else {
      pressAt = null
      leave()
    }
    if (!drags) return
    // Pointer capture prevents the browser's normal focus transfer on the background.
    if (!f && !world.contains(e.target)) view.focus({ preventScroll: true })
    const deferred = drags === 'defer'
    e.preventDefault()
    const doc = e.target.ownerDocument, cap = deferred ? e.target : doc === document ? grip : doc.documentElement
    cap.setPointerCapture(e.pointerId)
    const startDrag = () => {
      gesture()
      dragging = true
      sheetSet(true)
    }
    if (!deferred) startDrag()
    const held = e.button === 1 ? 4 : 1 // the button's bit in PointerEvent.buttons
    // Moves are passed on as steps, never as positions worked out from where the press landed: a zoom may land
    // during the drag.
    let x = e.screenX, y = e.screenY, travelled = false
    const trail = [[e.timeStamp, x, y]]
    const drag = new AbortController(), o = { signal: drag.signal }
    endDrag = (ev) => {
      if (ev?.pointerId != null && ev.pointerId !== e.pointerId) return
      endDrag = null
      drag.abort()
      dragging = false
      if (cap.hasPointerCapture(e.pointerId)) cap.releasePointerCapture(e.pointerId)
      if (deferred && !travelled) {
        // released() rechecks this point after the click has mounted the live frame.
        if (ev?.type === 'pointerup' && mode === 'enter') pressAt = [ev.clientX, ev.clientY]
        return
      }
      if (travelled) draggedAt = performance.now()
      // The speed over the last 80 ms of the drag, in px/ms. A hand that had stopped before it let go throws nothing.
      const now = trail.at(-1), then = trail.find((p) => now[0] - p[0] <= 80) ?? now, dt = now[0] - then[0]
      const rested = ev?.type !== 'pointerup' || ev.timeStamp - now[0] > 60
      const vx = dt > 0 ? -(now[1] - then[1]) / dt : 0, vy = dt > 0 ? -(now[2] - then[2]) / dt : 0, speed = Math.hypot(vx, vy)
      if (!rested && speed >= GLIDE_MIN && !reduced.matches) { thrown = { ux: vx / speed, uy: vy / speed, speed: Math.min(speed, GLIDE_MAX) }; kick() }
      clearTimeout(sheetTimer); sheetTimer = setTimeout(lower, SHEET_MS)
    }
    cap.addEventListener('pointermove', (m) => {
      if (m.pointerId !== e.pointerId) return
      if (!(m.buttons & held)) return endDrag()
      if (m.screenX === x && m.screenY === y) return
      if (deferred && !travelled) {
        if (Math.hypot(m.screenX - x, m.screenY - y) <= 4) return
        startDrag()
      }
      panX -= m.screenX - x; panY -= m.screenY - y
      x = m.screenX; y = m.screenY
      travelled = true
      trail.push([m.timeStamp, x, y])
      if (trail.length > 24) trail.shift()
      kick()
    }, o)
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) cap.addEventListener(type, endDrag, o)
    // The window the press landed in: a press in a frame moves focus into it, which blurs this one.
    doc.defaultView.addEventListener('blur', endDrag, o)
    document.addEventListener('visibilitychange', endDrag, o)
  }
  view.addEventListener('pointerdown', (e) => down(e), on)
  addEventListener('pointerup', released, on)
  // A press anywhere else on the page leaves what was entered.
  addEventListener('pointerdown', (e) => { if (!view.contains(e.target)) { pressAt = null; leave() } }, { capture: true, signal: stop.signal })
  // The click a drag ends with goes to nobody.
  addEventListener('click', (e) => {
    if (!e.isTrusted || performance.now() - draggedAt > 300) return
    draggedAt = -1e9
    e.preventDefault()
    e.stopImmediatePropagation()
  }, { capture: true, signal: stop.signal })
  // A real move of the mouse lifts the sheet at once. The moves Chrome sends when content slides under a still cursor
  // carry the same screen position.
  const stir = (e) => {
    const really = e.screenX !== lastX || e.screenY !== lastY
    lastX = e.screenX; lastY = e.screenY
    if (really) { hovered = true; lower() }
  }
  addEventListener('pointermove', stir, { capture: true, passive: true, signal: stop.signal })

  // ---- Touch: one finger pans, two pinch about the point between them ----

  const fingers = new Map()
  const hand = () => {
    const p = [...fingers.values()], n = p.length
    const cx = p.reduce((a, q) => a + q[0], 0) / n, cy = p.reduce((a, q) => a + q[1], 0) / n
    return { cx, cy, d: n > 1 ? Math.hypot(p[0][0] - p[1][0], p[0][1] - p[1][1]) : 0 }
  }
  const touchDown = (e) => { gesture(); fingers.set(e.pointerId, [e.clientX, e.clientY]) }
  addEventListener('pointermove', (e) => {
    const f = fingers.get(e.pointerId)
    if (!f) return
    const a = hand()
    f[0] = e.clientX; f[1] = e.clientY
    const b = hand()
    panX -= b.cx - a.cx; panY -= b.cy - a.cy
    if (a.d && b.d) {
      zoomLeft += Math.log(b.d / a.d); zoomEase = false; zx = b.cx - rl; zy = b.cy - rt
      prepareZoom()
    }
    kick()
  }, on)
  for (const type of ['pointerup', 'pointercancel']) addEventListener(type, (e) => fingers.delete(e.pointerId), on)

  // ---- Keys: Space to drag anywhere, the arrows to pan ----

  view.addEventListener('keydown', (e) => {
    if (e.defaultPrevented || e.code !== 'Space' || e.target.closest?.('input, select, textarea, button, a, [contenteditable]')) return
    e.preventDefault()
    if (e.repeat) return
    space = true
    sheet.classList.add('is-grab')
    sheetSet(true)
  }, on)
  // Escape leaves what was entered.
  const escape = (e) => { if (!e.defaultPrevented && e.key === 'Escape') leave() }
  view.addEventListener('keydown', escape, on)
  const releaseSpace = () => {
    if (!space) return
    space = false
    sheet.classList.remove('is-grab')
    if (!raf) lower()
  }
  addEventListener('keyup', (e) => { if (e.code === 'Space') releaseSpace() }, on)
  addEventListener('blur', releaseSpace, on)
  view.addEventListener('keydown', (e) => {
    if (e.target !== view || e.metaKey || e.ctrlKey || e.altKey) return
    const d = {
      ArrowLeft: [-KEY_STEP, 0], ArrowRight: [KEY_STEP, 0],
      ArrowUp: [0, -KEY_STEP], ArrowDown: [0, KEY_STEP],
      PageUp: [0, -vh * 0.85], PageDown: [0, vh * 0.85],
    }[e.key]
    if (!d) return
    e.preventDefault()
    gesture()
    if (reduced.matches) { panX += d[0]; panY += d[1] } else { easeX += d[0]; easeY += d[1] }
    kick()
  }, on)

  // ---- The window's size ----

  // Everything the camera needs of the page's layout is read here, never in a frame.
  const measure = () => {
    const r = view.getBoundingClientRect()
    vw = view.clientWidth; vh = view.clientHeight; rl = r.left; rt = r.top
    W = world.offsetWidth; H = world.offsetHeight
    dpr = devicePixelRatio
  }
  // The view cannot be scrolled (camera.css), so the browser no longer brings a control into view when the keyboard
  // moves the focus to it. The camera does: it pans by what it takes to show the control, with a margin.
  world.addEventListener('focusin', (e) => {
    if (!e.target.matches(':focus-visible')) return
    const r = e.target.getBoundingClientRect(), m = 24
    const need = (lo, hi, size) => (hi - lo > size - 2 * m ? lo - m : lo < m ? lo - m : hi > size - m ? hi - size + m : 0)
    const dx = need(r.left - rl, r.right - rl, vw), dy = need(r.top - rt, r.bottom - rt, vh)
    if (!dx && !dy) return
    gesture()
    if (reduced.matches) { panX += dx; panY += dy } else { easeX += dx; easeY += dy }
    kick()
  }, on)
  // A resized window keeps the same point of the world at its centre.
  addEventListener('resize', () => {
    const w = api.centre()
    measure()
    api.place(c.s, w.x, w.y)
  }, on)

  const api = {
    get x() { return c.x }, get y() { return c.y }, get s() { return c.s },
    get vw() { return vw }, get vh() { return vh },
    get moving() { return !!raf || dragging },
    // What the wheel does over something in the world that scrolls: 'off', 'enter' or 'hover' (see the options).
    get scroll() { return mode },
    set scroll(v) { if (SCROLLS.includes(v)) { leave(); mode = v } },
    // The world point under a point of the view, and the one at its centre.
    toWorld: (px, py) => ({ x: (px - c.x) / c.s, y: (py - c.y) / c.s }),
    centre: () => api.toWorld(vw / 2, vh / 2),
    // Now, with no animation. set: the state itself. place: scale s with world point (wx, wy) at a point of the view
    // (its centre unless given). shift: by a distance on screen, for when the world's content moved under the view.
    set: ({ x = c.x, y = c.y, s = c.s }) => { tween = thrown = null; c.x = x; c.y = y; c.s = clampS(s); clamp(); write(); moved() },
    place: (s, wx, wy, px = vw / 2, py = vh / 2) => { s = clampS(s); api.set({ s, x: px - wx * s, y: py - wy * s }) },
    shift: (dx, dy) => {
      // The world moved under the view and the camera follows: what was pressed is where it was, so it is looked
      // for again there (a click that made a prototype draw a taller screen).
      const p = pressAt
      c.x += dx; c.y += dy; clamp(); write(); moved()
      if (p) { pressAt = p; requestAnimationFrame(() => reenter()) }
    },
    // Glide to a scale and the world point to put at the view's centre: the scale on a log curve, the point in a
    // straight line, eased.
    glide: (to, ms = 320) => {
      thrown = null
      easeX = easeY = zoomLeft = 0
      if (to.s >= c.s) onZoomStart?.(to, { x: vw / 2, y: vh / 2 })
      tween = { from: { s: c.s, ...api.centre() }, to: { ...to, s: clampS(to.s) }, ms: reduced.matches ? 0 : ms }
      kick()
    },
    // The world's size or the view's place on the page changed.
    measure: () => { measure(); clamp(); write() },
    // A frame inside the world has its own document, and the pointer over it never reaches the view: its wheel, its
    // presses (the middle button, or Space), its mouse moves and Escape are the camera's too. The frame is scaled
    // with the world.
    frame: (f) => {
      const d = f.contentDocument
      if (!d) return
      d.addEventListener('wheel', (e) => {
        // A wheel event that is the frame's own content's needs no place in the window, and none is measured for it.
        if (!e.ctrlKey && !e.metaKey && inside(e, f)) return
        const r = f.getBoundingClientRect(), k = r.width / f.offsetWidth
        wheel(e, r.left + e.clientX * k, r.top + e.clientY * k, f)
      }, { passive: false, signal: stop.signal })
      d.addEventListener('pointerdown', (e) => down(e, f), on)
      d.addEventListener('pointermove', stir, { capture: true, passive: true, signal: stop.signal })
      d.addEventListener('keydown', escape, on)
      d.addEventListener('pointerup', released, on)
      reenter(f)
    },
    destroy: () => {
      stop.abort()
      endDrag?.()
      cancelAnimationFrame(raf)
      for (const t of [restTimer, sheetTimer, sharpTimer]) clearTimeout(t)
      lift.cancel(); sheetLift.cancel(); barLifts.forEach((a) => a.cancel())
      sheet.remove(); grip.remove(); bars.forEach((el) => el.remove())
      if (!hadViewClass) view.classList.remove('cam-view')
      if (!hadTabIndex && view.tabIndex === -1) view.removeAttribute('tabindex')
    },
  }
  measure()
  write()
  return api
}
