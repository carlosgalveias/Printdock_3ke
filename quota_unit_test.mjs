// Unit: quota-aware save() — with a size-capped fake localStorage, save must
// drop OLDEST thumbs (keeping newest) and report 'trimmed', never silently fail.
const LIMIT = 500_000
const store = new Map()
const used = () => [...store.values()].reduce((n, v) => n + v.length, 0)
globalThis.localStorage = {
  getItem: k => (store.has(k) ? store.get(k) : null),
  removeItem: k => store.delete(k),
  setItem: (k, v) => {
    const free = LIMIT - used() + (store.get(k)?.length || 0)
    if (v.length > free) throw new DOMException('quota', 'QuotaExceededError')
    store.set(k, v)
  },
}
const { save, migrateMultiPrinter, defaultState } = await import('./src/state.js')
let pass = 0, fail = 0
const check = (m, c) => { c ? (pass++, console.log('PASS', m)) : (fail++, console.log('FAIL', m)) }

const st = structuredClone(defaultState)
st.history = Array.from({ length: 40 }, (_, i) => ({
  gcodeName: `p${i}.gcode`, start: 1000 + i, printer: 'x',
  thumb: 'data:image/png;base64,' + 'A'.repeat(20_000), // 20KB each, 800KB total > LIMIT
}))
const r = save(st)
check("returns 'trimmed' on quota", r === 'trimmed')
const saved = JSON.parse(localStorage.getItem('printdock.v1'))
const kept = saved.history.filter(j => j.thumb).map(j => j.gcodeName)
check('some thumbs kept, some dropped', kept.length > 0 && kept.length < 40)
check('newest row kept its thumb', saved.history.find(j => j.gcodeName === 'p39.gcode').thumb != null)
check('oldest row lost its thumb', saved.history.find(j => j.gcodeName === 'p0.gcode').thumb == null)
check('rows themselves survive', saved.history.length === 40)
// small state saves clean
const small = structuredClone(defaultState)
check("small save returns 'ok'", save(small) === 'ok')
console.log(`\n${pass}/${pass + fail} PASS`)
process.exit(fail ? 1 : 0)
