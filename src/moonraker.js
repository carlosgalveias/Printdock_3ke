// Moonraker / Klipper client — rooted Ender 3 KE.
// Speaks the Moonraker JSON-RPC 2.0 API over WebSocket (default ws://<ip>:7125).
// This is the SAME API Mainsail/Fluidd speak, so it's the stable, supported
// surface (printer.objects.query, printer.print.*, machine.files.*, files.*).
//
// Everything runs over ONE WebSocket connection per call — no separate HTTP
// fetch, so there's no CORS to worry about (the stock 9999 path used HTTP:80
// for gcode/thumbnails; here it's all JSON-RPC).

// ---------- JSON-RPC transport ----------
let __id = 1
function nextId() { return __id++ }

// Open the socket and run ONE JSON-RPC request. Resolves `result`, rejects on
// error/close/timeout. A single connection per call keeps this read-only and
// simple (same shape as the stock client's fetchStatus).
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
    try { ws = new WebSocket(url) } catch (e) { settle(new Error('moonraker: bad url: ' + e)); return }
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

function _host(wsUrl) {
  const s = String(wsUrl || '').trim()
  const u = /^[a-z]+:\/\//i.test(s) ? s : 'ws://' + s
  try { return new URL(u).host.split(':')[0] } catch (e) { return s.replace(/\/.*$/, '').split(':')[0] }
}
function _base(wsUrl) { return 'http://' + _host(wsUrl) + ':80' }

function b64ToBytes(b64) {
  if (typeof Buffer !== 'undefined') return new Uint8Array(Buffer.from(b64, 'base64'))
  const bin = atob(b64)
  const out = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
  return out
}
function bytesToText(bytes) { return new TextDecoder().decode(bytes) }
function concat(u8s) {
  let n = 0
  for (const u of u8s) n += u.length
  const out = new Uint8Array(n)
  let o = 0
  for (const u of u8s) { out.set(u, o); o += u.length }
  return out
}

// ---------- live status ----------
// Query the objects the UI renders. Returns the SAME normalized shape the
// stock client yields, so renderStatus() is untouched:
//   state, printState, printFileName, printProgress, nozzleTemp, bedTemp0,
//   modelFanPct, printJobTime, printLeftTime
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
export async function fetchLibrary(wsUrl, { onProgress } = {}) {
  onProgress && onProgress({ step: 'open' })
  const base = _base(wsUrl)
  let files = []
  try {
    const r = await rpc(wsUrl, 'machine.files.list', { root: 'gcodes' }, 12000)
    const list = (r && r.files) || (Array.isArray(r) ? r : [])
    files = parseFiles(list, base)
  } catch (e) { /* leave empty — UI shows "got 0 files" */ }
  onProgress && onProgress({ step: 'parsed' })
  return { base, files }
}

function parseFiles(list, base) {
  const out = []
  for (const f of list || []) {
    const name = f.name || String(f.path || '').split('/').pop() || ''
    const path = f.path || name
    out.push({
      filename: path,
      gcodeName: name,
      delPath: path,             // machine.files.delete takes "path"
      start: Math.round((f.date || 0) * 1000),
      timeSec: 0,
      materialMm: 0,
      source: 'file',
      thumbUrl: null,            // filled best-effort by fetchThumbnail
    })
  }
  out.sort((a, b) => (b.start || 0) - (a.start || 0))
  return out
}

// "History" = completed jobs (server.job_history). If that object isn't
// enabled, fall back to the SD file list so the tab still shows real data.
export async function fetchHistory(wsUrl, { onProgress } = {}) {
  const base = _base(wsUrl)
  let jobs
  try {
    const r = await rpc(wsUrl, 'server.job_history', {}, 12000)
    jobs = (r && r.jobs) || (Array.isArray(r) ? r : [])
    jobs = parseJobHistory(jobs)
  } catch (e) {
    onProgress && onProgress({ step: 'list' })
    const fl = await fetchLibrary(wsUrl, { onProgress })
    jobs = fl.files.map(j => ({ ...j, finished: 0 }))
  }
  jobs.sort((a, b) => (b.start || 0) - (a.start || 0))
  jobs = jobs.slice(0, 50)       // mirror the stock "last 50"
  return { base, jobs }
}

function parseJobHistory(jobs) {
  const out = []
  for (const j of jobs || []) {
    const fname = j.filename || ''
    out.push({
      filename: fname,
      gcodeName: fname.split('/').pop() || fname,
      start: Math.round((j.start_time || 0) * 1000),
      timeSec: j.duration || 0,
      materialMm: 0,
      finished: (j.state === 'complete' || (j.info && j.info.state === 'complete')) ? 1 : 0,
      thumbUrl: null,
    })
  }
  return out
}

// ---------- gcode download (3D viewer) ----------
// files.read is size-capped by max_read_size (default ~1MB), so read in 1MB
// chunks — the same thing Mainsail's own viewer does. Returns a text string
// (or null).
export async function fetchGcode(wsUrl, gcodePath) {
  const name = String(gcodePath || '').split('/').pop() || ''
  if (!name) return null
  const CHUNK = 1 << 20
  try {
    // size first (so we know how many chunks)
    let size = 0
    try {
      const info = await rpc(wsUrl, 'files.metadata', { filename: name, root: 'gcodes' }, 8000)
      size = (info && info.size) || 0
    } catch (e) { /* unknown size */ }

    if (!size) {
      // small file / no metadata: one-shot read
      const r = await rpc(wsUrl, 'files.read', { filename: name, root: 'gcodes' }, 30000)
      if (r && r.data) return bytesToText(b64ToBytes(r.data))
      return null
    }

    const chunks = []
    for (let off = 0; off < size; off += CHUNK) {
      const end = Math.min(off + CHUNK, size)
      const r = await rpc(wsUrl, 'files.read', { filename: name, root: 'gcodes', start: off, end: end - 1 }, 25000)
      if (!r || !r.data) return null
      chunks.push(b64ToBytes(r.data))
      off = end - 1               // advance past what we read
    }
    return bytesToText(concat(chunks))
  } catch (e) {
    return null
  }
}

// ---------- thumbnails (best-effort) ----------
// Moonraker has no "get thumbnail" RPC; Mainsail serves them under the gcodes
// root. Try the common paths; return null if absent (UI degrades to no image —
// same as a 404 on the stock path).
export async function fetchThumbnail(wsUrl, gcodePath) {
  const name = String(gcodePath || '').split('/').pop() || ''
  const stem = name.replace(/\.gcode$/i, '')
  if (!stem) return null
  const tries = [
    { root: 'gcodes', filename: 'thumb/' + stem + '.png' },
    { root: 'gcodes', filename: stem + '.png' },
  ]
  for (const c of tries) {
    try {
      const r = await rpc(wsUrl, 'files.read', { filename: c.filename, root: c.root }, 8000)
      if (r && r.data) {
        const bytes = b64ToBytes(r.data)
        return new Blob([bytes], { type: 'image/png' })
      }
    } catch (e) { /* try next */ }
  }
  return null
}

// ---------- print control ----------
export async function delGcode(wsUrl, gcodePath) {
  const name = String(gcodePath || '').split('/').pop() || ''
  await rpc(wsUrl, 'machine.files.delete', { filename: name, root: 'gcodes' }, 8000)
  return true
}

export async function startPrint(wsUrl, gcodePath) {
  const name = String(gcodePath || '').split('/').pop() || ''
  await rpc(wsUrl, 'printer.print.start', { filename: name }, 8000)
  return true
}
