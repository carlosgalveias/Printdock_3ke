// E2E: BUSY / PRINTING state.
//   - status image comes from LOCAL STORAGE (data: URL), matched by gcode name,
//     falling back to the most-recent history row — no http:// printer fetch.
//   - while printing: net-pill is red ('printing' class), badge is red ('bad'),
//     and every play button is disabled.
// Fake WS is replaced before app init so statusTick returns state:1.
// The fake derives printFileName from the page URL (?pn=...) — no init args.
// Run: node busy_state_test.mjs
import { chromium } from 'playwright-core'

const EXE = 'C:\\Users\\carlo\\AppData\\Local\\ms-playwright\\chromium-1243\\chrome-win64\\chrome.exe'
const BASE = `http://127.0.0.1:${process.env.PORT || 8099}`

let pass = 0, fail = 0
function check(name, cond) {
  if (cond) { pass++; console.log('PASS', name) }
  else { fail++; console.log('FAIL', name) }
}

const THUMB_A = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUg==A' // most-recent row
const THUMB_B = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUg==B' // matched-by-name row

// history sorted newest-first by the app (b.start - a.start) after import.
const SEED = JSON.stringify({
  history: [
    { gcodeName: 'match.gcode', material: 'PETG', materialMm: 60, timeSec: 3600, filename: 'x/match.gcode', delPath: 'x/match.gcode', source: 'file', start: '2026-09-03T10:00:00Z', thumb: THUMB_B },
    { gcodeName: 'other.gcode', material: 'PLA', materialMm: 40, timeSec: 2400, filename: 'x/other.gcode', delPath: 'x/other.gcode', source: 'file', start: '2026-09-09T10:00:00Z', thumb: THUMB_A },
  ],
  filaments: [
    { name: 'PETG', price: 25, density: 1.27 },
    { name: 'PLA', price: 20, density: 1.24 },
  ],
  printerUrl: 'ws://192.168.1.101:9999',
  currency: 'EUR',
})

async function runScenario(printFileName) {
  const ctx = await chromium.launchPersistentContext('', {
    executablePath: EXE,
    args: ['--no-sandbox', '--allow-insecure-localhost'],
    headless: true,
  })
  const page = await ctx.newPage()
  page.on('console', m => { if (m.type() === 'error') console.log('  [console.error]', m.text().slice(0, 200)) })
  page.on('pageerror', e => console.log('  [pageerror]', String(e).slice(0, 300)))
  await page.addInitScript(s => { localStorage.setItem('printdock.v1', s) }, SEED)
  await page.addInitScript(() => {
    const f = new URLSearchParams(location.search).get('pn') || ''
    const resp = JSON.stringify({ ok: true, state: 1, printState: 'printing', printFileName: f, printProgress: 42, printJobTime: 1200, printLeftTime: 600, nozzleTemp: '210.5', bedTemp0: '60.2', fan: 1, fanCase: 50, modelFanPct: 89, caseFanPct: 0, realTimeSpeed: 100, realTimeFlow: 90 })
    window.__wslog = []
    class FakeWS {
      constructor(url) { this.url = url; this.readyState = 1; this.__t = setTimeout(() => { try { this.onopen && this.onopen() } catch (e) {} }, 5) }
      send(msg) {
        window.__wslog.push(msg)
        try {
          const m = JSON.parse(msg)
          if (m && m.method === 'get' && m.params && m.params.ReqPrinterPara) {
            setTimeout(() => { this.onmessage && this.onmessage({ data: resp }) }, 40)
          }
        } catch (e) {}
      }
      close() { try { clearTimeout(this.__t); this.readyState = 3 } catch (e) {} }
    }
    window.WebSocket = FakeWS
  })
  page.on('dialog', async d => { if (d.type() === 'confirm') await d.accept() })
  await page.goto(BASE + '/index.html?pn=' + encodeURIComponent(printFileName), { waitUntil: 'load', timeout: 20000 })
  // Wait until the fleet card shows PRINTING, then expand it for the detail view.
  await page.waitForFunction(() => document.querySelector('.pstat-card.printing'), null, { timeout: 12000 })
  await page.evaluate(() => document.querySelector('.pstat-card.printing').click())
  await page.waitForFunction(() => {
    const img = document.querySelector('.status-img')
    const st = document.querySelector('.pstat-state')
    return img && img.getAttribute('src') && st && st.classList.contains('printing')
  }, null, { timeout: 12000 })

  const result = await page.evaluate(() => {
    const img = document.querySelector('.status-img')
    const dot = document.querySelector('.pstat-card .fdot')
    const st = document.querySelector('.pstat-state')
    const chip = document.querySelector('#printer-chip .dot')
    const statRows = {}
    document.querySelectorAll('.stat').forEach(rw => {
      const k = (rw.querySelector('.k') && rw.querySelector('.k').textContent || '').trim().replace(/\s+/g, ' ')
      const v = (rw.querySelector('.v') && rw.querySelector('.v').textContent || '').trim()
      statRows[k] = v
    })
    return {
      imgSrc: img ? img.getAttribute('src') : '',
      dotClass: dot ? dot.className : '',
      stateClass: st ? st.className : '',
      chipClass: chip ? chip.className : '',
      wslog: (window.__wslog || []).length,
      nozzle: statRows['nozzle'], bed: statRows['bed'], fans: statRows['part fan'],
    }
  })

  // Open the gcode tab and read the play button disabled state.
  const ev = (code) => page.evaluate(`(${code})`)
  await ev(`[...document.querySelectorAll('nav button')].find(b=>b.dataset.tab==='gcode').click()`)
  await page.waitForFunction(`document.querySelector('#jobs-g .job-playbtn') !== null`, null, { timeout: 6000 })
  const playDisabled = await ev(`document.querySelector('#jobs-g .job-playbtn').disabled ? 1 : 0`)
  const playVis = await ev(`(() => { const b = document.querySelector('#jobs-g .job-playbtn'); const cs = getComputedStyle(b); return { opacity: cs.opacity, cursor: cs.cursor, pe: cs.pointerEvents } })()` )

  await ctx.close()
  return { ...result, playDisabled, playVis }
}

// Scenario A — printFileName matches a history row by NAME (not the most recent).
const A = await runScenario('match.gcode')
check('A: status img comes from LOCAL STORAGE (data:)', A.imgSrc.startsWith('data:'))
check('A: img matches the gcode NAME (match.gcode thumb), not the last row', A.imgSrc === THUMB_B)
check('A: poll actually fired (WS send seen)', A.wslog > 0)
check('A: chip dot shows printing while busy', /print/.test(A.chipClass))
check('A: card dot shows printing (warn)', /print/.test(A.dotClass))
check('A: nozzle temp rounded (no decimals)', A.nozzle && /^\d+ °C$/.test(A.nozzle) && !/\.\d/.test(A.nozzle))
check('A: bed temp rounded (no decimals)', A.bed && /^\d+ °C$/.test(A.bed) && !/\.\d/.test(A.bed))
check('A: part fan from modelFanPct (89%)', A.fans === '89%')
check('A: state labelled printing', /printing/.test(A.stateClass))
check('A: play button disabled while busy', A.playDisabled === 1)
check('A: play button looks disabled (dimmed + not-allowed + no pointer)', A.playDisabled === 1 && parseFloat(A.playVis.opacity) < 1 && A.playVis.cursor === 'not-allowed' && A.playVis.pe === 'none')

// Scenario B — printFileName not in the list → fallback = most-recent history row.
const B = await runScenario('doesnotexist.gcode')
check('B: fallback img is the most-recent history row thumb', B.imgSrc === THUMB_A)
check('B: fallback img still from local storage (data:)', B.imgSrc.startsWith('data:'))

console.log(`\n${pass}/${pass + fail} PASS  (fail=${fail})`)
process.exit(fail ? 1 : 0)
