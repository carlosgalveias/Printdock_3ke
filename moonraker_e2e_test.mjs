// E2E: MOONRAKER path — auto-detect routes to Moonraker when :9999 is dead.
// Drives the REAL UI against a port-branched fake WebSocket:
//   :9999  -> REFUSED (no open, error)      [the stock Creality port, dead]
//   :7125  -> Moonraker JSON-RPC            [printer.objects.query / printer.print.start]
// This is EXACTLY a rooted Ender 3 KE. Proves, end to end, that one APK + one
// UI works on both:
//   detect() falls through 9999 -> 7125, fetchStatus talks JSON-RPC (NOT the
//   Creality ReqPrinterPara text), normalizeStatus maps the objects to the
//   rendered card, and play routes to printer.print.start (NOT printprt:).
// Run: node moonraker_e2e_test.mjs
import { chromium } from 'playwright-core'

const EXE = 'C:\\Users\\carlo\\AppData\\Local\\ms-playwright\\chromium-1243\\chrome-win64\\chrome.exe'
const BASE = 'http://127.0.0.1:8099'

let pass = 0, fail = 0
function check(name, cond) {
  if (cond) { pass++; console.log('PASS', name) }
  else { fail++; console.log('FAIL', name) }
}

// User's stored URL is the STOCK default (:9999). On a rooted KE that port is
// dead; the adapter must derive :7125 from the SAME host and use it.
const SEED = JSON.stringify({
  history: [
    { gcodeName: 'g1.gcode', material: '', materialMm: 30, timeSec: 1800, filename: 'gcode/g1.gcode', delPath: 'gcode/g1.gcode', source: 'file', printer: 'p1', start: 1758000000000 },
  ],
  filaments: [{ name: 'PETG', price: 25, density: 1.27 }],
  printers: [{ id: 'p1', name: 'Rooted', url: 'ws://192.168.1.101:9999' }],
  activePrinterId: 'p1',
  currency: 'EUR',
})

const ctx = await chromium.launchPersistentContext('', {
  executablePath: EXE,
  args: ['--no-sandbox', '--allow-insecure-localhost'],
  headless: true,
})
const page = await ctx.newPage()

await page.addInitScript(s => { localStorage.setItem('printdock.v1', s) }, SEED)
// Port-branched fake WS: 9999 = dead stock, 7125 = live Moonraker JSON-RPC.
// The object state is mutable so we can assert BOTH the printing render and
// the idle play path without reloading.
await page.addInitScript(() => {
  window.__mr_sent = []
  window.__mr_printing = true
  window.__setMrPrinting = (b) => { window.__mr_printing = b }
  class FakeWS {
    constructor(url) {
      this.url = String(url)
      const port = (this.url.split(':').pop() || '').replace(/\/.*$/, '')
      if (port === '7125') {
        this.readyState = 1
        this.__t = setTimeout(() => { try { this.onopen && this.onopen() } catch (e) {} }, 5)
      } else {
        // :9999 — stock port, DEAD on a rooted machine: never opens, errors out.
        this.readyState = 0
        this.__t = setTimeout(() => { try { this.onerror && this.onerror({}) } catch (e) {} }, 5)
      }
    }
    send(msg) {
      try {
        const m = JSON.parse(msg)
        if (!m || !m.method) return
        window.__mr_sent.push(m.method)
        const id = m.id
        // Only the Moonraker JSON-RPC methods exist here. (Creality text —
        // ReqPrinterPara / printprt — is NOT handled: it would stay pending.)
        if (m.method === 'printer.objects.query') {
          setTimeout(() => {
            const on = window.__mr_printing
            this.onmessage && this.onmessage({ data: JSON.stringify({ jsonrpc: '2.0', id, result: {
              print_stats: { status: { state: on ? 'printing' : 'standby', filename: on ? 'moon.gcode' : '' }, subscribers: 1 },
              extruder: { status: { temperature: 210.4 }, subscribers: 1 },
              heater_bed: { status: { temperature: 60.2 }, subscribers: 1 },
              fan: { status: { speed: on ? 0.89 : 0 }, subscribers: 1 },
              virtual_sdcard: { status: { progress: on ? 0.42 : 0, print_time: on ? 1200 : 0, print_time_left: on ? 600 : 0, is_active: on }, subscribers: 1 },
              webhooks: { status: { state: 'ready' }, subscribers: 1 },
            } }) })
          }, 40)
        } else if (m.method === 'printer.print.start') {
          setTimeout(() => { this.onmessage && this.onmessage({ data: JSON.stringify({ jsonrpc: '2.0', id, result: null }) }) }, 40)
        }
      } catch (e) {}
    }
    close() { try { clearTimeout(this.__t); this.readyState = 3 } catch (e) {} }
  }
  window.WebSocket = FakeWS
})

page.on('dialog', async d => { if (d.type() === 'confirm') await d.accept() })

await page.goto(BASE + '/index.html', { waitUntil: 'load', timeout: 20000 })
// The status card must reach the PRINTING view — but ONLY if auto-detect fell
// through the dead :9999 and talked Moonraker on :7125.
await page.waitForFunction(() => {
  const st = document.querySelector('.pstat-state')
  return st && st.classList.contains('printing')
}, null, { timeout: 15000 })
// stats (.stat rows) live in the EXPANDED card — tap to expand
await page.evaluate(`document.querySelector('.pstat-card').click()`)
await page.waitForFunction(() => !!document.querySelector('.pstat-card.expanded .stat'), null, { timeout: 6000 })

const card = await page.evaluate(() => {
  const statRows = {}
  document.querySelectorAll('.stat').forEach(rw => {
    const k = (rw.querySelector('.k') && rw.querySelector('.k').textContent || '').trim().replace(/\s+/g, ' ')
    const v = (rw.querySelector('.v') && rw.querySelector('.v').textContent || '').trim()
    statRows[k.toLowerCase()] = v
  })
  const st = document.querySelector('.pstat-state')
  return {
    stateClass: st ? st.className : '',
    nozzle: statRows['nozzle'], bed: statRows['bed'], part: statRows['part fan'],
    sent: (window.__mr_sent || []).slice(),
  }
})

// ---- auto-detect + Moonraker normalization rendered into the same UI ----
check('auto-detect reached Moonraker (card is printing)', /printing/.test(card.stateClass))
check('nozzle mapped from extruder.temperature (210.4 -> 210 °C)', card.nozzle === '210 °C')
check('bed mapped from heater_bed.temperature (60.2 -> 60 °C)', card.bed === '60 °C')
check('part fan mapped from fan.speed (0.89 -> 89%)', card.part === '89%')
// ---- it spoke JSON-RPC, NOT the Creality text protocol ----
check('sent printer.objects.query (JSON-RPC)', card.sent.includes('printer.objects.query'))
check('did NOT send Creality ReqPrinterPara', !card.sent.some(m => m === 'get'))

// ---- go IDLE so play buttons enable, then prove play -> printer.print.start ----
await page.evaluate('window.__setMrPrinting(false)')
await page.waitForFunction(() => {
  const c = document.querySelector('.pstat-card')
  return c && c.classList.contains('idle') && !c.classList.contains('asleep')
}, null, { timeout: 15000 })
await page.evaluate(`[...document.querySelectorAll('nav button')].find(b=>b.dataset.tab==='gcode').click()`)
await page.waitForFunction(`document.querySelector('#jobs-g .job-playbtn') !== null`, null, { timeout: 6000 })
const playBtn = await page.$('#jobs-g .job-playbtn')
check('gcode play button present (idle)', !!playBtn)
if (playBtn) {
  const enabled = await playBtn.evaluate('this.disabled ? 0 : 1')
  check('play button enabled while idle', enabled === 1)
  await playBtn.click()
  await page.waitForFunction(() => (window.__mr_sent || []).some(m => m === 'printer.print.start'), null, { timeout: 8000 })
  const sent = await page.evaluate('window.__mr_sent')
  check('play sent printer.print.start (JSON-RPC)', sent.includes('printer.print.start'))
  check('play did NOT send printprt: (Creality)', !sent.some(m => String(m).startsWith('printprt')))
}

console.log(`\n${pass}/${pass + fail} PASS  (fail=${fail})`)
await ctx.close()
process.exit(fail ? 1 : 0)
