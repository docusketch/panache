import { camera } from './camera.js'
import { paintGlass } from './glass.js'
import { rasterSize, sharpener, sized, stretches } from './previews.js'

export { prepare } from './previews.js'

export function board(view, scene, { onMove, onSelect, onRenderer, drawOver } = {}) {
  const stop = new AbortController(), events = { signal: stop.signal }
  const world = document.createElement('div')
  world.style.cssText = `width:${scene.width}px;height:${scene.height}px;pointer-events:none`
  view.append(world)
  const canvas = document.createElement('canvas')
  canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%'
  const ctx = canvas.getContext('2d')
  view.prepend(canvas)
  // drawOver paints on the canvas above, and here instead while any live HTML would cover it.
  const over = drawOver && document.createElement('canvas'), overCtx = over?.getContext('2d')
  if (over) {
    over.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;pointer-events:none;display:none'
    view.append(over)
  }
  // Callers written when a board could also draw with WebGL still learn the renderer.
  onRenderer?.('2d')
  let selected, pressed
  const live = new Map()
  const sharper = sharpener((f, sizes) => {
    if (visible(f) && !live.has(f.id) && stretches(sizes, f.width * cam.s * Math.min(devicePixelRatio, 2))) draw()
  })
  let hoverTimer

  // Sharpen what is in view first, then outward from the centre.
  function warm(centre = cam.centre()) {
    const distance = f => (f.x + f.width / 2 - centre.x) ** 2 + (f.y + f.height / 2 - centre.y) ** 2
    const nearby = scene.frames.filter(f => !live.has(f.id) && (f.preview || canPreviewHTML(f)))
    nearby.sort((a, b) => Number(visible(b)) - Number(visible(a)) || distance(a) - distance(b))
    sharper.upgrade(nearby, scene)
  }

  function draw() {
    const d = Math.min(devicePixelRatio, 2), k = cam.s * d
    const x = Math.round(cam.x * d), y = Math.round(cam.y * d)
    const w = Math.round(cam.vw * d), h = Math.round(cam.vh * d)
    clear(ctx, w, h)
    drawPreviews(x, y, k, w, h)
    if (!drawOver) return
    // Live HTML comes and goes only as a gesture starts, at rest and on selection, so this never toggles mid-move.
    const raised = live.size > 0, target = raised ? overCtx : ctx, display = raised ? '' : 'none'
    if (over.style.display !== display) over.style.display = display
    if (raised) clear(overCtx, w, h)
    target.save()
    target.setTransform(k, 0, 0, k, x, y)
    drawOver(target, cam.s)
    target.restore()
  }

  function clear(ctx, w, h) {
    const { canvas } = ctx
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h }
    ctx.clearRect(0, 0, w, h)
  }

  function drawPreviews(x, y, k, w, h) {
    const { frames, width, height, overview, previews, scale } = scene
    if (k <= scale || (width * k <= w * 2 && height * k <= h * 2 && scale < 1)) {
      ctx.drawImage(sized(overview, width * k), x, y, width * k, height * k)
      // A transparent part of a live frame must not reveal its old preview.
      for (const { frame: f } of live.values()) {
        const l = Math.floor(x + f.x * k), t = Math.floor(y + f.y * k)
        ctx.clearRect(l, t, Math.ceil(x + (f.x + f.width) * k) - l, Math.ceil(y + (f.y + f.height) * k) - t)
      }
      return
    }
    for (const f of frames) {
      if (live.has(f.id)) continue
      const l = x + f.x * k, t = y + f.y * k
      if (l >= w || t >= h || l + f.width * k <= 0 || t + f.height * k <= 0) continue
      ctx.drawImage(sharper.pick(previews.get(f), f.width * k), l, t, f.width * k, f.height * k)
    }
  }

  // Prediction and zoom can show native text. Only selection runs mount.
  function insert(f) {
    const node = document.createElement('div')
    node.inert = true
    node.style.cssText = `position:absolute;pointer-events:auto;overflow:auto;left:${f.x}px;top:${f.y}px;width:${f.width}px;height:${f.height}px`
    node.innerHTML = f.html
    const entry = { node, frame: f, keep: false, activated: false }
    if (scene.glass.has(f)) {
      const size = glassSize(f)
      entry.glass = paintGlass(node, f)
      entry.glass.seed(sharper.pick(scene.previews.get(f), size.w), size)
    }
    live.set(f.id, entry)
    world.append(node)
    return entry
  }

  // Sharp up to 150% at 2×. Past that, text in glass frames softens instead of taking more memory.
  const glassSize = f => rasterSize(f, Math.min(3, Math.ceil(Math.max(1, cam.s) * devicePixelRatio)), 4096)

  function removeLive(id, entry) {
    entry.node.remove()
    entry.glass?.release()
    live.delete(id)
  }

  function visible(f) {
    return cam.x + f.x * cam.s < cam.vw && cam.y + f.y * cam.s < cam.vh &&
      cam.x + (f.x + f.width) * cam.s > 0 && cam.y + (f.y + f.height) * cam.s > 0
  }

  const canPreviewHTML = f => !f.preview && !/<iframe\b/i.test(f.html)
  const detailed = f => visible(f) && canPreviewHTML(f) && (cam.s >= .75 ||
    (cam.s >= .4 && stretches(scene.previews.get(f), f.width * cam.s * devicePixelRatio)))

  // Live HTML outlasts its selection once it has changed, or while it is large enough to read.
  const retained = entry => entry.keep || detailed(entry.frame)

  // Predict the reading viewport around the pinch, not the centre of the board.
  // Bound speculative DOM work even on a wall of tiny frames.
  function predict(focus, px, py, s) {
    if (s < .4) return
    const left = focus.x - px / s, top = focus.y - py / s
    const right = left + cam.vw / s, bottom = top + cam.vh / s
    const distance = f => Math.max(0, f.x - focus.x, focus.x - f.x - f.width) ** 2 +
      Math.max(0, f.y - focus.y, focus.y - f.y - f.height) ** 2
    const targets = scene.frames.filter(f => f.x < right && f.x + f.width > left &&
      f.y < bottom && f.y + f.height > top && canPreviewHTML(f))
    targets.sort((a, b) => distance(a) - distance(b))
    for (const f of targets.slice(0, 8)) if (!live.has(f.id)) insert(f)
  }

  // Reconcile the prediction at rest. Edited frames stay connected at every scale.
  function detail() {
    for (const [id, entry] of live) {
      if (entry.frame !== selected && !retained(entry)) removeLive(id, entry)
    }
    for (const f of scene.frames) if (!live.has(f.id) && detailed(f)) insert(f)
    // Changed frames stay live out of view and zoomed out. They get by with fewer pixels until they can be read again.
    for (const { glass, frame } of live.values()) glass?.resize(visible(frame) && cam.s >= .4 ? glassSize(frame) : rasterSize(frame, 1))
    warm()
    draw()
  }

  function select(f) {
    if (selected === f) return
    const previous = selected && live.get(selected.id)
    if (previous) {
      if (retained(previous)) {
        previous.node.inert = true
        previous.node.style.zIndex = ''
      } else removeLive(selected.id, previous)
    }
    selected = f
    const entry = f && (live.get(f.id) ?? insert(f))
    if (entry) {
      entry.node.inert = false
      entry.node.style.zIndex = '1'
    }
    if (entry && !entry.activated) {
      const { node } = entry
      entry.activated = true
      // Keep changed frames connected. Detaching them can reset nested scroll
      // containers and reload iframes. Merely visiting a preview costs no cache.
      const retain = () => { entry.keep = true }
      for (const type of ['scroll', 'input', 'click']) node.addEventListener(type, retain, true)
      f.mount?.(entry.glass?.content ?? node)
      for (const iframe of node.querySelectorAll('iframe')) {
        retain()
        iframe.addEventListener('load', () => cam.frame(iframe))
      }
    }
    draw()
    onSelect?.(f)
  }
  const cam = camera(view, world, {
    min: .0001,
    onZoomStart: predict,
    onPanStart(dx, dy) {
      // Aim one viewport ahead along the gesture, including diagonal drags.
      const travel = Math.max(Math.abs(dx) / cam.vw, Math.abs(dy) / cam.vh)
      const x = cam.vw / 2, y = cam.vh / 2
      predict(cam.toWorld(x + dx / travel, y + dy / travel), x, y, cam.s)
    },
    press: target => !world.contains(target),
    onMove(c) {
      clearTimeout(hoverTimer)
      sharper.pause()
      draw()
      onMove?.(c)
    },
    onRest() {
      if (selected && !visible(selected)) select()
      detail()
    },
  })
  // At overview scale the pointer is a better hint than the board centre.
  view.addEventListener('pointermove', e => {
    clearTimeout(hoverTimer)
    if (e.buttons || e.pointerType === 'touch' || cam.s >= .75 || cam.moving) return
    hoverTimer = setTimeout(() => {
      const rect = view.getBoundingClientRect()
      warm(cam.toWorld(e.clientX - rect.left, e.clientY - rect.top))
    }, 180)
  }, events)
  view.addEventListener('pointerleave', () => clearTimeout(hoverTimer), events)
  function focus(f) {
    view.focus({ preventScroll: true })
    select(f)
    cam.glide({ x: f.x + f.width / 2, y: f.y + f.height / 2, s: Math.min(1.5, .83 * cam.vw / f.width, .8 * cam.vh / f.height) })
  }
  view.addEventListener('pointerdown', e => {
    pressed = e.isPrimary && !e.button && !world.contains(e.target) ? e : null
  }, events)
  window.addEventListener('pointerup', e => {
    const start = pressed
    pressed = null
    if (start?.pointerId !== e.pointerId || Math.hypot(e.clientX - start.clientX, e.clientY - start.clientY) > 4) return
    const r = view.getBoundingClientRect(), p = cam.toWorld(e.clientX - r.left, e.clientY - r.top)
    const f = scene.frames.findLast(f => p.x >= f.x && p.x < f.x + f.width && p.y >= f.y && p.y < f.y + f.height)
    if (f) focus(f)
    else select()
  }, events)
  view.addEventListener('keydown', e => {
    if (e.defaultPrevented || e.key !== 'Escape' || !selected) return
    view.focus({ preventScroll: true })
    select()
  }, events)
  const resize = new ResizeObserver(() => { cam.measure(); detail() })
  resize.observe(view)
  const fit = () => {
    const { width, height } = scene
    return { x: width / 2, y: height / 2, s: .9 * Math.min(cam.vw / width, cam.vh / height) }
  }
  const initial = fit()
  cam.place(initial.s, initial.x, initial.y)
  return {
    cam, focus, fit,
    // For when only what drawOver draws has changed.
    redraw() { draw() },
    update(next) {
      // The previews of an update can still be rendering when the board is destroyed.
      if (stop.signal.aborted) return
      sharper.clear()
      const byId = new Map(next.frames.map(f => [f.id, f]))
      for (const [id, entry] of live) {
        const f = byId.get(id), old = entry.frame
        // A placement can move without losing the state of its live document.
        if (f && f.html === old.html && f.width === old.width && f.height === old.height) {
          entry.frame = f
          entry.node.style.left = `${f.x}px`
          entry.node.style.top = `${f.y}px`
        } else removeLive(id, entry)
      }
      scene = next
      world.style.width = `${scene.width}px`
      world.style.height = `${scene.height}px`
      if (selected && live.has(selected.id)) selected = byId.get(selected.id)
      else if (selected) select(byId.get(selected.id))
      cam.measure()
      detail()
    },
    destroy() {
      clearTimeout(hoverTimer)
      sharper.clear()
      stop.abort()
      resize.disconnect()
      cam.destroy()
      for (const { glass } of live.values()) glass?.release()
      live.clear()
      // Let go of the photos even if the page still holds this board.
      scene = { ...scene, photos: null }
      canvas.remove()
      over?.remove()
      world.remove()
    },
  }
}
