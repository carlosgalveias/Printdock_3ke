// E2E: Groups tab — separate tab for aggregated multi-part groups.
// Fresh headless profile, FAKE rows seeded into localStorage, UI driven through
// the real DOM. Loads the REAL build from the local 8099 server; only printer
// / image requests are stubbed 404. Run: node groups_tab_test.mjs
import { chromium } from 'playwright-core'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const BASE = `http://127.0.0.1:${process.env.PORT || 8099}/`
let pass = 0, fail = 0
const ok = m => { pass++; console.log('  PASS  ' + m) }
const bad = m => { fail++; console.log('  FAIL  ' + m) }
const check = (m, cond) => (cond ? ok : bad)(m)

const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'fc-groups-e2e-'))

// 3 measured-history rows (no source) + 1 gcode-library row (source:'file').
const FAKE_ROWS = [
  { gcodeName: 'A_PETG_12h00m.gcode', material: 'PETG', materialMm: 80, timeSec: 43200, group: '', qty: 2, start: 1758000000, delPath: '/usr/data/printer_data/gcodes/A_PETG_12h00m.gcode' },
  { gcodeName: 'B_PLA_10h00m.gcode', material: 'PLA', materialMm: 50, timeSec: 36000, group: '', qty: 1, start: 1758000100 },
  { gcodeName: 'C_ABS_8h00m.gcode', material: 'ABS', materialMm: 30, timeSec: 28800, group: '', qty: 1, start: 1758000200 },
  { gcodeName: 'D_ABS_FILE_6h00m.gcode', material: 'ABS', materialMm: 20, timeSec: 21600, group: '', qty: 1, source: 'file', start: 1758000300 },
]
// default state (mirrors state.js) with the FAKE rows
const SEED = {
  filaments: [
    { name: 'PLA', price: 20, density: 1.24 }, { name: 'PETG', price: 25, density: 1.27 },
    { name: 'TPU', price: 35, density: 1.21 }, { name: 'ABS', price: 22, density: 1.04 },
    { name: 'PP', price: 30, density: 0.91 }, { name: 'Nylon (PA)', price: 45, density: 1.14 },
  ],
  pricePerKwh: 0.25, powerWatts: 300, currency: 'EUR',
  printerUrl: 'ws://192.168.1.101:9999',
  history: FAKE_ROWS, materialOverrides: {},
  calc: { filament: 'PETG', grams: 1000, mm: 0, timeMin: 0, timeH: 4 },
}

const browser = await chromium.launchPersistentContext(profile, { headless: true, executablePath: 'C:/Users/carlo/AppData/Local/ms-playwright/chromium-1243/chrome-win64/chrome.exe' })
const page = await browser.newPage()

// Stub only printer + image bytes (app must run fully from the local server)
await page.route('**/*', async r => {
  const u = r.request().url()
  if (u.includes('192.168.') || /\.(png|jpe?g|gif|webp)(\?|$)/i.test(u.split('/').pop() || '')) {
    await r.fulfill({ status: 404, body: '' })
    return
  }
  await r.continue()
})
await page.addInitScript(s => { localStorage.setItem('printdock.v1', s) }, JSON.stringify(SEED))
// Fake WS so the fleet poll answers (state 0 = idle): play buttons unlock,
// exactly like on a reachable printer (the print-confirm regression needs them).
await page.addInitScript(() => {
  class FakeWS {
    constructor(url) { this.url = url; this.readyState = 1; this.__t = setTimeout(() => { try { this.onopen && this.onopen() } catch (e) {} }, 5) }
    send(msg) {
      try {
        const m = JSON.parse(msg)
        if (m && m.method === 'get' && m.params && m.params.ReqPrinterPara) {
          setTimeout(() => { this.onmessage && this.onmessage({ data: JSON.stringify({ ok: true, state: 0, printProgress: 0, nozzleTemp: '23', bedTemp0: '23' }) }) }, 30)
        }
      } catch (e) {}
    }
    close() { try { clearTimeout(this.__t); this.readyState = 3 } catch (e) {} }
  }
  window.WebSocket = FakeWS
})

// New-group prompt answers: 1st -> 'NewGrp'; confirm() calls are counted
// (the group play-button regression check asserts one fired).
let promptCalls = 0, confirmCalls = 0
await page.on('dialog', async d => {
  if (d.type() === 'confirm') { confirmCalls++; await d.accept().catch(() => {}); return }
  const v = d.type() === 'prompt' ? ['NewGrp', '2nd'][promptCalls++] : ''
  await d.accept(v).catch(() => {})
})

await page.goto(BASE, { waitUntil: 'domcontentloaded', timeout: 8000 })
await page.waitForTimeout(700)

const ev = async expr => await page.evaluate(expr)
const tab = async name => { await page.click(`nav button[data-tab="${name}"]`); await page.waitForTimeout(200) }
const agg = (name) => `(document.querySelectorAll('#jobs-grp .agg').length && [...document.querySelectorAll('#jobs-grp .agg')].find(c => c.querySelector('.agg-name')?.textContent === ${JSON.stringify(name)}))`
const aggNames = '([...document.querySelectorAll("#jobs-grp .agg-name")].map(e => e.textContent))'

// ============ nav ============
await tab('calc')
check('nav has Groups button', await ev(`!!document.querySelector('nav button[data-tab="groups"]')`))
check('nav order status/history/gcode/groups/calc', await ev(`[...document.querySelectorAll('nav [data-tab]')].map(b=>b.dataset.tab).join(',')`) === 'status,history,gcode,groups,calc')
check('view-groups section exists', await ev(`!!document.getElementById('view-groups')`))
check('jobs-grp container exists', await ev(`!!document.getElementById('jobs-grp')`))

// ============ ungroup all (via the real grp selects) ============
await tab('history')
check('history rows rendered (3 measured)', (await ev(`document.querySelectorAll('#jobs-h .job').length`)) === 3)
for (let i = 0; i < 3; i++) {
  await ev(`const s=document.querySelectorAll('#jobs-h .job-grp')[${i}]; s.value=''; s.dispatchEvent(new Event('change',{bubbles:true}))`)
  await page.waitForTimeout(80)
}
await tab('groups')
check('empty state: "No groups yet"', (await ev(`document.getElementById('jobs-grp').textContent`)).includes('No groups yet'))

// ============ group rows via UI ============
async function setGroup(idx, name) {
  await tab('history')
  await ev(`const s=document.querySelectorAll('#jobs-h .job-grp')[${idx}]; const has=[...s.options].some(o=>o.value===${JSON.stringify(name)}); s.value = has ? ${JSON.stringify(name)} : '__new__'; s.dispatchEvent(new Event('change',{bubbles:true}))`)
  await page.waitForTimeout(200)
}
await setGroup(0, 'whatever')   // not in list -> prompt -> 'NewGrp'
let aGroup = await ev(`JSON.parse(localStorage.getItem('printdock.v1')).history[0].group`)
check('row A got the prompted group', aGroup === 'NewGrp')
await setGroup(1, aGroup)        // B -> same group
await setGroup(2, '')            // C ungrouped

await tab('groups')
check('Groups tab shows exactly 1 group', (await ev(aggNames)).length === 1)
check('group name from prompt', (await ev(aggNames))[0] === 'NewGrp')

// numbers: A(2x PETG 80mm 12h) + B(1x PLA 50mm 10h)
// groupAggregates sums RAW materialMm/timeSec (units only via rowQty) — matches the
// original history panel exactly, so the panel must show 130 mm / 22h 0m / 3 units.
const sub = await ev(`${agg('NewGrp')} ? ${agg('NewGrp')}.querySelector('.agg-sub').textContent : ''`)
check('agg sub "2 part(s)"', sub.includes('2 part(s)'))
check('agg sub "3 unit(s)" (2+1)', sub.includes('3 unit(s)'))
check('agg sub "130 mm" (80+50)', sub.includes('130 mm'))
check('agg sub "22h 0m" (12h+10h)', sub.includes('22h 0m'))
const chips = await ev(`${agg('NewGrp')} ? [...${agg('NewGrp')}.querySelectorAll('.chip')].map(e=>e.textContent) : []`)
const num = s => parseFloat(s.match(/([0-9]+(?:\.[0-9]+)?).*$/)[0])
const gA = 80 * (Math.PI / 4 * 1.75 ** 2) * 1.27 / 1000
const gB = 50 * (Math.PI / 4 * 1.75 ** 2) * 1.24 / 1000
const f = (gA * 25 + gB * 20) / 1000
const p = (22 * 300 / 1000) * 0.25
const total = f + p
check('fil chip ' + f.toFixed(2), Math.abs(num(chips[0]) - f) < 0.01)
check('pow chip ' + p.toFixed(2), Math.abs(num(chips[1]) - p) < 0.01)
check('total chip ' + total.toFixed(2), Math.abs(num(chips[2]) - total) < 0.01)

// ============ history: no agg panel anymore ============
await tab('history')
check('history has NO .card.aggs', await ev(`!!document.querySelector('#jobs-h .card.aggs')`) === false)
check('history rows still 3', (await ev(`document.querySelectorAll('#jobs-h .job').length`)) === 3)

// ============ gcode tab ============
await tab('gcode')
check('gcode rows rendered (1 file)', (await ev(`document.querySelectorAll('#jobs-g .job').length`)) === 1)
check('gcode has sel-bar', await ev(`!!document.querySelector('#view-gcode .sel-bar')`))
check('gcode rows have sel-box', (await ev(`document.querySelectorAll('#jobs-g .sel-box').length`)) === 1)
check('gcode has NO .card.aggs', await ev(`!!document.querySelector('#jobs-g .card.aggs')`) === false)
await ev(`const cb=document.getElementById('sel-all'); cb.checked=true; cb.dispatchEvent(new Event('change',{bubbles:true}))`)
check('select-all checks every gcode sel-box', await ev(`[...document.querySelectorAll('#jobs-g .sel-box')].every(c=>c.checked)`))

// ============ expand / collapse components ============
await tab('groups')
const openBodies = '[...document.querySelectorAll("#jobs-grp .agg-body")]'
const collapsed = async () => await ev(`${openBodies}.every(b => !b.classList.contains("open"))`)
const caret = await ev(`document.querySelector('#jobs-grp .agg-toggle .agg-caret')`)
check('caret element present', caret !== null)
check('group collapsed by default', await collapsed())

await page.click(`#jobs-grp .agg-toggle`)
await page.waitForTimeout(150)
check('expanded: body .open', await ev(`${openBodies}.some(b => b.classList.contains("open"))`))
check('expanded: caret ▾', await ev(`document.querySelector('#jobs-grp .agg-toggle .agg-caret').textContent`) === '▾')
check('expanded: aria-expanded true', await ev(`document.querySelector('#jobs-grp .agg-toggle').getAttribute('aria-expanded')`) === 'true')
check('expanded: exactly 2 component rows (A + B)', (await ev(`document.querySelectorAll('#jobs-grp .agg-body .job').length`)) === 2)
check('components are A and B', (await ev(`[...document.querySelectorAll('#jobs-grp .agg-body .job-name')].map(e => e.textContent)`)).join('|') === 'A_PETG_12h00m.gcode|B_PLA_10h00m.gcode')
check('component rows keep mat/grp/qnt/del/img controls', await ev(`
  [...document.querySelectorAll('#jobs-grp .agg-body .job')].every(j =>
    j.querySelector('.job-mat') && j.querySelector('.job-grp') &&
    j.querySelector('.job-qty') && j.querySelector('.job-del') && j.querySelector('.job-img'))`))
check('group cost chips present in body (3)', (await ev(`document.querySelectorAll('#jobs-grp .agg-body .job-cost.agg-cost .chip').length`)) === 3)

// collapse again
await page.click(`#jobs-grp .agg-toggle`)
await page.waitForTimeout(150)
check('collapsed again', await collapsed())
check('caret back to ▸', await ev(`document.querySelector('#jobs-grp .agg-toggle .agg-caret').textContent`) === '▸')
const subAfter = await ev(`document.querySelector('#jobs-grp .agg-sub').textContent`)
check('aggregate math unchanged after expand/collapse', subAfter.includes('130 mm') && subAfter.includes('22h 0m'))

// ============ switching keeps groups ============
await tab('calc')
await tab('groups')
check('back to groups still shows 1', (await ev(aggNames)).length === 1)

// ============ REGRESSION: play button inside an expanded group ============
// Bug: renderGroups scoped bindRowEditors with '.agg[data-grp] > .agg-body',
// but data-grp lives on .agg-body itself -> selector null -> NO row handlers
// (play/mat/qty/del/3D) were bound inside group cards.
await ev(`document.querySelector('#jobs-grp .agg-toggle').click()`)  // expand
await page.waitForTimeout(250)
// wait until the fleet poll unlocked the play button inside the group
await page.waitForFunction(() => { const b = document.querySelector('#jobs-grp .agg-body.open .job-playbtn'); return b && !b.disabled }, null, { timeout: 10000 })
const confirmBefore = confirmCalls
await ev(`document.querySelector('#jobs-grp .agg-body.open .job-playbtn').click()`)
await page.waitForTimeout(400)
check('play button inside group fires the print confirm', confirmCalls > confirmBefore)

await browser.close()
try { fs.rmSync(profile, { recursive: true, force: true }) } catch {}
console.log(`\n${pass} PASS  ${fail} FAIL`)
process.exit(fail ? 1 : 0)
