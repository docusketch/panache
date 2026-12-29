// Generates distinct, self-contained HTML designs for the benchmark. The same seed always gives the same board.
// Every design differs in markup, not only in position: layout, palette, type and content all vary.
// Replace distinct() with your own frames to benchmark real content.

const WORDS = ['Harbor', 'Lumen', 'Atlas', 'Fable', 'Orbit', 'Juniper', 'Quarry', 'Velvet', 'Ember', 'Tidal', 'Cobalt',
  'Meadow', 'Signal', 'Paper', 'Summit', 'Willow', 'North', 'Static', 'Granite', 'Saffron', 'Glass', 'Ridge', 'Copper',
  'Marlow', 'Pilot', 'Sable', 'Thistle', 'Delta', 'Hollow', 'Indigo', 'Kestrel', 'Lotus', 'Monday', 'Nimbus', 'Opal']
const FONTS = ['Georgia', 'Arial', 'Courier New', 'Trebuchet MS', 'Verdana', 'Times New Roman', 'Impact', 'system-ui']
const CITIES = ['SFO', 'JFK', 'LHR', 'NRT', 'CDG', 'SYD', 'YVR', 'BER', 'MEX', 'ICN', 'LIS', 'OSL', 'DEL', 'CPT']
const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']

function random(seed) {
  return () => {
    seed = seed + 0x6d2b79f5 | 0
    let t = Math.imul(seed ^ seed >>> 15, 1 | seed)
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t
    return ((t ^ t >>> 14) >>> 0) / 4294967296
  }
}

// Each kind returns [width, height, html] from a random source r, the design number n and a palette p.
const kinds = {
  poster: (r, n, p) => [280, 380, `<article style="height:100%;box-sizing:border-box;padding:24px;background:${p.bg};color:${p.ink};font:13px ${p.body};display:grid;grid-template-rows:auto 1fr auto">
    <span style="letter-spacing:3px;text-transform:uppercase">No. ${n} · ${p.word2}</span>
    <h1 style="margin:0;align-self:center;font:${r() > .5 ? 'italic ' : ''}${Math.min(62 + r() * 30, 360 / p.word.length) | 0}px/.9 ${p.display};letter-spacing:${-3 - r() * 3 | 0}px">${p.word}</h1>
    <div style="display:flex;gap:8px;align-items:end"><b style="flex:1;height:${20 + r() * 60 | 0}px;background:${p.accent}"></b><b style="flex:2;height:${10 + r() * 40 | 0}px;background:${p.ink}"></b></div></article>`],
  product: (r, n, p) => [260, 320, `<article style="height:100%;box-sizing:border-box;padding:20px;background:${p.bg};color:${p.ink};font:14px ${p.body};display:flex;flex-direction:column">
    <div style="flex:1;display:grid;place-items:center;background:${p.soft};border-radius:${r() * 24 | 0}px"><div style="width:110px;height:110px;border-radius:${r() > .5 ? '50%' : '18px'};background:linear-gradient(${r() * 360 | 0}deg,${p.accent},${p.ink});transform:rotate(${r() * 40 - 20 | 0}deg)"></div></div>
    <h2 style="font:600 20px ${p.display};margin:14px 0 4px">${p.word} ${p.word2}</h2>
    <div style="display:flex;justify-content:space-between;align-items:center"><span>$${(19 + r() * 280).toFixed(2)}</span><button style="background:${p.ink};color:${p.bg};border:0;border-radius:20px;padding:7px 14px;font:inherit">Add</button></div></article>`],
  ticket: (r, n, p) => {
    const a = CITIES[r() * CITIES.length | 0], b = CITIES[(r() * (CITIES.length - 1) + 1 + CITIES.indexOf(a)) % CITIES.length | 0]
    return [340, 180, `<article style="height:100%;box-sizing:border-box;display:grid;grid-template-columns:1fr 96px;background:${p.bg};color:${p.ink};font:12px ${p.body}">
      <div style="padding:18px"><span style="opacity:.7">${p.word} Air · Flight ${p.word2.slice(0, 2).toUpperCase()}${100 + n}</span>
        <div style="display:flex;align-items:center;gap:12px;margin:16px 0;font:700 40px ${p.display}">${a}<span style="flex:1;border-top:2px dashed ${p.accent}"></span>${b}</div>
        <span>Gate ${String.fromCharCode(65 + r() * 6 | 0)}${1 + r() * 40 | 0} · Seat ${1 + r() * 38 | 0}${'ABCDEF'[r() * 6 | 0]}</span></div>
      <div style="border-left:2px dashed ${p.ink};background:${p.accent};display:grid;place-items:center;font:700 22px ${p.display};writing-mode:vertical-rl">${String(n).padStart(4, '0')}</div></article>`]
  },
  bars: (r, n, p) => {
    const values = Array.from({ length: 8 }, () => 10 + r() * 90)
    return [320, 240, `<article style="height:100%;box-sizing:border-box;padding:18px;background:${p.bg};color:${p.ink};font:13px ${p.body}">
      <div style="display:flex;justify-content:space-between"><b>${p.word} revenue</b><span style="color:${p.accent}">+${(r() * 40).toFixed(1)}%</span></div>
      <div style="font:700 34px ${p.display};margin:6px 0 10px">${(r() * 900 + 100).toFixed(0)}k</div>
      <svg width="284" height="120" viewBox="0 0 284 120">${values.map((v, i) => `<rect x="${i * 36}" y="${120 - v * 1.2}" width="26" height="${v * 1.2}" rx="3" fill="${i === values.indexOf(Math.max(...values)) ? p.accent : p.soft}"/>`).join('')}</svg></article>`]
  },
  calendar: (r, n, p) => {
    const start = r() * 7 | 0, marked = new Set(Array.from({ length: 6 }, () => 1 + r() * 30 | 0))
    return [280, 270, `<article style="height:100%;box-sizing:border-box;padding:16px;background:${p.bg};color:${p.ink};font:12px ${p.body}">
      <h2 style="margin:0 0 10px;font:22px ${p.display}">${['January', 'March', 'May', 'July', 'September', 'November'][n % 6]} · ${p.word}</h2>
      <div style="display:grid;grid-template-columns:repeat(7,1fr);gap:4px;text-align:center">${DAYS.map(d => `<b style="opacity:.6">${d[0]}</b>`).join('')}${'<span></span>'.repeat(start)}${Array.from({ length: 30 }, (_, i) => `<span style="padding:5px 0;border-radius:50%;${marked.has(i + 1) ? `background:${p.accent};color:${p.bg}` : ''}">${i + 1}</span>`).join('')}</div></article>`]
  },
  chat: (r, n, p) => [260, 340, `<article style="height:100%;box-sizing:border-box;display:flex;flex-direction:column;background:${p.bg};color:${p.ink};font:13px ${p.body}">
    <header style="padding:14px 16px;background:${p.accent};color:${p.bg};font-weight:700">${p.word} ${p.word2}</header>
    <div style="flex:1;overflow:auto;padding:12px;display:flex;flex-direction:column;gap:8px">${Array.from({ length: 9 }, (_, i) => `<p style="margin:0;max-width:75%;padding:8px 11px;border-radius:14px;align-self:${i % 2 ? 'end' : 'start'};background:${i % 2 ? p.ink : p.soft};color:${i % 2 ? p.bg : p.ink}">${WORDS[(n * 7 + i * 3) % WORDS.length]} ${['at noon?', 'sounds good', 'sent the file', 'on my way', 'see the proof', 'one more pass'][(n + i) % 6]}</p>`).join('')}</div></article>`],
  swatches: (r, n, p) => {
    const colors = Array.from({ length: 5 }, (_, i) => `hsl(${p.hue + i * (12 + r() * 40) | 0} ${40 + r() * 50 | 0}% ${20 + i * 14}%)`)
    return [300, 200, `<article style="height:100%;box-sizing:border-box;padding:16px;background:${p.bg};color:${p.ink};font:11px 'Courier New'">
      <b style="font:18px ${p.display}">${p.word} palette ${n}</b>
      <div style="display:flex;gap:6px;margin-top:12px">${colors.map(c => `<div style="flex:1"><div style="height:110px;border-radius:6px;background:${c}"></div><p style="margin:6px 0 0">${c.replace(/hsl\(|\)/g, '').split(' ')[0]}°</p></div>`).join('')}</div></article>`]
  },
  checklist: (r, n, p) => [240, 300, `<article style="height:100%;box-sizing:border-box;padding:20px;background:${p.bg};color:${p.ink};font:14px/2.1 ${p.body}">
    <h2 style="margin:0 0 8px;font:26px ${p.display}">${p.word} list</h2>
    ${Array.from({ length: 6 }, (_, i) => `<label style="display:block"><input type="checkbox"${r() > .6 ? ' checked' : ''} style="accent-color:${p.accent}"> ${WORDS[(n * 5 + i * 7) % WORDS.length]} ${['prints', 'samples', 'proofs', 'bindings', 'covers'][(i + n) % 5]}</label>`).join('')}</article>`],
  album: (r, n, p) => {
    const rings = Array.from({ length: 6 }, (_, i) => `<circle cx="${110 + r() * 40}" cy="${110 + r() * 40}" r="${130 - i * 20}" fill="${i % 2 ? p.accent : p.ink}" opacity="${.3 + i * .12}"/>`).join('')
    return [260, 260, `<article style="height:100%;position:relative;overflow:hidden;background:${p.bg};color:${p.ink};font:12px ${p.body}">
      <svg width="260" height="260" style="position:absolute;inset:0">${rings}</svg>
      <div style="position:absolute;left:16px;bottom:14px;right:16px;color:${p.bg};mix-blend-mode:difference"><div style="font:700 28px ${p.display}">${p.word2}</div>${p.word} · Side ${'AB'[n % 2]}</div></article>`]
  },
  weather: (r, n, p) => [300, 200, `<article style="height:100%;box-sizing:border-box;padding:18px;background:linear-gradient(${160 + r() * 40 | 0}deg,${p.accent},${p.bg});color:${p.ink};font:13px ${p.body}">
    <div style="display:flex;justify-content:space-between"><b>${p.word} ${p.word2}</b><span>${['Clear', 'Showers', 'Fog', 'Windy', 'Snow'][n % 5]}</span></div>
    <div style="font:200 64px ${p.display}">${-5 + r() * 40 | 0}°</div>
    <div style="display:flex;justify-content:space-between">${DAYS.slice(0, 5).map(d => `<span style="text-align:center">${d}<br><b>${r() * 30 | 0}°</b></span>`).join('')}</div></article>`],
  pricing: (r, n, p) => [240, 340, `<article style="height:100%;box-sizing:border-box;padding:22px;background:${p.bg};color:${p.ink};font:13px/1.9 ${p.body};border-top:8px solid ${p.accent}">
    <span style="text-transform:uppercase;letter-spacing:2px">${p.word}</span>
    <div style="font:700 46px ${p.display};margin:6px 0">$${5 + r() * 95 | 0}<small style="font-size:14px;font-weight:400">/mo</small></div>
    ${Array.from({ length: 5 }, (_, i) => `<div>✓ ${1 + r() * 50 | 0} ${['seats', 'boards', 'GB storage', 'exports', 'reviews'][i]}</div>`).join('')}
    <button style="margin-top:10px;width:100%;padding:10px;border:2px solid ${p.ink};background:none;color:inherit;font:inherit;border-radius:${r() * 22 | 0}px">Choose ${p.word}</button></article>`],
  specimen: (r, n, p) => [320, 300, `<article style="height:100%;box-sizing:border-box;padding:20px;background:${p.bg};color:${p.ink};font:12px ${p.body};display:grid;grid-template-rows:auto 1fr auto auto">
    <span>${p.display.replace(/'/g, '')} · Specimen ${n}</span>
    <div style="place-self:center;font:${120 + r() * 40 | 0}px ${p.display};letter-spacing:-6px">${p.word.slice(0, 2)}</div>
    <p style="margin:0 0 8px;font:16px ${p.display}">ABCDEFGHIJKLM abcdefghijklm 0123456789</p>
    <button data-italic style="justify-self:start;background:none;border:1px solid;color:inherit;border-radius:20px;padding:6px 14px;font:inherit">Italic</button></article>`],
  note: (r, n, p) => [280, 220, `<article style="height:100%;box-sizing:border-box;padding:18px;background:${p.soft};color:${p.ink};font:13px ${p.body}">
    <b>Note ${n} · edit me</b>
    <textarea spellcheck="false" style="display:block;width:100%;height:150px;margin-top:10px;border:0;background:none;color:inherit;font:${r() > .5 ? 'italic ' : ''}22px/1.3 ${p.display};resize:none">${p.word} by ${['dawn', 'Friday', 'the next proof', 'noon', 'the launch'][n % 5]}. Ask ${p.word2} about the ${['margins', 'stock', 'ink', 'binding'][n % 4]}.</textarea></article>`],
  profile: (r, n, p) => [260, 260, `<article style="height:100%;box-sizing:border-box;padding:22px;background:${p.bg};color:${p.ink};font:13px ${p.body};text-align:center">
    <div style="width:84px;height:84px;margin:0 auto;border-radius:${r() > .5 ? '50%' : '22px'};background:${p.accent};color:${p.bg};display:grid;place-items:center;font:700 32px ${p.display}">${p.word[0]}${p.word2[0]}</div>
    <h2 style="margin:12px 0 2px;font:22px ${p.display}">${p.word} ${p.word2}</h2><span style="opacity:.7">${['Designer', 'Printer', 'Editor', 'Illustrator', 'Binder'][n % 5]}</span>
    <div style="display:flex;justify-content:space-around;margin-top:18px">${['Boards', 'Prints', 'Likes'].map(l => `<span><b style="display:block;font-size:18px">${r() * 900 | 0}</b>${l}</span>`).join('')}</div></article>`],
  line: (r, n, p) => {
    let y = 60
    const points = Array.from({ length: 24 }, (_, i) => `${i * 12},${(y = Math.max(8, Math.min(112, y + (r() - .48) * 30))).toFixed(1)}`).join(' ')
    return [320, 200, `<article style="height:100%;box-sizing:border-box;padding:16px;background:${p.bg};color:${p.ink};font:12px ${p.body}">
      <div style="display:flex;justify-content:space-between;margin-bottom:10px"><b style="font:18px ${p.display}">${p.word} index</b><span>${(r() * 100).toFixed(2)}</span></div>
      <svg width="288" height="120" viewBox="0 0 276 120"><polyline points="${points}" fill="none" stroke="${p.accent}" stroke-width="3" stroke-linejoin="round"/><line x1="0" y1="119" x2="276" y2="119" stroke="${p.ink}" opacity=".3"/></svg></article>`]
  },
  kanban: (r, n, p) => [240, 320, `<article style="height:100%;box-sizing:border-box;padding:14px;background:${p.soft};color:${p.ink};font:12px ${p.body};overflow:auto">
    <b style="font:18px ${p.display}">${['To do', 'Doing', 'Review', 'Done'][n % 4]} · ${p.word}</b>
    ${Array.from({ length: 5 + (r() * 4 | 0) }, (_, i) => `<div style="margin-top:8px;padding:10px;border-radius:8px;background:${p.bg};border-left:4px solid ${i % 3 ? p.ink : p.accent}">${WORDS[(n * 3 + i * 11) % WORDS.length]} ${['layout', 'copy', 'proof', 'crop', 'cover'][i % 5]}<br><span style="opacity:.6">#${n * 10 + i}</span></div>`).join('')}</article>`],
}
const KINDS = Object.keys(kinds)

function palette(r, n) {
  const hue = n * 137.508 % 360, dark = r() > .5, sat = 30 + r() * 55 | 0
  const font = () => { const f = FONTS[r() * FONTS.length | 0]; return f.includes(' ') ? `'${f}'` : f }
  return {
    hue,
    bg: dark ? `hsl(${hue | 0} ${sat}% ${8 + r() * 12 | 0}%)` : `hsl(${hue | 0} ${sat}% ${90 + r() * 7 | 0}%)`,
    soft: dark ? `hsl(${hue | 0} ${sat}% 26%)` : `hsl(${hue | 0} ${sat}% 80%)`,
    ink: dark ? `hsl(${hue | 0} 30% 94%)` : `hsl(${hue | 0} 40% 12%)`,
    accent: `hsl(${(hue + 150 + r() * 60) % 360 | 0} ${60 + r() * 35 | 0}% ${48 + r() * 12 | 0}%)`,
    display: font(), body: font(),
    word: WORDS[r() * WORDS.length | 0], word2: WORDS[r() * WORDS.length | 0],
  }
}

// count distinct frames packed into rows. Their HTML strings are all different, so prepare() renders each one.
export function distinct(count, seed = 1, layouts = KINDS) {
  const r = random(seed), gap = 28, made = []
  for (let n = 0; n < count; n++) {
    const kind = layouts[n % layouts.length]
    const [width, height, html] = kinds[kind](r, n, palette(r, n))
    made.push({ id: `${kind}-${n}`, kind, width, height, html: html.replace(/\n\s*/g, ' ') })
  }
  const rowWidth = Math.sqrt(made.reduce((a, f) => a + (f.width + gap) * (f.height + gap), 0) * 1.7)
  let x = 0, y = 0, rowHeight = 0
  for (const f of made) {
    if (x && x + f.width > rowWidth) { x = 0; y += rowHeight + gap; rowHeight = 0 }
    Object.assign(f, { x, y })
    x += f.width + gap
    rowHeight = Math.max(rowHeight, f.height)
  }
  return made
}

// The specimens' Italic button, as on the main demo. It runs in both modes, so the comparison stays fair.
export function mount(node) {
  const button = node.querySelector('[data-italic]')
  if (!button) return
  const sample = node.querySelector('article div')
  button.onclick = () => {
    const italic = sample.style.fontStyle !== 'italic'
    sample.style.fontStyle = italic ? 'italic' : 'normal'
    button.textContent = italic ? 'Regular' : 'Italic'
  }
}
