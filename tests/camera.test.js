import {
  CTRL, SHIFT, assert, centre, click, drag, equal, frames, keyDown, keyUp, mountCamera, mouseDown, mouseUp, move, near,
  press, pull, rested, sameCam, camState, settle, sleep, test, toScreen, touch, until, wheel,
} from './harness.js'

const at = (left, top, width, height) => `position:absolute;left:${left}px;top:${top}px;width:${width}px;height:${height}px`
// A box that scrolls 450 px, which presses reach instead of dragging the board.
const LIST = `<div class="content" style="${at(100, 100, 200, 150)};overflow:auto"><div style="height:600px">List</div></div>`
const reach = target => !target.closest('.content')
const live = async (html, options) => {
  const t = mountCamera(html, { press: reach, ...options })
  await rested(t.cam)
  return Object.assign(t, { list: t.view.querySelector('.content') })
}
// The world point under a point of the window.
const under = (t, [x, y]) => {
  const r = t.view.getBoundingClientRect()
  return t.cam.toWorld(x - r.left, y - r.top)
}
const samePoint = (actual, expected, label) => {
  near(actual.x, expected.x, 1, `world x ${label}`)
  near(actual.y, expected.y, 1, `world y ${label}`)
}
const moved = (t, from, dx, dy, label, tolerance = 0.5) => {
  near(t.cam.x - from.x, dx, tolerance, `x travelled by ${label}`)
  near(t.cam.y - from.y, dy, tolerance, `y travelled by ${label}`)
}

// ---- Touch and trackpad pinch ----

test('one finger pans and two fingers pinch about the point between them', async () => {
  const t = await live('')
  const a = camState(t)
  await touch('touchStart', [200, 200])
  await touch('touchMove', [160, 175])
  await frames(1)
  await touch('touchEnd')
  await settle(t.cam)
  moved(t, a, -40, -25, 'one finger')
  equal(t.cam.s, 1, 'scale after one finger')

  // The fingers move twice as far apart while the point between them moves down 20 px.
  const held = under(t, [250, 200])
  await touch('touchStart', [200, 200], [300, 200])
  await touch('touchMove', [150, 220], [350, 220])
  await frames(1)
  near(t.cam.s, 2, 1e-6, 'scale one frame after spreading two fingers')
  await touch('touchEnd')
  await settle(t.cam)
  samePoint(under(t, [250, 220]), held, 'between the fingers')
})

test('a Safari trackpad pinch zooms by its total scale about the pointer', async () => {
  const t = await live('')
  const point = [420, 130], held = under(t, point)
  // Chrome has no gesture events, so these are made here.
  const gesture = (type, scale) => {
    const e = Object.assign(new MouseEvent(type, { bubbles: true, cancelable: true, clientX: point[0], clientY: point[1] }), { scale })
    t.view.dispatchEvent(e)
    assert(e.defaultPrevented, `${type} left the page to zoom`)
  }
  gesture('gesturestart', 1)
  for (const scale of [1.2, 1.5, 1.8]) { gesture('gesturechange', scale); await frames(1) }
  near(t.cam.s, 1.8, 1e-6, 'scale after the first pinch')
  samePoint(under(t, point), held, 'under the pointer')
  gesture('gesturestart', 1)
  gesture('gesturechange', 0.5)
  await settle(t.cam)
  near(t.cam.s, 0.9, 1e-6, 'scale after a second pinch')
})

test('a trackpad pinch follows the fingers and scale stops at its limits', async () => {
  const t = await live('', { min: 0.5, max: 2 })
  const point = [400, 300], held = under(t, point)
  await wheel(...point, 0, -20, CTRL)
  await frames(1)
  near(t.cam.s, Math.exp(0.2), 1e-6, 'scale one frame after a pinch')
  samePoint(under(t, point), held, 'under the pointer')
  t.cam.set({ s: 9 })
  equal(t.cam.s, 2, 'largest scale')
  t.cam.set({ s: 0.1 })
  equal(t.cam.s, 0.5, 'smallest scale')
})

// ---- Wheel and bounds ----

test('Shift turns the wheel sideways and a line-mode wheel moves 20 px a line', async () => {
  const t = await live('')
  let a = camState(t)
  await wheel(300, 300, 0, 50, SHIFT)
  await settle(t.cam)
  moved(t, a, -50, 0, 'Shift and the wheel')
  a = camState(t)
  t.view.dispatchEvent(new WheelEvent('wheel', { bubbles: true, cancelable: true, deltaY: 3, deltaMode: 1 }))
  await settle(t.cam)
  moved(t, a, 0, -60, 'three lines')
})

test('a glide takes its time and slows into its target', async () => {
  const t = await live('')
  t.cam.glide({ x: 1280, y: 210, s: 1 }) // 1000 px to the right in 320 ms
  await frames(1)
  await sleep(160)
  assert(t.cam.x < -800 && t.cam.x > -950, `halfway through, the glide had travelled ${-t.cam.x} px`)
  await sleep(120)
  assert(t.cam.moving, 'the glide ended early')
  await sleep(60)
  assert(!t.cam.moving, 'the glide ran late')
  near(t.cam.x, -1000, 0.5, 'x at the end of the glide')
})

test('place stops motion already under way', async () => {
  const t = await live('')
  for (const [label, start] of [
    ['an arrow-key pan', async () => { t.view.focus(); await press('ArrowRight') }],
    ['a mouse wheel zoom', () => wheel(400, 300, 0, -100, CTRL)],
    ['a glide', () => t.cam.glide({ x: 2000, y: 1500, s: 2 })],
  ]) {
    await start()
    await frames(2)
    assert(t.cam.moving, `${label} was over before place`)
    t.cam.place(1, 1000, 700)
    await rested(t.cam)
    samePoint(t.cam.centre(), { x: 1000, y: 700 }, `after place during ${label}`)
    equal(t.cam.s, 1, `scale after place during ${label}`)
  }
})

test('placing the camera loses no step of a drag or pinch', async () => {
  const t = await live('')
  t.cam.place(1, 1000, 700)
  await move(300, 200)
  await mouseDown(300, 200)
  await move(330, 240, 'left')
  t.cam.place(1, 1500, 900) // before the frame that would draw the step
  await frames(1)
  samePoint(t.cam.centre(), { x: 1470, y: 860 }, 'after place during a drag')
  await sleep(100)
  await mouseUp(330, 240)

  await touch('touchStart', [200, 200], [300, 200])
  await touch('touchMove', [150, 200], [350, 200])
  t.cam.set({ x: t.cam.x })
  await touch('touchMove', [125, 200], [375, 200])
  await touch('touchEnd')
  await settle(t.cam)
  near(t.cam.s, 2.5, 1e-6, 'scale after set during a pinch')
})

test('set with nothing to set lets motion go on', async () => {
  const t = await live('')
  t.cam.glide({ x: 1280, y: 700, s: 1.5 })
  await frames(5)
  t.cam.measure()
  t.cam.set({})
  await settle(t.cam)
  samePoint(t.cam.centre(), { x: 1280, y: 700 }, 'after the glide')
  const { moves } = t
  t.cam.set({})
  equal(t.moves, moves + 1, 'onMove calls')
})

test('the edge of the world stops at the centre of the view', async () => {
  const t = await live('')
  t.cam.set({ x: 9999, y: 9999 })
  equal([t.cam.x, t.cam.y].join(), '280,210', 'top left corner')
  t.cam.set({ x: -9999, y: -9999, s: 2 })
  equal([t.cam.x, t.cam.y].join(), [280 - 6000, 210 - 4000].join(), 'bottom right corner at 200%')
})

// ---- Drags ----

test('a flick glides on in its direction, slows down and stops', async () => {
  const t = await live('')
  t.cam.set({ x: -1000, y: -800 })
  await rested(t.cam)
  await move(400, 200)
  await mouseDown(400, 200)
  await pull(400, 200, -120, 60)
  const a = camState(t)
  await mouseUp(280, 260)
  await frames(5)
  const early = Math.hypot(t.cam.x - a.x, t.cam.y - a.y)
  await settle(t.cam)
  // 20 and 10 px a frame, falling 9% a frame: 20 / 0.09 and 10 / 0.09, less a 2 px tail that is cut off.
  moved(t, a, -220.5, 110, 'the flick', 3)
  assert(early > 80 && early < 110, `the flick travelled ${early} px in its first five frames`)

  // The fastest throw is 3 px/ms, 50 px a frame.
  await rested(t.cam)
  await move(500, 200)
  await mouseDown(500, 200)
  await pull(500, 200, -450, 0, { steps: 5 })
  const b = camState(t)
  await mouseUp(50, 200)
  await settle(t.cam)
  moved(t, b, -553.5, 0, 'the fastest flick', 3)
})

test('the wheel and a new press stop a flick where it is', async () => {
  const t = await live('')
  const flick = async () => {
    await move(300, 200)
    await mouseDown(300, 200)
    await pull(300, 200, -90, 0)
    await mouseUp(210, 200)
    await frames(3)
    assert(t.cam.moving, 'the flick had already ended')
  }
  await flick()
  let a = camState(t)
  await wheel(300, 300, 0, 10)
  await settle(t.cam)
  moved(t, a, 0, -10, 'a wheel during a flick')
  await rested(t.cam)
  await flick()
  a = camState(t)
  await mouseDown(210, 200)
  await sleep(200)
  await mouseUp(210, 200)
  await settle(t.cam)
  sameCam(t, a, 'a press during a flick')
})

test('the middle button and Space drag the board over content, and the left button does not', async () => {
  const t = await live(LIST)
  const [x, y] = centre(t.list)
  let a = camState(t)
  await drag(x, y, 40, 30)
  await settle(t.cam)
  sameCam(t, a, 'a left drag on content')

  await drag(x, y, 40, 30, 'middle')
  await rested(t.cam)
  moved(t, a, 40, 30, 'a middle drag')

  a = camState(t)
  t.view.focus()
  await keyDown(' ')
  await drag(x, y, -30, -20)
  await keyUp(' ')
  await rested(t.cam)
  moved(t, a, -30, -20, 'a Space drag')

  // The key can be let go in another window, which this one only sees as a blur.
  a = camState(t)
  await keyDown(' ')
  dispatchEvent(new Event('blur'))
  await drag(x, y, 40, 30)
  await settle(t.cam)
  sameCam(t, a, 'a left drag after Space was released elsewhere')
  await keyUp(' ')
})

test('a drag ends when its button is released outside or the window loses focus', async () => {
  const t = await live('')
  for (const [label, end] of [
    ['a move without the button', () => move(300, 260)],
    ['a window blur', () => dispatchEvent(new Event('blur'))],
  ]) {
    await move(300, 200)
    await mouseDown(300, 200)
    await pull(300, 200, 30, 20)
    const a = camState(t)
    await end()
    await pull(330, 220, 90, 90)
    await settle(t.cam)
    sameCam(t, a, `${label}, then more movement`)
    await mouseUp(420, 310)
  }
})

test('the page never sees a click at the end of a drag', async () => {
  const t = await live('')
  let clicks = 0
  const count = () => clicks++
  document.addEventListener('click', count)
  try {
    await drag(200, 200, 60, 40)
    equal(clicks, 0, 'clicks after a drag')
    await rested(t.cam)
    await click(200, 200)
    equal(clicks, 1, 'clicks after a plain click')
  } finally { document.removeEventListener('click', count) }
})

test('onRest waits for a held drag to end, then runs once', async () => {
  const t = await live('')
  const before = t.rests
  await move(300, 200)
  await mouseDown(300, 200)
  await pull(300, 200, 50, 0)
  await sleep(1000)
  equal(t.rests, before, 'rests while the button is held')
  await mouseUp(350, 200)
  await sleep(1000)
  equal(t.rests, before + 1, 'rests after the drag')
})

// ---- Who the wheel scrolls ----

test('in enter mode the wheel scrolls content only after a press inside', async () => {
  const t = await live(LIST)
  const [x, y] = centre(t.list)
  let a = camState(t)
  await wheel(x, y, 0, 20)
  await rested(t.cam)
  moved(t, a, 0, -20, 'the wheel before a press')
  equal(t.list.scrollTop, 0, 'content scroll before a press')

  let swallowed
  t.view.addEventListener('wheel', e => { swallowed = e.defaultPrevented }, { passive: true })
  await click(x, y - 20)
  a = camState(t)
  await wheel(x, y, 0, 60)
  await until(() => t.list.scrollTop === 60, 'the content to scroll 60 px')
  equal(swallowed, false, 'the content was kept from scrolling')
  await wheel(x, y, 0, 900)
  await until(() => t.list.scrollTop === 450, 'the content to reach its end')
  await sleep(300)
  await wheel(x, y, 0, 60)
  equal(swallowed, true, 'the page was kept from scrolling past the end of the content')
  await settle(t.cam)
  sameCam(t, a, 'the wheel inside entered content')

  // Escape, then a press elsewhere, each hand the wheel back to the board.
  for (const [label, leave] of [
    ['Escape', async () => { t.view.focus(); await press('Escape') }],
    ['a press on the background', () => click(500, 380)],
  ]) {
    await click(x, y - 20)
    await sleep(300)
    await leave()
    a = camState(t)
    await wheel(x, y, 0, -10)
    await rested(t.cam)
    moved(t, a, 0, 10, `the wheel after ${label}`)
    equal(t.list.scrollTop, 450, `content scroll after ${label}`)
  }
})

test('a press in content that cannot scroll leaves the wheel to the board', async () => {
  const t = await live(`<div class="content" style="${at(100, 100, 200, 150)};overflow:hidden">Card</div>`)
  const [x, y] = centre(t.list)
  await click(x, y)
  const a = camState(t)
  await wheel(x, y, 0, 40)
  await settle(t.cam)
  moved(t, a, 0, -40, 'the wheel')
})

test('content is out of reach while it slides under the pointer', async () => {
  const t = await live(LIST)
  const [x, y] = centre(t.list), reachable = () => t.list.contains(document.elementFromPoint(x, y))
  assert(reachable(), 'the content was covered at rest')
  await wheel(x, y, 0, 10)
  await frames(1)
  assert(!reachable(), 'the content could be hovered while it moved')
  await rested(t.cam)
  assert(reachable(), 'the content stayed covered after the camera rested')
})

test('an outline surrounds the content that a press entered, until the board moves', async () => {
  const t = await live(LIST)
  const outline = () => {
    const boxes = [...t.view.querySelectorAll('.cam-ring')].map(el => el.getBoundingClientRect()), v = t.view.getBoundingClientRect()
    if (boxes.every(b => b.right < v.left)) return null
    return [Math.min(...boxes.map(b => b.left)), Math.min(...boxes.map(b => b.top)), Math.max(...boxes.map(b => b.right)), Math.max(...boxes.map(b => b.bottom))].map(Math.round).join()
  }
  equal(outline(), null, 'outline before a press')
  await click(...centre(t.list))
  const r = t.list.getBoundingClientRect()
  // A 2 px line, 3 px away.
  equal(outline(), [r.left - 5, r.top - 5, r.right + 5, r.bottom + 5].join(), 'outline after a press')
  await wheel(500, 380, 0, 10)
  await frames(1)
  equal(outline(), null, 'outline once the board moves')
})

test('content that scrolls sideways takes only a sideways wheel to its end', async () => {
  for (const scroll of ['enter', 'hover']) {
    const t = await live(`<div class="content" style="${at(100, 100, 200, 150)};overflow:auto hidden"><div style="width:600px;height:100px">Wide</div></div>`, { scroll })
    const [x, y] = centre(t.list), a = camState(t)
    await click(x, y)
    await wheel(x, y, 50, 0)
    await until(() => t.list.scrollLeft === 50, `the content to scroll sideways in ${scroll} mode`)
    sameCam(t, a, `a sideways wheel in ${scroll} mode`)
    await sleep(300)
    // Entered content keeps the whole wheel; hovered content only what it can use.
    await wheel(x, y, 0, 30)
    await rested(t.cam)
    moved(t, a, 0, scroll === 'enter' ? 0 : -30, `a vertical wheel in ${scroll} mode`)
    equal(t.list.scrollLeft, 50, `sideways scroll after a vertical wheel in ${scroll} mode`)
    t.view.style.display = 'none'
  }
})

test('a wheel gesture keeps its owner until it pauses', async () => {
  const t = await live(LIST)
  const [x, y] = centre(t.list)
  await click(x, y)
  const a = camState(t)
  await wheel(x, y, 0, 60)
  await until(() => t.list.scrollTop === 60, 'the content to scroll')
  await wheel(x, y, 0, 1)
  await sleep(100)
  await wheel(500, 380, 0, 40)
  await settle(t.cam)
  sameCam(t, a, 'momentum that left the content')
  await sleep(150)
  await wheel(500, 380, 0, 40)
  await settle(t.cam)
  moved(t, a, 0, -40, 'the wheel after a pause')
})

test('in hover mode the wheel scrolls content under a pointer that has moved', async () => {
  const t = await live(LIST, { scroll: 'hover' })
  const [x, y] = centre(t.list)
  await move(x, y)
  let a = camState(t)
  await wheel(x, y, 0, 450)
  await until(() => t.list.scrollTop === 450, 'the content to scroll to its end')
  sameCam(t, a, 'the wheel over content')
  await sleep(300)
  await wheel(x, y, 0, 20)
  await rested(t.cam)
  moved(t, a, 0, -20, 'the wheel at the end of the content')

  // The content slid under a still pointer, so it has not been pointed at yet.
  a = camState(t)
  await wheel(x, y, 0, -10)
  await rested(t.cam)
  moved(t, a, 0, 10, 'the wheel under a still pointer')
  equal(t.list.scrollTop, 450, 'content scroll under a still pointer')
  await move(x + 5, y)
  a = camState(t)
  await wheel(x + 5, y, 0, -50)
  await until(() => t.list.scrollTop === 400, 'the content to scroll back')
  sameCam(t, a, 'the wheel after the pointer moved')
})

test('with scroll off the wheel always pans the board', async () => {
  const t = await live(LIST)
  t.cam.scroll = 'off'
  const [x, y] = centre(t.list)
  await click(x, y)
  const a = camState(t)
  await wheel(x, y, 0, 40)
  await settle(t.cam)
  moved(t, a, 0, -40, 'the wheel')
  equal(t.list.scrollTop, 0, 'content scroll')
})

test('an iframe pans, zooms and scrolls like other content', async () => {
  const t = await live(`<iframe class="content" style="${at(100, 60, 200, 150)};border:0"></iframe>`)
  const page = t.list
  await new Promise(r => {
    page.addEventListener('load', () => { t.cam.frame(page); r() }, { once: true })
    page.srcdoc = '<body style="margin:0;height:900px">Page'
  })
  t.cam.set({ x: 0, y: 0, s: 1.5 })
  await rested(t.cam)
  const point = toScreen(t, 230, 100), scroller = page.contentDocument.scrollingElement

  let a = camState(t)
  await wheel(...point, 0, 15)
  await rested(t.cam)
  moved(t, a, 0, -15, 'the wheel over an iframe before a press')
  a = camState(t)
  await drag(...point, 20, -15, 'middle')
  await rested(t.cam)
  moved(t, a, 20, -15, 'a middle drag from an iframe')

  await click(...point)
  a = camState(t)
  await wheel(...point, 0, 60)
  await until(() => scroller.scrollTop > 0, 'the iframe to scroll')
  sameCam(t, a, 'the wheel inside an entered iframe')

  const held = under(t, point)
  await wheel(...point, 0, -20, CTRL)
  await settle(t.cam)
  near(t.cam.s, 1.5 * Math.exp(0.2), 1e-6, 'scale after a pinch over the iframe')
  samePoint(under(t, point), held, 'under a pinch over the iframe')

  await rested(t.cam)
  await click(...point)
  const scrolled = scroller.scrollTop
  page.contentWindow.focus()
  await press('Escape')
  a = camState(t)
  await wheel(...point, 0, 15)
  await rested(t.cam)
  moved(t, a, 0, -15, 'the wheel after Escape inside the iframe')
  equal(scroller.scrollTop, scrolled, 'iframe scroll after Escape')
})

test('a click that replaces its own iframe leaves the new one ready to scroll', async () => {
  const t = await live('')
  const load = html => new Promise(done => {
    const page = document.createElement('iframe')
    page.className = 'content'
    page.style.cssText = `${at(100, 60, 200, 150)};border:0`
    page.srcdoc = html
    page.addEventListener('load', () => { t.cam.frame(page); done(page) })
    t.world.replaceChildren(page)
  })
  const first = await load('<body style="margin:0">Next')
  let second
  first.contentDocument.addEventListener('click', () => { second = load('<body style="margin:0;height:900px">Second') })
  const point = centre(first)
  await click(...point)
  await frames(2)
  const page = await second, a = camState(t)
  await wheel(...point, 0, 60)
  await until(() => page.contentDocument.scrollingElement.scrollTop > 0, 'the new page to scroll')
  sameCam(t, a, 'the wheel over the new page')
})

// ---- Keyboard ----

test('keyboard focus brings a control into view with a margin, and PageDown pans most of a view', async () => {
  const button = (left, top) => `<button style="${at(left, top, 100, 50)}">Go</button>`
  const t = await live(button(100, 100) + button(1500, 100) + button(100, 1500))
  t.view.focus()
  const a = camState(t)
  await press('Tab')
  await settle(t.cam)
  equal(document.activeElement, t.view.querySelector('button'), 'focus after Tab')
  sameCam(t, a, 'focus on a control already in view')
  // The view is 560 x 420 and the margin 24.
  await press('Tab')
  await settle(t.cam)
  moved(t, { x: 0, y: 0 }, 560 - 24 - 1600, 0, 'focus on a control to the right')
  await press('Tab')
  await settle(t.cam)
  moved(t, { x: 0, y: 0 }, 24 - 100, 420 - 24 - 1550, 'focus on a control to the lower left')

  const b = camState(t)
  t.view.focus()
  await press('PageDown')
  await settle(t.cam)
  moved(t, b, 0, -357, 'PageDown')
})

// ---- Size and teardown ----

test('a resized window keeps the same point at the centre of the view', async () => {
  const t = await live('')
  t.cam.place(1.5, 1000, 700)
  await rested(t.cam)
  t.view.style.width = '400px'
  t.view.style.height = '300px'
  dispatchEvent(new Event('resize'))
  equal([t.cam.vw, t.cam.vh].join(), '400,300', 'view size')
  samePoint(t.cam.centre(), { x: 1000, y: 700 }, 'at the centre')
  equal(t.cam.s, 1.5, 'scale')
})

test('a glide still reaches its target when the window is resized on the way', async () => {
  const t = await live('')
  t.cam.glide({ x: 1280, y: 700, s: 1.5 })
  await frames(5)
  t.view.style.width = '400px'
  t.view.style.height = '300px'
  dispatchEvent(new Event('resize'))
  await settle(t.cam)
  samePoint(t.cam.centre(), { x: 1280, y: 700 }, 'at the centre')
  near(t.cam.s, 1.5, 1e-6, 'scale')
})

test('a flick goes its full way when the window is resized', async () => {
  const t = await live('')
  t.cam.set({ x: -1000, y: -800 })
  await rested(t.cam)
  await move(400, 200)
  await mouseDown(400, 200)
  await pull(400, 200, -120, 60)
  const from = t.cam.centre()
  await mouseUp(280, 260)
  await frames(3)
  t.view.style.width = '400px'
  dispatchEvent(new Event('resize'))
  await settle(t.cam)
  near(t.cam.centre().x - from.x, 220.5, 3, 'x travelled by the flick')
})

test('measure follows a view that moved on the page', async () => {
  const t = await live('')
  t.view.style.left = '180px'
  t.view.style.top = '90px'
  t.cam.measure()
  const point = [400, 300], held = under(t, point)
  await wheel(...point, 0, -30, CTRL)
  await settle(t.cam)
  near(t.cam.s, Math.exp(0.3), 1e-6, 'scale')
  samePoint(under(t, point), held, 'under the pointer')
})

test('zoom stays under the pointer after the page or a box around the board scrolls', async () => {
  const stage = document.getElementById('stage')
  for (const [label, style, box] of [
    ['the page', 'position:relative;height:3000px', document.scrollingElement],
    ['a box', 'overflow:auto', stage],
  ]) {
    stage.style.cssText = style
    try {
      const t = await live('')
      t.view.style.width = t.view.style.height = '2000px'
      t.cam.measure()
      const scroll = async (left, top) => {
        const scrolled = new Promise(r => (box === stage ? box : document).addEventListener('scroll', r, { once: true }))
        box.scrollTo(left, top)
        await scrolled
      }
      await scroll(60, 100)
      const point = [400, 300]
      let held = under(t, point)
      await wheel(...point, 0, -30, CTRL)
      await settle(t.cam)
      near(t.cam.s, Math.exp(0.3), 1e-6, `scale after ${label} scrolled`)
      samePoint(under(t, point), held, `under the pointer after ${label} scrolled`)

      // A mouse wheel zoom is still easing in when the view moves.
      await wheel(...point, 0, -100, CTRL)
      await frames(2)
      await scroll(0, 0)
      held = under(t, point)
      await settle(t.cam)
      samePoint(under(t, point), held, `under the pointer after ${label} scrolled during a zoom`)
      t.view.style.display = 'none'
    } finally {
      box.scrollTo(0, 0)
      stage.style.cssText = ''
    }
  }
})

test('only scrolling that moves the view makes the camera look for it, even inside a web component', async () => {
  const stage = document.getElementById('stage'), host = document.createElement('div'), list = document.createElement('div')
  host.attachShadow({ mode: 'open' }).innerHTML = '<div style="position:relative;height:380px;overflow:auto"><slot></slot></div>'
  list.style.cssText = 'height:50px;overflow:auto'
  list.innerHTML = '<div style="height:500px"></div>'
  stage.append(host, list)
  try {
    const t = await live('')
    host.append(t.view)
    t.view.style.height = '900px'
    t.cam.measure()
    let reads = 0
    t.view.getBoundingClientRect = function () { reads++; return Element.prototype.getBoundingClientRect.call(this) }
    for (const [box, expected] of [[list, 0], [host.shadowRoot.firstChild, 1]]) {
      const scrolled = new Promise(r => box.addEventListener('scroll', r, { once: true }))
      box.scrollTop = 100
      await scrolled
      await frames(1)
      equal(reads, expected, 'times the camera looked for its view')
    }
    const point = [400, 300], held = under(t, point)
    await wheel(...point, 0, -30, CTRL)
    await settle(t.cam)
    samePoint(under(t, point), held, 'under the pointer')
  } finally {
    host.remove()
    list.remove()
  }
})

test('destroy during a drag ends it and removes what the camera added', async () => {
  const body = document.body.children.length
  const t = await live('')
  await move(300, 200)
  await mouseDown(300, 200)
  await pull(300, 200, 40, 0)
  t.cam.destroy()
  const { moves } = t
  await pull(340, 200, 40, 0)
  await mouseUp(380, 200)
  await sleep(1000)
  equal(t.moves, moves, 'onMove calls after destroy')
  equal(t.view.children.length, 1, 'elements in the view besides the world')
  equal(document.body.children.length, body, 'elements in the body')
})
