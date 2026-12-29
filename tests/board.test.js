import { board, prepare } from '../src/board.js'
import {
  assert, background, camState, centre, click, colour, drag, equal, frameCentre, keyDown, keyUp, mount, near, pixel,
  press, rested, sameCam, settle, skip, solid, test, toScreen, type, until, wheel,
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

for (const renderer of ['webgl', '2d']) {
  test(`changed frames keep their state through visits, zoom and update (${renderer})`, async () => {
    const a = await mount(retained(), { renderer })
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
    if (renderer === '2d') {
      // The canvas must not show the old preview through a live frame.
      equal(pixel(a, ...frameCentre(a, 'votes'))[3], 0, 'canvas alpha over the live votes frame')
      colour(pixel(a, ...frameCentre(a, 'other')), BLUE, 'canvas over the visited, unchanged frame after Escape')
    }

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
}

// ---- Renderers ----

const probeWebGL = () => !!document.createElement('canvas').getContext('webgl2')

test('the 2D renderer draws previews at overview and detail scales', async () => {
  const a = await mount(pair(), { renderer: '2d' })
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

test('a board falls back to 2D when WebGL 2 is unavailable', async () => {
  const original = HTMLCanvasElement.prototype.getContext
  HTMLCanvasElement.prototype.getContext = function (kind, ...rest) {
    return kind === 'webgl2' ? null : original.call(this, kind, ...rest)
  }
  let a
  try { a = await mount(pair()) } finally { HTMLCanvasElement.prototype.getContext = original }
  equal(a.renderers.join(), '2d', 'renderers')
  colour(pixel(a, ...frameCentre(a, 'red')), RED, 'red frame drawn by the fallback')
})

test('a board switches to 2D when its WebGL context is lost', async () => {
  if (!probeWebGL()) skip('WebGL 2 is unavailable in this browser')
  const a = await mount(pair())
  equal(a.renderers.join(), 'webgl', 'renderers at start')
  a.view.querySelector('canvas').getContext('webgl2').getExtension('WEBGL_lose_context').loseContext()
  await until(() => a.renderers.length === 2, 'the 2D renderer')
  equal(a.renderers.join(), 'webgl,2d', 'renderers after context loss')
  equal(a.view.querySelectorAll('canvas').length, 1, 'canvases in the view')
  colour(pixel(a, ...frameCentre(a, 'red')), RED, 'red frame after context loss')
  const a0 = camState(a)
  await wheel(...background(a), 20, 0)
  await settle(a.cam)
  near(a.cam.x, a0.x - 20, 0.5, 'the board still pans')
  colour(pixel(a, ...frameCentre(a, 'blue')), BLUE, 'blue frame after a pan on the 2D renderer')
})
