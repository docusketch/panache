// Turns frames into images: the first previews and overview, and sharper copies made while the board is idle.
// Every image is kept as a list of sizes, smallest first.
import { isGlass } from './glass.js'

// Charge the upgrade budget for the exact pixels raster will allocate.
export function rasterSize({ width, height }, density, longest = 2048) {
  const scale = Math.min(density, longest / Math.max(width, height))
  return { w: Math.ceil(width * scale), h: Math.ceil(height * scale) }
}

// Load every photo under a node and hold it in `photos`. Chrome drops a file once no element uses it, and HTML
// inserted later would then show without its photo until it downloads again. Decoded pixels stay Chrome's to free.
// Calls onGlass if the design uses glass.
async function hold(node, photos, onGlass) {
  // A photo that fails to load counts as loaded: the rest of the design can still be drawn.
  const keep = (src, crossOrigin = null) => {
    const key = `${crossOrigin} ${src}`
    if (!photos.has(key)) photos.set(key, Object.assign(new Image(), { crossOrigin, src }))
    const image = photos.get(key)
    return image.complete || new Promise(done => {
      for (const type of ['load', 'error']) image.addEventListener(type, done)
    })
  }
  const backgrounds = [...node.querySelectorAll('*')].flatMap(el => {
    const style = getComputedStyle(el)
    if (onGlass && isGlass(el, style)) { onGlass(); onGlass = null }
    return [...style.backgroundImage.matchAll(/url\("(?!data:)([^"]+)"\)/g)].map(([, src]) => keep(src))
  })
  await Promise.all([...backgrounds, ...[...node.querySelectorAll('img')].map(async img => {
    await img.decode()
    if (!img.currentSrc.startsWith('data:')) await keep(img.currentSrc, img.crossOrigin)
  })])
}

// A supplied image wins for scripted or externally hosted content.
async function raster(f, density, photos, { signal, onGlass } = {}) {
  const { html, preview, width, height } = f
  const bitmap = document.createElement('canvas')
  const { w, h } = rasterSize(f, density)
  bitmap.width = w
  bitmap.height = h
  const ctx = bitmap.getContext('2d')
  const node = document.createElement('div')
  // The size of the frame, as in the live one, so that height:100% in the design means the same in its preview.
  node.style.cssText = `overflow:auto;width:${width}px;height:${height}px`
  if (!preview) node.innerHTML = html
  // Chrome 159 can crash when a drawable canvas hosts a nested document.
  // Keep the preview inert; load the embedded page only in the live frame.
  if (!preview && ctx.drawElementImage && bitmap.requestPaint && !node.querySelector('iframe')) {
    node.setAttribute('drawable', '')
    node.style.position = 'absolute'
    bitmap.content = 'drawable'
    bitmap.inert = true
    bitmap.style.cssText = `position:fixed;top:0;left:0;opacity:0;pointer-events:none;width:${width}px;height:${height}px`
    bitmap.append(node)
    document.body.append(bitmap)
    const cancel = () => bitmap.remove()
    signal?.addEventListener('abort', cancel)
    let timer, wait, glass = false
    try {
      await hold(node, photos, onGlass && (() => { glass = true }))
      await document.fonts.ready
      signal?.throwIfAborted()
      await new Promise((resolve, reject) => {
        // A hidden tab never paints. Allow a full wait each time it is shown.
        wait = () => {
          clearTimeout(timer)
          if (!document.hidden) timer = setTimeout(() => reject(Error('No canvas paint')), 2000)
        }
        document.addEventListener('visibilitychange', wait)
        wait()
        signal?.addEventListener('abort', reject)
        bitmap.onpaint = () => {
          try {
            signal?.throwIfAborted()
            ctx.drawElementImage(node, 0, 0, bitmap.width, bitmap.height)
            resolve()
          } catch (error) { reject(error) }
        }
        bitmap.requestPaint()
      })
      if (glass) onGlass()
      return bitmap
    } catch {
      signal?.throwIfAborted()
      // Partial implementations may expose the API but never send paint.
      // Use the same inline SVG path as browsers without drawable elements.
      ctx.reset()
    } finally {
      signal?.removeEventListener('abort', cancel)
      document.removeEventListener('visibilitychange', wait)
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
    // Otherwise Safari can still be decoding a large photo when the preview is drawn, and leaves it out.
    for (const img of node.querySelectorAll('img')) img.decoding = 'sync'
    // Drawn at the frame's own size and enlarged by drawImage below, which stays sharp. Safari ignores a viewBox's scale
    // for anything inside that is positioned or scrolls.
    const body = new XMLSerializer().serializeToString(node)
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><foreignObject width="100%" height="100%">${body}</foreignObject></svg>`
    image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`
  }
  await image.decode()
  signal?.throwIfAborted()
  ctx.drawImage(image, 0, 0, bitmap.width, bitmap.height)
  return bitmap
}

// Shrinking an image by more than half in one draw skips pixels, which breaks up small text. A higher
// imageSmoothingQuality avoids that by filtering the whole image again on every draw. Halve it once instead.
function halve(image) {
  const sizes = [image]
  while (Math.max(sizes[0].width, sizes[0].height) > 128) {
    const [from] = sizes, half = document.createElement('canvas')
    half.width = Math.ceil(from.width / 2)
    half.height = Math.ceil(from.height / 2)
    half.getContext('2d').drawImage(from, 0, 0, half.width, half.height)
    sizes.unshift(half)
  }
  return sizes
}

// The smallest size that still covers the pixels being drawn, or the original.
export const sized = (sizes, width) => sizes.find(image => image.width >= width) ?? sizes.at(-1)

// Whether drawing this many pixels across would stretch the largest size.
export const stretches = (sizes, width) => width > sizes.at(-1).width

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
  const previews = new Map(), photos = new Map(), glass = new Set()
  // Keep decode concurrency independent of board size.
  // Share a 24 megapixel budget across distinct designs, not their placements.
  const density = Math.min(2, Math.sqrt(24e6 / area))
  const jobs = designs.values()
  await Promise.all(Array.from({ length: 4 }, async () => {
    for (const placements of jobs) {
      const onGlass = () => placements.forEach(frame => glass.add(frame))
      const sizes = halve(await raster(placements[0], density, photos, { onGlass }))
      for (const frame of placements) previews.set(frame, sizes)
    }
  }))
  for (const f of frames) ctx.drawImage(sized(previews.get(f), f.width * scale), f.x, f.y, f.width, f.height)
  return { frames, width, height, previews, photos, glass, overview: halve(overview), scale }
}

// The nearest designs whose sharper copies fit in the pixel budget. Repeated placements share a preview, so they cost
// one upgrade.
function planUpgrades(frames, previews, budget) {
  const wanted = new Map()
  for (const f of frames) {
    const sizes = previews.get(f), image = sizes.at(-1)
    if (wanted.has(sizes)) continue
    const { w, h } = rasterSize(f, 2)
    if ((w <= image.width && h <= image.height) || w * h > budget) continue
    wanted.set(sizes, f)
    budget -= w * h
  }
  return wanted
}

// Sharper copies of a board's previews. Calls onReady(frame, sizes) as each one replaces the preview in sizes.
export function sharpener(onReady) {
  const sharp = new Map()
  let job
  const pause = () => job?.abort()
  return {
    pause,
    clear() {
      pause()
      sharp.clear()
    },
    // The best image there is now for drawing a preview this many pixels across.
    pick: (sizes, width) => sized((stretches(sizes, width) && sharp.get(sizes)) || sizes, width),
    // Sharpens these frames one at a time while the browser is idle, in order, and drops copies of any others.
    upgrade(frames, { previews, photos }) {
      pause()
      job = new AbortController()
      const { signal } = job
      // Eight megapixels, separate from the scene's own previews.
      const wanted = planUpgrades(frames, previews, 8e6)
      for (const sizes of sharp.keys()) if (!wanted.has(sizes)) sharp.delete(sizes)
      const queue = [...wanted].filter(([sizes]) => !sharp.has(sizes))
      const schedule = () => {
        if (!queue.length || signal.aborted) return
        if (window.requestIdleCallback) window.requestIdleCallback(run)
        else setTimeout(run, 32)
      }
      async function run() {
        if (signal.aborted) return
        const [sizes, f] = queue.shift()
        try {
          const bitmap = await raster(f, 2, photos, { signal })
          if (signal.aborted) return
          sharp.set(sizes, halve(bitmap))
          onReady(f, sizes)
        } catch {
          // A cancelled or unavailable upgrade leaves the original preview intact.
        }
        schedule()
      }
      schedule()
    },
  }
}
