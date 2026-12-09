// Moonraker / Klipper client — rooted Ender 3 KE.
//
// Speaks the Moonraker JSON-RPC 2.0 API. Two transports, one port (7125):
//   • JSON-RPC over WebSocket  (status, start, file list/metadata/delete, job
//     history)  —  what Mainsail/Fluidd use for control.
//   • plain HTTP on the SAME port  (raw gcode + thumbnail bytes)  —  Moonraker
//     serves files over HTTP; there is NO files.read RPC.
//
// Method names below are confirmed against the authoritative sources:
//   • the Moonraker/Guppy source  (docs/external_api/*.md, register_endpoint)
//   • the real Mainsail client bundle  (mainsail-crew/mainsail, develop)
// They agree.  This file was rewritten after cross-checking against them.
//
// NOTE — file bytes (gcode/thumbnails) come over HTTP, NOT RPC:
//   GET http://<host>:7125/server/files/gcodes/<path>
// Mainsail builds exactly this URL.  The JSON-RPC is for control + listing;
// the bytes are plain HTTP on the same port.

// ---------- JSON-RPC over WebSocket ----------
let __id = 1
function nextId() { return __id++ }

// Open the socket and run ONE JSON-RPC request. Resolves `result`, rejects on
// error/close/timeout. One connection per call = read-only + simple.
function rpc(wsUrl, method, params, timeout = 8000) {
  return new Promise((resolve, reject) => {
    const url = String(wsUrl || '').startsWith('ws') ? wsUrl : 'ws://' + wsUrl
    let ws = null, settled = false
    const timer = setTimeout(() => settle(new Error('moonraker: timed out')), timeout)
    const settle = (err, val) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      if (ws) { try { ws.close() } catch (e) {} }
      if (err) reject(err); else resolve(val)
    }
    try { ws = new WebSocket(_wsUrl(url)) } catch (e) { settle(new Error('moonraker: bad url: ' + e)); return }
    ws.onerror = () => settle(new Error('moonraker: socket error (CORS/host/port)'))
    ws.onclose = () => settle(new Error('moonraker: socket closed'))
    ws.onopen = () => ws.send(JSON.stringify({ jsonrpc: '2.0', method, params: params || {}, id: nextId() }))
    ws.onmessage = (ev) => {
      let m
      try { m = JSON.parse(typeof ev.data === 'string' ? ev.data : '') } catch (e) { return }
      if (!m || typeof m !== 'object' || m.id == null) return // ignore notifications
      if (m.error) settle(new Error('moonraker: ' + ((m.error && m.error.message) || m.error.code || 'error')))
      else settle(null, m.result)
    }
  })
}

// ---------- host / base helpers ----------
function _host(wsUrl) {
  const s = String(wsUrl || '').trim()
  const u = /^[a-z]+:\/\/\/?/i.test(s) ? s : 'ws://' + s
  try { return new URL(u).host.split(':')[0] } catch (e) { return s.replace(/\/.*$/, '').split(':')[0] }
}
// Moonraker serves BOTH the JSON-RPC WebSocket and the HTTP file routes on the
// SAME port (7125).  So the file base is http://<host>:7125 (NOT :80 — that's
// the stock Creality HTTP port, which doesn't exist on a rooted box).
function _base(wsUrl) { return 'http://' + _host(wsUrl) + ':7125' }

// Moonraker serves JSON-RPC on the /websocket path — a bare ws://host:7125/
// handshakes to 404 on real Moonraker (fakes accept any path, so only a live
// printer catches this). Keep any explicit path the user typed.
function _wsUrl(u) {
  try {
    const x = new URL(u)
    if (!x.pathname || x.pathname === '/') x.pathname = '/websocket'
    return x.toString()
  } catch { return u }
}

// Real thumbnail byte-URL for one gcode, via server.files.metadata (this
// Creality fork has no verbose get_info). relative_path is relative to the
// Liveness that counts only a REAL JSON-RPC answer (socket-open is not enough:
// the Neo's Moonraker handshakes any /websocket connection).
export function probe(wsUrl, timeout = 2500) {
  return rpc(wsUrl, 'printer.info', {}, timeout)
}

// gcode's PARENT dir (e.g. ".thumbs/NAME-300x300.png"); bytes are served at
// /server/files/gcodes/<parent>/<relative_path> with CORS *. Biggest thumb,
// preferring >=128px. Returns null when the file carries no thumbnails.
export async function thumbUrlFor(wsUrl, rel) {
  rel = String(rel || '').replace(/^\//, '')
  // stock rows carry the printer's ABSOLUTE SD path (…/gcodes/NAME.gcode);
  // Moonraker wants the path relative to the gcodes root.
  const gi = rel.lastIndexOf('gcodes/')
  if (gi >= 0) rel = rel.slice(gi + 'gcodes/'.length)
  if (!rel) return null
  // derive the Moonraker endpoint from the HOST alone — the caller may hold a
  // stock :9999 URL (the Neo answers stock first); the RPC must go to :7125.
  const mu = 'ws://' + _host(wsUrl) + ':7125/websocket'
  try {
    const md = await rpc(mu, 'server.files.metadata', { filename: rel }, 8000)
    const thumbs = (md && md.thumbnails) || []
    if (!thumbs.length) return null
    const t = thumbs.filter(x => (x.width || 0) >= 128).pop() || thumbs[thumbs.length - 1]
    if (!t || !t.relative_path) return null
    const parent = rel.includes('/') ? rel.slice(0, rel.lastIndexOf('/')) : ''
    const parts = [...(parent ? parent.split('/') : []), ...String(t.relative_path).split('/')]
      .filter(Boolean).map(encodeURIComponent).join('/')
    return `${_base(wsUrl)}/server/files/gcodes/${parts}`
  } catch { return null }
}

// Fill row.thumbUrl best-effort (rows without one, e.g. Moonraker imports).
export async function hydrateThumbUrls(wsUrl, rows, onProgress) {
  let i = 0
  for (const r of rows) {
    if (!r.thumbUrl && r.filename) r.thumbUrl = await thumbUrlFor(wsUrl, r.filename)
    onProgress && onProgress({ step: `thumbs ${++i}/${rows.length}` })
  }
  return rows
}

// Small text/binary fetchers over plain HTTP (no WS, no JSON-RPC).
async function _httpText(url, timeout = 30000) {
  const r = await fetch(url, { mode: 'cors' })
  if (!r.ok) return null
  return await r.text()
}
async function _httpBlob(url, type, timeout = 30000) {
  const r = await fetch(url, { mode: 'cors' })
  if (!r.ok) return null
  return new Blob([await r.arrayBuffer()], { type: type })
}

// encode each path segment separately (keeps the "/" separators) — a bare
// encodeURIComponent(p) would turn "/" into %2F and break subdir paths.
function seg(p) {
  return String(p || '').split('/').map(s => s ? encodeURIComponent(s) : s).join('/')
}

// gcodePath is RELATIVE TO the gcodes root (e.g. "NAME.gcode" or "sub/NAME.gcode").
// The HTTP route is /server/files/gcodes/<path>.  Mainsail builds exactly this.
function _fileUrl(wsUrl, relPath) {
  const p = String(relPath || '').replace(/^\//, '')
  if (!p) return null
  return _base(wsUrl) + '/server/files/gcodes/' + seg(p)
}

// ---------- live status ----------
// Query the objects the UI renders. Returns the SAME normalized shape the
// stock client yields, so renderStatus() is untouched.
export async function fetchStatus(wsUrl, timeout = 8000) {
  const r = await rpc(wsUrl, 'printer.objects.query', {
    objects: {
      webhooks: null,
      print_stats: null,
      extruder: null,
      heater_bed: null,
      fan: null,
      virtual_sdcard: null,
    }
  }, timeout)
  const st = (r && r.status) || r || {}
  return normalizeStatus(st)
}

function normalizeStatus(st) {
  // Moonraker wraps every object as { status: {…}, subscribers: N }. Be robust
  // to both that (documented) shape and a flat {<obj>:{…}} shape.
  const unwrap = (o) => (o && o.status) ? o.status : (o || {})
  const ps = unwrap(st.print_stats)
  const ex = unwrap(st.extruder)
  const bed = unwrap(st.heater_bed)
  const fan = unwrap(st.fan)
  const sd = unwrap(st.virtual_sdcard)
  const pstate = ps.state || 'standby'
  const active = ps.state === 'printing' || ps.state === 'paused' || (sd.is_active === true)
  // Map Moonraker print_stats.state -> the Creality enum the UI renders:
  // 0 stopped · 1 Printing · 2 complete · 3 failed · 4 aborted · 5 paused
  const stateMap = { printing: 1, paused: 5, complete: 2, error: 3, standby: 0 }
  const state = stateMap[pstate] != null ? stateMap[pstate] : (active ? 1 : 0)
  return {
    state,
    printState: pstate,
    hostname: (unwrap(st.webhooks) || {}).hostname || '',
    printFileName: ps.filename || '',
    printProgress: Math.round((sd.progress != null ? sd.progress : 0) * 100),
    nozzleTemp: ex.temperature != null ? +ex.temperature : null,
    bedTemp0: bed.temperature != null ? +bed.temperature : null,
    modelFanPct: Math.round((fan.speed || 0) * 100),
    printJobTime: sd.print_time || ps.print_duration || 0,
    printLeftTime: sd.print_time_left || 0,
  }
}

// ---------- files (SD) ----------
// server.files.list { root:'gcodes' } -> a BARE ARRAY of
//   { path, modified, size, permissions }   (path is relative to the root).
export async function fetchLibrary(wsUrl, { onProgress } = {}) {
  onProgress && onProgress({ step: 'open' })
  const base = _base(wsUrl)
  let files = []
  try {
    const r = await rpc(wsUrl, 'server.files.list', { root: 'gcodes' }, 12000)
    const list = Array.isArray(r) ? r : (r && r.files) || []
    files = parseFiles(list, base)
  } catch (e) { /* leave empty — UI shows "got 0 files" */ }
  if (files.length) await hydrateThumbUrls(wsUrl, files, onProgress)
  onProgress && onProgress({ step: 'parsed' })
  return { base, files }
}

function parseFiles(list, base) {
  const out = []
  for (const f of list || []) {
    // path is relative to the gcodes root; keep it for fetch/delete, basename
    // for display.
    const rel = String(f.path || f.filename || '').replace(/^\//, '')
    const name = rel.split('/').pop() || ''
    if (!name) continue
    out.push({
      filename: rel,
      gcodeName: name,
      delPath: rel,            // server.files.delete_file wants "gcodes/<rel>"
      start: Math.round((f.modified || f.date || 0) * 1000),
      size: f.size || 0,
      timeSec: 0,
      materialMm: 0,
      source: 'file',
      thumbUrl: null,          // filled best-effort by fetchThumbnail
    })
  }
  out.sort((a, b) => (b.start || 0) - (a.start || 0))
  return out
}

// "History" = completed jobs. server.history.list { limit, order } ->
//   { count, jobs:[ { job_id, filename, exists, start_time, end_time,
//                    print_duration, total_duration, status, … } ] }
// Falls back to the SD file list so the tab still shows real data if the
// history component is disabled.
export async function fetchHistory(wsUrl, { onProgress } = {}) {
  const base = _base(wsUrl)
  let jobs
  let usedHistory = false
  try {
    const r = await rpc(wsUrl, 'server.history.list', { limit: 50, order: 'desc' }, 12000)
    const arr = (r && r.jobs) || (Array.isArray(r) ? r : [])
    if (arr.length) { jobs = parseJobHistory(arr); usedHistory = true }
  } catch (e) { /* fall through to SD list */ }
  if (!jobs) {
    onProgress && onProgress({ step: 'list' })
    const fl = await fetchLibrary(wsUrl, { onProgress })
    jobs = fl.files.map(j => ({ ...j, finished: 0 }))
  }
  jobs.sort((a, b) => (b.start || 0) - (a.start || 0))
  jobs = jobs.slice(0, 50)       // mirror the stock "last 50"
  await hydrateThumbUrls(wsUrl, jobs, onProgress)
  return { base, jobs }
}

function parseJobHistory(jobs) {
  const out = []
  for (const j of jobs || []) {
    // history `filename` may be "NAME.gcode" or "gcodes/NAME.gcode"; make it
    // relative to the gcodes root (strip a leading gcodes/ if present).
    let rel = String(j.filename || j.path || '').replace(/^\//, '')
    if (/^gcodes\//i.test(rel)) rel = rel.replace(/^gcodes\//i, '')
    const name = rel.split('/').pop() || rel
    out.push({
      filename: rel,
      gcodeName: name,
      delPath: rel,
      start: Math.round((j.start_time || 0) * 1000),
      timeSec: j.print_duration || j.duration || 0,
      materialMm: 0,
      finished: j.status === 'complete' ? 1 : 0,
      exists: j.exists != null ? j.exists : true,
      thumbUrl: null,
    })
  }
  return out
}

// ---------- gcode download (3D viewer) ----------
// Moonraker serves the raw bytes over HTTP (there is NO files.read RPC).
// GET http://<host>:7125/server/files/gcodes/<path>  ->  text (or null).
export async function fetchGcode(wsUrl, gcodePath) {
  const rel = String(gcodePath || '').replace(/^\//, '')
  if (!rel) return null
  const u = _fileUrl(wsUrl, rel)
  if (!u) return null
  try { return await _httpText(u) } catch (e) { return null }
}

// ---------- thumbnails (best-effort) ----------
// Two sources, in order:
//   1. server.files.metadata { root:'gcodes', path } -> .thumbnails[] with a
//      real relative_path (this is what Mainsail uses);
//   2. the conventional PrusaSlicer/Moonraker layout  thumb/<stem>/1.png.
// Return a Blob, or null (UI degrades to no image — same as a 404 on stock).
export async function fetchThumbnail(wsUrl, gcodePath) {
  const rel = String(gcodePath || '').replace(/^\//, '')
  const name = rel.split('/').pop() || ''
  const stem = name.replace(/\.gcode$/i, '')
  if (!rel) return null

  // 1) real thumbnail path from the file manager metadata
  //    params = { filename } (relative to the gcodes root); the result's
  //    thumbnails[].relative_path is relative to the gcode's PARENT dir, so
  //    the byte URL is /server/files/gcodes/<rel>/<relative_path>.
  try {
    const md = await rpc(wsUrl, 'server.files.metadata', { filename: rel }, 8000)
    const thumbs = (md && md.thumbnails) || []
    const t = (thumbs.find(x => (x.width || 0) >= 128) || thumbs[0]) || null
    if (t && t.relative_path) {
      // relative_path is e.g. ".thumbs/NAME-100x100.png" — relative to the
      // gcode's PARENT dir (a .thumbs/ folder SIBLING to the gcode), not
      // nested under it.  So the full root-relative path is
      //   <parentDir(rel)>/<relative_path>   ->   gcodes/.thumbs/NAME-*.png
      const parentDir = rel.includes('/') ? rel.slice(0, rel.lastIndexOf('/')) : ''
      const thumbRel = (parentDir ? parentDir + '/' : '') + t.relative_path
      const b = await _httpBlob(
        _base(wsUrl) + '/server/files/gcodes/' + seg(thumbRel),
        'image/png')
      if (b) return b
    }
  } catch (e) { /* try conventional path */ }

  // 2) conventional layout
  const u = _fileUrl(wsUrl, 'thumb/' + stem + '/1.png')
  try {
    const b = await _httpBlob(u, 'image/png')
    if (b) return b
  } catch (e) { /* fall through */ }
  return null
}

// ---------- print control ----------
// server.files.delete_file { path:'gcodes/<rel>' }  (WS-only transport).
export async function delGcode(wsUrl, gcodePath) {
  const rel = String(gcodePath || '').replace(/^\//, '')
  const path = /^gcodes\//i.test(rel) ? rel : 'gcodes/' + rel
  await rpc(wsUrl, 'server.files.delete_file', { path }, 8000)
  return true
}

// printer.print.start { filename }  —  filename is relative to the gcodes root.
export async function startPrint(wsUrl, gcodePath) {
  const rel = String(gcodePath || '').replace(/^\//, '')
  const filename = /^gcodes\//i.test(rel) ? rel.replace(/^gcodes\//i, '') : rel
  await rpc(wsUrl, 'printer.print.start', { filename }, 8000)
  return true
}
