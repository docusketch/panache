// A flow map: one round of phones spread over a wide board, with 60 lines that start on a control inside one phone
// and end at the edge of another, so they have to show over the phones.
import { phones } from './phones.js'

export const flow = () => phones().slice(0, 19).map((f, i) => ({ ...f, x: i % 7 * 1916, y: Math.floor(i / 7) * 4124 }))

const wires = frames => Array.from({ length: 60 }, (_, i) => {
  const from = i % 19, to = frames[(from + 1 + i * 7 % 18) % 19]
  const x = frames[from].x + 60 + i * 53 % 280, y = frames[from].y + 120 + i * 97 % 600
  const end = to.y + 100 + i * 41 % 600, lane = to.x - 40 - i % 12 * 14
  return {
    color: `hsl(${i * 47 % 360} 60% 42%)`,
    line: `M${x} ${y}H${lane}V${end}H${to.x - 12}`,
    head: `M${to.x} ${end}l-14 -7v14z`,
  }
})

// For drawOver: paths built once, stroked in world pixels.
export function painter(frames) {
  const paths = wires(frames).map(w => ({ color: w.color, line: new Path2D(w.line), head: new Path2D(w.head) }))
  return ctx => {
    ctx.lineJoin = 'round'
    for (const { color, line, head } of paths) {
      ctx.strokeStyle = '#f4f3eacc'
      ctx.lineWidth = 9
      ctx.stroke(line)
      ctx.strokeStyle = ctx.fillStyle = color
      ctx.lineWidth = 3
      ctx.stroke(line)
      ctx.fill(head)
    }
  }
}

// The slow version, for comparison: the same lines as one SVG the size of the world, moved with the camera.
export function layer(view, frames) {
  const width = Math.max(...frames.map(f => f.x + f.width)), height = Math.max(...frames.map(f => f.y + f.height))
  view.insertAdjacentHTML('beforeend', `<svg width="${width}" height="${height}" fill="none" stroke-linejoin="round"
    style="position:absolute;left:0;top:0;z-index:1;overflow:visible;transform-origin:0 0;will-change:transform;pointer-events:none">${wires(frames).map(w =>
      `<path d="${w.line}" stroke="#f4f3eacc" stroke-width="9"/><path d="${w.line}" stroke="${w.color}" stroke-width="3"/><path d="${w.head}" fill="${w.color}"/>`).join('')}</svg>`)
  const svg = view.lastElementChild
  return cam => { svg.style.transform = `translate(${cam.x}px, ${cam.y}px) scale(${cam.s})` }
}
