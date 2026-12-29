// Each design direction follows one fictional water loss across adjacent screens.
// Inline styles also travel with the markup through prepare's SVG foreignObject.
const paths = {
  back: 'M15 4l-8 8 8 8', next: 'M9 6l6 6-6 6', plus: 'M4 12h16M12 4v16',
  more: 'M5 12h.5M12 12h.5M19 12h.5',
  camera: 'M3 6h4l2-3h6l2 3h4v14H3z M16 13a4 4 0 1 1-8 0 4 4 0 1 1 8 0',
  mic: 'M9 5a3 3 0 0 1 6 0v7a3 3 0 0 1-6 0z M5 11a7 7 0 0 0 14 0M12 18v4',
  note: 'M4 3h16v12l-6 6H4z M14 21v-6h6M8 8h8M8 12h5',
  plan: 'M10 3H3v18h18V3h-6M3 12h7v9M15 12h6',
  expand: 'M3 9V3h6M15 3h6v6M21 15v6h-6M9 21H3v-6',
}

function icon(name, size = 21) {
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${name === 'more' ? 3 : 1.7}" stroke-linejoin="round" stroke-linecap="round"><path d="${paths[name]}"/></svg>`
}

// Decode the walkthrough as an image, so repeated crops don't add hundreds of paths per phone.
function interior(cabinet, view = '0 0 400 200', kitchen = true) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${view}" preserveAspectRatio="xMidYMid slice">
    <path fill="#e9decb" d="M0 0h400v200H0z"/>
    <path fill="#fff6e6" d="M0 0h400l-82 32H72z"/>
    <path fill="#c5ad92" d="M0 0l72 32v109L0 189z"/>
    <path fill="#d6c6af" d="M400 0l-82 32v109l82 48z"/>
    <path fill="#b18560" d="M0 189l72-48h246l82 48v11H0z"/>
    <path stroke="#916646" fill="none" d="M26 200l58-59m-3 59 40-59m10 59 23-59m30 59 5-59m54 59-16-59m74 59-38-59m95 59-59-59"/>
    <path fill="#f6e1b4" d="M141 140h72l127 60H230z"/>
    <path fill="#9abfc3" d="M131 42h98v71h-98z"/>
    <path fill="#819470" d="M131 72q18-28 38 2t32-6 28 4v41h-98z"/>
    <path fill="#526c56" d="M131 91q31-23 55-5t43-5v32h-98z"/>
    <path stroke="#fff9ed" stroke-width="4" fill="none" d="M131 42h98v71h-98zM180 42v71m-49-46h98"/>
    <path fill="#463e38" d="M341 43l38-15v61l-38 5z"/>
    <path fill="#e6b581" d="M345 46l30-12v51l-30 5z"/>
    <circle fill="#f7e3af" cx="361" cy="57" r="9"/>
    <path fill="#9b5339" d="M345 77l11-14 19 12v10l-30 5z"/>
    ${kitchen ? `
      <path fill="${cabinet}" d="M72 36h52v50H72zM236 36h82v50h-82zM72 105h246v36H72zM0 121l91-18v40L0 193z"/>
      <path stroke="#252a27" opacity=".55" d="M98 36v50m165-50v50m27-50v50M116 105v36m41-36v36m40-36v36m41-36v36m40-36v36M72 120h246"/>
      <path fill="#353a39" d="M242 107h33v33h-33z"/><path fill="#171a1a" d="M246 116h25v19h-25z"/>
      <path fill="#fff6e8" d="M72 98h246v9H100L0 136v-14z"/>
      <path stroke="#494541" stroke-width="3" fill="none" d="M169 99V88q0-10 9-7l4 4"/>
      <path fill="#b25c3f" d="M205 86h14l-2 12h-10z"/>
      <path fill="#355c42" d="M212 87q-18-4-16-16 15 2 16 16-1-21 14-23-1 15-14 23"/>
      <path fill="#75513c" d="M116 144h206l-9 56H120z"/>
      <path fill="#d2a577" d="M116 144h153l-6 56H120z"/>
      <path fill="#f9f0df" d="M102 143l38-18h150l43 18v6H102z"/>
      <path fill="#a75536" d="M209 126h42q-19 22-42 0"/>
      <circle cx="222" cy="123" r="6" fill="#e9ae40"/><circle cx="234" cy="122" r="7" fill="#cc7028"/>` : `
      <path fill="#f5d6ad" d="M100 143h162l70 43H48z"/>
      <rect x="83" y="87" width="166" height="59" rx="10" fill="${cabinet}"/>
      <path fill="#f3ce97" d="M96 100l32-7 7 30-32 6zM198 94l32 8-8 29-32-9z"/>
      <rect x="73" y="119" width="186" height="34" rx="7" fill="${cabinet}"/>
      <path stroke="#393832" stroke-width="5" d="M172 151v29m88-29v29m30-91v54"/>
      <ellipse cx="216" cy="147" rx="64" ry="14" fill="#965a37"/>
      <path fill="#fffbdf" d="M278 59h25l10 31h-45z"/>`}
    <path stroke="#373833" d="M133 0v51M252 0v51"/>
    <path fill="#313630" d="M114 62q19-35 38 0zM233 62q19-35 38 0z"/>
  </svg>`
  return `<img alt="" style="display:block;width:100%;height:100%" src="data:image/svg+xml,${encodeURIComponent(svg)}">`
}

const rooms = ['Kitchen', 'Living room', 'Dining room', 'Entry hall', 'Pantry', 'Laundry', 'Office', 'Main bath', 'Bedroom', 'Guest room']
const scope = [
  ['Remove base cabinets', '8 LF'], ['Detach dishwasher', '1 EA'], ['Remove vinyl plank', '96 SF'],
  ['Remove wet drywall', '28 SF'], ['Remove baseboard', '14 LF'], ['Dry wall cavities', '14 LF'],
  ['Clean subfloor', '96 SF'], ['Air mover', '2 EA'], ['Dehumidifier', '1 EA'],
]
const notes = [
  'Supply line shut off at the valve.', 'Water behind the dishwasher.', 'Cabinet base swollen by the sink.',
  'Floor buckled near the pantry door.', 'Drywall wet to 24 inches.', 'Dining room threshold dry.',
  'Moved chairs to the living room.', 'Two fans along the north wall.', 'Left the back door locked.',
]
const palettes = [
  // paper, ink, secondary, action, action text, cabinetry
  ['#faf9f2', '#262922', '#65685b', '#626346', '#f6ffc4', '#667360'],
  ['#18211f', '#f0f2e9', '#adbdb4', '#c7e295', '#213122', '#2c5451'],
  ['#fffaf6', '#39251c', '#795f52', '#a04527', '#fff9f0', '#a26346'],
  ['#171b27', '#f7f7ff', '#b0b9cc', '#b8caff', '#182849', '#435672'],
  ['#f6f8fc', '#132540', '#53667f', '#195bab', '#fff', '#547689'],
]

const box = (style, body) => `<div style="${style}">${body}</div>`
const row = 'display:flex;align-items:center;gap:12px;'
const spread = row + 'justify-content:space-between;'

function screen(round, variant, page, project) {
  const [paper, ink, muted, action, contrast, cabinet] = palettes[(round + variant) % palettes.length]
  const radius = [5, 14, 24][variant % 3]
  const editorial = round % 3 === 1
  const cards = round % 3 === 2
  const title = ['Kitchen', project, 'Scope', 'Field notes'][page]
  const parent = ['First floor', 'Projects', 'Kitchen', 'Kitchen'][page]
  const primary = ['Take 360°', 'Add room', 'Add item', 'Record note'][page]
  const meta = text => box(`color:${muted};font:13px/19px ${editorial ? 'monospace' : 'system-ui'};`, text)
  const button = (name, label = '') => `<button style="${row}justify-content:center;border:0;height:50px;font:600 16px system-ui;border-radius:${radius + 5}px;${label ? `flex:1;background:${action};color:${contrast}` : `width:50px;background:${ink}0e;color:${ink}`}">${icon(name)}${label}</button>`
  const section = (name, count, content) => box(`margin:18px 0;${cards ? `background:${ink}09;padding:14px;border-radius:${radius}px` : ''}`,
    box(spread + `font:600 19px/32px system-ui;padding-bottom:6px;${editorial ? `border-bottom:2px solid ${ink}` : ''}`, name + meta(count)) + content)
  const line = (name, detail, end, media = '') => box(row + `min-height:68px;border-bottom:1px solid ${ink}19;padding:5px 0;`,
    media + box('flex:1;font-weight:550;', name + meta(detail)) + end)
  const photo = (view, kitchen) => box(`width:60px;height:54px;overflow:hidden;border-radius:${Math.min(radius, 11)}px`, interior(cabinet, view, kitchen))
  const hero = box(`position:relative;height:${page === 0 ? 194 : 148}px;overflow:hidden;border-radius:${radius}px;`,
    interior(cabinet, '0 0 400 200', page === 0) +
    box(spread + 'position:absolute;inset:auto 0 0;padding:24px 14px 12px;color:white;background:linear-gradient(transparent,#151611ba);font-size:14px;font-weight:600;',
      (page === 0 ? '360°　 1 / 2' : 'Living room') + icon('expand', 18)))

  let body = ''
  if (page === 1) {
    const lines = rooms.map((room, i) =>
      line(room, i < 5 ? `${i % 2 ? '1 capture' : '2 captures'} · ${i === 4 ? '1 note' : `${9 - i * 2} notes`}` : 'No captures',
        icon(i < 5 ? 'next' : 'plus', 17), i < 5 ? photo(`${i * 43} 30 156 146`, i === 0 || i === 4) :
          box(row + `justify-content:center;background:${ink}0c;color:${muted};width:60px;height:54px;border-radius:9px`, icon('camera'))))
    body = hero + section('First floor', '7 rooms', lines.slice(0, 7).join('')) + section('Second floor', '3 rooms', lines.slice(7).join(''))
  } else {
    if (page === 0) {
      body = hero + section('Sketch', '168 ft²', box(spread + `padding:10px;background:radial-gradient(${ink}25 1px, transparent 1px) 0 0 / 12px 12px;`,
        `<svg width="162" height="112" viewBox="0 0 162 112" fill="none" stroke="currentColor">
          <path fill="${cabinet}24" stroke-width="3" d="M48 8H16v96h112V8H72"/>
          <path d="M48 8v24a24 24 0 0 0 24-24M16 35h17v54h95M33 89h-17M99 104V89M76 89v15M54 44h43v24H54z"/>
          <circle cx="44" cy="77" r="5" fill="${action}"/><circle cx="108" cy="32" r="5" fill="${action}"/>
        </svg>` + box('flex:1;font-weight:600;', '14′ × 12′' + meta('8′ ceiling') + meta('2 captures')) + icon('next', 17)))
    }
    if (page !== 3) body += section(page === 2 ? 'Kitchen' : 'Scope', '9 items', scope.map(([item, qty], i) =>
      line(item, i < 3 ? 'Cabinets and flooring' : i < 7 ? 'Walls and floor' : 'Drying equipment', meta(qty),
        page === 2 && i < 3 ? photo(['50 70 110 100', '217 86 76 68', '15 133 75 67'][i], true) : meta(`0${i + 1}`))).join(''))
    body += section(page === 3 ? 'Kitchen' : 'Field notes', '9 notes', notes.map((note, i) =>
      line(note, `10:${52 - i * 5} AM · ${i % 3 ? 'Photo' : 'Voice note'}`, icon('next', 16), i % 3 ?
        photo(`${i * 31} 65 110 104`, i !== 7) : box(row + `justify-content:center;width:60px;color:${action}`, icon('mic')))).join(''))
  }

  return box(`width:400px;height:852px;display:flex;flex-direction:column;background:${paper};color:${ink};font:16px/1.35 system-ui;text-align:left;letter-spacing:normal;`,
    box(spread + 'padding:15px 26px 8px;font-weight:650;', `9:41<svg width="70" height="16" fill="currentColor">
      <path d="M0 14v-4h3v4zm5 0V8h3v6zm5 0V5h3v9zm5 0V2h3v12zM24 5q9-8 18 0l-9 10zM48 4h16v8H48zM68 6h2v4h-2z"/>
      <rect x="46" y="2" width="20" height="12" rx="3" stroke="currentColor" fill="none"/></svg>`) +
    box(spread + 'padding:10px 20px;', box(row, icon('back') + parent) + icon('more')) +
    box('flex:1;overflow:auto;scrollbar-width:none;padding:0 20px;',
      box(`padding:10px 0 17px;font:${editorial ? 'normal 36px/1.2 Georgia,serif' : '650 32px/1.25 system-ui'};letter-spacing:-1px;`, title) +
      (page === 1 ? '' : box(`margin:-12px 0 16px;`, meta(project))) + body) +
    box(row + `padding:14px 20px 26px;border-top:1px solid ${ink}20;box-shadow:0 -6px 14px #00000006;`,
      button(page === 0 ? 'note' : 'camera') + button(page === 3 ? 'plan' : 'mic') + button(['camera', 'plus', 'plus', 'mic'][page], primary)))
}

export function phones() {
  const frames = []
  const streets = ['Birch St', 'Cedar Ln', 'Maple Dr', 'Ash Ave', 'Ivy Rd', 'Elm Way', 'Park Pl', 'Pine St', 'Fir Ct']
  // Twelve full rounds, six without the last pair, two with a shorter final flow.
  for (let round = 0; round < 20; round++) {
    const sizes = [2, 1, 3, 2, 4, 1, 2, round < 18 ? 2 : 1]
    if (round < 12) sizes.push(2)
    let x = 41
    for (const [variant, size] of sizes.entries()) {
      const group = `round-${round + 1}-${variant + 1}`
      const project = `${31 + round * 12 + variant} ${streets[variant]}`
      const pages = size === 1 ? [0] : variant === 4 ? [0, 2, 3, 1] : [1, 0, 2]
      for (const page of pages.slice(0, size)) {
        const html = screen(round, variant, page, project)
        frames.push({ id: `${group}-${page}`, x, y: round * 1068, width: 400, height: 852, html, group })
        x += 426
      }
      x += 128
    }
  }
  return frames
}
