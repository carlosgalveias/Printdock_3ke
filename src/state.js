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
    if (!raw) return structuredClone(defaultState)
    const p = JSON.parse(raw)
    // merge with defaults (forward-compat)
    return { ...structuredClone(defaultState), ...p }
  } catch (e) {
    console.warn('store load failed', e)
    return structuredClone(defaultState)
  }
}

export function save(state) {
  try { localStorage.setItem(LS_KEY, JSON.stringify(state)) }
  catch (e) { console.warn('store save failed', e) }
}

export function filamentByName(state, name) {
  if (!name) return null
  const n = name.trim().toLowerCase()
  return state.filaments.find(f => f.name.trim().toLowerCase() === n) || null
}
