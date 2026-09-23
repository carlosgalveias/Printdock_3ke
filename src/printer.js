// Ender 3 KE print-history client.
// Talks to the Creality WS control socket (default ws://<ip>:9999) and pulls
// reqHistory (last 50 jobs) + reqGcodeFile (file list). Pure read-only.
//
// The socket is a push socket: it also streams unsolicited temperature
// updates, so we wait for the two *named* response shapes instead of assuming
// an order:  {historyList:[...]}  and  {retGcodeFileInfo:...}.

function _hostOfRaw(wsUrl) {
  const u = new URL(wsUrl)
  return u.host.split(':')[0]
}

export function hostOf(wsUrl) {
  return _hostOfRaw(wsUrl)
}

export function baseFromWs(wsUrl) {
  // ws://192.168.1.101:9999 -> http://192.168.1.101
  return `http://${_hostOfRaw(wsUrl)}:80`
}

export function thumbUrl(base, gcodePath) {
  // gcodePath like /usr/data/printer_data/gcodes/NAME.gcode  ->  basename
  const p = String(gcodePath || '').replace(/\\/g, '/')
  const name = p.split('/').pop() || ''
  if (!name) return null
  const stem = name.replace(/\.gcode$/i, '')
  return `${base}/downloads/humbnail/${stem}.png`
}

// Pull the raw gcode for one file from the printer (served over HTTP:80,
// CORS *). Returns a text string (or null). The file can be many MB.
export function gcodeUrl(base, gcodePath) {
  const p = String(gcodePath || '').replace(/\\/g, '/')
  const name = p.split('/').pop() || ''
  return name ? `${base}/downloads/gcode/${name}` : null
}

export async function fetchGcode(base, gcodePath) {
  const u = gcodeUrl(base, gcodePath)
  if (!u) return null
  try {
    const r = await fetch(u, { mode: 'cors' })
    if (!r.ok) return null
    return await r.text()
  } catch (e) {
    return null
  }
}

// Liveness check: open the control socket and resolve on a clean open.
// No data request is sent — the socket accepting a connection proves the
// printer is reachable on the LAN (it's a push socket, same one Import uses).
// Resolves false on error/close-before-open/timeout. Read-only.
export function probePrinter(wsUrl, timeout = 5000) {
  return new Promise((resolve) => {
    let settled = false, ws, timer
    const url = wsUrl.startsWith('ws') ? wsUrl : 'ws://' + wsUrl
    const settle = (ok) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      try { ws && ws.close() } catch (e) {}
      resolve(ok)
    }
    try { ws = new WebSocket(url) } catch (e) { settle(false); return }
    timer = setTimeout(() => settle(false), timeout)
    ws.onopen = () => settle(true)
    ws.onerror = () => settle(false)
    ws.onclose = () => settle(false)
  })
}

// Delete a gcode file FROM THE PRINTER'S SD CARD.
// Mirrors the firmware's own File Manager:  method:"set"  params:{opGcodeFile:"deleteprt:<path>/<name>"}
// gcodePath is the SD path (e.g. /usr/data/printer_data/gcodes/NAME.gcode).
// The KE firmware never returns a retGcodeFileOp ack for deleteprt (probed:
// only unsolicited telemetry comes back), so this is fire-and-forget: open,
// send, give the firmware ~700 ms to process it, close. Callers verify the
// result by re-listing the SD (reqGcodeFile) after a batch.
export async function delGcode(wsUrl, gcodePath) {
  const url = wsUrl.startsWith('ws') ? wsUrl : 'ws://' + wsUrl
  const ws = new WebSocket(url)
  await new Promise((resolve, rej) => {
    const timer = setTimeout(() => { try { ws.close() } catch { } ; rej(new Error('delete: timed out')) }, 8000)
    ws.onerror = () => { clearTimeout(timer); rej(new Error('delete: socket error (CORS/host/port)')) }
    ws.onopen = () => {
      ws.send(JSON.stringify({ method: 'set', params: { opGcodeFile: 'deleteprt:' + gcodePath } }))
      // settle time for the firmware to process the delete before we hang up
      setTimeout(() => { clearTimeout(timer); resolve() }, 700)
    }
  })
  try { ws.close() } catch { }
  return true
}

// Poll the LIVE print state (ReqPrinterPara:1) — the same request the printer's
// own web UI polls every second. Read-only. Resolves the state object
// ({state, printState, printProgress, nozzleTemp, bedTemp0, fan, fanCase,
//  printJobTime, printLeftTime, ...}) or rejects (not reachable / no reply).
export async function fetchStatus(wsUrl, timeout = 6000) {
  const url = wsUrl.startsWith('ws') ? wsUrl : 'ws://' + wsUrl
  const ws = new WebSocket(url)
  let settled = false
  const done = new Promise((resolve, reject) => {
    const t = setTimeout(() => { try { ws.close() } catch { } ; reject(new Error('status: timed out')) }, timeout)
    ws.onerror = () => { if (!settled) { settled = true; clearTimeout(t); reject(new Error('status: socket error (CORS/host/port)')) } }
    ws.onclose = () => { if (!settled) { settled = true; clearTimeout(t); reject(new Error('status: socket closed')) } }
    ws.onopen = () => { ws.send(JSON.stringify({ method: 'get', params: { ReqPrinterPara: 1 } })) }
    ws.onmessage = ev => {
      let m
      try { m = typeof ev.data === 'string' ? JSON.parse(ev.data) : ev.data } catch { return }
      if (!m || typeof m !== 'object') return
      // the named response carries the live state (also arrives as push telemetry)
      if (m.state !== undefined || m.printState !== undefined) {
        if (settled) return
        settled = true
        clearTimeout(t)
        try { ws.close() } catch { }
        resolve(m)
      }
    }
  })
  const r = await done
  try { ws.close() } catch { }
  return r
}

// Start a print on the printer (a REAL print — confirm with the user first).
// Mirrors the firmware's own File Manager:  method:"set"  params:{opGcodeFile:"printprt:<path>/<name>"}.
// gcodePath is the full SD path (path + '/' + name) — the same shape our rows
// keep as delPath/filename. Fire-and-forget like delGcode: open, send, settle,
// close. The live state (state:1) shows up on the next ReqPrinterPara poll.
export async function startPrint(wsUrl, gcodePath) {
  const url = wsUrl.startsWith('ws') ? wsUrl : 'ws://' + wsUrl
  const ws = new WebSocket(url)
  await new Promise((resolve, rej) => {
    const timer = setTimeout(() => { try { ws.close() } catch { } ; rej(new Error('print: timed out')) }, 8000)
    ws.onerror = () => { clearTimeout(timer); rej(new Error('print: socket error (CORS/host/port)')) }
    ws.onopen = () => {
      ws.send(JSON.stringify({ method: 'set', params: { opGcodeFile: 'printprt:' + gcodePath } }))
      // give the firmware a moment to arm the print before we hang up
      setTimeout(() => { clearTimeout(timer); resolve() }, 700)
    }
  })
  try { ws.close() } catch { }
  return true
}

// Fetch one print's thumbnail PNG. Returns a Blob or null.
export async function fetchThumbnail(base, gcodePath) {
  const u = thumbUrl(base, gcodePath)
  if (!u) return null
  try {
    const r = await fetch(u, { mode: 'cors' })
    if (!r.ok) return null
    const b = await r.blob()
    return b.type.startsWith('image/') ? b : null
  } catch (e) {
    return null
  }
}

const waitFor = (ms, label) => new Promise((_, rej) =>
  setTimeout(() => rej(new Error(label + ': timed out')), ms))

// Pull the FULL gcode library from the SD (all files, not just history's 50).
// Each fileInfo entry is: path : name : size(bytes) : layer(mm) : mtime : mm : thumb
export async function fetchLibrary(wsUrl, { onProgress } = {}) {
  const url = wsUrl.startsWith('ws') ? wsUrl : 'ws://' + wsUrl
  const base = baseFromWs(url)
  const ws = new WebSocket(url)
  let fileMsg = null
  const done = new Promise((res, rej) => {
    ws.onopen = () => {
      onProgress && onProgress({ step: 'open' })
      ws.send(JSON.stringify({ method: 'get', params: { reqGcodeFile: 1 } }))
    }
    ws.onerror = () => rej(new Error('WebSocket error (CORS/host/port)'))
    ws.onclose = () => { if (!fileMsg) rej(new Error('socket closed')) }
    ws.onmessage = e => {
      let m
      try { m = typeof e.data === 'string' ? JSON.parse(e.data) : e.data } catch { return }
      if (!m || typeof m !== 'object') return
      if (m.retGcodeFileInfo) { fileMsg = m.retGcodeFileInfo; onProgress && onProgress({ step: 'parsed' }); res() }
    }
  })
  try { await Promise.race([done, waitFor(12000, 'printer')]) } finally { try { ws.close() } catch {} }
  const files = parseFileList(fileMsg || {}, base)
  return { base, files }
}

function parseFileList(fi, base) {
  const out = []
  for (const e of (fi.fileInfo || '').split(';')) {
    if (!e) continue
    const p = e.split(':')
    if (p.length < 7) continue
    const [path, name, size, layer, mtime, mm, thumb] = p
    out.push({
      filename: (path ? path + '/' : '') + name,
      gcodeName: name,
      delPath: path ? path + '/' + name : name, // printer path for deleteprt (see delGcode)
      start: +mtime || 0,
      timeSec: 0,          // filled by caller (parsed from filename)
      materialMm: +mm || 0,
      source: 'file',
      thumbUrl: thumbUrl(base, path + '/' + name),
    })
  }
  out.sort((a, b) => (b.start || 0) - (a.start || 0))
  return out
}

// Connect to the Creality socket and pull history + file list.
export async function fetchHistory(wsUrl, { onProgress } = {}) {
  const url = wsUrl.startsWith('ws') ? wsUrl : 'ws://' + wsUrl
  const base = baseFromWs(url)
  const ws = new WebSocket(url)
  const results = { history: null, files: null }

  const done = new Promise((res, rej) => {
    ws.onopen = () => {
      onProgress && onProgress({ step: 'open' })
      ws.send(JSON.stringify({ method: 'get', params: { reqHistory: 1 } }))
      ws.send(JSON.stringify({ method: 'get', params: { reqGcodeFile: 1 } }))
    }
    ws.onerror = () => rej(new Error('WebSocket error (CORS/host/port)'))
    ws.onclose = () => { if (!results.history) rej(new Error('socket closed')) }
    ws.onmessage = e => {
      let m
      try { m = typeof e.data === 'string' ? JSON.parse(e.data) : e.data }
      catch { return }
      if (!m || typeof m !== 'object') return
      if (Array.isArray(m.historyList) && !results.history) results.history = m
      if (m.retGcodeFileInfo && !results.files) results.files = m
      if (results.history && results.files) {
        onProgress && onProgress({ step: 'parsed' })
        res()
      }
    }
  })

  try {
    await Promise.race([done, waitFor(12000, 'printer')])
  } finally {
    try { ws.close() } catch {}
  }
  const jobs = parseJobs(results.history || {}, base)
  return { base, jobs, fileCount: results.files?.retGcodeFileInfo?.totalNum || 0 }
}

function parseJobs(h, base) {
  const jobs = []
  for (const it of (h.historyList) || []) {
    jobs.push({
      id: it.id,
      filename: it.filename || '',
      gcodeName: (it.filename || '').split('/').pop() || '',
      start: it.starttime || 0,
      timeSec: it.usagetime || 0,
      materialMm: it.usagematerial || 0,
      finished: it.printfinish ? 1 : 0,
      thumbUrl: thumbUrl(base, it.filename),
    })
  }
  // newest first
  jobs.sort((a, b) => (b.start || 0) - (a.start || 0))
  return jobs
}
