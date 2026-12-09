// Local storage store for PrintDock.
const LS_KEY = 'printdock.v1'

export const defaultState = {
  // € per kg
  filaments: [
    { name: 'PLA', price: 20, density: 1.24 },
    { name: 'PETG', price: 25, density: 1.27 },
    { name: 'TPU', price: 35, density: 1.21 },
    { name: 'ABS', price: 22, density: 1.04 },
    { name: 'PP', price: 30, density: 0.91 },
    { name: 'Nylon (PA)', price: 45, density: 1.14 },
  ],
  // energy
  pricePerKwh: 0.25, // € / kWh
  powerWatts: 300,    // nominal printer draw, W
  // currency shown app-wide (symbol only, no conversion) — codes in CURS (main.js)
  currency: 'EUR',
  // printer
  printerUrl: 'ws://192.168.1.101:9999',
  // Multi-printer fleet. printerUrl above stays a MIRROR of the active
  // printer's URL (legacy code + rollback), never edited directly anymore.
  printers: [],          // [{id, name, url, removed?}] — id immutable; names display-only
  activePrinterId: '',   // selected printer; history rows reference printers by id
  // imported history (from the KE)
  history: [],
  // per-print material the user set (keyed by gcode filename). Survives re-import.
  materialOverrides: {},
  // (grouping is stored per-job as job.group; nothing global needed)
  // calc tab defaults
  calc: { filament: 'PETG', grams: 1000, mm: 0, timeMin: 0, timeH: 4 },
}

export function load() {
  try {
    const raw = localStorage.getItem(LS_KEY)
    if (!raw) return migrateMultiPrinter(structuredClone(defaultState))
    const p = JSON.parse(raw)
    // merge with defaults (forward-compat)
    return migrateMultiPrinter({ ...structuredClone(defaultState), ...p })
  } catch (e) {
    console.warn('store load failed', e)
    return migrateMultiPrinter(structuredClone(defaultState))
  }
}

// Address hygiene: a bare IP (or scheme-less host) means the stock Creality WS
// on :9999. The KE's web server ALSO accepts WS upgrades on :80 but never
// answers there — a portless address would open a socket (green dot!) yet
// return no status and no file list. So: default the port, always. Moonraker
// users type :7125 explicitly and are left alone.
export function normalizePrinterUrl(v) {
  let s = String(v || '').trim()
  if (!s) return ''
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(s)) s = 'ws://' + s
  s = s.replace(/\/+$/, '')
  try {
    const u = new URL(s)
    if (!u.port) s += ':9999'
  } catch { /* leave odd input as-is; probe will report it */ }
  return s
}

// Read-time migration from the single-printer era: if there's a printerUrl but
// no printers[], create one printer (id 'p-legacy'), make it active and stamp
// every existing history row with it. The storage KEY and the printerUrl field
// are kept untouched — a downgrade to an older build still finds its data.
export function migrateMultiPrinter(d) {
  if (!Array.isArray(d.printers)) d.printers = []
  if (!d.printers.length && d.printerUrl) {
    d.printers = [{ id: 'p-legacy', name: 'My Printer', url: d.printerUrl }]
    d.activePrinterId = 'p-legacy'
    for (const j of d.history || []) if (!j.printer) j.printer = 'p-legacy'
    if (localStorage.getItem(LS_KEY)) d.multiMigrated = true  // one-time toast (main.js)
  }
  // self-heal addresses saved before the :9999 default existed
  for (const p of d.printers) p.url = normalizePrinterUrl(p.url)
  if (!d.printers.some(x => x.id === d.activePrinterId && !x.removed)) {
    const first = d.printers.find(x => !x.removed)
    d.activePrinterId = first ? first.id : ''
  }
  return d
}

// Quota-aware save. Thumbnails are data-URLs inside the same localStorage
// entry; a big history (hundreds of rows) can exceed the WebView's ~5 MB
// budget, and a silent save failure loses every thumbnail fetched. On quota
// error: drop stored thumbs from the OLDEST rows (in batches) and retry —
// recent prints keep their picture; trimmed rows lazy-load from the printer
// while online instead. Returns 'ok' | 'trimmed' | 'fail'.
export function save(state) {
  try { localStorage.setItem(LS_KEY, JSON.stringify(state)); return 'ok' } catch (e) { }
  const byOld = (state.history || []).slice().sort((a, b) => (a.start || 0) - (b.start || 0))
  let dropped = 0
  for (let i = 0; i < byOld.length; i += 10) {
    for (const r of byOld.slice(i, i + 10)) if (r.thumb) { delete r.thumb; dropped++ }
    try { localStorage.setItem(LS_KEY, JSON.stringify(state)); return dropped ? 'trimmed' : 'ok' } catch (e2) { }
  }
  try { localStorage.setItem(LS_KEY, JSON.stringify(state)); return dropped ? 'trimmed' : 'ok' }
  catch (e3) { console.warn('store save failed', e3); return 'fail' }
}

export function filamentByName(state, name) {
  if (!name) return null
  const n = name.trim().toLowerCase()
  return state.filaments.find(f => f.name.trim().toLowerCase() === n) || null
}
