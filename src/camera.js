// The view clips the board. The world holds live HTML. Each animation frame moves
// the world once and passes the same translation and scale to the preview renderer.
// Keep layout reads and DOM changes out of onMove: rebuilding Chrome's layer list
// during a gesture can repaint the entire board. Save that work for onRest.
// The sheet intercepts hover while content moves under a stationary pointer.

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
// Keep the same wheel owner through a flick's momentum tail, until this much silence.
const LATCH_MS = 180
// How long after a click a frame loading at its place is still entered.
const RETRY_MS = 3000
const SCROLLS = ['off', 'enter', 'hover']

// A paused, additive animation lets Chrome composite transforms without rebuilding layers.
export const direct = (el) => {
  const a = el.animate({ transform: ['none', 'none'] }, { duration: 1e9, composite: 'add' })
  a.pause()
  return a
}

// Where an event is in this window, looking out of the frame whose document it came from.
const windowPoint = (e, f) => {
  if (!f) return [e.clientX, e.clientY]
  const r = f.getBoundingClientRect(), k = r.width / f.offsetWidth
  return [r.left + e.clientX * k, r.top + e.clientY * k]
}

// ---- Motion: each function takes the state it needs and returns the next ----

// The share of what is left to ease in that falls in the next dt ms.
const easeShare = (dt) => 1 - Math.exp(-dt / EASE_MS)
// What to pan now of a pan being eased in, and what is left of it.
const easePan = ({ x, y }, dt) => {
  const k = Math.hypot(x, y) < 0.5 ? 1 : easeShare(dt), dx = x * k, dy = y * k
  return { dx, dy, left: { x: x - dx, y: y - dy } }
}
// How far a throw travels in dt ms, and the throw after it: null once it is too slow to see.
const coast = (thrown, dt) => {
  const { ux, uy, speed } = thrown, slower = speed * (1 - FRICTION) ** (dt / (1000 / 60))
  return { dx: ux * speed * dt, dy: uy * speed * dt, next: slower < GLIDE_END ? null : { ...thrown, speed: slower } }
}
// The camera a fraction k of the way through a glide, for a view of this size.
const glideAt = ({ from, to }, k, vw, vh) => {
  const e = 1 - (1 - k) ** 3, s = from.s * (to.s / from.s) ** e
  return { x: vw / 2 - (from.x + (to.x - from.x) * e) * s, y: vh / 2 - (from.y + (to.y - from.y) * e) * s, s }
}
// The camera at scale s, with the same world point still at (px, py) of the view.
const zoomedAbout = (c, s, px, py) => ({ x: px - (px - c.x) * (s / c.s), y: py - (py - c.y) * (s / c.s), s })

// Input that has come in and is still to be applied. Replaced whole, never changed in place.
// pan: px to move in the next frame. ease: px to ease in (the arrow keys). zoom: the log of the zoom left to apply
// about a point of the view, eased or at once. thrown: the glide after a drag. tween: a glide to a target.
const NONE = { x: 0, y: 0 }
const STILL = { pan: NONE, ease: NONE, zoom: { left: 0, x: 0, y: 0, eased: false }, thrown: null, tween: null }

// The world is drawn at translate(x, y) scale(s) from the view's top left.
export const camera = (view, world, {
  min = 0.03, max = 3, scroll = 'enter', press = () => true,
  onMove = () => {}, onRest = () => {}, onZoomStart, onPanStart,
} = {}) => {
  const stop = new AbortController(), on = { signal: stop.signal }
  const reduced = matchMedia('(prefers-reduced-motion: reduce)')
  let c = { x: 0, y: 0, s: 1 }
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

  // ---- Wheel ownership inside the world ----

  let mode = scroll
  // hovered: the mouse has really moved since the camera last did. entered: the box a press went into ('enter').
  let hovered = false, entered = null, wheelAt = -1e9, latched = false, chainOf = null, chainList = []
  // Transform four fixed bars (top, right, bottom, left). Resizing one outline repainted
  // the whole world on press (250 ms vs 17 ms).
  const RING_OFF = 'translate(-200000px, 0px)', RING_W = 2, RING_GAP = 3, BAR = 100
  const bars = [0, 1, 2, 3].map(() => {
    const el = document.createElement('div')
    el.className = 'cam-ring'
    el.style.transform = RING_OFF
    return el
  })
  sheet.after(...bars)
  const barLifts = bars.map(direct)
  const ringAt = (rect) => {
    const left = Math.round(rect.left - rl) - RING_GAP - RING_W
    const top = Math.round(rect.top - rt) - RING_GAP - RING_W
    const right = Math.round(rect.right - rl) + RING_GAP
    const bottom = Math.round(rect.bottom - rt) + RING_GAP
    const across = `scale(${(right + RING_W - left) / BAR}, ${RING_W / BAR})`
    const down = `scale(${RING_W / BAR}, ${(bottom + RING_W - top) / BAR})`
    bars[0].style.transform = `translate(${left}px, ${top}px) ${across}`
    bars[1].style.transform = `translate(${right}px, ${top}px) ${down}`
    bars[2].style.transform = `translate(${left}px, ${bottom}px) ${across}`
    bars[3].style.transform = `translate(${left}px, ${top}px) ${down}`
  }
  // A document scrolls by default. Other elements need an explicit scrollable overflow.
  const allowsScroll = (overflow, root) => root ? !/hidden|clip/.test(overflow) : /auto|scroll/.test(overflow)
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
  // Whether anything in the list can still scroll the way this wheel event points.
  const room = (list, e) => {
    let dx = e.deltaX, dy = e.deltaY
    if (e.shiftKey && !dx) { dx = dy; dy = 0 }
    return list.some(({ el, x, y }) => (Math.abs(dy) >= Math.abs(dx)
      ? y && (dy > 0 ? el.scrollTop + el.clientHeight < el.scrollHeight - 1 : el.scrollTop > 0)
      : x && (dx > 0 ? el.scrollLeft + el.clientWidth < el.scrollWidth - 1 : el.scrollLeft > 0)))
  }
  const nearestClip = (el) => {
    for (; el && el !== world; el = el.parentElement) {
      if (/hidden|clip/.test(getComputedStyle(el).overflow)) return el
    }
    return null
  }
  const leave = () => {
    if (!entered) return
    entered = null
    for (const bar of bars) bar.style.transform = RING_OFF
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
    ringAt(root.getBoundingClientRect())
  }
  // A click can replace its own iframe. Schedule from pointerup so we can hit-test
  // after the click even if the old document disappears. Retry on iframe load for RETRY_MS.
  // Camera movement invalidates the saved window coordinates.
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
  // Enter mode reserves the whole box. Hover mode needs room in the initial direction.
  // Once content owns a gesture, let the browser scroll it but swallow overscroll at the edge.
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

  let motion = STILL
  const change = (next) => { motion = { ...motion, ...next } }
  const panBy = (dx, dy) => change({ pan: { x: motion.pan.x + dx, y: motion.pan.y + dy } })
  const zoomBy = (amount, x, y, eased = false) => change({ zoom: { left: motion.zoom.left + amount, x, y, eased } })
  let raf = 0, last = 0, restTimer = 0, sheetTimer = 0, sharpTimer = 0
  let zooming = false, panning = false
  const kick = () => { if (!raf) raf = requestAnimationFrame(frame) }
  const clampS = (s) => Math.min(max, Math.max(min, s))
  // The world's edge may come as far in as the window's centre.
  const clamp = () => {
    c = {
      x: Math.min(vw / 2, Math.max(vw / 2 - W * c.s, c.x)),
      y: Math.min(vh / 2, Math.max(vh / 2 - H * c.s, c.y)),
      s: c.s,
    }
  }
  // The world sits on whole screen pixels, as a scroll position would put it, so what is drawn stays crisp.
  const snap = (v) => Math.round(v * dpr) / dpr
  const write = () => { world.style.transform = `translate(${snap(c.x)}px, ${snap(c.y)}px) scale(${c.s})` }
  const frame = (t) => {
    raf = 0
    const dt = Math.min(50, last ? t - last : 1000 / 60)
    last = t
    if (motion.tween) {
      const started = motion.tween.t0 != null, tween = started ? motion.tween : { ...motion.tween, t0: t }
      const { to, t0, ms } = tween
      if (!started) {
        change({ tween })
        // Prepare in the frame that also moves and draws, so nothing prepared is painted alone.
        if (to.s > c.s) onZoomStart?.(to, vw / 2, vh / 2, to.s)
      }
      const k = ms ? Math.min(1, (t - t0) / ms) : 1
      c = glideAt(tween, k, vw, vh)
      if (k === 1) change({ tween: null })
    }
    if (motion.thrown) {
      const { dx, dy, next } = coast(motion.thrown, dt)
      panBy(dx, dy)
      change({ thrown: next })
    }
    if (motion.ease.x || motion.ease.y) {
      const { dx, dy, left } = easePan(motion.ease, dt)
      panBy(dx, dy)
      change({ ease: left })
    }
    if (!panning && !motion.zoom.left && (motion.pan.x || motion.pan.y)) {
      panning = true
      onPanStart?.(motion.pan.x, motion.pan.y)
    }
    c = { x: c.x - motion.pan.x, y: c.y - motion.pan.y, s: c.s }
    change({ pan: NONE })
    if (motion.zoom.left) {
      // Wheel, trackpad and touch share this anchor. Prepare once per inward gesture.
      if (!zooming && motion.zoom.left > 0 && c.s < max) {
        const { x, y } = motion.zoom
        zooming = true
        onZoomStart?.(api.toWorld(x, y), x, y, Math.max(1, c.s))
      }
      const { zoom } = motion, { left, x, y } = zoom
      const step = zoom.eased && Math.abs(left) > 0.004 ? left * easeShare(dt) : left
      const s = clampS(c.s * Math.exp(step))
      // At a limit, what is left of the zoom is dropped.
      change({ zoom: { ...zoom, left: s === min || s === max ? 0 : left - step } })
      c = zoomedAbout(c, s, x, y)
    }
    applyMove()
    if (motion.tween || motion.thrown || motion.ease.x || motion.ease.y || motion.zoom.left) raf = requestAnimationFrame(frame)
    else last = 0
  }
  const lowerLater = () => {
    clearTimeout(sheetTimer)
    sheetTimer = setTimeout(lower, SHEET_MS)
  }
  // Content sliding under a stationary pointer must not acquire the next wheel gesture.
  const applyMove = () => {
    clamp()
    write()
    sheetSet(true)
    hovered = false
    pressAt = null
    leave()
    lowerLater()
    clearTimeout(restTimer); restTimer = setTimeout(rest, REST_MS)
    clearTimeout(sharpTimer)
    onMove(api)
  }
  const rest = () => {
    // A drag that is held still has not rested.
    if (dragging || raf) { restTimer = setTimeout(rest, REST_MS); return }
    zooming = panning = false
    onRest(api)
    sharpTimer = setTimeout(sharpen, SHARP_MS - REST_MS)
  }
  // Chrome stretches the cached layer during zoom. Leave will-change off for a paint
  // between animation callbacks so Chrome redraws at the settled scale.
  let drawnAt = 1
  const sharpen = () => {
    const want = Math.max(1, c.s)
    if (Math.abs(Math.log(want / drawnAt)) < 0.05) return
    drawnAt = want
    world.style.willChange = ''
    requestAnimationFrame(() => requestAnimationFrame(() => { world.style.willChange = 'transform' }))
  }
  // A pan, zoom or drag by hand begins: whatever was gliding or tweening stops where it is.
  const gesture = () => change({ ease: NONE, thrown: null, tween: null })

  // ---- Wheel: a two-finger pan, a mouse wheel, a pinch, ⌘-scroll ----

  const wheel = (e, f = null) => {
    if (!e.ctrlKey && !e.metaKey && inside(e, f)) return
    e.preventDefault()
    gesture()
    if (e.ctrlKey || e.metaKey) {
      const d = e.deltaY * (e.deltaMode === 1 ? 16 : 1)
      const pinch = e.ctrlKey && !e.metaKey && e.deltaMode === 0 && Math.abs(d) < 40
      // Only zoom needs the cursor's position in the parent document.
      const [x, y] = windowPoint(e, f)
      zoomBy(-Math.max(-100, Math.min(100, d)) * (pinch ? PINCH : WHEEL), x - rl, y - rt, !pinch)
    } else {
      // A line-mode wheel (a mouse on Firefox) counts 20 px a line; Shift turns a mouse wheel sideways.
      const k = e.deltaMode === 1 ? 20 : 1
      let dx = e.deltaX * k, dy = e.deltaY * k
      if (e.shiftKey && !dx) { dx = dy; dy = 0 }
      panBy(dx, dy)
    }
    kick()
  }
  view.addEventListener('wheel', wheel, { passive: false, signal: stop.signal })
  // Safari's trackpad pinch arrives as gesture events, not as a wheel with Ctrl.
  let gs = 1
  view.addEventListener('gesturestart', (e) => { e.preventDefault(); gs = 1 }, on)
  view.addEventListener('gesturechange', (e) => {
    e.preventDefault()
    gesture()
    zoomBy(Math.log(e.scale / gs), e.clientX - rl, e.clientY - rt)
    gs = e.scale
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
      pressAt = windowPoint(e, f)
      enter(e.target, f)
    } else {
      pressAt = null
      leave()
    }
    if (!drags) return
    // Pointer capture prevents the browser's normal focus transfer on the background.
    if (!f && !world.contains(e.target)) view.focus({ preventScroll: true })
    e.preventDefault()
    const doc = e.target.ownerDocument, cap = doc === document ? grip : doc.documentElement
    cap.setPointerCapture(e.pointerId)
    gesture()
    dragging = true
    sheetSet(true)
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
      if (travelled) draggedAt = performance.now()
      // The speed over the last 80 ms of the drag, in px/ms. A hand that had stopped before it let go throws nothing.
      const now = trail.at(-1), then = trail.find((p) => now[0] - p[0] <= 80) ?? now, dt = now[0] - then[0]
      const rested = ev?.type !== 'pointerup' || ev.timeStamp - now[0] > 60
      const vx = dt > 0 ? -(now[1] - then[1]) / dt : 0, vy = dt > 0 ? -(now[2] - then[2]) / dt : 0, speed = Math.hypot(vx, vy)
      if (!rested && speed >= GLIDE_MIN && !reduced.matches) {
        change({ thrown: { ux: vx / speed, uy: vy / speed, speed: Math.min(speed, GLIDE_MAX) } })
        kick()
      }
      lowerLater()
    }
    cap.addEventListener('pointermove', (m) => {
      if (m.pointerId !== e.pointerId) return
      if (!(m.buttons & held)) return endDrag()
      if (m.screenX === x && m.screenY === y) return
      panBy(x - m.screenX, y - m.screenY)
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
  // Chrome also sends pointermove when content slides under a stationary cursor.
  // Only a change in screen coordinates restores hover.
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
    panBy(a.cx - b.cx, a.cy - b.cy)
    if (a.d && b.d) zoomBy(Math.log(b.d / a.d), b.cx - rl, b.cy - rt)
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
  const keyPan = (dx, dy) => {
    gesture()
    if (reduced.matches) panBy(dx, dy)
    else change({ ease: { x: motion.ease.x + dx, y: motion.ease.y + dy } })
    kick()
  }
  view.addEventListener('keydown', (e) => {
    if (e.target !== view || e.metaKey || e.ctrlKey || e.altKey) return
    const d = {
      ArrowLeft: [-KEY_STEP, 0], ArrowRight: [KEY_STEP, 0],
      ArrowUp: [0, -KEY_STEP], ArrowDown: [0, KEY_STEP],
      PageUp: [0, -vh * 0.85], PageDown: [0, vh * 0.85],
    }[e.key]
    if (!d) return
    e.preventDefault()
    keyPan(d[0], d[1])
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
    const need = (lo, hi, size) => {
      if (hi - lo > size - 2 * m || lo < m) return lo - m
      return hi > size - m ? hi - size + m : 0
    }
    const dx = need(r.left - rl, r.right - rl, vw), dy = need(r.top - rt, r.bottom - rt, vh)
    if (dx || dy) keyPan(dx, dy)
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
    set: ({ x = c.x, y = c.y, s = c.s }) => {
      change({ thrown: null, tween: null })
      c = { x, y, s: clampS(s) }
      applyMove()
    },
    place: (s, wx, wy, px = vw / 2, py = vh / 2) => { s = clampS(s); api.set({ s, x: px - wx * s, y: py - wy * s }) },
    shift: (dx, dy) => {
      // The world moved under the view and the camera follows: what was pressed is where it was, so it is looked
      // for again there (a click that made a prototype draw a taller screen).
      const p = pressAt
      c = { x: c.x + dx, y: c.y + dy, s: c.s }
      applyMove()
      if (p) { pressAt = p; requestAnimationFrame(() => reenter()) }
    },
    // Glide to a scale and the world point to put at the view's centre: the scale on a log curve, the point in a
    // straight line, eased.
    glide: (to, ms = 320) => {
      change({
        ease: NONE, zoom: { ...motion.zoom, left: 0 }, thrown: null,
        tween: { from: { s: c.s, ...api.centre() }, to: { ...to, s: clampS(to.s) }, ms: reduced.matches ? 0 : ms },
      })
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
      d.addEventListener('wheel', (e) => wheel(e, f), { passive: false, signal: stop.signal })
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
