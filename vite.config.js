import { defineConfig } from 'vite'
import { execSync } from 'node:child_process'

// Build stamp shown in Settings so installed APKs can be identified at a glance.
let hash = 'dev'
try { hash = execSync('git rev-parse --short HEAD').toString().trim() } catch {}
const stamp = `${hash} ${new Date().toISOString().slice(0, 10)}`

export default defineConfig({
  base: './',
  define: { __APP_BUILD__: JSON.stringify(stamp) },
  build: { assetsInlineLimit: 0 },
  server: { host: true, port: 5173 },
  preview: { host: true, port: 4173 },
})
