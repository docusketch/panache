import { board, prepare } from '../src/board.js'
import {
  CTRL, assert, background, camState, centre, click, collectGarbage, colour, drag, equal, frameCentre, frames,
  hideTab, idle, keyDown, keyUp, mount, move, near, pixel, press, rested, sameCam, setDensity, settle, showTab,
  shown, skip, sleep, solid, test, toScreen, touch, type, until, wheel,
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
  await rejects([{ ...solid('a', 0, 0, 'red'), y: NaN }], 'Invalid bounds: a')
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
  await wheel(...centre(plain), 0, -100, CTRL)
  plain.focus()
  await press('ArrowRight')
  await press('Escape')
  dispatchEvent(new Event('resize'))
  await sleep(700) // past every rest and sheet timer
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

test('an update that arrives after destroy does nothing', async () => {
  let mounts = 0, draws = 0
  const frames = () => [{ ...solid('red', 0, 0, 'red'), mount() { mounts++ } }, solid('blue', 240, 0, 'blue')]
  const a = await mount(frames(), { drawOver() { draws++ } })
  a.board.focus(a.frames[0])
  await rested(a.cam)
  const next = await prepare(frames())
  a.destroy()
  const before = [mounts, a.selections.length, draws].join()
  a.board.update(next)
  await sleep(700)
  equal([mounts, a.selections.length, draws].join(), before, 'mount, onSelect and drawOver calls after destroy')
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
  a.moves = 0
  await wheel(bx, by, 30, 50)
  await settle(a.cam)
  assert(a.moves > 0, 'onMove was not called')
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
  await wheel(...frameCentre(a, 26), 0, -20, CTRL)
  await until(() => first && a.cam.s > start, 'first pinch frame')
  assert(first.includes('Frame 26'), 'the design under the pointer was still a preview')
  assert(!first.includes('Frame 15'), 'prepared the centre instead of the pointer neighborhood')
  await rested(a.cam)
  equal(a.view.querySelector('button'), null, 'an aborted zoom left detail on the overview')
})

test('zooming into a wall of small frames prepares only the eight nearest the pointer', async () => {
  const frames = Array.from({ length: 100 }, (_, i) => ({
    id: i, x: i % 10 * 30, y: Math.floor(i / 10) * 30, width: 20, height: 20, html: `<b>${i}</b>`,
  }))
  const a = await mount(frames)
  await rested(a.cam)
  a.cam.place(.3, 150, 150)
  await rested(a.cam)
  const target = toScreen(a, 8 * 30 + 10, 2 * 30 + 10) // frame 28, near the right edge
  await wheel(...target, 0, -10, CTRL)
  await settle(a.cam)
  const ready = [...a.view.querySelectorAll('b')].map(b => Number(b.textContent))
  equal(ready.length, 8, 'frames prepared')
  // Its four neighbours are 20 px from the pointer and its diagonals about 28; anything else is 50 or more.
  for (const id of [28, 18, 38, 27, 29]) assert(ready.includes(id), `frame ${id}, beside the pointer, was not prepared`)
  for (const id of ready) assert([17, 18, 19, 27, 28, 29, 37, 38, 39].includes(id), `frame ${id} was prepared, but is not near the pointer`)
})

test('Ctrl-wheel zooms about the cursor and stops at the limit', async () => {
  const a = await mount(pair())
  const [px, py] = frameCentre(a, 'red')
  const r = a.view.getBoundingClientRect()
  const before = a.cam.toWorld(px - r.left, py - r.top), s0 = a.cam.s
  await wheel(px, py, 0, -100, CTRL)
  await settle(a.cam)
  near(a.cam.s / s0, Math.exp(0.25), 1e-6, 'zoom factor of one wheel notch')
  const after = a.cam.toWorld(px - r.left, py - r.top)
  near(after.x, before.x, 1 / a.cam.s, 'world x under the cursor')
  near(after.y, before.y, 1 / a.cam.s, 'world y under the cursor')

  for (let i = 0; i < 8; i++) await wheel(px, py, 0, -100, CTRL)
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

// ---- Selection ----

test('a click or tap selects the frame under it, and the gap between frames selects nothing', async () => {
  const a = await mount([solid('red', 0, 0, 'red'), solid('blue', 240, 100, 'blue')])
  const fit = async () => { a.cam.place(1, 220, 125); await rested(a.cam) }
  // Just inside each edge of the blue frame, then just outside.
  for (const [x, y, id] of [[241, 175, 'blue'], [439, 175, 'blue'], [340, 101, 'blue'], [340, 249, 'blue'],
    [238, 175], [442, 175], [340, 98], [340, 252], [199, 75, 'red'], [220, 75]]) {
    await fit()
    await click(...toScreen(a, x, y))
    equal(a.selected?.id, id, `selection after a click at ${x}, ${y}`)
    a.board.focus(a.frames[id === 'red' ? 1 : 0]) // so the next click has a different selection to change
  }
  await fit()
  await touch('touchStart', toScreen(a, 340, 175))
  await touch('touchEnd')
  equal(a.selected?.id, 'blue', 'selection after a tap')
  await fit()
  const [x, y] = toScreen(a, 100, 75), count = a.selections.length
  await touch('touchStart', [x, y], [x + 60, y])
  await touch('touchMove', [x - 40, y], [x + 100, y])
  await frames(1)
  await touch('touchEnd')
  await settle(a.cam)
  equal(a.selections.length, count, 'selection calls after a pinch over the red frame')
})

test('the selected frame is deselected once it is out of view', async () => {
  const a = await mount([solid('red', 1500, 1500, 'red'), solid('corner', 3000, 3000, 'blue')])
  // The frame is 200 x 150 and the view 560 x 420, so at 100% it leaves view 380 and 285 px from its centre.
  for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    for (const [far, kept] of [[.97, true], [1.03, false]]) {
      a.board.focus(a.frames[0])
      await rested(a.cam)
      equal(a.selected?.id, 'red', 'selection after focus')
      a.cam.place(1, 1600 + dx * 380 * far, 1575 + dy * 285 * far)
      await rested(a.cam)
      equal(a.selected?.id, kept ? 'red' : undefined, `selection ${kept ? 'just in' : 'just out of'} view, toward ${dx}, ${dy}`)
    }
  }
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

test('update rebuilds a changed design and drops a removed one', async () => {
  const make = (height, html = '<input>') => [{ id: 'form', x: 0, y: 0, width: 200, height, html }, solid('blue', 240, 0, 'blue')]
  const a = await mount(make(150))
  const edit = async () => {
    a.board.focus(a.frames[0])
    await rested(a.cam)
    const input = a.view.querySelector('input')
    await click(...centre(input))
    await type('x')
    equal(input.value, 'x', 'typed text')
    return input
  }
  let input = await edit()
  for (const [label, next] of [['height', make(180)], ['markup', make(180, '<input title="new">')]]) {
    a.frames = next
    a.board.update(await prepare(next))
    await rested(a.cam)
    assert(!input.isConnected, `a design with a new ${label} kept its old HTML`)
    input = await edit()
  }
  a.board.update(await prepare(make(180).slice(1)))
  await rested(a.cam)
  assert(!input.isConnected, 'a removed frame kept its HTML')
  equal(a.selected, undefined, 'selection after its frame was removed')
})

test('a frame that redraws the control in use leaves the keyboard with the board', async () => {
  const html = '<button style="width:100%;height:60px">Redraw</button>'
  const make = html => [{ id: 'form', x: 0, y: 0, width: 200, height: 150, html }, solid('blue', 240, 0, 'blue')]
  const a = await mount(make(html))
  const field = document.createElement('input')
  a.view.after(field)
  try {
    const enter = async () => {
      a.board.focus(a.frames[0])
      await rested(a.cam)
      const button = a.view.querySelector('button')
      await click(...centre(button))
      equal(document.activeElement, button, 'focus after a click on the button')
      return button
    }
    const inPlace = button => { button.parentElement.innerHTML = html }
    let version = 0
    const byUpdate = async () => {
      a.frames = make(`${html}<p>${++version}</p>`)
      a.board.update(await prepare(a.frames))
      await rested(a.cam)
    }
    for (const [label, redraw] of [['in place', inPlace], ['by update', byUpdate]]) {
      const button = await enter()
      await redraw(button)
      await frames(1)
      assert(!button.isConnected, `the button was not redrawn ${label}`)
      equal(a.selected?.id, 'form', `selection after a redraw ${label}`)
      await press('Escape')
      equal(a.selected, undefined, `selection after a redraw ${label} and Escape`)
    }

    // Focus that has gone elsewhere, to a field or to nothing, is not the board's to take.
    for (const [label, leave, holder] of [
      ['a field outside', () => field.focus(), field],
      ['a press on the page', () => click(1000, 700), document.body],
    ]) {
      const button = await enter()
      await leave()
      equal(document.activeElement, holder, `focus after ${label}`)
      inPlace(button)
      await frames(1)
      equal(document.activeElement, holder, `focus after ${label} and a redraw`)
    }
  } finally { field.remove() }
})

test('a frame with an iframe stays loaded after a visit and passes gestures to the board', async () => {
  const preview = document.createElement('canvas').toDataURL()
  const a = await mount([
    { id: 'page', x: 0, y: 0, width: 300, height: 200, preview,
      html: '<iframe style="width:100%;height:100%;border:0" srcdoc="<body style=height:900px>Page"></iframe>' },
    solid('blue', 340, 0, 'rgb(0,0,255)', [300, 200]),
  ])
  await rested(a.cam)
  equal(a.view.querySelector('iframe'), null, 'iframe before selection')
  a.board.focus(a.frames[0])
  const page = a.view.querySelector('iframe')
  await new Promise(r => page.addEventListener('load', r, { once: true }))
  await rested(a.cam)
  const loaded = page.contentDocument, [x, y] = centre(page), s = a.cam.s
  await wheel(x, y, 0, -20, CTRL)
  await settle(a.cam)
  near(a.cam.s, s * Math.exp(0.2), 1e-6, 'board scale after a pinch over the iframe')
  a.board.focus(a.frames[1])
  await rested(a.cam)
  a.cam.glide(a.board.fit())
  await rested(a.cam)
  equal(a.view.querySelector('iframe'), page, 'iframe after a visit elsewhere')
  equal(page.contentDocument, loaded, 'the page inside it')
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
  await wheel(...toScreen(a, 1000, 750), 0, -20, CTRL)
  await until(inserted, 'HTML predicted by the pinch')
  await check('as a pinch inserts live HTML')
  // In and out across the scales where live HTML comes and goes, looking at every step, not only at rest.
  for (let i = 0; i < 40; i++) {
    await wheel(...toScreen(a, 1000, 750), 0, i % 20 < 10 ? 20 : -20, CTRL)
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

  // Chrome can paint before the glide's first frame, so the glide must not insert HTML until then, without its marks.
  a.cam.glide({ x: 1000, y: 750, s: 1 })
  equal(inserted(), 0, 'live frames before the marks could be drawn over them')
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

// ---- Glass ----

// A list that scrolls from red to blue under a bar of white glass, with a field in it.
const glassFrame = more => ({
  id: 'glass', x: 0, y: 0, width: 240, height: 160,
  html: `<section style="overflow:hidden;position:relative;width:240px;height:160px">
    <div class="list" style="height:160px;overflow:auto;background:blue">
      <button style="border:0;display:block;width:240px;height:160px;background:red"></button>
      <input style="display:block;margin:0;width:200px;height:40px">
      <div style="height:300px"></div>
    </div>
    <div style="position:absolute;bottom:0;width:240px;height:48px;backdrop-filter:blur(6px);background:#ffffff33;pointer-events:none"></div>
  </section>`, ...more,
})
const drawsHTML = 'drawElementImage' in CanvasRenderingContext2D.prototype
// Whether an element is drawn through its frame's own canvas rather than blurred again in every frame.
const painted = el => !!el.closest('canvas')
const underGlass = a => shown(...toScreen(a, 110, 135))

test('glass shows what is behind it now through a click, a scroll, a pan, a zoom and Escape', async () => {
  if (!drawsHTML) skip('no HTML-in-Canvas')
  const a = await mount([glassFrame({ mount(node) {
    const button = node.querySelector('button')
    button.onclick = () => { button.style.background = 'lime' }
  } }), solid('plain', 300, 0, 'red')])
  a.board.focus(a.frames[0])
  await rested(a.cam)
  const button = a.view.querySelector('button'), list = a.view.querySelector('.list')
  equal(painted(button), true, 'glass frame painted once selected')
  equal([...a.view.querySelectorAll('.cam-world canvas')].length, 1, 'canvases for one glass frame and one plain frame')
  colour(await underGlass(a), [255, 51, 51, 255], 'glass over the red button')
  await click(...toScreen(a, 120, 60))
  await frames(3)
  colour(await underGlass(a), [51, 255, 51, 255], 'glass after the click turned it green')
  await wheel(...toScreen(a, 120, 60), 0, 260)
  await until(() => list.scrollTop > 200, 'the list to scroll')
  await frames(6)
  const scrolled = list.scrollTop
  colour(await underGlass(a), [51, 51, 255, 255], 'glass over the scrolled list')
  await sleep(200) // a wheel right after the last one would still scroll the list
  await wheel(...background(a), 26, 0)
  await frames(2)
  equal(list.scrollTop, scrolled, 'scroll position from the start of a pan')
  await rested(a.cam)
  colour(await underGlass(a), [51, 51, 255, 255], 'glass after a pan')
  await wheel(...toScreen(a, 120, 60), 0, 30, CTRL)
  await rested(a.cam)
  colour(await underGlass(a), [51, 51, 255, 255], 'glass after a zoom')
  a.view.focus()
  await press('Escape')
  await rested(a.cam)
  equal(a.selected, undefined, 'selection after Escape')
  equal(list.scrollTop, scrolled, 'scroll position after Escape')
  colour(await underGlass(a), [51, 51, 255, 255], 'glass after Escape')
})

test('text typed in a glass frame can be undone after a pan and a visit elsewhere', async () => {
  if (!drawsHTML) skip('no HTML-in-Canvas')
  const a = await mount([glassFrame()])
  a.board.focus(a.frames[0])
  await rested(a.cam)
  const field = a.view.querySelector('input'), list = a.view.querySelector('.list')
  await click(...toScreen(a, 120, 60))
  list.scrollTop = 160
  await frames(2)
  await click(...centre(field))
  await type('ab')
  equal(field.value, 'ab', 'typed text')
  await wheel(...background(a), 26, 0)
  await rested(a.cam)
  a.view.focus()
  await press('Escape')
  await rested(a.cam)
  equal(a.selected, undefined, 'selection after Escape')
  a.board.focus(a.frames[0])
  await rested(a.cam)
  await click(...centre(field))
  document.execCommand('undo')
  assert(field.value !== 'ab', 'undo did nothing')
  await settle(a.cam)
})

test('selected text in a glass frame stays selected through a pan', async () => {
  if (!drawsHTML) skip('no HTML-in-Canvas')
  const html = glassFrame().html.replace('<input', '<div class="note" contenteditable style="height:40px">abcdef</div><input')
  const a = await mount([glassFrame({ html })])
  a.board.focus(a.frames[0])
  await rested(a.cam)
  await click(...toScreen(a, 120, 60))
  await frames(2)
  const note = a.view.querySelector('.note')
  note.focus({ preventScroll: true })
  getSelection().selectAllChildren(note)
  await wheel(...background(a), 26, 0)
  await rested(a.cam)
  await type('q')
  equal(note.textContent, 'q', 'text typed over the selection')
})

test('in a glass frame that clips nothing itself, the wheel scrolls the entered list and pans the board beside it', async () => {
  if (!drawsHTML) skip('no HTML-in-Canvas')
  const html = `<div class="list" style="height:110px;overflow:auto;background:blue">
    <button style="border:0;display:block;width:240px;height:160px;background:red;backdrop-filter:blur(1px)"></button><div style="height:300px"></div></div>`
  const a = await mount([glassFrame({ html })])
  a.board.focus(a.frames[0])
  await rested(a.cam)
  await click(...toScreen(a, 120, 60))
  await frames(3)
  const before = camState(a), list = a.view.querySelector('.list')
  await wheel(...toScreen(a, 120, 60), 0, 90)
  await until(() => list.scrollTop > 80, 'the list to scroll')
  sameCam(a, before, 'wheel over the entered list')
  await sleep(200) // a wheel right after the last one would still belong to the list
  await wheel(...toScreen(a, 120, 140), 0, 30)
  await settle(a.cam)
  near(a.cam.y, before.y - 30, .5, 'board y after a wheel beside the list')
})

test('a glass frame keeps its undo history, and shows new content, after its board was hidden', async () => {
  if (!drawsHTML) skip('no HTML-in-Canvas')
  const a = await mount([glassFrame()])
  a.board.focus(a.frames[0])
  await rested(a.cam)
  const field = a.view.querySelector('input'), button = a.view.querySelector('button'), list = a.view.querySelector('.list')
  field.focus({ preventScroll: true })
  await type('ab')
  a.view.style.display = 'none'
  await frames(3)
  button.style.background = 'lime'
  await frames(3)
  a.view.style.display = ''
  a.cam.measure()
  a.board.focus(a.frames[0])
  await rested(a.cam)
  list.scrollTop = 0
  await frames(3)
  equal(painted(field), true, 'painted after the board was hidden')
  colour(await underGlass(a), [51, 255, 51, 255], 'glass over what changed while hidden')
  field.focus({ preventScroll: true })
  document.execCommand('undo')
  assert(field.value !== 'ab', 'undo did nothing')
  await settle(a.cam)
})

test('selected text stays selected when a glass frame embeds a page', async () => {
  if (!drawsHTML) skip('no HTML-in-Canvas')
  const html = glassFrame().html.replace('<input', '<div class="note" contenteditable style="height:40px">abcdef</div><input')
  const a = await mount([glassFrame({ html })])
  a.board.focus(a.frames[0])
  await rested(a.cam)
  const note = a.view.querySelector('.note'), list = a.view.querySelector('.list')
  note.focus({ preventScroll: true })
  getSelection().selectAllChildren(note)
  list.append(document.createElement('iframe'))
  await frames(3)
  equal(painted(note), false, 'painted with an embedded page')
  await type('q')
  equal(note.textContent, 'q', 'text typed over the selection')
  await settle(a.cam)

  const b = await mount([glassFrame()], { left: 680 })
  b.board.focus(b.frames[0])
  await rested(b.cam)
  const other = b.view.querySelector('input')
  other.value = 'abcdef'
  other.focus({ preventScroll: true })
  other.setSelectionRange(1, 5)
  b.view.querySelector('.list').append(document.createElement('iframe'))
  await frames(3)
  equal(document.activeElement, other, 'focus after the page was embedded')
  equal([other.selectionStart, other.selectionEnd].join(), '1,5', 'selection in the field')
  await settle(b.cam)
})

test('glass is never blank, from the moment it appears and through each change of size', async () => {
  if (!drawsHTML) skip('no HTML-in-Canvas')
  setDensity(2)
  const a = await mount([glassFrame()]), seen = []
  const watch = new MutationObserver(() => {
    const canvas = a.view.querySelector('.cam-world canvas')
    if (canvas) seen.push([canvas.width, canvas.getContext('2d').getImageData(canvas.width / 2, canvas.height / 4, 1, 1).data[3]])
  })
  watch.observe(a.view.querySelector('.cam-world'), { childList: true, attributes: true, subtree: true, attributeFilter: ['width'] })
  for (const scale of [1, 1.4, 1]) { a.cam.place(scale, 120, 80); await rested(a.cam) }
  watch.disconnect()
  assert(new Set(seen.map(([w]) => w)).size === 2, `sizes seen: ${JSON.stringify(seen)}`)
  for (const [width, alpha] of seen) equal(alpha, 255, `opacity of the content when ${width} wide`)
})

test('changed glass frames give back pixels out of view, and all of them after destroy', async () => {
  if (!drawsHTML) skip('no HTML-in-Canvas')
  setDensity(2)
  const a = await mount([glassFrame(), solid('far', 2000, 0, 'red')])
  a.cam.place(1.4, 120, 80)
  await rested(a.cam)
  await click(...toScreen(a, 120, 60))
  await rested(a.cam)
  await click(...toScreen(a, 120, 60))
  const canvas = a.view.querySelector('.cam-world canvas')
  a.cam.place(1.4, 2100, 80)
  await rested(a.cam)
  equal(canvas.isConnected, true, 'changed frame kept')
  equal(canvas.width, 240, 'canvas width out of view')
  a.cam.place(1.4, 120, 80)
  await rested(a.cam)
  equal(canvas.width, 720, 'canvas width back in view')
  colour(await underGlass(a), [255, 51, 51, 255], 'glass back in view')
  a.destroy()
  equal(canvas.width, 0, 'canvas width after destroy')
})

test('a glass frame can redraw itself, and shows plain HTML once it embeds a page', async () => {
  if (!drawsHTML) skip('no HTML-in-Canvas')
  let node
  const a = await mount([glassFrame({ mount(el) { node = el } })])
  a.board.focus(a.frames[0])
  await rested(a.cam)
  node.innerHTML = a.frames[0].html.replace('background:red', 'background:lime')
  await frames(3)
  equal(painted(node.querySelector('button')), true, 'painted after a redraw')
  colour(await underGlass(a), [51, 255, 51, 255], 'glass after a redraw')
  node.querySelector('.list').append(document.createElement('iframe'))
  await frames(3)
  equal(painted(node.querySelector('iframe')), false, 'painted with an embedded page')
  colour(await underGlass(a), [51, 255, 51, 255], 'glass with an embedded page')
  await wheel(...background(a), 26, 0)
  await rested(a.cam)
  equal(painted(node.querySelector('iframe')), false, 'painted with an embedded page, after a pan')
})

test('a frame that bends its content through an SVG filter is painted like other glass', async () => {
  if (!drawsHTML) skip('no HTML-in-Canvas')
  // Swaps red and blue, so a blue box shows red only where the filter works.
  const html = `<svg width="0" height="0" style="position:absolute"><filter id="swap" color-interpolation-filters="sRGB">
    <feColorMatrix values="0 0 1 0 0  0 1 0 0 0  1 0 0 0 0  0 0 0 1 0"/></filter></svg>
    <div class="bent" style="height:160px;background:blue;filter:url(#swap)"></div>`
  const a = await mount([{ ...glassFrame(), html }, { ...solid('faded', 300, 0, 'red'), html: '<div class="faded" style="height:150px;background:red;filter:opacity(1)"></div>' }])
  a.cam.place(1, 250, 80)
  await rested(a.cam)
  equal(painted(a.view.querySelector('.bent')), true, 'frame with an SVG filter painted')
  equal(painted(a.view.querySelector('.faded')), false, 'frame with a plain CSS filter painted')
  colour(await shown(...toScreen(a, 110, 80)), RED, 'filtered content')
})

test('glass frames get the pixels for the zoom they rest at, up to three for each CSS pixel', async () => {
  if (!drawsHTML) skip('no HTML-in-Canvas')
  setDensity(2)
  // This bar is glass through ::after, not an element's own style.
  const html = glassFrame().html.replace('backdrop-filter:blur(6px);background:#ffffff33', '')
    .replace('position:absolute;bottom', '--bar:1;position:absolute;bottom').replace('<section', '<style>[style*="--bar"]::after { content:""; position:absolute; inset:0; backdrop-filter:blur(6px); background:#ffffff33 }</style><section')
  const a = await mount([glassFrame({ html })])
  a.board.focus(a.frames[0])
  await rested(a.cam)
  const canvas = a.view.querySelector('.cam-world canvas')
  for (const [scale, width] of [[1, 480], [1.4, 720], [3, 720], [1, 480]]) {
    a.cam.place(scale, 120, 80)
    await rested(a.cam)
    equal(canvas.width, width, `canvas width at ${scale}`)
    colour(await underGlass(a), [255, 51, 51, 255], `glass at ${scale}`)
  }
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

test('without HTML-in-Canvas a preview still fills its frame', async () => {
  // Safari and Firefox draw previews through SVG.
  const { prototype } = CanvasRenderingContext2D, native = Object.getOwnPropertyDescriptor(prototype, 'drawElementImage')
  delete prototype.drawElementImage
  try {
    const a = await mount([solid('fill', 0, 0, 'blue', [2000, 1500])])
    colour(pixel(a, ...toScreen(a, 1000, 20)), BLUE, 'top of the preview')
    colour(pixel(a, ...toScreen(a, 1000, 1480)), BLUE, 'bottom of the preview')
  } finally { if (native) Object.defineProperty(prototype, 'drawElementImage', native) }
})

// ---- Photos ----

const canDrawHTML = CanvasRenderingContext2D.prototype.drawElementImage && HTMLCanvasElement.prototype.requestPaint
let photo = 0
const photoURL = () => `/once/${++photo}.svg`
const available = src => new Promise(r => Object.assign(new Image(), { onload: () => r(true), onerror: () => r(false), src }))

test('photos stay in frames that a zoom or a pan brings to life', async () => {
  // Elsewhere previews are drawn without external photos.
  if (!canDrawHTML) skip('needs HTML-in-Canvas')
  const fill = 'display:block;width:100%;height:100%'
  const make = () => [
    `<img src="${photoURL()}" style="${fill}">`,
    `<div style="${fill};background-image:url(${photoURL()})"></div>`,
  ].map((html, i) => ({ id: i, x: i * 1000, y: 0, width: 400, height: 300, html }))
  const live = t => t.view.querySelector('.cam-world').childElementCount
  for (const gesture of ['zoom', 'pan']) for (const id of [0, 1]) {
    const label = `${id ? 'background' : 'img'} on a ${gesture}`
    const a = await mount(make())
    if (gesture === 'pan') a.cam.place(1, 700, 150) // in the gap, with a frame off each side
    await rested(a.cam)
    equal(live(a), 0, `live frames before, ${label}`)
    if (gesture === 'zoom') colour(pixel(a, ...frameCentre(a, id)), BLUE, `preview, ${label}`)
    await collectGarbage()
    if (gesture === 'pan') await wheel(...centre(a.view), id ? 500 : -500, 0)
    else await wheel(...frameCentre(a, id), 0, -30, CTRL)
    await settle(a.cam)
    assert(live(a), `no live HTML, ${label}`)
    colour(await shown(...frameCentre(a, id)), BLUE, `live frame, ${label}`)
    a.destroy()
  }
})

test('update and destroy let go of the photos they replace', async () => {
  if (!canDrawHTML) skip('needs HTML-in-Canvas')
  const [first, second] = [photoURL(), photoURL()]
  const make = src => [{ ...solid('photo', 0, 0, 'red', [2000, 1500]), html: `<img src="${src}" style="width:100%">` }]
  const a = await mount(make(first))
  await collectGarbage()
  assert(await available(first), 'the photo was dropped while its board was up')
  a.board.update(await prepare(make(second)))
  await rested(a.cam)
  await collectGarbage()
  assert(!await available(first), 'update kept a photo that no frame uses')
  assert(await available(second), 'update dropped the photo of the new frame')
  a.destroy()
  await collectGarbage()
  assert(!await available(second), 'destroy kept a photo')
})

// ---- Large boards ----

// Bigger than the 3072 px overview, so the board is drawn at more than one scale and from more than one source.
const large = () => [
  solid('red', 0, 0, 'rgb(255,0,0)', [1000, 800]),
  solid('blue', 5000, 1000, 'rgb(0,0,255)', [1000, 1000]),
  { ...solid('button', 2400, 700, 'white', [600, 900]), html: '<button style="width:300px;height:200px">Press</button>' },
]
// The canvas shows a frame's colour just inside its edges and nothing just outside.
const edges = (t, f, expected, label) => {
  const inset = 3 / t.cam.s, [l, r, u, d] = [f.x, f.x + f.width, f.y, f.y + f.height], x = (l + r) / 2, y = (u + d) / 2
  for (const [side, px, py, dx, dy] of [['left', l, y, 1, 0], ['right', r, y, -1, 0], ['top', x, u, 0, 1], ['bottom', x, d, 0, -1]]) {
    colour(pixel(t, ...toScreen(t, px + dx * inset, py + dy * inset)), expected, `${label}, inside its ${side} edge`)
    equal(pixel(t, ...toScreen(t, px - dx * inset, py - dy * inset))[3], 0, `alpha of ${label}, outside its ${side} edge`)
  }
}

for (const density of [1, 2]) test(`a large board draws every frame in its place at every scale, at ${density}x pixel density`, async () => {
  setDensity(density)
  const a = await mount(large())
  equal(a.view.querySelector('canvas').width, 560 * density, 'canvas pixels across the view')
  await rested(a.cam)
  const [red, blue] = a.frames
  for (const [name, s] of [['overview', a.cam.s], ['enlarged overview', .25], ['single previews', .6]]) {
    for (const [f, expected] of [[red, RED], [blue, BLUE]]) {
      // Wide enough at .25 to show a whole frame; at .6 look at two opposite corners instead.
      if (s < .3) {
        a.cam.place(s, f.x + f.width / 2, f.y + f.height / 2)
        edges(a, f, expected, `the ${f.id} frame, ${name}`)
        continue
      }
      for (const [cx, cy, sign] of [[f.x, f.y, 1], [f.x + f.width, f.y + f.height, -1]]) {
        a.cam.place(s, cx, cy)
        const d = sign * 3 / s
        colour(pixel(a, ...toScreen(a, cx + d, cy + d)), expected, `the ${f.id} frame inside its corner, ${name}`)
        equal(pixel(a, ...toScreen(a, cx - d, cy + d))[3], 0, `alpha beside the ${f.id} frame, ${name}`)
        equal(pixel(a, ...toScreen(a, cx + d, cy - d))[3], 0, `alpha above or below the ${f.id} frame, ${name}`)
      }
    }
  }
})

test('the overview leaves a hole exactly where a live frame is', async () => {
  const frames = large()
  // Touching neighbours show if the hole is too big; the frame's own preview shows if it is too small.
  frames.push(solid('left', 1800, 700, 'rgb(255,0,0)', [600, 900]), solid('below', 2400, 1600, 'rgb(0,0,255)', [600, 400]))
  const a = await mount(frames)
  a.board.focus(frames[2])
  await rested(a.cam)
  await click(...centre(a.view.querySelector('button')))
  for (const s of [a.board.fit().s, .3]) {
    a.cam.place(s, 2400, 1600)
    await rested(a.cam)
    const d = 3 / s
    assert(a.view.querySelector('button'), 'the pressed frame was taken down')
    for (const [x, y] of [[2400 + d, 700 + d], [3000 - d, 700 + d], [2400 + d, 1600 - d], [3000 - d, 1600 - d]])
      if (s < .1 || y > 1000) equal(pixel(a, ...toScreen(a, x, y))[3], 0, `canvas alpha in the live frame at ${x}, ${y}`)
    colour(pixel(a, ...toScreen(a, 2400 - d, 1500)), RED, 'the neighbour to the left')
    colour(pixel(a, ...toScreen(a, 2700, 1600 + d)), BLUE, 'the neighbour below')
  }
})

test('a board redraws to fit when its container changes size', async () => {
  const a = await mount(pair())
  await rested(a.cam)
  a.view.style.width = '300px'
  a.view.style.height = '500px'
  const canvas = a.view.querySelector('canvas')
  await until(() => canvas.width === 300 && canvas.height === 500, 'the canvas to take the new size')
  a.cam.glide(a.board.fit())
  await rested(a.cam)
  near(a.cam.s, .9 * 300 / 440, 1e-6, 'scale that fits the new size')
  colour(pixel(a, ...frameCentre(a, 'blue')), BLUE, 'blue frame at the new size')
})

test('previews sharpen first where the pointer pauses', async () => {
  const stripedAt = (id, x, on, off) => {
    const image = document.createElement('canvas')
    image.width = 2000
    image.height = 1
    const ctx = image.getContext('2d')
    for (let i = 0; i < 2000; i++) { ctx.fillStyle = i % 2 ? on : off; ctx.fillRect(i, 0, 1, 1) }
    return { ...solid(id, x, 0, 'black', [1000, 1000]), preview: image.toDataURL() }
  }
  // There is room for two sharper previews. The four are in a row, all left of the board's centre.
  const a = await mount([stripedAt('first', 0, 'red', 'blue'), stripedAt('second', 1100, 'red', 'lime'),
    stripedAt('third', 2200, 'blue', 'lime'), stripedAt('fourth', 3300, 'white', 'blue'), solid('large', 0, 1200, 'white', [10000, 10000])])
  await rested(a.cam)
  const sharp = id => {
    const f = a.frames.find(f => f.id === id)
    a.cam.place(2, f.x + 500, 500)
    const [x, y] = frameCentre(a, id), one = pixel(a, x, y), two = pixel(a, x + 1, y)
    return one.some((v, i) => Math.abs(v - two[i]) > 200)
  }
  const overview = async () => { a.cam.place(a.board.fit().s, 5000, 5600); await rested(a.cam); await idle() }
  await overview()
  assert(sharp('fourth'), 'the preview nearest the centre stayed soft')
  await overview()
  assert(!sharp('first'), 'a preview far from the centre was sharpened')
  await overview()
  await move(...frameCentre(a, 'first'))
  await sleep(200)
  await idle()
  assert(sharp('first'), 'the preview under the pointer stayed soft')
})
