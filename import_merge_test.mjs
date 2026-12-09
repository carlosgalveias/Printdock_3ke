// REGRESSION: "if I sync from history I can't sync from the gcode".
//
// THE BUG (real, reported by the user): one `source` field per row made the
// History and Gcode tabs mutually exclusive (gcode = source==='file', history =
// source!=='file'), and importAllGcodes() SKIPPED any key already present in
// state.history. So importing history first claimed the row, the gcode import
// skipped it, it never got source:'file', and the Gcode tab stayed empty.
//
// THE FIX: two independent membership flags (fromFile / fromHistory) + a merge
// (not a skip) in the gcode import, so one row can live in both tabs.
//
// This drives the REAL UI against a fake stock Creality socket, and asserts the
// exact sequence that used to fail:
//     import HISTORY first  ->  import GCODE  ->  both tabs populated.
//
// Run: node import_merge_test.mjs
import { chromium } from 'playwright-core'
import http from 'node:http'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const EXE = 'C:\\Users\\carlo\\AppData\\Local\\ms-playwright\\chromium-1243\\chrome-win64\\chrome.exe'
const HTTP = +(process.env.PORT || 8099)
const DIST = path.join(process.cwd(), 'dist')

let pass = 0, fail = 0
const ok = m => { pass++; console.log('  PASS  ' + m) }
const bad = m => { fail++; console.log('  FAIL  ' + m) }
const check = (m, cond) => (cond ? ok : bad)(m)

const GCODE_NAME = 'bench_cube.gcode'
const JOB = { id: 7, filename: GCODE_NAME, starttime: 1758000000, usagetime: 5400, usagematerial: 42.5, printfinish: 1 }
// Creality fileInfo entry:  path:name:size:layer:mtime:mm:thumb
const FILE_INFO = `:${GCODE_NAME}:12000:100:1758000500:42.5:thumb`

// ---- serve the real build ----
const types = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.json': 'application/json', '.png': 'image/png' }
const app = http.createServer((req, res) => {
  let p = decodeURIComponent(req.url.split('?')[0])
  if (p === '/') p = '/index.html'
  const f = path.join(DIST, p)
  if (!f.startsWith(DIST) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.statusCode = 404; res.end(''); return }
  res.setHeader('Content-Type', types[path.extname(f)] || 'application/octet-stream')
  res.end(fs.readFileSync(f))
})
await new Promise(r => app.listen(HTTP, '127.0.0.1', r))

const SEED = JSON.stringify({
  filaments: [{ name: 'PLA', price: 20, density: 1.24 }, { name: 'PETG', price: 25, density: 1.27 }],
  pricePerKwh: 0.25, powerWatts: 300, currency: 'EUR',
  printerUrl: 'ws://127.0.0.1:9999',
  history: [], materialOverrides: {},
  calc: { filament: 'PLA', grams: 1000, mm: 0, timeMin: 0, timeH: 4 },
})

const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'fc-merge-'))
const ctx = await chromium.launchPersistentContext(profile, { executablePath: EXE, args: ['--no-sandbox'], headless: true })
const page = await ctx.newPage()
await page.addInitScript(s => localStorage.setItem('printdock.v1', s), SEED)

// Fake STOCK Creality socket on :9999 — answers reqGcodeFile AND reqHistory.
await page.addInitScript(() => {
  const GCODE = 'bench_cube.gcode'
  const JOB = { id: 7, filename: GCODE, starttime: 1758000000, usagetime: 5400, usagematerial: 42.5, printfinish: 1 }
  const FILE_INFO = ':' + GCODE + ':12000:100:1758000500:42.5:thumb'
  class FakeWS {
    constructor(url) {
      this.url = String(url)
      this.readyState = 1
      setTimeout(() => { try { this.onopen && this.onopen() } catch (e) {} }, 5)
    }
    send(msg) {
      let m
      try { m = JSON.parse(msg) } catch { return }
      const p = (m && m.params) || {}
      const rep = (o) => setTimeout(() => { try { this.onmessage && this.onmessage({ data: JSON.stringify(o) }) } catch (e) {} }, 5)
      if (p.reqGcodeFile) return rep({ retGcodeFileInfo: { fileInfo: FILE_INFO } })
      // NOTE: fetchHistory resolves ONLY when it has seen BOTH a top-level
      // historyList AND retGcodeFileInfo — it does not unwrap retHistoryInfo.
      if (p.reqHistory) return rep({ historyList: [JOB] })
      if (p.reqPrinterPara || p.reqStatus) {
        return rep({ retPrinterPara: { state: 0, nozzleTemp: 25, heatBedTemp: 24, modelFanSpeed: 0, printFile: '', printTotalTime: 0, printCurTime: 0, printCurLeftTime: 0 } })
      }
      rep(m)
    }
    close() { this.readyState = 3 }
  }
  globalThis.WebSocket = FakeWS
})
await page.route('**/*', async r => {
  const u = r.request().url()
  if (u.includes('192.168.') || /\.(png|jpe?g|gif|webp)(\?|$)/i.test(u.split('/').pop() || '')) { await r.fulfill({ status: 404, body: '' }); return }
  await r.continue()
})

await page.goto(`http://127.0.0.1:${HTTP}/`, { waitUntil: 'domcontentloaded', timeout: 8000 })
await page.waitForTimeout(900)
// Import buttons are gated on the live probe reaching the printer.
await page.waitForFunction(() => {
  const b = document.getElementById('btn-import')
  return b && !b.disabled
}, { timeout: 10000 }).catch(() => {})
await page.waitForTimeout(300)

const readState = () => page.evaluate(() => {
  const s = JSON.parse(localStorage.getItem('printdock.v1'))
  return { n: s.history.length, rows: s.history.map(j => ({ n: j.gcodeName, f: j.fromFile, h: j.fromHistory, s: j.source })) }
})
const tabRows = (tab, box) => page.evaluate(([t, b]) => {
  document.querySelector(`[data-tab="${t}"]`).click()
  return document.querySelectorAll(`${b} .job`).length
}, [tab, box])

// ---------- STEP 1: import HISTORY first (the user's order) ----------
await page.evaluate(() => document.getElementById('btn-import').click())
await page.waitForFunction(() => {
  const el = document.getElementById('import-status-h')
  return el && /imported|failed/.test(el.textContent)
}, { timeout: 20000 }).catch(() => {})
await page.waitForTimeout(400)

const afterHist = await readState()
check('history import created 1 row', afterHist.n === 1)
check('row flagged as history (fromHistory)', afterHist.rows.some(r => r.n === GCODE_NAME && r.h === true))
check('GCODE tab empty after history-only import', (await tabRows('gcode', '#jobs-g')) === 0)
check('HISTORY tab shows the row', (await tabRows('history', '#jobs-h')) === 1)

// ---------- STEP 2: import GCODE (the step that used to be a silent no-op) ----------
await page.evaluate(() => { document.querySelector('[data-tab="status"]').click() })
await page.waitForTimeout(200)
await page.evaluate(() => document.getElementById('btn-importall').click())
await page.waitForFunction(() => {
  const el = document.getElementById('import-status-g')
  return el && /imported|failed/.test(el.textContent)
}, { timeout: 20000 }).catch(() => {})
await page.waitForTimeout(500)

const afterGcode = await readState()
check('gcode import did NOT create a duplicate row', afterGcode.n === 1)
check('the SAME row is now in BOTH tabs (fromFile && fromHistory)',
  afterGcode.rows.some(r => r.n === GCODE_NAME && r.f === true && r.h === true))
check('GCODE tab now shows the row (was empty before the fix)', (await tabRows('gcode', '#jobs-g')) === 1)
check('HISTORY tab STILL shows the row', (await tabRows('history', '#jobs-h')) === 1)

// the merged row must still be printable (a real delPath/filename, not a stub)
const printable = await page.evaluate(() => {
  const s = JSON.parse(localStorage.getItem('printdock.v1'))
  const j = s.history[0] || {}
  return { delPath: j.delPath, filename: j.filename, timeSec: j.timeSec }
})
check('merged row keeps a printable path', !!(printable.delPath || printable.filename))
check('merged row kept the measured duration', printable.timeSec === 5400)

await ctx.close()
app.close()
console.log(`\n${pass}/${pass + fail} PASS  (fail=${fail})`)
process.exit(fail ? 1 : 0)
