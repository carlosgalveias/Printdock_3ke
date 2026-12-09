// Protocol auto-detect facade. ONE entry point for every printer op; picks the
// protocol per call from state.printerUrl so the SAME APK + UI works on:
//   • STOCK  Ender 3 KE  -> Creality text WS on :9999   (printer.js)
//   • ROOTED (Klipper)  -> Moonraker JSON-RPC on :7125  (moonraker.js)
//
// Detect = a cheap liveness probe of each candidate port (stock first). The
// result is cached per URL; the status poll calls it every tick, so a dead
// protocol is retried and a healthy one stays cheap. UI (main.js) is
// untouched — it just calls the same names it always did.
//
// main.js change is one line:  from './printer.js'  ->  './adapter.js'
//   plus  setUrl(state.printerUrl)  on init + after Settings saves.

import {
  hostOf, baseFromWs,
  probePrinter as _stockProbe,
  fetchStatus as _stockStatus,
  fetchLibrary as _stockLibrary,
  fetchThumbnail as _stockThumb,
  fetchGcode as _stockGcode,
  delGcode as _stockDel,
  startPrint as _stockStart,
  fetchHistory as _stockHistory,
} from './printer.js'
import * as MR from './moonraker.js'

// ---------- URL helpers ----------
// Accept ws://ip:port, ip:port, or ip. Returns the stock + moonraker sockets
// for the same host. Stock = the user's exact control URL (default ws://ip:9999).
// Moonraker = same host, port 7125 (Mainsail/Moonraker API).
function _host(printerUrl) {
  const raw = String(printerUrl || '').trim()
  if (!raw) return ''
  try {
    const u = new URL(/^[a-z]+:\/\//i.test(raw) ? raw : 'ws://' + raw)
    return u.hostname
  } catch (e) { return raw.split('/')[0].replace(/:\d+$/, '') }
}
function stockUrl(printerUrl) {
  const raw = String(printerUrl || '').trim()
  return /^[a-z]+:\/\//i.test(raw) ? raw : 'ws://' + raw
}
function moonrakerUrl(printerUrl) {
  const h = _host(printerUrl)
  // /websocket is the real Moonraker WS path — a bare :7125/ handshakes 404.
  return h ? 'ws://' + h + ':7125/websocket' : 'ws://127.0.0.1:7125/websocket'
}

// ---------- detect ----------
let _det = null                  // in-flight probe {url, p}
let _last = null                 // {url, proto, at}  — last confirmed-good proto
const PROBE_MS = 2500
const REUSE_MS = 30000           // trust a good proto for 30s

function _probeOk(proto, printerUrl) {
  const target = proto === 'moonraker' ? moonrakerUrl(printerUrl) : stockUrl(printerUrl)
  if (proto !== 'moonraker') return _stockProbe(target, PROBE_MS)
  // Moonraker must actually ANSWER JSON-RPC, not just open a socket: the Neo's
  // Moonraker handshakes /websocket with 101, so a bare socket-open would
  // mislabel it and the stock file-list would then time out.
  return MR.probe(target).catch(() => false)
}

// Resolve the protocol for the current URL.
export function detect(printerUrl, { force = false } = {}) {
  if (!printerUrl) return Promise.resolve(null)
  if (!force && _last && _last.url === printerUrl && _last.proto && (Date.now() - _last.at) < REUSE_MS) {
    return Promise.resolve(_last.proto)
  }
  if (!force && _det && _det.url === printerUrl) return _det.p
  _det = { url: printerUrl, p: (async () => {
    // stock first (the app default), then moonraker
    if (await _probeOk('stock', printerUrl)) return 'stock'
    if (await _probeOk('moonraker', printerUrl)) return 'moonraker'
    return null
  })() }
  return _det.p
}

function confirm(printerUrl, proto) { if (proto) _last = { url: printerUrl, proto, at: Date.now() } }

// Resolve the right control URL for an op. One probe per tick is shared by the
// in-flight memo.
async function _route(printerUrl) {
  const proto = await detect(printerUrl)
  if (!proto) throw new Error('printer not reachable — no protocol answered (9999/7125)')
  confirm(printerUrl, proto)
  return proto === 'moonraker'
    ? { proto, url: moonrakerUrl(printerUrl) }
    : { proto, url: stockUrl(printerUrl) }
}

// ---------- op shims (same names main.js already calls) ----------
// Reachability for the pill / Import guard — answers if EITHER protocol is up.
export async function probePrinter(printerUrl) {
  if (!printerUrl) return false
  try { return !!(await detect(printerUrl)) } catch (e) { return false }
}

export async function fetchStatus(printerUrl) {
  const r = await _route(printerUrl)
  return r.proto === 'moonraker' ? MR.fetchStatus(r.url) : _stockStatus(r.url)
}

export async function fetchLibrary(printerUrl, opts) {
  const r = await _route(printerUrl)
  return r.proto === 'moonraker' ? MR.fetchLibrary(r.url, opts) : _stockLibrary(r.url, opts)
}

export async function fetchHistory(printerUrl, opts) {
  const r = await _route(printerUrl)
  return r.proto === 'moonraker' ? MR.fetchHistory(r.url, opts) : _stockHistory(r.url, opts)
}

// 3D viewer + thumbnails are called by main.js as fetchGcode(base, path) /
// fetchThumbnail(base, path) — `base` is the stock http://ip:80 URL. For stock
// we pass `base` straight through; for Moonraker we route off the printer URL.
export async function fetchGcode(base, gcodePath) {
  const r = await _route(currentUrl())
  return r.proto === 'moonraker' ? MR.fetchGcode(r.url, gcodePath) : _stockGcode(base, gcodePath)
}
export async function fetchThumbnail(base, gcodePath) {
  const r = await _route(currentUrl())
  return r.proto === 'moonraker' ? MR.fetchThumbnail(r.url, gcodePath) : _stockThumb(base, gcodePath)
}

export async function delGcode(printerUrl, gcodePath) {
  const r = await _route(printerUrl)
  return r.proto === 'moonraker' ? MR.delGcode(r.url, gcodePath) : _stockDel(r.url, gcodePath)
}
export async function startPrint(printerUrl, gcodePath) {
  const r = await _route(printerUrl)
  return r.proto === 'moonraker' ? MR.startPrint(r.url, gcodePath) : _stockStart(r.url, gcodePath)
}

// Moonraker thumbnail URL for a file, regardless of which protocol won detect.
// The Neo answers stock :9999 (so detect = stock) but its :80 thumb endpoint
// sends no CORS headers — fetch() can't store those bytes. Moonraker :7125
// serves the same (better) thumbnails WITH CORS, so main.js uses this as the
// fallback source. Null when the printer has no Moonraker or no thumbs.
export async function thumbUrlFallback(printerUrl, gcodePath) {
  return MR.thumbUrlFor(printerUrl, gcodePath)
}

// baseFromWs / hostOf pass through — the UI still uses them to DISPLAY the 3D
// base + the Settings pill.
export { hostOf, baseFromWs }

// currentUrl() feeds the two `base`-only shims above. main.js wires it on init
// and after Settings saves the URL.
let __url = null
export function setUrl(printerUrl) { __url = String(printerUrl || '') }
function currentUrl() { return __url }
