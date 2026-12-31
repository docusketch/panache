// A frame that uses backdrop-filter or an SVG filter, drawn into a canvas of its own. The browser then works the effect
// out when the frame changes, not again in every frame that the camera moves.

// Chrome and Edge. Elsewhere the frame stays plain HTML, effect included.
const supported = 'drawElementImage' in CanvasRenderingContext2D.prototype &&
  'requestPaint' in HTMLCanvasElement.prototype && 'moveBefore' in Element.prototype

const usesGlass = style => style.backdropFilter !== 'none' || style.filter.includes('url(')
// Whether an element of a rendered design blurs what is behind it, or bends its content as a lens does.
export const isGlass = (el, style) => supported && (usesGlass(style) ||
  ['::before', '::after'].some(part => usesGlass(getComputedStyle(el, part))))

// Moves the content of a live frame's node into a canvas, and leaves it there: moving it again would lose the
// browser's undo history, scroll positions and selections.
export function paintGlass(node, { width, height }) {
  const canvas = document.createElement('canvas'), ctx = canvas.getContext('2d')
  const content = document.createElement('div')
  canvas.content = 'drawable'
  canvas.style.cssText = 'display:block;position:relative;width:100%;height:100%'
  content.setAttribute('drawable', '')
  content.style.cssText = `position:absolute;left:0;top:0;overflow:auto;width:${width}px;height:${height}px`
  content.append(...node.childNodes)
  canvas.append(content)
  node.append(canvas)

  // The one way back to plain HTML, for a frame the browser can't draw.
  const giveUp = () => {
    if (content.parentNode !== canvas) return
    const places = [content, ...content.querySelectorAll('*')].filter(el => el.scrollLeft || el.scrollTop)
      .map(el => [el, el.scrollLeft, el.scrollTop])
    // An input keeps its own selection. Text selected anywhere else is lost in the move.
    const { anchorNode, anchorOffset, focusNode, focusOffset } = getSelection()
    const selected = content.contains(anchorNode) && content.contains(focusNode) && !document.activeElement?.matches('input, textarea')
    node.moveBefore(content, canvas)
    if (selected) getSelection().setBaseAndExtent(anchorNode, anchorOffset, focusNode, focusOffset)
    canvas.remove()
    canvas.width = canvas.height = 0
    for (const [el, left, top] of places) el.scrollTo({ left, top, behavior: 'instant' })
  }
  // A canvas goes blank when its size changes, so that waits until there is something to draw.
  let size
  canvas.onpaint = () => {
    // Chrome also sends paint while the board is hidden, with nothing to draw. It sends it again once the board shows.
    if (content.parentNode !== canvas || !canvas.checkVisibility()) return
    try {
      if (canvas.width !== size.w || canvas.height !== size.h) { canvas.width = size.w; canvas.height = size.h }
      ctx.clearRect(0, 0, size.w, size.h)
      ctx.drawElementImage(content, 0, 0, size.w, size.h)
    } catch { giveUp() }
  }
  // Chrome 159 can crash when a drawable canvas hosts a nested document.
  const embeds = new MutationObserver(() => { if (content.querySelector('iframe')) giveUp() })
  embeds.observe(content, { childList: true, subtree: true })

  return {
    content,
    // Shows a preview until the browser first draws the content.
    seed(image, to) {
      size = to
      canvas.width = to.w
      canvas.height = to.h
      ctx.drawImage(image, 0, 0, to.w, to.h)
    },
    // Only while the camera is still: it repaints.
    resize(to) {
      if (size.w === to.w && size.h === to.h) return
      size = to
      canvas.requestPaint()
    },
    // Gives the pixels back at once, even if the page still holds the node.
    release() {
      embeds.disconnect()
      canvas.onpaint = null
      canvas.width = canvas.height = 0
    },
  }
}
