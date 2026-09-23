// Cost math for PrintDock.
//
// Units:
//  - filament length: mm (1.75 mm spool)
//  - mass: grams
//  - energy: kWh
//  - money: €

// grams per mm for a 1.75 mm filament of density d (g/cm3):
// g/mm = (pi/4 * 1.75^2 mm2) * d (g/mm3)  = 2.40528e0 * d * 1e-3
export function mmToGrams(mm, density) {
  if (mm <= 0 || !density) return 0
  return mm * (Math.PI / 4) * Math.pow(1.75, 2) * (density / 1000)
}

export function gramsToMm(g, density) {
  if (g <= 0 || !density) return 0
  return g / ((Math.PI / 4) * Math.pow(1.75, 2) * (density / 1000))
}

// energy (kWh) for a print that ran `timeH` hours at `watts` W
export function energyKwh(timeH, watts) {
  return (timeH * (watts || 0)) / 1000
}

// filament cost for `grams` of a filament priced `pricePerKg` €/kg
export function filamentCost(grams, pricePerKg) {
  return (grams / 1000) * (pricePerKg || 0)
}

// power cost for `kwh` at `pricePerKwh` €/kWh
export function powerCost(kwh, pricePerKwh) {
  return kwh * (pricePerKwh || 0)
}

// A single cost bundle for one print.
export function jobCost({ grams, mm, timeH, filament, state }) {
  const g = grams > 0 ? grams : mmToGrams(mm, filament?.density)
  const kwh = energyKwh(timeH, state.powerWatts)
  const f = filamentCost(g, filament?.price)
  const p = powerCost(kwh, state.pricePerKwh)
  return { grams: g, kwh, filament: f, power: p, total: f + p }
}

// Parse a slicer filename like "name_PETG_4h14m.gcode" -> material string
// (the token right before the time token, if it matches a known material).
const KNOWN_MATERIALS = new Set([
  'PLA', 'PETG', 'PET', 'ABS', 'TPU', 'PP', 'ASA', 'PA', 'NYLON',
  'PC', 'PCTG', 'CPLA', 'MABS', 'FLEX', 'WOOD', 'SILK', 'TRAN',
  'NATURAL', 'BLACK', 'WHITE', 'GLASS', 'CF', 'GF', 'CARBON',
])

export function parseMaterial(filename) {
  const base = String(filename || '').replace(/\.gcode$/, '').replace(/\\/g, '/')
  const stem = base.split('/').pop() || ''
  const parts = stem.split('_').filter(Boolean)
  // material token = first part that upper-cases into KNOWN_MATERIALS
  for (const p of parts) {
    if (KNOWN_MATERIALS.has(p.toUpperCase())) return p.toUpperCase()
  }
  // fallback: token immediately before a trailing time pattern
  for (let i = parts.length - 1; i >= 0; i--) {
    if (/^\d+(?:\.\d+)?(?:[hm]|\b)(?:\d+[sm])?$/.test(parts[i]) || /^\d+(?:h\d*m|\d*m\d*s|\d+s|H\d*M|MM)$/.test(parts[i])) {
      const cand = parts[i - 1]
      if (cand && cand.length <= 12) return cand.toUpperCase()
    }
  }
  return ''
}

// Match a parsed material against the user's filament list.
export function matchFilament(material, state) {
  if (!material) return null
  const m = material.toLowerCase()
  const list = state.filaments || []
  for (const f of list) {
    const n = f.name.toLowerCase()
    if (n === m || n.startsWith(m) || m.startsWith(n)) return f
  }
  return null
}
