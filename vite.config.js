import { defineConfig } from 'vite'
import { execSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'

// Build stamp shown in Settings so installed APKs can be identified at a glance.
let hash = 'dev'
try { hash = execSync('git rev-parse --short HEAD').toString().trim() } catch {}
const stamp = `${hash} ${new Date().toISOString().slice(0, 10)}`
const stampId = `${hash}${new Date().toISOString().slice(0, 10).replace(/-/g, '')}`

// sw.js lives in public/ (copied verbatim), so vite `define` never reaches it.
// Stamp the SW cache name post-build: new build => new sw.js bytes => browser
// reinstalls the SW and its activate purges every older cache. Without this a
// fixed cache name serves stale bundles forever.
const swStamp = {
  name: 'sw-stamp',
  closeBundle() {
    const f = path.resolve('dist/sw.js')
    if (fs.existsSync(f)) fs.writeFileSync(f, fs.readFileSync(f, 'utf8').replaceAll('__SW_BUILD__', stampId))
  },
}

export default defineConfig({
  base: './',
  define: { __APP_BUILD__: JSON.stringify(stamp) },
  plugins: [swStamp],
  build: { assetsInlineLimit: 0 },
  server: { host: true, port: 5173 },
  preview: { host: true, port: 4173 },
})
