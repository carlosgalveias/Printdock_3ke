// REGRESSION: Ender 3 V3 Neo support (stock Creality WS :9999, model F033).
//
// THE DIFFERENCE (live-captured from a real Neo at 192.168.1.102):
//   * file list arrives as  retGcodeFileInfo2: [ {name, path, file_size,
//     create_time, consumables, timeCost, ...} ]  — an ARRAY of objects,
//     NOT the KE's retGcodeFileInfo.fileInfo colon-string;
//   * historyList entries carry the same field names as the KE;
//   * thumbnails work at /downloads/humbnail/<stem>.png (same as KE);
//   * the Neo fragments large WS messages (browser reassembles — no-op for us).
//
// This drives the REAL UI against a fake NEO socket and asserts:
//   history import works, gcode import merges (no duplicate),
//   timeSec comes from timeCost, materialMm from consumables,
//   thumbUrl is the /downloads/humbnail/ form.
//
// Run: node neo_shape_test.mjs   (needs `npm run build` and `node server.js` running)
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

// ---- real shapes captured from the Neo (trimmed) ----
const NEO_FILE = {
  name: 'Ender-3 V3 Neo_Scraper_PLA_49m42s.gcode',
  path: '/usr/data/printer_data/gcodes/Ender-3 V3 Neo_Scraper_PLA_49m42s.gcode',
  file_size: 2953099, create_time: 1793265680, consumables: 6491,
  material: 'PLA;PLA;PLA;PLA', software: 'Creality',
  thumbnail: '/humbnail/Ender-3 V3 Neo_Scraper_PLA_49m42s.png',
  materialUsed: '6491.53, 0.00, 0.00, 0.00', timeCost: 2982, type: 8,
}
const NEO_JOB = {
  id: 6, filename: NEO_FILE.filename || NEO_FILE.path, size: NEO_FILE.file_size,
  ctime: NEO_FILE.create_time, starttime: 1796654535, totaltime: 920,
  type: 'PLA', materialUsed: NEO_FILE.materialUsed, usagematerial: 769.2,
  startway: 9, usagetime: 731, printfinish: 1,
  thumbnail: '/usr/data/printer_data/gcodes/.thumbs/dummpy.png',
}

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

const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'fc-neo-'))
const ctx = await chromium.launchPersistentContext(profile, { executablePath: EXE, args: ['--no-sandbox'], headless: true })
const page = await ctx.newPage()
await page.addInitScript(s => localStorage.setItem('printdock.v1', s), SEED)

// Fake NEO socket: answers with the retGcodeFileInfo2 ARRAY shape.
await page.addInitScript(([NEO_FILE, NEO_JOB]) => {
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
      if (p.reqGcodeFile) return rep({ retGcodeFileInfo2: [NEO_FILE] })
      if (p.reqHistory) return rep({ historyList: [NEO_JOB] })
      if (p.ReqPrinterPara) return rep({ state: 0, nozzleTemp: '24.0', bedTemp0: '22.0', modelFanPct: 0, caseFanPct: 0, printProgress: 0, printLeftTime: 0, printJobTime: 0, printFileName: '', hostname: 'Ender-3 V3 Neo-69AC', model: 'F033' })
      rep(m)
    }
    close() { this.readyState = 3 }
  }
  globalThis.WebSocket = FakeWS
}, [NEO_FILE, NEO_JOB])
await page.route('**/*', async r => {
  const u = r.request().url()
  if (u.includes('192.168.') || /\.(png|jpe?g|gif|webp)(\?|$)/i.test(u.split('/').pop() || '')) { await r.fulfill({ status: 404, body: '' }); return }
  await r.continue()
})

await page.goto(`http://127.0.0.1:${HTTP}/`, { waitUntil: 'domcontentloaded', timeout: 8000 })
await page.waitForTimeout(900)
await page.waitForFunction(() => {
  const b = document.getElementById('btn-import')
  return b && !b.disabled
}, { timeout: 10000 }).catch(() => {})
await page.waitForTimeout(300)

const readState = () => page.evaluate(() => {
  const s = JSON.parse(localStorage.getItem('printdock.v1'))
  return { n: s.history.length, rows: s.history.map(j => ({ n: j.gcodeName, f: j.fromFile, h: j.fromHistory, t: j.timeSec, mm: j.materialMm, th: j.thumbUrl, dp: j.delPath })) }
})
const tabRows = (tab, box) => page.evaluate(([t, b]) => {
  document.querySelector(`[data-tab="${t}"]`).click()
  return document.querySelectorAll(`${b} .job`).length
}, [tab, box])

// ---------- STEP 1: import HISTORY from the Neo ----------
await page.evaluate(() => document.getElementById('btn-import').click())
await page.waitForFunction(() => {
  const el = document.getElementById('import-status-h')
  return el && /imported|failed/.test(el.textContent)
}, { timeout: 20000 }).catch(() => {})
await page.waitForTimeout(400)

const afterHist = await readState()
check('NEO history import created 1 row', afterHist.n === 1)
check('row flagged fromHistory', afterHist.rows.some(r => r.h === true))
check('HISTORY tab shows the row', (await tabRows('history', '#jobs-h')) === 1)

// ---------- STEP 2: import GCODE (retGcodeFileInfo2 array) ----------
await page.evaluate(() => { document.querySelector('[data-tab="status"]').click() })
await page.waitForTimeout(200)
await page.evaluate(() => document.getElementById('btn-importall').click())
await page.waitForFunction(() => {
  const el = document.getElementById('import-status-g')
  return el && /imported|failed/.test(el.textContent)
}, { timeout: 20000 }).catch(() => {})
await page.waitForTimeout(500)

const afterGcode = await readState()
check('retGcodeFileInfo2 parsed — gcode import added the row (no duplicate)', afterGcode.n === 1)
check('row merged into both tabs (fromFile && fromHistory)',
  afterGcode.rows.some(r => r.f === true && r.h === true))
check('GCODE tab shows the Neo file', (await tabRows('gcode', '#jobs-g')) === 1)

const row = afterGcode.rows[0] || {}
// History ran first and carries MEASURED usage (usagetime/usagematerial);
// the merge deliberately keeps those over the file list's slice estimates.
check('merged row keeps history measured time (731s)', row.t === 731)
check('merged row keeps history measured material (769.2mm)', row.mm === 769.2)
check('thumbUrl uses /downloads/humbnail/ form', typeof row.th === 'string' && row.th.includes('/downloads/humbnail/'))
check('delPath is the full SD path (printprt/deleteprt shape)', row.dp === NEO_FILE.path)

// ---------- STEP 3: gcode-only import (fresh state) proves the Neo parser ----------
// retGcodeFileInfo2 timeCost -> timeSec, consumables -> materialMm.
await page.evaluate(() => {
  const s = JSON.parse(localStorage.getItem('printdock.v1'))
  s.history = []
  localStorage.setItem('printdock.v1', JSON.stringify(s))
})
await page.reload({ waitUntil: 'domcontentloaded', timeout: 8000 })
await page.waitForTimeout(900)
await page.waitForFunction(() => {
  const b = document.getElementById('btn-importall')
  return b && !b.disabled
}, { timeout: 10000 }).catch(() => {})
await page.evaluate(() => document.getElementById('btn-importall').click())
await page.waitForFunction(() => {
  const el = document.getElementById('import-status-g')
  return el && /imported|failed/.test(el.textContent)
}, { timeout: 20000 }).catch(() => {})
await page.waitForTimeout(500)
const solo = (await readState()).rows[0] || {}
check('gcode-only row: timeSec from Neo timeCost (2982)', solo.t === 2982)
check('gcode-only row: materialMm from Neo consumables (6491)', solo.mm === 6491)

await ctx.close()
app.close()
console.log(`\n${pass}/${pass + fail} PASS  (fail=${fail})`)
process.exit(fail ? 1 : 0)
