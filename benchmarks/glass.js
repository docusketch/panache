// Phones with glass controls over their content, close enough together that many are live at once.
// frost: a translucent background and backdrop-filter. lens: the content bends under each control, with a faint
// color fringe, through one SVG filter for each phone. plain: the same controls without an effect.
import { phones } from './phones.js'

const W = 400, H = 852, COLUMNS = 10

// Two buttons, a tab bar and a chip, then rows of chips: [left, top, width, height].
const controls = count => Array.from({ length: count }, (_, i) => [
  [16, 52, 50, 50], [250, 52, 134, 50], [40, 768, 320, 64], [24, 250, 150, 44],
][i] ?? [16 + (i - 4) % 4 * 94, 320 + Math.floor((i - 4) / 4) * 44, 86, 36])

// How far each pixel moves, as an image: red sideways, green up and down, and the middle value not at all. Near its
// rim a control shows what is further in, as thick curved glass does.
const REACH = 12, RIM = 18, SCALE = 2.2 * REACH
function lensMap(boxes) {
  const canvas = document.createElement('canvas')
  canvas.width = W
  canvas.height = H
  const ctx = canvas.getContext('2d'), image = ctx.createImageData(W, H)
  for (let i = 0; i < image.data.length; i++) image.data[i] = i % 4 === 3 ? 255 : 128
  for (const [left, top, width, height] of boxes) {
    const r = Math.min(width, height) / 2
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
      const px = x + .5 - width / 2, py = y + .5 - height / 2
      const qx = Math.max(0, Math.abs(px) - width / 2 + r), qy = Math.max(0, Math.abs(py) - height / 2 + r)
      const far = Math.hypot(qx, qy), inside = r - far
      if (inside < 0 || inside > RIM || !far) continue
      const move = REACH * (1 - inside / RIM) ** 2 / SCALE * 255 / far, at = ((top + y) * W + left + x) * 4
      image.data[at] = 128 - Math.sign(px) * qx * move
      image.data[at + 1] = 128 - Math.sign(py) * qy * move
    }
  }
  ctx.putImageData(image, 0, 0)
  return canvas.toDataURL()
}

// Red, green and blue bend by slightly different amounts, which gives the fringe.
const lensFilter = (id, map) => {
  const only = ['1 0 0 0 0 0 0 0 0 0 0 0 0 0 0', '0 0 0 0 0 0 1 0 0 0 0 0 0 0 0', '0 0 0 0 0 0 0 0 0 0 0 0 1 0 0']
  return `<svg width="0" height="0" style="position:absolute"><filter id="${id}" x="0" y="0" width="${W}" height="${H}" filterUnits="userSpaceOnUse" color-interpolation-filters="sRGB">
    <feImage href="${map}" x="0" y="0" width="${W}" height="${H}" preserveAspectRatio="none" result="map"/>
    ${only.map((matrix, i) => `<feDisplacementMap in="SourceGraphic" in2="map" scale="${(SCALE * (1 + .12 * i)).toFixed(1)}" xChannelSelector="R" yChannelSelector="G"/><feColorMatrix values="${matrix} 0 0 0 1 0" result="c${i}"/>`).join('')}
    <feBlend in="c0" in2="c1" mode="screen" result="c01"/><feBlend in="c01" in2="c2" mode="screen"/>
  </filter></svg>`
}

const STYLE = {
  plain: 'background:rgb(255 255 255 / .92)',
  frost: 'background:rgb(255 255 255 / .55);backdrop-filter:blur(12px) saturate(1.6)',
  lens: 'background:linear-gradient(160deg, rgb(255 255 255 / .35), rgb(255 255 255 / .12))',
}

export function glassPhones(look, count) {
  const boxes = controls(count), map = look === 'lens' && lensMap(boxes)
  const pills = boxes.map(([left, top, width, height]) => `<div style="position:absolute;left:${left}px;top:${top}px;width:${width}px;height:${height}px;border-radius:99px;box-sizing:border-box;${STYLE[look]};box-shadow:inset 0 0 0 1px rgb(255 255 255 / .55), inset 0 1px 2px rgb(255 255 255 / .8), 0 0 0 .5px rgb(0 0 0 / .12), 0 4px 14px rgb(0 0 0 / .14)"></div>`).join('')
  return phones().filter(f => f.width === W && f.height === H).slice(0, 4 * COLUMNS).map((f, i) => {
    const id = `lens-${i}`, bent = map ? `;filter:url(#${id})` : ''
    return { ...f, x: i % COLUMNS * 440, y: Math.floor(i / COLUMNS) * 900,
      html: `<div style="position:relative;width:${W}px;height:${H}px;overflow:hidden">${map ? lensFilter(id, map) : ''}<div style="height:100%${bent}">${f.html}</div>${pills}</div>` }
  })
}
