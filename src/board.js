import { camera } from './camera.js'
import { canvas2d, webgl } from './surface.js'

// Charge the upgrade budget for the exact pixels raster will allocate.
function rasterSize({ width, height }, density) {
  const scale = Math.min(density, 2048 / Math.max(width, height))
  return { w: Math.ceil(width * scale), h: Math.ceil(height * scale) }
}

// A supplied image wins for scripted or externally hosted content.
async function raster(f, density, signal) {
  const { html, preview, width, height } = f
  const bitmap = document.createElement('canvas')
  const { w, h } = rasterSize(f, density)
  bitmap.width = w
  bitmap.height = h
  const ctx = bitmap.getContext('2d')
  const node = document.createElement('div')
  if (!preview) node.innerHTML = html
  // Chrome 159 can crash when a drawable canvas hosts a nested document.
  // Keep the preview inert; load the embedded page only in the live frame.
  if (!preview && ctx.drawElementImage && bitmap.requestPaint && !node.querySelector('iframe')) {
    node.setAttribute('drawable', '')
    node.style.cssText = `position:absolute;overflow:auto;width:${width}px;height:${height}px`
    bitmap.content = 'drawable'
    bitmap.inert = true
    bitmap.style.cssText = `position:fixed;top:0;left:0;opacity:0;pointer-events:none;width:${width}px;height:${height}px`
    bitmap.append(node)
    document.body.append(bitmap)
    const cancel = () => bitmap.remove()
    signal?.addEventListener('abort', cancel)
    let timer
    try {
      await Promise.all([...node.querySelectorAll('img')].map(img => img.decode()))
      await document.fonts.ready
      signal?.throwIfAborted()
      await new Promise((resolve, reject) => {
        timer = setTimeout(() => reject(Error('No canvas paint')), 2000)
        bitmap.onpaint = () => {
          try {
            signal?.throwIfAborted()
            ctx.drawElementImage(node, 0, 0, bitmap.width, bitmap.height)
            resolve()
          } catch (error) { reject(error) }
        }
        bitmap.requestPaint()
      })
      return bitmap
    } catch {
      signal?.throwIfAborted()
      // Partial implementations may expose the API but never send paint.
      // Use the same inline SVG path as browsers without drawable elements.
      ctx.reset()
    } finally {
      signal?.removeEventListener('abort', cancel)
      clearTimeout(timer)
      bitmap.onpaint = null
      bitmap.remove()
      node.remove()
    }
  }
  const image = new Image()
  image.crossOrigin = 'anonymous'
  if (preview) image.src = preview
  else {
    const body = new XMLSerializer().serializeToString(node)
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${bitmap.width}" height="${bitmap.height}" viewBox="0 0 ${width} ${height}" preserveAspectRatio="none"><foreignObject width="100%" height="100%">${body}</foreignObject></svg>`
    image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`
  }
  await image.decode()
  signal?.throwIfAborted()
  ctx.drawImage(image, 0, 0, bitmap.width, bitmap.height)
  return bitmap
}

export async function prepare(frames) {
  if (!frames.length) throw Error('A board needs at least one frame')
  const ids = new Set(), designs = new Map()
  let width = 0, height = 0, area = 0
  for (const f of frames) {
    if (f.id == null || ids.has(f.id)) throw Error(`Missing or duplicate frame ID: ${f.id}`)
    if (![f.x, f.y, f.width, f.height].every(Number.isFinite) ||
        f.width <= 0 || f.height <= 0 || f.x < 0 || f.y < 0) throw Error(`Invalid bounds: ${f.id}`)
    ids.add(f.id)
    width = Math.max(width, f.x + f.width)
    height = Math.max(height, f.y + f.height)
    const key = `${f.width}x${f.height}:${f.preview ? 'image:' + f.preview : 'html:' + f.html}`
    if (!designs.has(key)) {
      designs.set(key, [])
      area += f.width * f.height
    }
    designs.get(key).push(f)
  }
  const overview = document.createElement('canvas')
  const scale = Math.min(1, 3072 / Math.max(width, height))
  overview.width = Math.ceil(width * scale)
  overview.height = Math.ceil(height * scale)
  const ctx = overview.getContext('2d')
  ctx.scale(overview.width / width, overview.height / height)
  const previews = new Map()
  // Keep decode concurrency independent of board size.
  // Share a 24 megapixel budget across distinct designs, not their placements.
  const density = Math.min(2, Math.sqrt(24e6 / area))
  const jobs = designs.values()
  await Promise.all(Array.from({ length: 4 }, async () => {
    for (const placements of jobs) {
      const bitmap = await raster(placements[0], density)
      for (const frame of placements) previews.set(frame, bitmap)
    }
  }))
  for (const f of frames) ctx.drawImage(previews.get(f), f.x, f.y, f.width, f.height)
  return { frames, width, height, previews, overview, scale }
}

export function board(view, scene, { renderer = 'webgl', onMove, onSelect, onRenderer } = {}) {
  let { frames, width, height, overview, previews, scale } = scene
  const stop = new AbortController(), events = { signal: stop.signal }
  const world = document.createElement('div')
  world.style.cssText = `width:${width}px;height:${height}px;pointer-events:none`
  view.append(world)
  let canvas, screen, base, selected, pressed
  const textures = new Map()
  const live = new Map()
  const sharp = new Map()
  let warming, hoverTimer

  // Key by the shared base bitmap so repeated placements cost one upgrade.
  // Keep only the nearest eight megapixels, separate from the base scene.
  function warm(centre = cam.centre()) {
    warming?.abort()
    warming = new AbortController()
    const { signal } = warming
    const distance = f => (f.x + f.width / 2 - centre.x) ** 2 + (f.y + f.height / 2 - centre.y) ** 2
    const nearby = frames.filter(f => !live.has(f.id) && (f.preview || canPreviewHTML(f)))
    nearby.sort((a, b) => Number(visible(b)) - Number(visible(a)) || distance(a) - distance(b))
    const wanted = new Map()
    let remaining = 8e6
    for (const f of nearby) {
      const image = previews.get(f)
      if (wanted.has(image)) continue
      const { w, h } = rasterSize(f, 2)
      if ((w <= image.width && h <= image.height) || w * h > remaining) continue
      wanted.set(image, f)
      remaining -= w * h
    }
    for (const [image, texture] of sharp) {
      if (wanted.has(image)) continue
      screen.free(texture)
      sharp.delete(image)
    }
    const queue = [...wanted].filter(([image]) => !sharp.has(image))
    const schedule = () => {
      if (!queue.length || signal.aborted) return
      if (window.requestIdleCallback) window.requestIdleCallback(run)
      else setTimeout(run, 32)
    }
    async function run() {
      if (signal.aborted) return
      const [image, f] = queue.shift()
      try {
        const bitmap = await raster(f, 2, signal)
        if (signal.aborted) return
        sharp.set(image, screen.upload(bitmap))
        if (visible(f) && !live.has(f.id) && f.width * cam.s * Math.min(devicePixelRatio, 2) > image.width) draw(cam)
      } catch {
        // A cancelled or unavailable upgrade leaves the original preview intact.
      }
      schedule()
    }
    schedule()
  }

  function surface(gpu) {
    warming?.abort()
    sharp.clear()
    canvas?.remove()
    canvas = document.createElement('canvas')
    canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%'
    if (gpu) {
      try { screen = webgl(canvas) } catch { return surface(false) }
      canvas.addEventListener('webglcontextlost', () => { surface(false); draw(cam); warm() }, events)
    } else screen = canvas2d(canvas)
    textures.clear()
    base = screen.upload(overview)
    view.prepend(canvas)
    onRenderer?.(gpu ? 'webgl' : '2d')
  }
  surface(renderer === 'webgl')

  // A visible placement may already have uploaded the image we picked for preloading.
  function textureFor(image) {
    if (!textures.has(image)) textures.set(image, screen.upload(image))
    return textures.get(image)
  }

  let lastX, lastY, lastScale
  function draw(c) {
    const d = Math.min(devicePixelRatio, 2), k = c.s * d
    const x = Math.round(c.x * d), y = Math.round(c.y * d)
    const w = Math.round(c.vw * d), h = Math.round(c.vh * d)
    // Project eight frames ahead only during a pan. Zoom also moves the origin.
    const aheadX = k === lastScale ? (lastX - x) * 8 : 0
    const aheadY = k === lastScale ? (lastY - y) * 8 : 0
    lastX = x; lastY = y; lastScale = k
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h }
    screen.begin()
    if (k <= scale || (width * k <= w * 2 && height * k <= h * 2 && scale < 1)) {
      screen.draw(base, x, y, width * k, height * k)
      // A transparent part of a live frame must not reveal its old preview.
      for (const { frame: f } of live.values()) {
        const l = Math.floor(x + f.x * k), t = Math.floor(y + f.y * k)
        screen.erase(l, t, Math.ceil(x + (f.x + f.width) * k) - l, Math.ceil(y + (f.y + f.height) * k) - t)
      }
      return
    }
    // During a long pan, upload at most one upcoming texture after visible work.
    let next, nearest = Infinity
    for (const f of frames) {
      if (live.has(f.id)) continue
      const l = x + f.x * k, t = y + f.y * k
      const r = l + f.width * k, b = t + f.height * k
      if (l >= w || t >= h || r <= 0 || b <= 0) {
        if (!aheadX && !aheadY) continue
        if (l >= w + aheadX || r <= aheadX || t >= h + aheadY || b <= aheadY) continue
        const gap = Math.max(l - w, -r, t - h, -b)
        if (gap >= nearest) continue
        const image = previews.get(f)
        if (textures.has(image) || sharp.has(image)) continue
        next = image
        nearest = gap
        continue
      }
      const image = previews.get(f)
      const high = f.width * k > image.width && sharp.get(image)
      screen.draw(high || textureFor(image), l, t, f.width * k, f.height * k)
    }
    if (next) textureFor(next)
  }

  // Prediction and zoom can show native text. Only selection runs mount.
  function insert(f) {
    const node = document.createElement('div')
    node.inert = true
    node.style.cssText = `position:absolute;pointer-events:auto;overflow:auto;left:${f.x}px;top:${f.y}px;width:${f.width}px;height:${f.height}px`
    node.innerHTML = f.html
    const entry = { node, frame: f, keep: false, activated: false }
    live.set(f.id, entry)
    world.append(node)
    return entry
  }

  function removeLive(id, entry) {
    entry.node.remove()
    live.delete(id)
  }

  function visible(f) {
    return cam.x + f.x * cam.s < cam.vw && cam.y + f.y * cam.s < cam.vh &&
      cam.x + (f.x + f.width) * cam.s > 0 && cam.y + (f.y + f.height) * cam.s > 0
  }

  const canPreviewHTML = f => !f.preview && !/<iframe\b/i.test(f.html)
  const detailed = f => visible(f) && canPreviewHTML(f) && (cam.s >= .75 ||
    (cam.s >= .4 && f.width * cam.s * devicePixelRatio > previews.get(f).width))

  // Predict the reading viewport around the pinch, not the centre of the board.
  // Bound speculative DOM work even on a wall of tiny frames.
  function predict(focus, px, py, s) {
    if (s < .4) return
    const left = focus.x - px / s, top = focus.y - py / s
    const right = left + cam.vw / s, bottom = top + cam.vh / s
    const distance = f => Math.max(0, f.x - focus.x, focus.x - f.x - f.width) ** 2 +
      Math.max(0, f.y - focus.y, focus.y - f.y - f.height) ** 2
    const targets = frames.filter(f => f.x < right && f.x + f.width > left &&
      f.y < bottom && f.y + f.height > top && canPreviewHTML(f))
    targets.sort((a, b) => distance(a) - distance(b))
    for (const f of targets.slice(0, 8)) if (!live.has(f.id)) insert(f)
  }

  // Reconcile the prediction at rest. Edited frames stay connected at every scale.
  function detail() {
    for (const [id, entry] of live) {
      if (entry.keep || entry.frame === selected || detailed(entry.frame)) continue
      removeLive(id, entry)
    }
    for (const f of frames) if (!live.has(f.id) && detailed(f)) insert(f)
    warm()
    draw(cam)
  }

  function select(f) {
    if (selected === f) return
    const previous = selected && live.get(selected.id)
    if (previous) {
      if (previous.keep || detailed(previous.frame)) {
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
      f.mount?.(node)
      for (const iframe of node.querySelectorAll('iframe')) {
        retain()
        iframe.addEventListener('load', () => cam.frame(iframe))
      }
    }
    draw(cam)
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
      warming?.abort()
      draw(c)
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
    const f = frames.findLast(f => p.x >= f.x && p.x < f.x + f.width && p.y >= f.y && p.y < f.y + f.height)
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
  const fit = () => ({ x: width / 2, y: height / 2, s: .9 * Math.min(cam.vw / width, cam.vh / height) })
  const initial = fit()
  cam.place(initial.s, initial.x, initial.y)
  return {
    cam, focus, fit,
    update(next) {
      warming?.abort()
      for (const texture of sharp.values()) screen.free(texture)
      sharp.clear()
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
      for (const texture of textures.values()) screen.free(texture)
      textures.clear()
      screen.free(base)
      ;({ frames, width, height, overview, previews, scale } = next)
      base = screen.upload(overview)
      world.style.width = `${width}px`
      world.style.height = `${height}px`
      if (selected && live.has(selected.id)) selected = byId.get(selected.id)
      else if (selected) select(byId.get(selected.id))
      cam.measure()
      detail()
    },
    destroy() {
      clearTimeout(hoverTimer)
      warming?.abort()
      sharp.clear()
      textures.clear()
      stop.abort()
      resize.disconnect()
      cam.destroy()
      screen.close?.()
      live.clear()
      canvas.remove()
      world.remove()
    },
  }
}
