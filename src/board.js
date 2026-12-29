import { camera } from './camera.js'
import { canvas2d, webgl } from './surface.js'

// One snapshot per distinct design, never a DOM capture in the pan loop.
// A supplied image still wins for scripted or externally hosted content.
async function raster({ html, preview, width, height }, density) {
  const bitmap = document.createElement('canvas')
  const scale = Math.min(density, 2048 / Math.max(width, height))
  bitmap.width = Math.ceil(width * scale)
  bitmap.height = Math.ceil(height * scale)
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
    let timer
    try {
      await Promise.all([...node.querySelectorAll('img')].map(img => img.decode()))
      await document.fonts.ready
      await new Promise((resolve, reject) => {
        timer = setTimeout(() => reject(Error('No canvas paint')), 2000)
        bitmap.onpaint = () => {
          try {
            ctx.drawElementImage(node, 0, 0, bitmap.width, bitmap.height)
            resolve()
          } catch (error) { reject(error) }
        }
        bitmap.requestPaint()
      })
      return bitmap
    } catch {
      // Partial implementations may expose the API but never send paint.
      // Use the same inline SVG path as browsers without drawable elements.
      ctx.reset()
    } finally {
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
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><foreignObject width="100%" height="100%">${body}</foreignObject></svg>`
    image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`
  }
  await image.decode()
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
  function surface(gpu) {
    canvas?.remove()
    canvas = document.createElement('canvas')
    canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%'
    if (gpu) {
      try { screen = webgl(canvas) } catch { return surface(false) }
      canvas.addEventListener('webglcontextlost', () => { surface(false); draw(cam) }, events)
    } else screen = canvas2d(canvas)
    textures.clear()
    base = screen.upload(overview)
    view.prepend(canvas)
    onRenderer?.(gpu ? 'webgl' : '2d')
  }
  surface(renderer === 'webgl')

  function draw(c) {
    const d = Math.min(devicePixelRatio, 2), k = c.s * d
    const x = Math.round(c.x * d), y = Math.round(c.y * d)
    const w = Math.round(c.vw * d), h = Math.round(c.vh * d)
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
    for (const f of frames) {
      if (live.has(f.id)) continue
      const l = x + f.x * k, t = y + f.y * k
      if (l >= w || t >= h || l + f.width * k <= 0 || t + f.height * k <= 0) continue
      const image = previews.get(f)
      if (!textures.has(image)) textures.set(image, screen.upload(image))
      screen.draw(textures.get(image), l, t, f.width * k, f.height * k)
    }
  }

  function select(f) {
    if (selected === f) return
    const previous = selected && live.get(selected.id)
    if (previous) {
      if (previous.keep) {
        previous.node.inert = true
        previous.node.style.zIndex = ''
      } else {
        previous.node.remove()
        live.delete(selected.id)
      }
    }
    selected = f
    if (f && !live.has(f.id)) {
      const node = document.createElement('div')
      node.style.cssText = `position:absolute;pointer-events:auto;overflow:auto;left:${f.x}px;top:${f.y}px;width:${f.width}px;height:${f.height}px`
      const entry = { node, frame: f, keep: false }
      live.set(f.id, entry)
      // Keep changed frames connected. Detaching them can reset nested scroll
      // containers and reload iframes. Merely visiting a preview costs no cache.
      const retain = () => { entry.keep = true }
      for (const type of ['scroll', 'input', 'click']) node.addEventListener(type, retain, true)
      node.innerHTML = f.html
      world.append(node)
      f.mount?.(node)
      for (const iframe of node.querySelectorAll('iframe')) {
        retain()
        iframe.addEventListener('load', () => cam.frame(iframe))
      }
    }
    if (f) {
      const { node } = live.get(f.id)
      node.inert = false
      node.style.zIndex = '1'
    }
    draw(cam)
    onSelect?.(f)
  }
  const cam = camera(view, world, {
    min: .0001,
    press: target => !world.contains(target),
    onMove(c) { draw(c); onMove?.(c) },
    onRest(c) {
      // Never replace an edited design with its initial preview in plain sight.
      const f = selected
      if (f && (c.x + f.x * c.s >= c.vw || c.y + f.y * c.s >= c.vh ||
        c.x + (f.x + f.width) * c.s <= 0 || c.y + (f.y + f.height) * c.s <= 0)) select()
    },
  })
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
  const resize = new ResizeObserver(() => { cam.measure(); draw(cam) })
  resize.observe(view)
  const fit = () => ({ x: width / 2, y: height / 2, s: .9 * Math.min(cam.vw / width, cam.vh / height) })
  const initial = fit()
  cam.place(initial.s, initial.x, initial.y)
  return {
    cam, focus, fit,
    update(next) {
      const byId = new Map(next.frames.map(f => [f.id, f]))
      for (const [id, entry] of live) {
        const f = byId.get(id), old = entry.frame
        if (f && f.html === old.html && f.width === old.width && f.height === old.height) {
          entry.frame = f
          entry.node.style.left = `${f.x}px`
          entry.node.style.top = `${f.y}px`
        } else {
          entry.node.remove()
          live.delete(id)
        }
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
      draw(cam)
    },
    destroy() {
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
