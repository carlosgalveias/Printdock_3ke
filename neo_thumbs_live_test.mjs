// LIVE: import ALL gcodes from the real Neo (192.168.1.102) and prove rows
// come back with real thumbnails (the Moonraker .thumbs path). Read-only.
import { chromium } from 'playwright-core'
import os from 'node:os'; import path from 'node:path'; import fs from 'node:fs'
const EXE = 'C:\\Users\\carlo\\AppData\\Local\\ms-playwright\\chromium-1243\\chrome-win64\\chrome.exe'
const SEED = JSON.stringify({
  filaments: [{ name: 'PLA', price: 20, density: 1.24 }],
  printers: [{ id: 'neo', name: 'Neo', url: 'ws://192.168.1.102:7125' }],
  activePrinterId: 'neo', history: [], materialOverrides: {},
})
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'fc-neo-'))
const ctx = await chromium.launchPersistentContext(profile, { executablePath: EXE, args: ['--no-sandbox'], headless: true })
const page = await ctx.newPage()
page.on('pageerror', e => console.log('PAGEERROR:', e.message))
await page.addInitScript(s => localStorage.setItem('printdock.v1', s), SEED)
await page.goto('http://127.0.0.1:8099/', { waitUntil: 'domcontentloaded', timeout: 15000 })
const ev = c => page.evaluate(`(${c})`)
await page.waitForFunction(() => !!document.querySelector('#printer-chip .nm'), null, { timeout: 8000 })
await ev(`document.querySelector('nav button[data-tab="gcode"]').click()`)
await page.waitForFunction(() => { const b = document.getElementById('btn-importall'); return b && !b.disabled }, null, { timeout: 20000 })
await ev(`document.getElementById('btn-importall').click()`)
await page.waitForFunction(() => /imported/.test(document.getElementById('import-status-g')?.textContent || ''), null, { timeout: 120000 })
console.log('status:', await ev(`document.getElementById('import-status-g').textContent`))
const rows = await ev(`(() => {
  const js = JSON.parse(localStorage.getItem('printdock.v1')).history
  return js.map(j => ({ n: j.gcodeName.slice(0, 40), thumb: j.thumb ? j.thumb.slice(0, 30) + '…' + j.thumb.length : null }))
})()`)
for (const r of rows) console.log(' ', r.n, '→', r.thumb || 'NO THUMB')
const withThumb = rows.filter(r => r.thumb).length
console.log(`\n${withThumb}/${rows.length} rows have stored thumbnails`)
await page.screenshot({ path: 'neo_thumbs_live.png', fullPage: true })
await ctx.close()
process.exit(withThumb > 0 ? 0 : 1)
