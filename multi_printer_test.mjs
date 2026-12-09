// E2E: MULTI-PRINTER fleet — chip + sheet, status grid (awake + asleep),
// row badges + filter chips, per-origin play gating, settings list, and the
// read-time migration from the single-printer era. Run: node multi_printer_test.mjs
import { chromium } from 'playwright-core'
import os from 'node:os'
import path from 'node:path'
import fs from 'node:fs'

const EXE = 'C:\\Users\\carlo\\AppData\\Local\\ms-playwright\\chromium-1243\\chrome-win64\\chrome.exe'
const HTTP = +(process.env.PORT || 8302)
const DIST = path.join(process.cwd(), 'dist')

let pass = 0, fail = 0
const ok = m => { pass++; console.log('  PASS  ' + m) }
const bad = m => { fail++; console.log('  FAIL  ' + m) }
const check = (m, cond) => (cond ? ok : bad)(m)

// ---- serve dist ----
const { createServer } = await import('node:http')
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.css': 'text/css' }
const files = {}
for (const f of ['index.html', 'manifest.json', 'sw.js', 'icon-192.png']) {
  try { files['/' + f] = fs.readFileSync(path.join(DIST, f)) } catch {}
}
for (const f of fs.readdirSync(path.join(DIST, 'assets'))) files['/assets/' + f] = fs.readFileSync(path.join(DIST, 'assets', f))
const app = createServer((req, res) => {
  let u = req.url.split('?')[0]
  if (u === '/') u = '/index.html'
  if (files[u]) { res.writeHead(200, { 'content-type': MIME[u.slice(u.lastIndexOf('.'))] || 'application/octet-stream' }); res.end(files[u]); return }
  res.writeHead(404); res.end('')
})
await new Promise(r => app.listen(HTTP, '127.0.0.1', r))

// ---- fake fleet: :9999 answers (idle), :9998 refuses (asleep) ----
const FAKE_WS = () => {
  class FakeWS {
    constructor(url) {
      this.url = String(url)
      if (!this.url.includes(':9999')) throw new Error('ECONNREFUSED')
      this.readyState = 1
      setTimeout(() => { try { this.onopen && this.onopen() } catch (e) {} }, 5)
    }
    send(msg) {
      let m; try { m = JSON.parse(msg) } catch { return }
      if (m && m.method === 'get' && m.params && m.params.ReqPrinterPara) {
        setTimeout(() => { try { this.onmessage && this.onmessage({ data: JSON.stringify({ ok: true, state: 0, printProgress: 0, nozzleTemp: '25', bedTemp0: '24' }) }) } catch (e) {} }, 30)
      }
    }
    close() { this.readyState = 3 }
  }
  globalThis.WebSocket = FakeWS
}

const SEED_MULTI = JSON.stringify({
  filaments: [{ name: 'PLA', price: 20, density: 1.24 }],
  pricePerKwh: 0.25, powerWatts: 300, currency: 'EUR',
  printers: [
    { id: 'p-ke', name: 'KE', url: 'ws://127.0.0.1:9999' },
    { id: 'p-neo', name: 'Neo', url: 'ws://127.0.0.1:9998' },
  ],
  activePrinterId: 'p-ke',
  history: [
    { gcodeName: 'ke_part.gcode', material: 'PLA', materialMm: 50, timeSec: 1000, printer: 'p-ke', fromHistory: true, start: 1758000000, delPath: 'a/ke_part.gcode', filename: 'a/ke_part.gcode' },
    { gcodeName: 'neo_part.gcode', material: 'PLA', materialMm: 30, timeSec: 800, printer: 'p-neo', fromHistory: true, start: 1758000100, delPath: 'b/neo_part.gcode', filename: 'b/neo_part.gcode' },
  ],
  materialOverrides: {},
  calc: { filament: 'PLA', grams: 1000, mm: 0, timeMin: 0, timeH: 4 },
})

const SEED_LEGACY = JSON.stringify({
  filaments: [{ name: 'PLA', price: 20, density: 1.24 }],
  printerUrl: 'ws://192.168.1.103',
  history: [{ gcodeName: 'old.gcode', material: 'PLA', materialMm: 10, timeSec: 100, fromHistory: true, start: 1758000000 }],
})

async function newPage(seed) {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'fc-multi-'))
  const ctx = await chromium.launchPersistentContext(profile, { executablePath: EXE, args: ['--no-sandbox'], headless: true })
  const page = await ctx.newPage()
  page.on('pageerror', e => console.log('PAGEERROR:', e.message))
  await page.addInitScript(s => localStorage.setItem('printdock.v1', s), seed)
  await page.addInitScript(FAKE_WS)
  await page.goto(`http://127.0.0.1:${HTTP}/`, { waitUntil: 'domcontentloaded', timeout: 10000 })
  return { ctx, page }
}

// ================= A) multi-printer fleet =================
{
  const { ctx, page } = await newPage(SEED_MULTI)
  const ev = c => page.evaluate(`(${c})`)
  await page.waitForFunction(() => document.querySelectorAll('.pstat-card').length === 2, null, { timeout: 10000 })

  // chip shows the active printer
  check('chip shows active printer name', (await ev(`document.querySelector('#printer-chip .nm').textContent`)) === 'KE')

  // status grid: KE awake (idle), Neo asleep
  check('status grid shows 2 cards', (await ev(`document.querySelectorAll('.pstat-card').length`)) === 2)
  check('asleep printer rendered as Asleep (not error)', await ev(`!!document.querySelector('.pstat-card.asleep[data-pr="p-neo"]')`))
  await page.waitForFunction(() => !!document.querySelector('.pstat-card[data-pr="p-ke"]:not(.asleep)'), null, { timeout: 10000 })
  check('awake printer rendered live', await ev(`!!document.querySelector('.pstat-card[data-pr="p-ke"]:not(.asleep)')`))

  // sheet: open, switch, chip follows
  await ev(`document.getElementById('printer-chip').click()`)
  await page.waitForFunction(() => !!document.getElementById('pr-sheet'), null, { timeout: 5000 })
  check('sheet lists both printers', (await ev(`document.querySelectorAll('#pr-sheet .pr-sheet-row[data-pid]').length`)) === 2)
  check('sheet has Add printer action', await ev(`!!document.getElementById('pr-sheet-add')`))
  await ev(`document.querySelector('#pr-sheet .pr-sheet-row[data-pid="p-neo"]').click()`)
  await page.waitForFunction(() => document.querySelector('#printer-chip .nm').textContent === 'Neo', null, { timeout: 5000 })
  check('switching printer updates the chip', true)
  check('active printer persisted', (await ev(`JSON.parse(localStorage.getItem('printdock.v1')).activePrinterId`)) === 'p-neo')
  // switch back for the play-gating checks
  await ev(`document.getElementById('printer-chip').click()`)
  await page.waitForFunction(() => !!document.getElementById('pr-sheet'), null, { timeout: 5000 })
  await ev(`document.querySelector('#pr-sheet .pr-sheet-row[data-pid="p-ke"]').click()`)
  await page.waitForTimeout(300)

  // history: badges + filter chips
  await ev(`document.querySelector('nav button[data-tab="history"]').click()`)
  await page.waitForFunction(() => document.querySelectorAll('#jobs-h .job').length === 2, null, { timeout: 6000 })
  check('rows carry printer badges', (await ev(`document.querySelectorAll('#jobs-h .pr-badge').length`)) === 2)
  check('filter chips shown (All + 2 printers)', (await ev(`document.querySelectorAll('#jobs-h .pr-chip-f').length`)) === 3)

  // filter to Neo -> only Neo's row
  await ev(`[...document.querySelectorAll('#jobs-h .pr-chip-f')].find(b => b.dataset.f === 'p-neo').click()`)
  await page.waitForTimeout(200)
  check('filter chip filters to one printer', (await ev(`document.querySelectorAll('#jobs-h .job').length`)) === 1)
  check('filtered row is the Neo one', (await ev(`document.querySelector('#jobs-h .job-name').textContent`)).includes('neo_part'))
  await ev(`[...document.querySelectorAll('#jobs-h .pr-chip-f')].find(b => b.dataset.f === 'all').click()`)
  await page.waitForTimeout(200)

  // play gating: Neo row asleep -> disabled with named title; KE row awake -> enabled
  await page.waitForFunction(() => { const b = document.querySelector('#jobs-h .job-playbtn[data-pr="p-ke"]'); return b && !b.disabled }, null, { timeout: 10000 })
  check('play enabled on awake origin printer', await ev(`!document.querySelector('#jobs-h .job-playbtn[data-pr="p-ke"]').disabled`))
  check('play disabled on asleep origin printer', await ev(`document.querySelector('#jobs-h .job-playbtn[data-pr="p-neo"]').disabled === true`))
  check('disabled play names the asleep printer', (await ev(`document.querySelector('#jobs-h .job-playbtn[data-pr="p-neo"]').title`)).includes('Neo'))

  // settings: printer list
  await ev(`document.getElementById('btn-cog').click()`)
  await page.waitForFunction(() => document.querySelectorAll('.printers-card .prow').length === 2, null, { timeout: 5000 })
  check('settings lists both printers', true)
  check('settings has add-printer button', await ev(`!!document.getElementById('add-printer')`))

  await page.screenshot({ path: 'multi_printer_e2e.png', fullPage: true })
  await ctx.close()
}

// ================= B) migration from the single-printer era =================
{
  const { ctx, page } = await newPage(SEED_LEGACY)
  const ev = c => page.evaluate(`(${c})`)
  await page.waitForFunction(() => {
    const s = JSON.parse(localStorage.getItem('printdock.v1') || '{}')
    return s.printers && s.printers.length === 1 && s.printers[0].url.endsWith(':9999')
  }, null, { timeout: 8000 })
  const st = await ev(`JSON.parse(localStorage.getItem('printdock.v1'))`)
  check('legacy printerUrl migrated to printers[]', Array.isArray(st.printers) && st.printers.length === 1 && st.printers[0].url === 'ws://192.168.1.103:9999')
  check('portless address self-healed to :9999', st.printers[0].url.endsWith(':9999'))
  check('migrated printer is active', st.activePrinterId === st.printers[0].id)
  check('existing rows stamped with the legacy printer', st.history.length === 1 && st.history[0].printer === st.printers[0].id)
  check('printerUrl mirror self-healed too', st.printerUrl === 'ws://192.168.1.103:9999')
  await ctx.close()
}

console.log(`\n${pass}/${pass + fail} PASS  (fail=${fail})`)
app.close()
process.exit(fail ? 1 : 0)
