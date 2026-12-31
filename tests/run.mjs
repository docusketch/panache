#!/usr/bin/env node
// Runs tests/index.html in headless Chrome and prints the results. Needs Node 22 or later and Chrome or Chromium;
// no packages. The page sends real keyboard, mouse and wheel input through the DevTools protocol, and can hide its tab.
//
//   node tests/run.mjs            every test
//   node tests/run.mjs zoom       tests whose name contains "zoom"
//   CHROME=/path/to/chrome node tests/run.mjs
import { spawn } from 'node:child_process'
import { constants } from 'node:fs'
import { access, mkdtemp, readFile, rm } from 'node:fs/promises'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { delimiter, extname, join, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('..', import.meta.url)).replace(/[\\/]$/, '')
const grep = process.argv[2] ?? ''
let browser, ws, profile, timer

const types = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.png': 'image/png', '.json': 'application/json' }
const sent = new Set()
const server = createServer(async (req, res) => {
  // A blue photo that each URL serves only once, so a page that lets go of it cannot get it back.
  if (req.url.startsWith('/once/')) {
    if (sent.has(req.url)) return res.writeHead(404).end()
    sent.add(req.url)
    return res.writeHead(200, { 'content-type': types['.svg'], 'cache-control': 'no-store' })
      .end('<svg xmlns="http://www.w3.org/2000/svg" width="40" height="30"><path fill="#00f" d="M0 0h40v30H0z"/></svg>')
  }
  const path = resolve(root, '.' + decodeURIComponent(new URL(req.url, 'http://x').pathname))
  if (path !== root && !path.startsWith(root + sep)) return res.writeHead(403).end()
  try {
    const body = await readFile(path)
    res.writeHead(200, { 'content-type': types[extname(path)] ?? 'application/octet-stream', 'cache-control': 'no-store' }).end(body)
  } catch { res.writeHead(404).end() }
})
await new Promise(r => server.listen(0, '127.0.0.1', r))
if (typeof WebSocket !== 'function') await fail('Node 22 or later is required (global WebSocket).')

const chrome = await findChrome()
profile = await mkdtemp(join(tmpdir(), 'panache-tests-'))
browser = spawn(chrome, [
  '--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`,
  '--no-first-run', '--no-default-browser-check', '--no-sandbox', '--mute-audio', '--hide-scrollbars',
  // Time is simulated (clock.js), so frames need not wait for a display.
  '--disable-gpu-vsync', '--disable-frame-rate-limit',
  '--window-size=1280,800', 'about:blank',
], { stdio: ['ignore', 'ignore', 'pipe'] })
const endpoint = await new Promise((ok, no) => {
  let log = ''
  browser.stderr.on('data', d => {
    log += d
    const m = log.match(/DevTools listening on (ws:\/\/\S+)/)
    if (m) ok(m[1])
  })
  browser.on('exit', code => no(Error(`Chrome exited (${code}) before it was ready:\n${log}`)))
}).catch(e => fail(e.message))

timer = setTimeout(() => fail('Tests did not finish within 120 s.'), 120_000)
ws = new WebSocket(endpoint)
await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = () => no(Error('No DevTools connection')) })
let next = 0
const calls = new Map(), listeners = new Map()
ws.onmessage = ({ data }) => {
  const m = JSON.parse(data)
  if (m.id) {
    const call = calls.get(m.id)
    calls.delete(m.id)
    m.error ? call.no(Error(m.error.message)) : call.ok(m.result)
  } else listeners.get(m.method)?.(m.params)
}
const send = (method, params = {}, sessionId) => new Promise((ok, no) => {
  calls.set(++next, { ok, no })
  ws.send(JSON.stringify({ id: next, method, params, sessionId }))
})

const { targetId } = await send('Target.createTarget', { url: 'about:blank' })
const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true })
const page = (method, params) => send(method, params, sessionId)
await page('Runtime.enable')
await page('Page.enable')
await page('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false })
await page('Emulation.setFocusEmulationEnabled', { enabled: true })
await page('Runtime.addBinding', { name: '__cdp' })

// Focus emulation keeps a page visible behind other tabs, so it is off while the tab is hidden.
let cover
async function hideTab() {
  await page('Emulation.setFocusEmulationEnabled', { enabled: false })
  cover = (await send('Target.createTarget', { url: 'about:blank' })).targetId
  await send('Target.activateTarget', { targetId: cover })
}
async function showTab() {
  await send('Target.activateTarget', { targetId })
  await send('Target.closeTarget', { targetId: cover })
  await page('Emulation.setFocusEmulationEnabled', { enabled: true })
}

// The page asks for input with __cdp(JSON) and hears back through __cdpReply(id, error, result).
listeners.set('Runtime.bindingCalled', async ({ name, payload }) => {
  if (name !== '__cdp') return
  const { id, method, params } = JSON.parse(payload)
  let error = null, result = null
  try {
    if (method === 'hideTab') await hideTab()
    else if (method === 'showTab') await showTab()
    else if (/^(Input\.|Page\.captureScreenshot$|HeapProfiler\.collectGarbage$)/.test(method)) result = await page(method, params)
    else throw Error(`Not allowed: ${method}`)
  } catch (e) { error = e.message }
  await page('Runtime.evaluate', { expression: `__cdpReply(${id}, ${JSON.stringify(error)}, ${JSON.stringify(result)})` })
})
listeners.set('Runtime.exceptionThrown', ({ exceptionDetails: d }) => {
  console.error(`page error: ${d.exception?.description ?? d.text}`)
})
listeners.set('Runtime.consoleAPICalled', ({ type, args }) => {
  if (type === 'error' || type === 'warning') console.error(`page ${type}: ${args.map(a => a.value ?? a.description).join(' ')}`)
})

const loaded = new Promise(r => listeners.set('Page.loadEventFired', r))
const { port } = server.address()
await page('Page.navigate', { url: `http://127.0.0.1:${port}/tests/index.html?grep=${encodeURIComponent(grep)}` })
await loaded
const { result, exceptionDetails } = await page('Runtime.evaluate', {
  expression: 'window.testsDone ?? Promise.reject(Error("The test page did not start"))', awaitPromise: true, returnByValue: true,
})
if (exceptionDetails) fail(exceptionDetails.exception?.description ?? exceptionDetails.text)

const results = result.value
let failed = 0, skipped = 0
for (const r of results) {
  if (r.skipped) { skipped++; console.log(`skip  ${r.name} (${r.skipped})`) }
  else if (r.ok) console.log(`ok    ${r.name} (${r.ms} ms)`)
  else { failed++; console.log(`FAIL  ${r.name}\n      ${r.error.replace(/\n/g, '\n      ')}`) }
}
const passed = results.length - failed - skipped
console.log(`\n${passed} passed, ${failed} failed, ${skipped} skipped · ${(await page('Runtime.evaluate', { expression: 'navigator.userAgent', returnByValue: true })).result.value}`)
await done(failed || !results.length ? 1 : 0)

async function findChrome() {
  if (process.env.CHROME) return process.env.CHROME
  const names = ['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser', 'chrome']
  const dirs = (process.env.PATH ?? '').split(delimiter)
  const paths = [...names.flatMap(n => dirs.map(d => join(d, n))),
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/Applications/Chromium.app/Contents/MacOS/Chromium']
  for (const p of paths) {
    try { await access(p, constants.X_OK); return p } catch {}
  }
  return fail('No Chrome or Chromium found. Set CHROME to its executable.')
}

async function done(code) {
  clearTimeout(timer)
  ws?.close()
  browser?.kill()
  server.close()
  if (profile) await rm(profile, { recursive: true, force: true }).catch(() => {})
  process.exit(code)
}

function fail(message) {
  console.error(message)
  done(1)
  return new Promise(() => {})
}
