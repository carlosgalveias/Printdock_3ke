// E2E: play-button layout + print-from (no status dropdown).
// Fresh headless profile, FAKE rows seeded into localStorage BEFORE the app
// runs (addInitScript), real build from the 8099 server. The in-page
// WebSocket is replaced by a capture so startPrint resolves and we can assert
// the exact `printprt:` wire format. Run: node status_tab_test.mjs
import { chromium } from 'playwright-core'

const EXE = 'C:\\Users\\carlo\\AppData\\Local\\ms-playwright\\chromium-1243\\chrome-win64\\chrome.exe'
const BASE = `http://127.0.0.1:${process.env.PORT || 8099}`

let pass = 0, fail = 0
function check(name, cond) {
  if (cond) { pass++; console.log('PASS', name) }
  else { fail++; console.log('FAIL', name) }
}

const SEED = JSON.stringify({
  // ONE master array: history = no source, gcode = source:'file'
  history: [
    { gcodeName: 'a.gcode', material: 'PETG', materialMm: 60, timeSec: 3600, filename: 'test/a.gcode', delPath: 'test/a.gcode', start: '2026-09-01T10:00:00Z' },
    { gcodeName: 'b.gcode', material: 'PLA',  materialMm: 40, timeSec: 2400, filename: 'test/b.gcode', delPath: 'test/b.gcode', start: '2026-09-02T10:00:00Z' },
    { gcodeName: 'g1.gcode', material: '', materialMm: 30, timeSec: 1800, filename: 'gcode/g1.gcode', delPath: 'gcode/g1.gcode', source: 'file', start: '2026-09-03T10:00:00Z' },
    { gcodeName: 'g2.gcode', material: '', materialMm: 20, timeSec: 1200, filename: 'gcode/g2.gcode', delPath: 'gcode/g2.gcode', source: 'file', start: '2026-09-04T10:00:00Z' },
  ],
  filaments: [
    { name: 'PETG', price: 25, density: 1.27 },
    { name: 'PLA',  price: 20, density: 1.24 },
  ],
  printerUrl: 'ws://192.168.1.101:9999',
  currency: 'EUR',
})

const ctx = await chromium.launchPersistentContext('', {
  executablePath: EXE,
  args: ['--no-sandbox', '--allow-insecure-localhost'],
  headless: true,
})
const page = await ctx.newPage()

// 1) seed localStorage before app init
await page.addInitScript(s => { localStorage.setItem('printdock.v1', s) }, SEED)
// 2) capture the in-page WebSocket (startPrint + fetchStatus) before the app runs
await page.addInitScript(() => {
  const sent = []
  window.__print_sent = sent
  class FakeWS {
    constructor(url) { this.url = url; this.readyState = 1; this.__t = setTimeout(() => { try { this.onopen && this.onopen() } catch (e) {} }, 5) }
    send(msg) {
      try {
        const m = JSON.parse(msg)
        if (m && m.method === 'get' && m.params && m.params.ReqPrinterPara) {
          setTimeout(() => { this.onmessage && this.onmessage({ data: JSON.stringify({ ok: true, state: 4, printState: '', printProgress: 0, printJobTime: 0, printLeftTime: 0, nozzleTemp: '23.1', bedTemp0: '23.0', fan: 0, fanCase: 0, realTimeSpeed: 100, realTimeFlow: 100 }) }) }, 40)
        } else if (m && m.method === 'set' && m.params && m.params.opGcodeFile) {
          sent.push(m.params.opGcodeFile)
        }
      } catch (e) {}
    }
    close() { try { clearTimeout(this.__t); this.readyState = 3 } catch (e) {} }
  }
  window.WebSocket = FakeWS
})

// auto-accept confirm() (sendToPrinter) and any alert
page.on('dialog', async d => { if (d.type() === 'confirm') await d.accept() })

await page.goto(BASE + '/index.html', { waitUntil: 'load', timeout: 20000 })
// The default tab is Status; the Gcode list is only rendered after we click it.
await page.waitForFunction(() => document.querySelector('nav button[data-tab="gcode"]'), { timeout: 8000 })

const ev = (code) => page.evaluate(`(${code})`)
const setTab = async (name) => {
  await ev(`[...document.querySelectorAll('nav button')].find(b=>b.dataset.tab==='${name}').click()`)
  await page.waitForFunction(`document.getElementById('view-${name}').classList.contains('on')`, null, { timeout: 5000 })
  // For the jobs tabs, wait for the rows to actually render
  if (name === 'gcode' || name === 'history') {
    const id = name === 'gcode' ? '#jobs-g .job' : '#jobs-h .job'
    await page.waitForFunction(`document.querySelector('${id}') !== null`, null, { timeout: 6000 })
  }
}

// ---------- status tab is the default ----------
check('status tab is default on load', await ev(`document.getElementById('view-status').classList.contains('on') ? 1 : 0`))

// ---------- Gcode tab: card = image + (play, sel) below it, aligned to last info line ----------
await setTab('gcode')
const gcodeLayout = await ev(`(function(){
  const rows=[...document.querySelectorAll('#jobs-g .job')]
  if (rows.length!==2) return 'rows '+rows.length
  const r0=rows[0]
  const left=r0.querySelector('.job-left')
  const img=r0.querySelector('.job-img')
  const actions=r0.querySelector('.job-actions')
  const play=r0.querySelector('.job-playbtn')
  const sel=r0.querySelector('.sel-box')
  const cost=r0.querySelector('.job-cost')
  if(!left||!img||!actions||!play||!sel) return 'missing parts'
  const ir=img.getBoundingClientRect()
  const ar=actions.getBoundingClientRect()
  const cr=cost.getBoundingClientRect()
  const pr=play.getBoundingClientRect()
  const sr=sel.getBoundingClientRect()
  // sel: left edge aligned to the image's left edge
  if (Math.abs(sr.left - ir.left) > 2) return 'sel left not aligned to img left'
  // play: right edge aligned to the image's right edge
  if (Math.abs(pr.right - ir.right) > 2) return 'play right not aligned to img right'
  // below the image, on the cost line
  if (!(ar.top >= ir.bottom - 1)) return 'actions not below image'
  if (Math.abs(ar.top - cr.top) > 8) return 'actions not aligned to cost line'
  // sel first, play after
  if (pr.left < sr.left) return 'play not after sel'
  return 1
})()`)
check('gcode card: play+select on last info line, below image', gcodeLayout === 1)

// ---------- History tab: same card, play present, NO sel box ----------
await setTab('history')
const histLayout = await ev(`(function(){
  const rows=[...document.querySelectorAll('#jobs-h .job')]
  if(!rows.length) return 'no history rows'
  const r0=rows[0]
  const play=r0.querySelector('.job-playbtn')
  const sel=r0.querySelector('.sel-box')
  if(!play) return 'no play'
  if(sel) return 'sel should be gcode only'
  return 1
})()`)
check('history card: play present, no sel', histLayout === 1)

// ---------- gcode tab: play click sends the exact printprt:<path> ----------
await setTab('gcode')
await page.evaluate(() => { window.__print_sent.length = 0 })
const g1Btn = await page.$('#jobs-g .job-playbtn[data-nm="g1.gcode"]')
check('g1.gcode play button present', !!g1Btn)
if (g1Btn) {
  // the play button unlocks once the first fleet poll answers (fake WS)
  await page.waitForFunction(() => { const b = document.querySelector('#jobs-g .job-playbtn[data-nm="g1.gcode"]'); return b && !b.disabled }, null, { timeout: 10000 })
  await g1Btn.click()
  await page.waitForFunction(() => window.__print_sent.length >= 1, null, { timeout: 6000 })
  const sent = await ev(`window.__print_sent[0]`)
  check('g1 play sent printprt:gcode/g1.gcode', typeof sent === 'string' && sent.startsWith('printprt:gcode/g1.gcode'))
}

// ---------- status tab: fleet card, not printing ----------
// The play click schedules a re-poll (~1.5s); by now the fake WS has
// answered with state:4 so the Status card has flipped out of printing.
await page.waitForFunction('!!document.querySelector(".pstat-card")', null, { timeout: 12000 })
await setTab('status')
const noDropdown = await ev(`!document.getElementById('status-pick') && !document.getElementById('btn-print')`)
check('status card: dropdown removed', !!noDropdown)
const notPrinting = await ev(`!!document.querySelector('.pstat-card') && !document.querySelector('.pstat-card.printing')`)
check('status card: printer card shown, not printing', notPrinting)

// ---------- screenshot of the new gcode card layout ----------
await setTab('gcode')
await page.waitForTimeout(300)
await page.screenshot({ path: 'status_e2e_gcode.png', fullPage: true })

console.log(`\n${pass}/${pass + fail} PASS  (fail=${fail})`)
await ctx.close()
process.exit(fail ? 1 : 0)
