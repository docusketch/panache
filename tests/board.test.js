import { board, prepare } from '../src/board.js'
import {
  assert, background, camState, centre, click, colour, drag, equal, frameCentre, hideTab, keyDown, keyUp, mount, near,
  pixel, press, rested, sameCam, settle, showTab, shown, skip, sleep, solid, test, toScreen, type, until, wheel,
} from './harness.js'

const RED = [255, 0, 0, 255], BLUE = [0, 0, 255, 255]
const pair = () => [solid('red', 0, 0, 'rgb(255,0,0)'), solid('blue', 240, 0, 'rgb(0,0,255)')]
const twoBoards = async (frames = pair) => [await mount(frames(), { left: 20 }), await mount(frames(), { left: 680 })]
const sheetUp = t => t.view.querySelector('.cam-sheet').style.transform === 'translate(0px, 0px)'

// ---- prepare ----

test('prepare rejects scenes it cannot lay out', async () => {
  const rejects = async (frames, message) => {
    const error = await prepare(frames).then(() => null, e => e)
    assert(error?.message.includes(message), `expected "${message}", got ${error?.message}`)
  }
  await rejects([], 'at least one frame')
  await rejects([solid('a', 0, 0, 'red'), solid('a', 300, 0, 'red')], 'duplicate frame ID: a')
  await rejects([{ ...solid('a', 0, 0, 'red'), width: 0 }], 'Invalid bounds: a')
  await rejects([{ ...solid('a', 0, 0, 'red'), x: -1 }], 'Invalid bounds: a')
  const scene = await prepare([solid('a', 10, 20, 'red'), solid('b', 300, 0, 'red', [100, 400])])
  equal(scene.width, 400, 'scene width')
  equal(scene.height, 400, 'scene height')
})

// ---- Keyboard isolation ----

test('arrow keys pan only the focused board', async () => {
  const [a, b] = await twoBoards()
  const b0 = camState(b)
  await click(...background(a))
  equal(document.activeElement, a.view, 'focus after a press on board A')
  equal(b.selections.length, 0, 'board B selections after a press on board A')
  const a0 = camState(a)
  await press('ArrowRight')
  await settle(a.cam)
  near(a.cam.x, a0.x - 120, 0.5, 'board A x after ArrowRight')
  equal(a.cam.y, a0.y, 'board A y after ArrowRight')
  sameCam(b, b0, 'board B after ArrowRight on A')

  await click(...background(b))
  equal(document.activeElement, b.view, 'focus after a press on board B')
  const a1 = camState(a), b1 = camState(b)
  await press('ArrowLeft')
  await settle(b.cam)
  near(b.cam.x, b1.x + 120, 0.5, 'board B x after ArrowLeft')
  sameCam(a, a1, 'board A after ArrowLeft on B')
})

test('Escape and Space act only on the focused board', async () => {
  const [a, b] = await twoBoards()
  a.board.focus(a.frames[0])
  b.board.focus(b.frames[1])
  await rested(a.cam)
  await rested(b.cam)
  equal(a.selected?.id, 'red', 'board A selection')
  equal(b.selected?.id, 'blue', 'board B selection')

  a.view.focus()
  await press('Escape')
  equal(a.selected, undefined, 'board A selection after Escape on A')
  equal(b.selected?.id, 'blue', 'board B selection after Escape on A')

  // From each board in turn, so a listener that both boards share cannot pass by order of registration.
  for (const [mine, other, label] of [[a, b, 'A'], [b, a, 'B']]) {
    mine.view.focus()
    await keyDown(' ')
    assert(sheetUp(mine), `Space on board ${label} readies its drag sheet`)
    assert(!sheetUp(other), `Space on board ${label} left the other board alone`)
    await keyUp(' ')
    await rested(mine.cam)
  }
})

test('typing in a live frame neither pans nor leaves its board', async () => {
  const frames = () => [{ id: 'note', x: 0, y: 0, width: 220, height: 120, html: '<textarea style="width:180px;height:60px"></textarea>' }, solid('blue', 260, 0, 'rgb(0,0,255)')]
  const [a, b] = await twoBoards(frames)
  await click(...frameCentre(a, 'note'))
  await rested(a.cam)
  equal(a.selected?.id, 'note', 'selection after the first click')
  const field = a.view.querySelector('textarea')
  await click(...centre(field))
  equal(document.activeElement, field, 'focus after clicking the textarea')
  await settle(a.cam)
  const a0 = camState(a), b0 = camState(b)
  await type('a b')
  await press('ArrowLeft')
  await press('Escape')
  await settle(a.cam)
  equal(field.value, 'a b', 'textarea value')
  sameCam(a, a0, 'board A while typing')
  sameCam(b, b0, 'board B while typing in A')
  equal(b.selections.length, 0, 'board B selections')
})

// ---- Teardown ----

test('destroy removes everything the board added and stops listening', async () => {
  const bodyBefore = document.body.children.length
  const a = await mount(pair())
  const plain = a.view
  a.board.focus(a.frames[0])
  await rested(a.cam)
  a.board.focus(a.frames[1]) // destroyed mid-glide: no frame or timer may run after this
  a.destroy()
  equal(plain.children.length, 0, 'children left in the view')
  assert(!plain.classList.contains('cam-view'), 'the view keeps the camera class')
  assert(!plain.hasAttribute('tabindex'), 'the view keeps the tabindex the camera gave it')
  equal(document.body.children.length, bodyBefore, 'elements left in the body')

  const moves = a.moves, selections = a.selections.length
  await click(...centre(plain))
  await wheel(...centre(plain), 40, 40)
  await wheel(...centre(plain), 0, -100, 2)
  plain.focus()
  await press('ArrowRight')
  await press('Escape')
  dispatchEvent(new Event('resize'))
  await new Promise(r => setTimeout(r, 700)) // past every rest and sheet timer
  equal(a.moves, moves, 'onMove calls after destroy')
  equal(a.selections.length, selections, 'onSelect calls after destroy')

  // The same container takes a new board, and a tabindex or class it had before is its own to keep.
  plain.tabIndex = 0
  plain.classList.add('cam-view')
  const again = board(plain, await prepare(pair()))
  assert(plain.querySelector('canvas'), 'a second board draws into the same view')
  again.destroy()
  equal(plain.getAttribute('tabindex'), '0', 'own tabindex after destroy')
  assert(plain.classList.contains('cam-view'), 'own class after destroy')
  equal(plain.children.length, 0, 'children left after the second board')
})

// ---- Panning ----

test('a pan prepares HTML ahead of the leading edge, then releases unused designs', async () => {
  const frames = Array.from({ length: 9 }, (_, i) => ({
    id: i, x: i * 300, y: 0, width: 260, height: 180,
    html: `<button>Design ${i}</button>`,
    mount() { throw Error('Panning must not activate a design') },
  }))
  const a = await mount(frames)
  a.cam.place(1, 1330, 90)
  await rested(a.cam)
  const labels = () => [...a.view.querySelectorAll('button')].map(b => b.textContent)
  for (const sign of [1, -1]) {
    const ahead = `Design ${4 + sign * 2}`
    assert(!labels().includes(ahead), 'offscreen frame already present')
    await wheel(...centre(a.view), sign * 24, 0)
    await settle(a.cam)
    assert(labels().includes(ahead), 'next frame was not ready before entering the viewport')
    assert(!labels().includes(`Design ${4 - sign * 2}`), 'preloaded behind the camera')
    await rested(a.cam)
    assert(!labels().includes(ahead), 'unused prediction survived rest')
  }
})

test('the wheel and a background drag pan the camera', async () => {
  const a = await mount(pair())
  const [bx, by] = background(a)
  const a0 = camState(a)
  await wheel(bx, by, 30, 50)
  await settle(a.cam)
  near(a.cam.x, a0.x - 30, 0.5, 'x after the wheel')
  near(a.cam.y, a0.y - 50, 0.5, 'y after the wheel')
  equal(a.cam.s, a0.s, 'scale after the wheel')

  const a1 = camState(a)
  await drag(bx, by, 80, 60)
  await settle(a.cam)
  near(a.cam.x, a1.x + 80, 0.5, 'x after the drag')
  near(a.cam.y, a1.y + 60, 0.5, 'y after the drag')
  assert(!a.selected, 'a drag selected a frame')
})

// ---- Zoom ----

test('pinching away from centre prepares the target before the first zoom paint', async () => {
  const frames = Array.from({ length: 30 }, (_, i) => ({
    id: i, x: i * 240, y: 0, width: 200, height: 150,
    html: `<button>Frame ${i}</button>`,
    mount() { throw Error('Prediction must not activate a frame') },
  }))
  const a = await mount(frames)
  await rested(a.cam)
  const start = a.cam.s
  let first
  a.view.addEventListener('wheel', () => requestAnimationFrame(() => {
    first = [...a.view.querySelectorAll('[inert] button')].map(b => b.textContent)
  }), { once: true })
  await wheel(...frameCentre(a, 26), 0, -20, 2)
  await until(() => first && a.cam.s > start, 'first pinch frame')
  assert(first.includes('Frame 26'), 'the design under the pointer was still a preview')
  assert(!first.includes('Frame 15'), 'prepared the centre instead of the pointer neighborhood')
  await rested(a.cam)
  equal(a.view.querySelector('button'), null, 'an aborted zoom left detail on the overview')
})

test('Ctrl-wheel zooms about the cursor and stops at the limit', async () => {
  const a = await mount(pair())
  const [px, py] = frameCentre(a, 'red')
  const r = a.view.getBoundingClientRect()
  const before = a.cam.toWorld(px - r.left, py - r.top), s0 = a.cam.s
  await wheel(px, py, 0, -100, 2)
  await settle(a.cam)
  near(a.cam.s / s0, Math.exp(0.25), 1e-6, 'zoom factor of one wheel notch')
  const after = a.cam.toWorld(px - r.left, py - r.top)
  near(after.x, before.x, 1 / a.cam.s, 'world x under the cursor')
  near(after.y, before.y, 1 / a.cam.s, 'world y under the cursor')

  for (let i = 0; i < 8; i++) await wheel(px, py, 0, -100, 2)
  await settle(a.cam)
  equal(a.cam.s, 3, 'scale at the upper limit')
})

test('focus glides a frame to the centre of the view', async () => {
  const a = await mount(pair())
  const f = a.frames[1]
  a.board.focus(f)
  await settle(a.cam)
  const c = a.cam.centre()
  near(c.x, f.x + f.width / 2, 0.5, 'centre x')
  near(c.y, f.y + f.height / 2, 0.5, 'centre y')
  near(a.cam.s, Math.min(1.5, 0.83 * a.cam.vw / f.width, 0.8 * a.cam.vh / f.height), 1e-6, 'scale')
  equal(a.selected, f, 'selection')
})

// ---- State retention ----

const retained = () => [
  { id: 'votes', x: 0, y: 0, width: 200, height: 150,
    html: '<div style="background:#fff;height:100%"><button style="margin:50px">Votes: 0</button></div>',
    mount(node) {
      const button = node.querySelector('button')
      let votes = 0
      button.onclick = () => { button.textContent = `Votes: ${++votes}` }
    } },
  { id: 'list', x: 240, y: 0, width: 200, height: 150,
    html: `<ol style="margin:0;height:150px;overflow:auto;background:#fff">${'<li>Item</li>'.repeat(40)}</ol>` },
  solid('other', 480, 0, 'rgb(0,0,255)'),
]

test('zoom shows HTML without activating or retaining untouched frames', async () => {
  const frames = [0, 1].map(i => ({
    id: i, x: i * 1600, y: 0, width: 320, height: 240,
    html: `<button>Option ${i}</button>`,
    mount() { throw Error('Zoom must not start the application') },
  }))
  const a = await mount(frames)
  for (const f of frames) {
    a.cam.place(1.5, f.x + 160, 120)
    await rested(a.cam)
    equal(a.view.querySelectorAll('button').length, 1, 'only the visible frame has HTML')
    equal(a.view.querySelector('button').textContent, `Option ${f.id}`, 'visible design')
    equal(a.selections.length, 0, 'no selection on zoom')
  }
  a.cam.place(.2, 960, 120)
  await rested(a.cam)
  equal(a.view.querySelector('button'), null, 'overview released the untouched HTML')
})

test('changed frames keep their state through visits, zoom and update', async () => {
  const a = await mount(retained())
  // Zoom out, then click the frame's preview.
  const select = async id => {
    a.cam.glide(a.board.fit())
    await rested(a.cam)
    await click(...frameCentre(a, id))
    await rested(a.cam)
    equal(a.selected?.id, id, `selection after clicking ${id}`)
  }

  await select('votes')
  const button = a.view.querySelector('button')
  await click(...centre(button))
  equal(button.textContent, 'Votes: 1', 'button after one click')

  await select('list')
  const list = a.view.querySelector('ol')
  list.scrollTop = 120
  await new Promise(r => list.addEventListener('scroll', r, { once: true }))

  await select('other')
  a.cam.glide(a.board.fit())
  await rested(a.cam)
  assert(button.isConnected && list.isConnected, 'a changed frame was taken down')
  equal(button.textContent, 'Votes: 1', 'button after visiting other frames and zooming out')
  equal(list.scrollTop, 120, 'list scroll after visiting other frames and zooming out')
  a.view.focus()
  await press('Escape')
  equal(a.selected, undefined, 'selection after Escape')
  // The canvas must not show the old preview through a live frame.
  equal(pixel(a, ...frameCentre(a, 'votes'))[3], 0, 'canvas alpha over the live votes frame')
  colour(pixel(a, ...frameCentre(a, 'other')), BLUE, 'canvas over the visited, unchanged frame after Escape')

  await select('votes')
  equal(a.view.querySelector('button'), button, 'the votes frame was mounted again')
  await click(...centre(button))
  equal(button.textContent, 'Votes: 2', 'button after returning')

  const [x0] = centre(button)
  a.board.update(await prepare(retained().map(f => ({ ...f, x: f.x + 50 }))))
  await settle(a.cam)
  assert(button.isConnected && list.isConnected, 'update took down a frame whose design did not change')
  equal(button.textContent, 'Votes: 2', 'button after update')
  equal(list.scrollTop, 120, 'list scroll after update')
  near(centre(button)[0] - x0, 50 * a.cam.s, 1, 'button moved with its frame')
})

// ---- Marks over frames ----

test('marks drawn over frames stay on top of previews and live HTML', async () => {
  const GREEN = [0, 255, 0, 255]
  const a = await mount([solid('red', 0, 0, 'rgb(255,0,0)', [2000, 1500]), solid('blue', 2400, 0, 'rgb(0,0,255)', [2000, 1500])], {
    // A bar from inside the red frame to inside the blue one, in world pixels.
    drawOver(ctx) {
      ctx.fillStyle = 'rgb(0,255,0)'
      ctx.fillRect(900, 650, 2500, 200)
    },
  })
  const check = async when => {
    colour(await shown(...toScreen(a, 1000, 750)), GREEN, `mark over the red frame ${when}`)
    colour(await shown(...toScreen(a, 1000, 550)), RED, `red frame above the mark ${when}`)
  }
  const inserted = () => a.view.querySelector('.cam-world').childElementCount
  await rested(a.cam)
  equal(inserted(), 0, 'live frames at overview')
  await check('at overview')
  colour(await shown(...toScreen(a, 3000, 750)), GREEN, 'mark over the blue frame')

  a.cam.place(.42, 1000, 750)
  await rested(a.cam)
  equal(inserted(), 0, 'live frames before the pinch')
  await wheel(...toScreen(a, 1000, 750), 0, -20, 2)
  await until(inserted, 'HTML predicted by the pinch')
  await check('as a pinch inserts live HTML')
  // In and out across the scales where live HTML comes and goes, looking at every step, not only at rest.
  for (let i = 0; i < 40; i++) {
    await wheel(...toScreen(a, 1000, 750), 0, i % 20 < 10 ? 20 : -20, 2)
    colour(await shown(...toScreen(a, 1000, 750)), GREEN, `mark during zoom step ${i}`)
    if (i % 10 === 9) await rested(a.cam)
  }
  await click(...toScreen(a, 1000, 750))
  await rested(a.cam)
  equal(a.selected?.id, 'red', 'selection through the mark')
  await check('with the frame selected')

  a.view.focus()
  await press('Escape')
  a.cam.glide(a.board.fit())
  await rested(a.cam)
  equal(inserted(), 0, 'live frames back at overview')
  await check('back at overview')

  // Chrome paints right after an animation callback, so a glide must not insert HTML there without its marks.
  const alone = await new Promise(resolve => requestAnimationFrame(() => {
    a.cam.glide({ x: 1000, y: 750, s: 1 })
    resolve(inserted() > 0)
  }))
  assert(!alone, 'a glide inserted HTML before the marks could be drawn over it')
  await until(inserted, 'HTML predicted by the glide')
  await check('as a glide inserts live HTML')

  a.cam.place(.42, 1000, 750)
  await rested(a.cam)
  equal(inserted(), 0, 'live frames before the pan')
  await wheel(...toScreen(a, 1000, 750), 20, 0)
  await until(inserted, 'HTML predicted by the pan')
  await check('as a pan inserts live HTML')
})

test('redraw shows changed marks and keeps the sharp previews', async () => {
  let color = 'rgb(255,0,0)'
  const a = await mount([{ ...striped(), width: 200, height: 150 }, solid('large', 500, 0, 'white', [10000, 10000])], {
    drawOver(ctx) { ctx.fillStyle = color; ctx.fillRect(0, 0, 50, 50) },
  })
  a.cam.place(2, 100, 75)
  const [x, y] = frameCentre(a, 'stripes'), mark = toScreen(a, 25, 25)
  const sharp = () => pixel(a, x, y)[0] > 245 && pixel(a, x + 1, y)[2] > 245
  await until(sharp, 'individual red and blue stripes')
  colour(await shown(...mark), RED, 'mark before')
  color = 'rgb(0,0,255)'
  a.board.redraw()
  assert(sharp(), 'redraw dropped the sharp preview')
  colour(await shown(...mark), BLUE, 'mark after redraw')
})

// ---- Previews ----

// Red, then blue columns, 400 wide in all.
const striped = (column = 1) => {
  const stripes = document.createElement('canvas')
  stripes.width = 400
  stripes.height = 300
  const ctx = stripes.getContext('2d')
  for (let x = 0; x < 400; x++) {
    ctx.fillStyle = Math.floor(x / column) % 2 ? 'blue' : 'red'
    ctx.fillRect(x, 0, 1, 300)
  }
  return { ...solid('stripes', 0, 0, 'black', [400, 300]), preview: stripes.toDataURL() }
}
// Averaged, the stripes are purple. Where drawing skips pixels, some columns stay red or blue.
const blended = (t, label, reach = 8) => {
  const [x, y] = frameCentre(t, 'stripes')
  for (let i = -reach; i < reach; i++) {
    const [r, g, b, a] = pixel(t, x + i, y)
    assert(Math.abs(r - 127) < 40 && Math.abs(b - 127) < 40 && g < 8 && a === 255, `${label}: column ${i} is rgba(${r}, ${g}, ${b}, ${a}), not a blend`)
  }
}

test('small previews average fine detail instead of skipping it', async () => {
  // The distant second frame makes the board large enough to draw both the overview and single previews.
  const a = await mount([striped(), solid('far', 10000, 0, 'white')])
  a.cam.place(.1, 200, 150)
  blended(a, 'overview')
  a.cam.place(.4, 200, 150)
  blended(a, 'preview')
  // Columns wide enough to survive in the full overview, so only its smaller copies can blend them.
  const b = await mount([striped(8), solid('far', 10000, 0, 'white')])
  b.cam.place(.03, 200, 150)
  blended(b, 'small overview', 4)
  // Turned on its side: narrow, but long enough to need smaller copies.
  const rows = document.createElement('canvas')
  rows.width = 60
  rows.height = 1000
  const ctx = rows.getContext('2d')
  for (let y = 0; y < 1000; y++) { ctx.fillStyle = y % 2 ? 'blue' : 'red'; ctx.fillRect(0, y, 60, 1) }
  const c = await mount([{ ...solid('narrow', 0, 0, 'black', [60, 1000]), preview: rows.toDataURL() }])
  c.cam.place(.14, 30, 500)
  const [x, y] = frameCentre(c, 'narrow')
  for (let i = 0; i < 14; i++) colour(pixel(c, x, y + i), [127, 0, 127, 255], `narrow preview row ${i}`)
})

test('idle previews resolve fine detail without activating the frame', async () => {
  // A large second design reduces the initial density below half a pixel per CSS pixel.
  const f = { ...striped(), width: 200, height: 150 }
  const a = await mount([f, solid('large', 500, 0, 'white', [10000, 10000])])
  a.cam.place(2, 100, 75)
  const [x, y] = frameCentre(a, 'stripes')
  await until(() => pixel(a, x, y)[0] > 245 && pixel(a, x + 1, y)[2] > 245, 'individual red and blue stripes')
  equal(a.selections.length, 0, 'preview selected a design')
  a.cam.place(.6, 100, 75)
  blended(a, 'sharper preview drawn small')
  await a.board.update(await prepare([solid('stripes', 0, 0, 'green')]))
  a.cam.place(.5, 100, 75)
  await rested(a.cam)
  colour(pixel(a, x, y), [0, 128, 0, 255], 'updated design replaced cached pixels')
})

test('the canvas draws previews at overview and detail scales', async () => {
  // A WebGL request from older callers still draws with, and reports, Canvas 2D.
  const a = await mount(pair(), { renderer: 'webgl' })
  equal(a.renderers.join(), '2d', 'renderers')
  colour(pixel(a, ...frameCentre(a, 'red')), RED, 'red frame at fit')
  colour(pixel(a, ...frameCentre(a, 'blue')), BLUE, 'blue frame at fit')
  const [bx, by] = background(a)
  equal(pixel(a, bx, by)[3], 0, 'canvas alpha over the background')
  a.cam.place(1.5, 220, 75) // above 100%, where each preview is drawn on its own instead of the overview
  colour(pixel(a, ...toScreen(a, 100, 75)), RED, 'red frame zoomed in')
  colour(pixel(a, ...toScreen(a, 340, 75)), BLUE, 'blue frame zoomed in')
  equal(pixel(a, ...toScreen(a, 220, 75))[3], 0, 'canvas alpha in the gap between frames zoomed in')
})

test('previews prepared in a hidden tab keep the page styles', async () => {
  // Only HTML-in-Canvas can see the page's stylesheets.
  if (!CanvasRenderingContext2D.prototype.drawElementImage || !HTMLCanvasElement.prototype.requestPaint) skip('needs HTML-in-Canvas')
  const style = document.createElement('style')
  style.textContent = '.page-styled { width: 100%; height: 100%; background: blue }'
  document.head.append(style)
  try {
    await hideTab()
    // Large enough to fit below the scale where live HTML replaces the preview.
    const mounting = mount([{ ...solid('styled', 0, 0, 'red', [2000, 1500]), html: '<div class="page-styled"></div>' }])
    // Longer than a visible tab may take to send its first paint.
    try { await sleep(3000) } finally { await showTab() }
    const a = await mounting
    colour(pixel(a, ...frameCentre(a, 'styled')), BLUE, 'frame styled by the page')
  } finally { style.remove() }
})
