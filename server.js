// Tiny dependency-free static server for the PrintDock PWA.
// Serves ./dist on 0.0.0.0:8099 (HTTP) so phones on the LAN can open it AND
// the app can reach the printer (http://192.168.1.101 + ws://192.168.1.101:9999).
//  - An HTTPS page (surge.sh) can't do ws:// to the printer (mixed-content),
//    so the LAN HTTP host is the one that makes Import work from a phone.
import { createServer } from 'node:http'
import { readFileSync } from 'node:fs'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { join, extname, normalize } from 'node:path'
import { existsSync } from 'node:fs'

const DIST = fileURLToPath(new URL('./dist', import.meta.url))
const PORT = process.env.PORT || 8099
const MIME = {
  '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css',
  '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon', '.txt': 'text/plain',
}

const server = createServer((req, res) => {
  let p = decodeURIComponent(req.url.split('?')[0])
  if (p === '/') p = '/index.html'
  let file = normalize(join(DIST, p))
  // confine to DIST
  if (!file.startsWith(DIST)) { res.writeHead(404); return res.end('nf') }
  let buf = null
  try { buf = readFileSync(file) } catch (e) {
    if (existsSync(file)) buf = readFileSync(file)
    else buf = readFileSync(join(DIST, 'index.html')) // SPA fallback
  }
  const type = MIME[extname(file)] || 'application/octet-stream'
  res.writeHead(200, { 'Content-Type': type, 'Cache-Control': 'no-cache' })
  res.end(buf)
})
server.listen(PORT, '0.0.0.0', () => {
  console.log(`PrintDock LAN server on http://0.0.0.0:${PORT}  (dist: ${DIST})`)
})
