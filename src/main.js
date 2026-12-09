import './styles.css'
import { load, save, defaultState, filamentByName, normalizePrinterUrl } from './state.js'
import {
  jobCost, mmToGrams, gramsToMm, parseMaterial, matchFilament,
} from './cost.js'
import {
  fetchHistory, fetchLibrary, fetchThumbnail, fetchGcode, delGcode,
  probePrinter, hostOf, baseFromWs, fetchStatus, startPrint,
  setUrl as setPrinterUrl, thumbUrlFallback,
} from './adapter.js'
import { openViewer3d } from './viewer3d.js'

const app = document.getElementById('app')
let state = load()
// (multi-printer mirror + migration toast run at the bottom, just before render —
// the fleet helpers are const arrows and not initialized this early)

// ---------- helpers ----------
const el = (tag, cls, html) => {
  const n = document.createElement(tag)
  if (cls) n.className = cls
  if (html != null) n.innerHTML = html
  return n
}
const CURS = { EUR: '€', USD: '$', GBP: '£', BRL: 'R$', PLN: 'zł', SEK: 'kr', DKK: 'kr', NOK: 'kr', CHF: 'Fr', AUD: 'A$', CAD: 'C$', TRY: '₺', JPY: '¥', INR: '₹' }
const eur = v => (v == null || isNaN(v)) ? '—' : v.toFixed(2) + ' ' + curSym()
// symbol for the chosen currency (Settings → Currency); default EUR, symbol-only (no conversion)
function curSym() { return CURS[(state.currency || 'EUR').toUpperCase()] || '€' }
const fmtDur = sec => {
  if (!sec) return '—'
  const h = Math.floor(sec / 3600), m = Math.round((sec % 3600) / 60)
  return h ? `${h}h ${m}m` : `${m}m`
}
const fmtDate = t => t ? new Date(t * 1000).toLocaleString() : ''
// h:mm:ss clock, for elapsed / time-to-finish
const fmtClock = sec => {
  sec = Math.max(0, Math.floor(+sec || 0))
  const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60
  const mm = h ? String(m).padStart(2, '0') : String(m)
  const ss = (h || m) ? String(s).padStart(2, '0') : String(s)
  return h ? `${h}:${mm}:${ss}` : `${mm}:${ss}`
}
const num = v => (v === '' ? 0 : parseFloat(v))
function fmtMm(mm) { return (mm ? mm.toFixed(0) + ' mm' : '—') }
// escape for an attribute/template slot (group names are user text)
function escAttr(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;' }[c])) }

function toast(msg, ok = true) {
  const t = el('div', 'toast ' + (ok ? 'ok' : 'err'), msg)
  document.body.appendChild(t)
  setTimeout(() => t.remove(), 2600)
}
function persist() {
  const r = save(state)
  if (r === 'fail') toast('Storage full — could not save. Remove old history rows.', false)
  else if (r === 'trimmed') toast('Storage full — oldest thumbnails dropped.', false)
}

// one row per gcode FILE. A row can belong to BOTH tabs: the same file may be
// a measured print (History) AND sit on the SD card (Gcode). Membership is
// therefore two independent flags, not one 'source' string.
//
// BUG THIS REPLACES: a single `source` made the tabs mutually exclusive
// (gcode = source==='file', history = source!=='file') and importAllGcodes()
// skipped keys already in state.history. Importing History first therefore
// claimed the row, the gcode import skipped it, and the Gcode tab stayed
// empty — you could never sync from gcode after syncing history.
const jobKey = j => (j.printer || 'p-legacy') + '::' + j.gcodeName

// ---------- printers (multi-printer fleet) ----------
// Printers are referenced EVERYWHERE by immutable id; names are display-only
// and freely renamable. state.printerUrl is kept as a mirror of the ACTIVE
// printer's url so older code paths (and a downgrade) keep working.
const livePrinters = () => state.printers.filter(p => !p.removed)
const printerById = id => state.printers.find(p => p.id === id) || null
function activePrinter() {
  return printerById(state.activePrinterId) || livePrinters()[0] || null
}
function syncPrinterUrl() {
  const a = activePrinter()
  state.printerUrl = a ? a.url : ''
  state.printerBase = state.printerUrl ? baseFromWs(state.printerUrl) : ''
  setPrinterUrl(state.printerUrl)
}
function setActivePrinter(id) {
  if (!printerById(id) || state.activePrinterId === id) return
  state.activePrinterId = id
  syncPrinterUrl()
  persist()
  renderHeader()
  renderVisible()
  refreshStatusNow()
}
// Auto-name a fresh printer from what it reports (KE hostname / Moonraker info).
function autoNamePrinter(pr) {
  const s = fleetStatus(pr.id)
  const host = s && (s.hostname || s.model)
  if (!host || pr.name !== 'New printer') return
  pr.name = String(host).replace(/[-_][0-9A-Fa-f]{3,}$/, '') || pr.name
}
function printerNameOf(id) { const p = printerById(id); return p ? p.name : 'printer' }
// stable badge color per printer id
function prColorIdx(id) { let h = 0; for (const c of String(id)) h = (h * 31 + c.charCodeAt(0)) % 997; return h % 6 }
// find a row by origin printer + filename (two printers can hold the same name)
function findRow(prId, nm) {
  return state.history.find(h => h.gcodeName === nm && (h.printer || 'p-legacy') === prId)
    || state.history.find(h => h.gcodeName === nm) || null
}

// Rows persisted by older builds carry only `source`. Translate once so
// existing localStorage rows keep their tab placement. Rows from the
// single-printer era get the active printer as a safety net (the load-time
// migration already stamped them).
function normalizeRow(j) {
  if (j.fromFile == null) j.fromFile = j.source === 'file' ? true : false
  if (j.fromHistory == null) j.fromHistory = j.source === 'file' ? false : true
  if (!j.printer) j.printer = state.activePrinterId || 'p-legacy'
  return j
}

function blobToDataUrl(b) {
  // The Neo's Moonraker sends Content-Type TWICE (Content-Type + content-type);
  // the browser merges them into "image/png, image/png" and FileReader then
  // produces an INVALID data URL ("data:image/png, image/png;base64,…") that
  // renders as a broken image. Keep only the first MIME token.
  const mime = (b.type || '').split(',')[0].trim() || 'image/png'
  return new Promise((res, rej) => {
    const r = new FileReader()
    r.onload = () => res(r.result)
    r.onerror = rej
    r.readAsDataURL(mime === b.type ? b : new Blob([b], { type: mime }))
  })
}

// Slicer renders can be near-black (dark model on black bg) and vanish on the
// app's dark theme. If mean luma < 40, stretch levels (1%-cutoff histogram
// autocontrast) before storing so the object is visible. Returns original on
// any failure — a dark thumb still beats none.
async function fixDarkThumb(dataUrl) {
  try {
    const im = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('img')); i.src = dataUrl })
    const c = document.createElement('canvas')
    c.width = im.naturalWidth; c.height = im.naturalHeight
    const cx = c.getContext('2d', { willReadFrequently: true })
    cx.drawImage(im, 0, 0)
    const d = cx.getImageData(0, 0, c.width, c.height), p = d.data
    const hist = new Uint32Array(256)
    let sum = 0
    for (let i = 0; i < p.length; i += 4) { const l = (p[i] + p[i + 1] + p[i + 2]) / 3 | 0; hist[l] += 1; sum += l }
    const mean = sum / (p.length / 4)
    if (mean >= 40) return dataUrl
    const cut = p.length / 4 * 0.01
    let lo = 0, hi = 255, acc = 0
    while (lo < 255 && (acc += hist[lo]) < cut) lo++
    acc = 0
    while (hi > 0 && (acc += hist[hi]) < cut) hi--
    if (hi - lo < 10) return dataUrl
    const scale = 255 / (hi - lo)
    for (let i = 0; i < p.length; i += 4)
      for (let k = 0; k < 3; k++) p[i + k] = Math.max(0, Math.min(255, (p[i + k] - lo) * scale))
    cx.putImageData(d, 0, 0)
    return c.toDataURL('image/png')
  } catch { return dataUrl }
}

// ---------- tabs ----------
let activeTab = 'status'
// which rows show in the current jobs tab, by membership flag + printer filter
let rowFilter = 'all'   // 'all' or a printer id
const rowsFor = tab => state.history.map(normalizeRow).map((j, i) => ({ j, i }))
  .filter(({ j }) => tab === 'gcode' ? !!j.fromFile : !!j.fromHistory)
  .filter(({ j }) => rowFilter === 'all' || j.printer === rowFilter)

function setTab(name) {
  activeTab = name
  document.querySelectorAll('[data-tab]').forEach(b => b.classList.toggle('on', b.dataset.tab === name))
  const cog = document.getElementById('btn-cog')
  if (cog) cog.classList.toggle('on', name === 'settings')
  document.querySelectorAll('.tabview').forEach(v => v.classList.toggle('on', v.id === 'view-' + name))
  sel.clear()
  if (name === 'history' || name === 'gcode') renderJobs()
  if (name === 'groups') renderGroups()
  if (name === 'status') renderStatus()
  if (name === 'settings') renderSettings()
}

// multi-select set (gcodeName) for the active jobs tab
const sel = new Set()

// ---------- calc tab ----------
// Typing must NOT re-render the whole card: rebuilding the inputs on every
// keystroke destroys the focused input (on phones each char jumps out and
// the list scrolls). Live updates only rewrite the stats grid; the card is
// re-rendered on blur/Enter.
function updateCalcStats() {
  const c = state.calc
  const f = filamentByName(state, c.filament) || state.filaments[0]
  const grams = num(c.grams)
  // mm is derived from grams (the mm field is gone); kept in sync so other
  // readers (jobCost, the Filament stat) stay consistent.
  const mm = grams > 0 && f ? gramsToMm(grams, f.density) : 0
  const timeH = num(c.timeH) + num(c.timeMin) / 60
  const cost = jobCost({ grams, mm, timeH, filament: f, state })
  const g = document.getElementById('calc-stats')
  if (g) g.innerHTML = `
    <div class="stat"><div class="k">Filament</div><div class="v">${grams ? grams.toFixed(1) + ' g' : (mm ? fmtMm(mm) : '—')}</div></div>
    <div class="stat"><div class="k">Energy</div><div class="v">${cost.kwh.toFixed(3)} kWh</div></div>
    <div class="stat"><div class="k">Filament cost</div><div class="v">${eur(cost.filament)}</div></div>
    <div class="stat"><div class="k">Power cost</div><div class="v">${eur(cost.power)}</div></div>
    <div class="stat total"><div class="k">Total cost</div><div class="v big">${eur(cost.total)}</div></div>`
}
function renderCalc() {
  const c = state.calc
  const f = filamentByName(state, c.filament) || state.filaments[0]
  const box = document.getElementById('calc')
  box.innerHTML = `
    <div class="card">
      <div class="row">
        <label>Material
          <select id="f-sel">${state.filaments.map(x => `<option ${x.name === c.filament ? 'selected' : ''}>${x.name}</option>`).join('')}</select>
        </label>
      </div>
      <div class="row three">
        <label>Grams<input type="number" id="f-grams" min="0" step="any" value="${c.grams || ''}"></label>
        <label>Time (h)<input type="number" id="f-h" min="0" step="any" value="${c.timeH || ''}"></label>
        <label>Time (min)<input type="number" id="f-m" min="0" step="any" value="${c.timeMin || ''}"></label>
      </div>
      <div class="grid" id="calc-stats"></div>
    </div>`
  updateCalcStats()
  const set = (id, fn) => { const n = document.getElementById(id); n && (n.oninput = e => fn(e.target.value)) }
  set('f-sel', v => { c.filament = v; persist(); updateCalcStats() })
  set('f-h', v => { c.timeH = v; persist(); updateCalcStats() })
  set('f-m', v => { c.timeMin = v; persist(); updateCalcStats() })
  const gramsEl = document.getElementById('f-grams')
  gramsEl.oninput = e => {
    c.grams = e.target.value
    persist(); updateCalcStats()
  }
  // on leaving a field (or Enter): sync inputs back to state with one re-render
  ;['f-sel', 'f-grams', 'f-h', 'f-m'].forEach(id => {
    const n = document.getElementById(id)
    if (n) {
      n.onblur = () => persist() && renderCalc()
      n.onkeydown = e => { if (e.key === 'Enter') n.blur() }
    }
  })
}

// cost for one print run (uses its material override + mm + time)
function rowCost(j) {
  const f = matchFilament(j.material, state)
  return jobCost({ grams: 0, mm: j.materialMm, timeH: (j.timeSec || 0) / 3600, filament: f, state })
}
// units in a row (a run that lays out N copies of the part)
function rowQty(j) {
  const q = Math.round(num(j.qty))
  return (isFinite(q) && q >= 1) ? q : 1
}

// ---------- jobs list (shared by History + Gcode tabs) ----------
function groupNames() {
  const s = new Set()
  state.history.forEach(j => { if (j.group) s.add(j.group) })
  return [...s]
}

// render the active jobs tab (history or gcode) into #jobs with #bar controls
// render one jobs list into its container (boxId + its tab name). Kept apart
// from the activeTab shortcut so a currency flip can re-render BOTH lists even
// while Settings is open (neither tab is .on then, but both are in the DOM).
function renderJobsInto(boxId, tabName) {
  const isGcode = tabName === 'gcode'
  const box = document.getElementById(boxId)
  const rows = rowsFor(tabName)
  const chips = printerFilterChips()

  if (!rows.length) {
    box.innerHTML = `${chips}<div class="card empty">
      ${isGcode
        ? '<p>No gcode files imported yet.</p><p><b>Import ALL gcode files</b> pulls the <b>entire SD library</b> — every gcode with its time + filament mm — into this tab.</p>'
        : '<p>No measured prints imported yet.</p><p><b>Import (last 50)</b> pulls the measured recent prints into this tab.</p>'}
    </div>`
    bindFilterChips(box)
    return
  }

  // aggregated panel moved to the Groups tab (renderGroups)
  box.innerHTML = `
    ${chips}
    <div class="summarize">
      ${rows.map(({ j, i }) => summarizeJob(j, i, isGcode)).join('')}
    </div>`

  bindRowEditors(rows, box)
  bindFilterChips(box)
}

// One-tap printer filter above History/Gcode once there are 2+ printers.
// Default All: Groups and the cost calc span printers, so the list stays
// merged — the chips are a view, not a partition.
function printerFilterChips() {
  if (livePrinters().length < 2) return ''
  const mk = (id, label) => `<button class="pr-chip-f${rowFilter === id ? ' on' : ''}" data-f="${id}">${label}</button>`
  return `<div class="pr-filter">${mk('all', 'All')}${livePrinters().map(p => mk(p.id, p.name)).join('')}</div>`
}
function bindFilterChips(box) {
  box.querySelectorAll('.pr-chip-f').forEach(b => {
    b.onclick = () => { rowFilter = b.dataset.f; renderVisible() }
  })
}

// render the ACTIVE jobs tab (history or gcode)
function renderJobs() {
  renderJobsInto(activeTab === 'gcode' ? 'jobs-g' : 'jobs-h', activeTab)
}

// ---------- groups tab ----------
// Named multi-part groups, out of the history list. One card per group.
// Each card is collapsible: tap the header to reveal the components that
// make up the group (each a full row, same as History).
function renderGroups() {
  const box = document.getElementById('jobs-grp')
  if (!box) return
  const aggs = groupAggregates()
  if (!aggs.length) {
    box.innerHTML = `<div class="card empty">
      <p>No groups yet.</p>
      <p>Set a <b>grp</b> on one or more rows (History or Gcode) and every piece in a group shows up here — parts, units, filament, power and the total.</p>
    </div>`
    return
  }
  box.innerHTML = `
    <div class="card aggs">
      <div class="aggs-head">Groups</div>
      ${aggs.map(a => {
        const open = openGroups.has(a.name)
        return `
        <div class="agg">
          <button class="agg-toggle" data-grp="${escAttr(a.name)}" aria-expanded="${open}" title="Show/hide components">
            <span class="agg-caret">${open ? '▾' : '▸'}</span>
            <span class="agg-name">${a.name}</span>
            <span class="agg-sub">${a.count} part(s) · ${a.units} unit(s) · ${fmtMm(a.mm)} · ${fmtDur(a.sec)} · ${a.grams.toFixed(0)} g</span>
          </button>
          <div class="agg-body${open ? ' open' : ''}" data-grp="${escAttr(a.name)}">
            <div class="job-cost agg-cost">
              <span class="chip">fil ${eur(a.fil)}</span>
              <span class="chip">pow ${eur(a.pow)}</span>
              <span class="chip total">Σ ${eur(a.total)}</span>
            </div>
            ${a.parts.map(j => summarizeJob(j, 0, false)).join('')}
          </div>
        </div>`
      }).join('')}
    </div>`
  aggs.forEach(a => {
    // bind the component rows inside this card (mat / grp / qnt / 3D / delete / play).
    // NOTE: data-grp lives on the .agg-body itself, NOT on the .agg wrapper.
    const body = box.querySelector(`.agg-body[data-grp="${CSS.escape(a.name)}"]`)
    if (body) bindRowEditors(a.parts, body)
  })
  bindGroupCards(box)
}

// render the visible jobs-ish tab (history / gcode / groups); the currency
// flip re-renders all three
function renderVisible() {
  if (activeTab === 'groups') renderGroups()
  else renderJobs()
}

// attach per-row editors + selection to the just-rendered rows. `box` scopes
// the query — the History and Gcode lists are BOTH in the DOM at once, and the
// Groups tab renders in its own container.
function bindRowEditors(rows, box) {
  const q = s => box.querySelectorAll(s)

  q('.job-mat').forEach(selEl => {
    selEl.onchange = e => {
      const val = e.target.value
      const nm = selEl.dataset.nm
      state.history.forEach(h => { if (h.gcodeName === nm) h.material = val })
      if (val) state.materialOverrides[nm] = val
      else delete state.materialOverrides[nm]
      persist(); renderVisible()
      toast(val ? 'Material set.' : 'Material cleared.')
    }
  })
  q('.job-grp').forEach(selEl => {
    selEl.onchange = e => {
      const nm = selEl.dataset.nm
      let val = e.target.value
      if (val === '__new__') {
        const cur = state.history.find(h => h.gcodeName === nm)
        const nm2 = prompt('Group name (e.g. "Helmet v2"):', (cur && cur.gcodeName || '').slice(0, 30))
        if (!nm2 || !nm2.trim()) return
        val = nm2.trim()
      }
      state.history.forEach(h => { if (h.gcodeName === nm) h.group = val })
      persist(); renderVisible()
      if (val) toast('Grouped: ' + val)
    }
  })
  q('.job-qty').forEach(inp => {
    const nm = inp.dataset.nm
    // live: only update state + the cost chips (no re-render, keeps focus)
    inp.oninput = () => {
      const j = state.history.find(h => h.gcodeName === nm)
      if (j) j.qty = inp.value
      const units = rowQty(j)
      const f = matchFilament(j.material, state)
      const cost = rowCost(j)
      const chips = inp.closest('.job').querySelectorAll('.job-cost .chip')
      if (chips.length) {
        chips[0].textContent = 'fil ' + eur(cost.filament)
        chips[1].textContent = 'pow ' + eur(cost.power)
        chips[2].textContent = 'Σ ' + eur(cost.total) + (units > 1 ? ` (${units}× → ${eur(cost.total / units)}/u)` : '')
      }
    }
    const commit = () => {
      state.history.forEach(h => { if (h.gcodeName === nm) h.qty = inp.value })
      persist(); renderVisible()
    }
    inp.onblur = commit
    inp.onkeydown = e => { if (e.key === 'Enter') inp.blur() }
  })
  q('.job-del').forEach(b => {
    b.onclick = () => {
      const nm = b.dataset.nm
      const j = findRow(b.dataset.pr, nm)
      if (j) openDeleteDialog([j])
    }
  })
  // thumbnail = the 3D trigger (the separate 3D button is gone; tap the image).
  q('.job-img').forEach(box => {
    box.onclick = () => {
      const j = findRow(box.dataset.pr, box.dataset.nm)
      if (j) open3d(j, box)
    }
  })
  // multi-select checkboxes
  q('.sel-box').forEach(cb => {
    cb.onchange = () => {
      if (cb.checked) sel.add(cb.dataset.nm); else sel.delete(cb.dataset.nm)
      updateSelUI(rows)
    }
  })
  // play button = send this item to its ORIGIN printer (a REAL print).
  // Disabled buttons never fire; the title already names the asleep printer.
  q('.job-playbtn').forEach(b => {
    b.onclick = () => {
      const j = findRow(b.dataset.pr, b.dataset.nm)
      if (!j) return
      if (!fleetOk(j.printer)) { toast(`${printerNameOf(j.printer)} is asleep — wake its screen to print.`, false); return }
      if (isPrinting(j.printer)) { toast(`${printerNameOf(j.printer)} is busy — a print is running.`, false); return }
      sendToPrinter([j])
    }
  })
}

function summarizeJob(j, idx, isGcode) {
  const f = matchFilament(j.material, state)
  const cost = rowCost(j)
  const units = rowQty(j)
  // dead thumbUrl (file removed from the printer) -> hide the <img> instead of
  // showing the browser's broken-image glyph; the box stays tappable for 3D.
  const img = j.thumb ? `<img src="${j.thumb}" alt="">` : (j.thumbUrl ? `<img loading="lazy" src="${j.thumbUrl}" data-lazy onerror="this.style.display='none'">` : '')
  const selVal = f ? f.name : (state.filaments.some(fl => fl.name === j.material) ? j.material : '')
  const matOpts = state.filaments.map(fl => `<option value="${fl.name}" ${fl.name === selVal ? 'selected' : ''}>${fl.name}</option>`).join('')
  const names = groupNames()
  const gOpts = names.map(n => `<option value="${n}" ${j.group === n ? 'selected' : ''}>${n}</option>`).join('')
  const checked = sel.has(j.gcodeName)
  const nm = j.gcodeName
  // origin printer drives the play button: a row can only be printed/deleted
  // from the printer it came from, and only while that printer is awake.
  const origin = j.printer || state.activePrinterId
  const originOk = fleetOk(origin), originBusy = isPrinting(origin)
  const playDis = !originOk || originBusy
  const playTitle = originBusy ? printerNameOf(origin) + ' is busy'
    : !originOk ? printerNameOf(origin) + ' is asleep — wake its screen'
    : 'Send to printer'
  const multi = livePrinters().length > 1
  const badge = multi ? `<span class="pr-badge prb-${prColorIdx(origin)}" title="From ${printerNameOf(origin)}">${printerNameOf(origin)}</span>` : ''
  return `
  <div class="job ${f ? '' : 'nofil'}">
    <div class="job-left">
      <div class="job-img" data-nm="${nm}" data-pr="${origin}" title="Tap for 3D">${img}</div>
      <div class="job-actions">
        ${isGcode ? `<input type="checkbox" class="sel-box" data-nm="${nm}" ${checked ? 'checked' : ''} title="Select for delete">` : ''}
        <button class="job-playbtn" data-nm="${nm}" data-pr="${origin}" title="${playTitle}" ${playDis ? 'disabled' : ''}>▶</button>
      </div>
    </div>
    <div class="job-meta">
      <div class="job-name">${badge}<span class="job-nmtxt" title="${nm}">${nm}</span></div>
      <div class="job-sub">${fmtDate(j.start)} · ${fmtDur(j.timeSec)} · ${fmtMm(j.materialMm)}</div>
      <div class="job-matrow">
        <label class="jcell" title="Material override">
          <span class="fk">mat</span>
          <select class="job-mat" data-nm="${nm}" aria-label="Material">
            <option value="" ${selVal === '' ? 'selected' : ''}>material…</option>
            ${matOpts}
          </select>
        </label>
        <label class="jcell" title="Group">
          <span class="fk">grp</span>
          <select class="job-grp" data-nm="${nm}" aria-label="Group">
            <option value="" ${!j.group ? 'selected' : ''}>——</option>
            ${gOpts}
            <option value="__new__">＋ new group…</option>
          </select>
        </label>
        <label class="jcell" title="Copies — cost per unit divides by this">
          <span class="fk">qnt</span>
          <input type="number" min="1" step="1" class="job-qty" data-nm="${nm}" value="${units === 1 ? '' : units}" ${units > 1 ? '' : 'placeholder="1"'}>
        </label>
      </div>
      <div class="job-cost">
        <span class="chip">fil ${eur(cost.filament)}</span>
        <span class="chip">pow ${eur(cost.power)}</span>
        <span class="chip total">Σ ${eur(cost.total)}${units > 1 ? ` <small>(${units}× → ${eur(cost.total / units)}/u)</small>` : ''}</span>
        <button class="job-del" data-nm="${nm}" title="Delete…">✕</button>
      </div>
    </div>
  </div>`
}

// sync the select-all checkbox + "Delete selected (n)" button without a full re-render
function updateSelUI(rows) {
  const cnt = document.getElementById('sel-count')
  const btn = document.getElementById('btn-del-sel')
  const all = document.getElementById('sel-all')
  if (cnt) cnt.textContent = sel.size
  if (btn) { btn.disabled = sel.size === 0; btn.textContent = `Delete selected (${sel.size})` }
  if (all && rows) {
    const vis = rows.length
    all.checked = vis > 0 && rows.every(({ j }) => sel.has(j.gcodeName))
  }
}

function groupAggregates() {
  const map = {}
  state.history.forEach(j => {
    if (!j.group) return
    const a = map[j.group] || (map[j.group] = { name: j.group, count: 0, mm: 0, sec: 0, grams: 0, fil: 0, pow: 0, units: 0, parts: [] })
    a.count++; a.mm += j.materialMm || 0; a.sec += j.timeSec || 0
    a.units += rowQty(j)
    const c = rowCost(j)
    a.grams += (c.grams || 0); a.fil += c.filament; a.pow += c.power
    a.parts.push(j)
  })
  const out = Object.values(map).map(a => ({ ...a, total: a.fil + a.pow }))
  out.sort((x, y) => x.name.localeCompare(y.name))
  return out
}

// Groups tab: which cards are expanded (session-only; resets on reload).
const openGroups = new Set()
// expand/collapse the component list inside a group card
function bindGroupCards(box) {
  box.querySelectorAll('.agg-toggle').forEach(btn => {
    btn.onclick = () => {
      const nm = btn.dataset.grp
      const body = btn.nextElementSibling // the .agg-body right after the header
      if (!body) return
      const open = body.classList.toggle('open')
      if (open) openGroups.add(nm); else openGroups.delete(nm)
      btn.setAttribute('aria-expanded', open)
      const caret = btn.querySelector('.agg-caret')
      if (caret) caret.textContent = open ? '▾' : '▸'
    }
  })
}

// ---------- status tab (fleet) ----------
// Live print state for EVERY printer, polled the way each printer's own web UI
// does (fetchStatus auto-routes: Creality WS :9999 stock or Moonraker :7125).
// The firmware `state` enum (from the KE web UI's statusArr):
//   0 stopped · 1 Printing · 2 complete · 3 failed · 4 aborted · 5 paused
// These printers DROP Wi-Fi when their screen sleeps, so "no answer" is the
// normal resting state — shown as neutral gray "Asleep", never red. Red is
// reserved for a reachable printer reporting failed/aborted.
// fleetMap: printer id -> { status, ok, at (last seen ok), fails, nextTry }
const fleetMap = new Map()
window.__fleet = fleetMap   // debug hook (console: __fleet)
let expandedPrinter = ''     // status card expanded inline (accordion)
const STATE_LABEL = { 0: 'stopped', 1: 'Printing', 2: 'printing complete', 3: 'failed', 4: 'aborted', 5: 'paused' }

function fleetStatus(id) { const e = fleetMap.get(id); return e && e.ok ? e.status : null }
function fleetOk(id) { const e = fleetMap.get(id); return !!(e && e.ok) }
function fleetAt(id) { const e = fleetMap.get(id); return e && e.ok ? e.at : 0 }
function isPrinting(id) { const s = fleetStatus(id); return !!(s && s.state === 1) }
function statusStateText(id) {
  const s = fleetStatus(id)
  if (!s) return 'Asleep'
  const n = Number(s.state)
  return STATE_LABEL[n] != null ? STATE_LABEL[n] : 'Printing'
}
function seenAgo(at) {
  if (!at) return 'never seen'
  const m = Math.round((Date.now() - at) / 60000)
  if (m < 1) return 'seen just now'
  if (m < 60) return `seen ${m}m ago`
  return `seen ${Math.round(m / 60)}h ago`
}

function renderStatus() {
  const box = document.getElementById('status')
  if (!box) return
  const prs = livePrinters()
  if (!prs.length) {
    box.innerHTML = `<div class="card empty"><p>No printers yet.</p>
      <p>Open <b>⚙ Settings → Printers</b> and add one by its IP.</p></div>`
    return
  }
  const allAsleep = prs.every(p => !fleetOk(p.id))
  box.innerHTML = `
    ${allAsleep ? `<div class="fleet-banner">No printers reachable — these printers sleep with their screen. Wake one, then tap its card.</div>` : ''}
    <div class="status-grid">${prs.map(printerCardHtml).join('')}</div>`
  box.querySelectorAll('.pstat-card').forEach(c => {
    c.onclick = () => {
      const id = c.dataset.pr
      if (!fleetOk(id)) { pollPrinter(printerById(id)).then(afterPoll); return }
      expandedPrinter = expandedPrinter === id ? '' : id
      renderStatus()
    }
  })
}
function fv(v){
  if (v == null) return '—'
  const nn = +v
  return (Math.round(nn * 100) / 100) + '%'
}
function tempChip(k, v) {
  return `<span class="tchip"><b>${k}</b> ${v != null ? Math.round(+v) : '—'}°</span>`
}
function printerCardHtml(pr) {
  const ok = fleetOk(pr.id)
  const s = fleetStatus(pr.id)
  const printing = ok && !!s && s.state === 1
  const errored = ok && !!s && (s.state === 3 || s.state === 4)
  const expanded = expandedPrinter === pr.id
  const dotCls = !ok ? 'asleep' : errored ? 'err' : printing ? 'print' : 'ok'
  const stateWord = !ok ? 'Asleep' : (s ? statusStateText(pr.id) : 'Idle')
  if (!ok) {
    return `<div class="pstat-card asleep" data-pr="${pr.id}" title="Tap to retry">
      <div class="pstat-head"><span class="fdot ${dotCls}"></span><span class="pstat-name">${pr.name}</span></div>
      <div class="pstat-state asleep">💤 Asleep</div>
      <div class="pstat-seen">${seenAgo(fleetAt(pr.id))} · tap to retry</div>
    </div>`
  }
  if (!s) {
    // reachable but status not reported (protocol answered the socket only)
    return `<div class="pstat-card idle" data-pr="${pr.id}">
      <div class="pstat-head"><span class="fdot ${dotCls}"></span><span class="pstat-name">${pr.name}</span></div>
      <div class="pstat-state idle">Idle</div>
      <div class="pstat-seen">reachable · live status not reported</div>
    </div>`
  }
  const prog = Math.round(Math.min(100, Math.max(0, Number(s.printProgress) || 0)))
  const pname = (s.printFileName || '').split('/').pop() || ''
  if (!expanded) {
    return `<div class="pstat-card ${printing ? 'printing' : 'idle'}${errored ? ' errored' : ''}" data-pr="${pr.id}" title="Tap for detail">
      <div class="pstat-head"><span class="fdot ${dotCls}"></span><span class="pstat-name">${pr.name}</span></div>
      <div class="pstat-state ${printing ? 'printing' : errored ? 'err' : 'idle'}">${stateWord}</div>
      ${printing ? `<div class="stat-progress"><i style="width:${prog}%"></i></div>
        <div class="pstat-prog">${prog}% · ${fmtClock(+s.printLeftTime || 0)} left</div>` : ''}
      <div class="pstat-temps">${tempChip('🔥', s.nozzleTemp)}${tempChip('▦', s.bedTemp0)}</div>
    </div>`
  }
  // expanded: full detail for this printer (filename, image, all stats)
  let printImg = null
  if (pname) {
    const row = state.history.find(h => h.printer === pr.id && (h.gcodeName === pname || (h.filename || '').split('/').pop() === pname))
    if (row && row.thumb) printImg = row.thumb
  }
  if (!printImg) {
    // Fallback: this printer's most-recently printed row (max `start`).
    const last = state.history.filter(h => h.printer === pr.id).sort((a, b) => (a.start || 0) - (b.start || 0)).pop()
    if (last && last.thumb) printImg = last.thumb
  }
  return `<div class="pstat-card expanded ${printing ? 'printing' : 'idle'}" data-pr="${pr.id}">
    <div class="pstat-head"><span class="fdot ${dotCls}"></span><span class="pstat-name">${pr.name}</span>
      <span class="pstat-caret">▾</span></div>
    <div class="pstat-state ${printing ? 'printing' : errored ? 'err' : 'idle'}">${stateWord}${pname ? ` — ${pname}` : ''}</div>
    ${printing && printImg ? `<img class="status-img" src="${printImg}" alt="current print">` : ''}
    ${printing ? `<div class="stat-progress"><i style="width:${prog}%"></i></div>` : ''}
    <div class="stat-rows">
      ${printing ? `<div class="stat"><div class="k">time</div><div class="v">${prog}%</div></div>` : ''}
      <div class="stat"><div class="k">nozzle</div><div class="v">${s.nozzleTemp != null ? Math.round(+s.nozzleTemp) : '—'} °C</div></div>
      <div class="stat"><div class="k">bed</div><div class="v">${s.bedTemp0 != null ? Math.round(+s.bedTemp0) : '—'} °C</div></div>
      ${printing ? `<div class="stat"><div class="k">part fan</div><div class="v">${fv(s.modelFanPct)}</div></div>
        <div class="stat"><div class="k">elapsed</div><div class="v">${fmtClock(+s.printJobTime || 0)}</div></div>
        <div class="stat"><div class="k">time to finish</div><div class="v">${fmtClock(+s.printLeftTime || 0)}</div></div>` : ''}
    </div>
    <div class="pstat-foot">${pr.url ? escAttr(pr.url) : 'no address set'} · ${seenAgo(fleetAt(pr.id))}</div>
  </div>`
}

// Send one (or more) item(s) to the printer — a REAL print. The play button on
// each gcode/history row calls this with that row; the Status tab keeps it for
// its own use. Confirm first, then fire the firmware `printprt` command for
// each part (one at a time so the firmware arms them in order).
async function sendToPrinter(targets, btn) {
  targets = (targets || []).filter(j => j && (j.delPath || j.filename))
  if (!targets.length) { toast('No printable path for that item.', false); return }
  const confirmMsg = targets.length > 1
    ? `Start a REAL print of ${targets.length} part(s)? They'll print one after another.`
    : `Start a REAL print of "${targets[0].gcodeName}"?`
  if (!confirm(confirmMsg)) return
  const t0 = targets[0]
  // print on the row's ORIGIN printer — a file lives on one machine's SD
  const origin = printerById(t0.printer) || activePrinter()
  if (!origin || !origin.url) { toast('No printer address for that item.', false); return }
  try { await startPrint(origin.url, t0.delPath || t0.filename) }
  catch (e) { toast('Print start failed: ' + (e.message || e), false) }
  // let the print arm, then re-poll so the Status card flips to Printing
  setTimeout(() => {
    refreshStatusNow()
    if (btn) btn.disabled = false
  }, 1500)
}

// ---------- fleet polling ----------
// Poll every printer on the same 5s beat, staggered ~400ms apart. A printer
// that doesn't answer backs off exponentially (capped at 60s) — sleeping
// printers must not cause a reconnect storm on the phone. All polling pauses
// while the app is hidden and resumes with a burst on visibilitychange.
async function pollPrinter(pr) {
  if (!pr || !pr.url) return
  let e = fleetMap.get(pr.id)
  if (!e) { e = { ok: false, fails: 0, at: 0 }; fleetMap.set(pr.id, e) }
  // 1) fast liveness probe (does the socket open?) — this is what gates
  // Import/▶, so it must resolve in ms, never wait on a status timeout.
  let alive = false
  try { alive = await probePrinter(pr.url) } catch (err) { alive = false }
  if (!alive) {
    e.ok = false; e.status = null
    e.fails = (e.fails || 0) + 1
    e.nextTry = Date.now() + Math.min(60000, 5000 * Math.pow(2, Math.min(4, e.fails)))
    return
  }
  const wasOk = e.ok
  e.ok = true; e.fails = 0; e.at = Date.now()
  if (!wasOk) afterPoll()   // just woke up: unlock buttons now
  // 2) live status, best effort — a printer can answer the socket but not
  // report status; that stays "awake, no data" rather than "asleep".
  try {
    const s = await fetchStatus(pr.url)
    e.status = s; e.nextTry = Date.now() + 5000
    const before = pr.name
    autoNamePrinter(pr)
    if (pr.name !== before) { persist(); renderHeader() }
  } catch (err) {
    e.status = null
    e.nextTry = Date.now() + 5000
  }
}
function afterPoll() {
  syncImportButtons()
  syncPlayButtons()
  renderChip()
  if (activeTab === 'status') renderStatus()
}
// Re-poll the ACTIVE printer right now (the fleet loop also keeps all fresh).
async function refreshStatusNow() {
  const a = activePrinter()
  if (!a || !a.url) { afterPoll(); return }
  await pollPrinter(a)
  afterPoll()
}
function statusTick() {
  if (document.hidden) return
  const now = Date.now()
  livePrinters().forEach((pr, i) => {
    const e = fleetMap.get(pr.id)
    if (e && e.nextTry && now < e.nextTry) return
    setTimeout(() => { pollPrinter(pr).then(afterPoll) }, i * 400)
  })
}
function statusStartPolling() {
  if (window.__statusPoll) return
  window.__statusPoll = setInterval(statusTick, 5000)
  document.addEventListener('visibilitychange', () => { if (!document.hidden) statusTick() })
}

// ---------- delete (list only, or list + SD) ----------
// jobs: array of job objects to delete
function openDeleteDialog(jobs) {
  if (!jobs.length) return
  const sdable = jobs.filter(j => j.delPath || j.filename)
  const overlay = el('div', 'v3d-modal on')
  overlay.id = 'del-modal'
  overlay.innerHTML = `
    <div class="del-card">
      <div class="del-head"><b>Delete ${jobs.length} file${jobs.length > 1 ? 's' : ''}</b>
        <button class="v3d-x" title="Cancel">✕</button></div>
      <div class="del-body">
        <p class="hint">Pick how to delete:</p>
        <div class="del-list">
          ${jobs.slice(0, 40).map(j => `<div title="${j.gcodeName}">${j.gcodeName}</div>`).join('')}
          ${jobs.length > 40 ? `<div>… and ${jobs.length - 40} more</div>` : ''}
        </div>
        <div class="del-opt">
          <button data-mode="list" class="picked">Remove from list only<small>File stays on the Ender 3 SD.</small></button>
          ${sdable.length ? `<button data-mode="sd">Also delete from SD<small>Permanently erases ${sdable.length} file${sdable.length > 1 ? 's' : ''} from the printer.</small></button>` : ''}
        </div>
        ${sdable.length ? '<p class="del-note">“Also delete from SD” is permanent — the file is gone from the printer, not just this list.</p>' : ''}
      </div>
    </div>`
  document.body.appendChild(overlay)
  const close = () => overlay.remove()
  overlay.querySelector('.v3d-x').onclick = close
  overlay.onclick = e => { if (e.target === overlay) close() }

  const doDelete = async (sd) => {
    close()
    const keys = new Set(jobs.map(j => jobKey(normalizeRow(j))))
    // always remove from the list; "sd" additionally erases the files on the printer
    state.history = state.history.filter(h => !keys.has(jobKey(normalizeRow(h))))
    sel.clear()
    persist()
    renderVisible()
    updateSelUI(rowsFor(activeTab))
    if (!sd) { toast(`Removed ${keys.size} from the list (SD untouched).`); return }

    // SD erase, ONE FILE AT A TIME, verified.
    // The KE firmware gives no ack for deleteprt (probed: it only pushes
    // unsolicited telemetry), and 50 back-to-back deletes over one socket can
    // be lost. So: a fresh socket per file, a settle gap, then we re-list the
    // SD and confirm each file is actually gone — no ghost files.
    const total = sdable.length
    const t0 = performance.now()

    // 1) delete one by one (fresh socket each, ~250ms gap), each file on its
    // ORIGIN printer — a group can span printers
    const delprog = el('div', 'toast ok')
    delprog.id = 'delprog'
    document.body.appendChild(delprog)
    for (let i = 0; i < total; i++) {
      const j = sdable[i]
      const path = j.delPath || j.filename
      const nm = (j.gcodeName || path).split('/').pop()
      delprog.textContent = `Erasing ${i + 1}/${total}… ${nm}`
      const pr = printerById(j.printer) || activePrinter()
      try {
        await delGcode(pr.url, path)
      } catch (e) { /* re-list below will tell the truth */ }
      await new Promise(r => setTimeout(r, 250)) // let the firmware settle
    }
    delprog.remove()

    // 2) VERIFY: pull each involved printer's file list and see who is really gone
    const stillThere = new Set()
    const delGroups = new Map()
    for (const j of sdable) {
      const id = j.printer || state.activePrinterId
      if (!delGroups.has(id)) delGroups.set(id, [])
      delGroups.get(id).push(j)
    }
    for (const [id, list] of delGroups) {
      const pr = printerById(id) || activePrinter()
      let listed = null
      try {
        const { files } = await fetchLibrary(pr.url, {})
        listed = files
      } catch (e) { listed = null }
      if (listed) {
        const present = new Set(listed.map(f => f.gcodeName))
        for (const j of list) if (present.has(j.gcodeName)) stillThere.add(j.gcodeName)
      }
    }

    const secs = ((performance.now() - t0) / 1000).toFixed(0)
    if (stillThere.size) {
      // some are still on the SD. They're already out of the local list, so a
      // retry needs their delPath — keep the job objects we still have.
      const leftovers = sdable.filter(j => stillThere.has(j.gcodeName))
      const t = el('div', 'toast err del-retry')
      document.body.appendChild(t)
      t.textContent = `Still on the SD: ${leftovers.length}/${total} — `
      const b = el('button', 're', 'Re-erase')
      b.onclick = () => { t.remove(); openDeleteDialog(leftovers) }
      t.appendChild(b)
      // keep it up ~9s so it can't vanish mid-read
      setTimeout(() => t.remove(), 9000)
    } else {
      toast(`Erased ${total} from the SD in ${secs}s.`, true)
    }
  }

  overlay.querySelector('[data-mode="list"]').onclick = () => doDelete(false)
  const sdBtn = overlay.querySelector('[data-mode="sd"]')
  if (sdBtn) sdBtn.onclick = () => {
    if (!confirm('Erase ' + sdable.length + ' file(s) from the Ender 3 SD? This is permanent.')) return
    doDelete(true)
  }
}

// ---------- printer chip (header) + import gating ----------
let importing = false
// The two Import buttons are gated on the ACTIVE printer's live state: off
// until its socket opens, so a phone that can't reach the LAN can't tap a
// dead button. While an import is running both stay off (no double-tap).
function syncImportButtons() {
  const b1 = document.getElementById('btn-import')
  const b2 = document.getElementById('btn-importall')
  const enabled = fleetOk(state.activePrinterId) && !importing
  if (b1) b1.disabled = !enabled
  if (b2) b2.disabled = !enabled
}
// The old reachability pill became the printer selector chip: the dot IS the
// active printer's live state (green ok · orange printing · gray asleep).
// Dots everywhere read fleetMap — one poll, one source of truth.
function renderChip() {
  const c = document.getElementById('printer-chip')
  if (!c) return
  const a = activePrinter()
  const dot = c.querySelector('.dot'), nm = c.querySelector('.nm')
  if (!a) { if (nm) nm.textContent = 'no printer'; if (dot) dot.className = 'dot asleep'; return }
  const ok = fleetOk(a.id)
  const cls = !ok ? 'asleep' : isPrinting(a.id) ? 'print' : 'ok'
  if (dot) dot.className = 'dot ' + cls
  if (nm) nm.textContent = a.name
  c.title = ok ? (isPrinting(a.id) ? a.name + ' — printing' : a.name + ' — connected')
    : a.name + ' — asleep. Tap to switch.'
}
function hostOfUrl(url) {
  return String(url || '').replace(/^[a-z]+:\/\//i, '').replace(/:\d+.*$/, '')
}
function openPrinterSheet() {
  const old = document.getElementById('pr-sheet')
  if (old) { old.remove(); return }   // second tap closes
  const overlay = el('div', 'pr-sheet on')
  overlay.id = 'pr-sheet'
  const rows = livePrinters().map(p => {
    const ok = fleetOk(p.id)
    const cls = !ok ? 'asleep' : isPrinting(p.id) ? 'print' : 'ok'
    return `<button class="pr-sheet-row${p.id === state.activePrinterId ? ' on' : ''}" data-pid="${p.id}">
      <span class="fdot ${cls}"></span>
      <span class="pr-sheet-nm">${p.name}</span>
      <span class="pr-sheet-ip">${p.url ? hostOfUrl(p.url) : 'no address'}</span>
      ${p.id === state.activePrinterId ? '<span class="pr-sheet-check">✓</span>' : ''}
    </button>`
  }).join('')
  overlay.innerHTML = `<div class="pr-sheet-card">
    <div class="pr-sheet-head">Printers</div>
    ${rows || '<p class="hint">No printers yet.</p>'}
    <button class="pr-sheet-row add" id="pr-sheet-add">＋ Add printer</button>
  </div>`
  document.body.appendChild(overlay)
  overlay.onclick = e => { if (e.target === overlay) overlay.remove() }
  overlay.querySelectorAll('.pr-sheet-row[data-pid]').forEach(b => {
    b.onclick = () => { overlay.remove(); setActivePrinter(b.dataset.pid) }
  })
  overlay.querySelector('#pr-sheet-add').onclick = () => { overlay.remove(); setTab('settings') }
  statusTick()   // probe burst so the dots are fresh the moment the sheet opens
}
// legacy no-op: the pill element is gone (the chip replaced it)
function setPill() {}
// Play buttons track each row's ORIGIN printer: asleep or busy → off.
function syncPlayButtons() {
  document.querySelectorAll('.job-playbtn').forEach(b => {
    const id = b.dataset.pr || state.activePrinterId
    const dis = !fleetOk(id) || isPrinting(id)
    if (b.disabled === dis) return
    b.disabled = dis
    b.title = isPrinting(id) ? printerNameOf(id) + ' is busy'
      : !fleetOk(id) ? printerNameOf(id) + ' is asleep — wake its screen'
      : 'Send to printer'
  })
}
// kept for older call sites (import guards): re-probe the active printer now
function refreshPrinterStatus() { return refreshStatusNow() }

// ---------- settings tab ----------
function renderSettings() {
  const box = document.getElementById('settings')
  box.innerHTML = `
    <div class="card printers-card">
      <div class="row"><b>Printers</b> <span class="hint">(name · address)</span></div>
      ${livePrinters().map(p => `
        <div class="prow" data-pid="${p.id}">
          <span class="fdot ${!fleetOk(p.id) ? 'asleep' : isPrinting(p.id) ? 'print' : 'ok'}" title="${fleetOk(p.id) ? 'online' : 'asleep / unreachable'}"></span>
          <input class="p-name" data-pid="${p.id}" value="${escAttr(p.name)}" aria-label="Printer name">
          <input class="p-url" data-pid="${p.id}" value="${escAttr(p.url)}" placeholder="192.168.1.103 → :9999 · or ws://ip:7125" aria-label="Printer address">
          <button class="iconbtn p-del" data-pid="${p.id}" title="Remove printer">✕</button>
        </div>`).join('') || '<div class="row"><span class="hint">No printers yet — add one below.</span></div>'}
      <div class="row"><button id="add-printer" class="ghost">+ add printer</button></div>
      <span class="hint">Tap the name up top to switch printers; imports and ▶ go to the selected one. Printers that don't answer show as asleep — that's normal when their screen is off; saving still works.</span>
    </div>
    <div class="card">
      <div class="row">
        <button id="btn-getthumbs" class="primary">Get missing thumbnails (save locally)</button>
        <span class="hint" id="getthumbs-status">Fetches every missing printer thumbnail and stores it in this device (data URLs in local storage), so images show offline and anywhere. 404 prints just stay without an image.</span>
      </div>
      <div class="row two">
        <label>€ / kWh<input type="number" step="any" min="0" id="s-kwh" value="${state.pricePerKwh}"></label>
        <label>Printer power (W)<input type="number" step="any" min="0" id="s-w" value="${state.powerWatts}"></label>
      </div>
      <div class="row two">
        <label>Currency
          <select id="s-cur">
            ${Object.entries(CURS).map(([code, sym]) => `<option value="${code}" ${state.currency === code ? 'selected' : ''}>${code} — ${sym}</option>`).join('')}
          </select>
        </label>
        <label class="cur-hint"><span class="hint">Changes the symbol everywhere (calc, history, gcode).</span></label>
      </div>
      <p class="hint">Phone must be on the printer's LAN. <b>History</b> = measured recent prints (last 50). <b>Gcode</b> = the whole SD library. One row per gcode — ✕ deletes (list only, or also from SD), × sets copies (cost/unit).</p>
      <div class="row">
        <label>Imported data
          <button id="btn-clear" class="danger">Clear imported data</button>
        </label>
        <span class="hint">Removes every imported print (History + Gcode) and its material overrides. Your filaments, prices, currency and printer URL stay.</span>
      </div>
    </div>
    <div class="card mats">
      <div class="row"><b>Filaments</b> <span class="hint">(name · €/kg · density g/cm³)</span></div>
      ${state.filaments.map((f, i) => `
        <div class="mrow">
          <input data-m="n" data-i="${i}" value="${f.name}">
          <input type="number" step="any" data-m="p" data-i="${i}" value="${f.price}">
          <input type="number" step="any" data-m="d" data-i="${i}" value="${f.density}">
          <button data-delf="${i}" class="iconbtn">✕</button>
        </div>`).join('')}
      <button id="add-mat" class="ghost">+ add material</button>
    </div>
    <p class="hint" style="text-align:center;margin:10px 0">build ${__APP_BUILD__}</p>`

  const bind = (selSel, key) => { const n = document.querySelector(selSel); n && (n.oninput = e => { state[key] = e.target.value; persist() }) }
  // ---- printer list: rename / re-address / remove / add ----
  box.querySelectorAll('.p-name').forEach(inp => {
    inp.onchange = () => {
      const p = printerById(inp.dataset.pid); if (!p) return
      p.name = inp.value.trim() || p.name
      persist(); renderHeader(); renderSettings()
    }
  })
  box.querySelectorAll('.p-url').forEach(inp => {
    inp.onchange = async () => {
      const p = printerById(inp.dataset.pid); if (!p) return
      p.url = normalizePrinterUrl(inp.value)
      if (p.id === state.activePrinterId) syncPrinterUrl()
      persist()
      await pollPrinter(p)          // warn-don't-block: saving never depends on it
      renderChip(); renderStatus()
      if (fleetOk(p.id)) {
        autoNamePrinter(p); persist()
        toast(`${p.name} is online.`)
        renderSettings()
      } else {
        toast(`Couldn't reach ${p.url || '(empty)'} — saved anyway. It may just be asleep.`, false)
      }
    }
  })
  box.querySelectorAll('.p-del').forEach(b => {
    b.onclick = () => {
      const p = printerById(b.dataset.pid); if (!p) return
      if (!confirm(`Remove ${p.name}?`)) return
      // rows that came from this printer keep a tombstone so their badges and
      // the filter chips still resolve; a printer nothing references is gone.
      if (state.history.some(h => h.printer === p.id)) p.removed = true
      else state.printers = state.printers.filter(x => x.id !== p.id)
      if (state.activePrinterId === p.id) {
        state.activePrinterId = (livePrinters()[0] || {}).id || ''
        syncPrinterUrl()
      }
      fleetMap.delete(p.id)
      persist(); renderSettings(); renderHeader(); renderVisible()
      if (activeTab === 'status') renderStatus()
    }
  })
  document.getElementById('add-printer').onclick = () => {
    state.printers.push({ id: 'p' + Date.now().toString(36), name: 'New printer', url: '' })
    persist(); renderSettings()
  }
  bind('#s-kwh', 'pricePerKwh'); state.pricePerKwh = num(document.getElementById('s-kwh').value)
  bind('#s-w', 'powerWatts'); state.powerWatts = num(document.getElementById('s-w').value)
  // currency: flip the symbol app-wide (recalc every money view). Re-render
  // BOTH jobs lists — while Settings is open neither tab is .on but both are
  // in the DOM, so render each into its own container directly.
  const cur = document.getElementById('s-cur')
  cur.onchange = e => {
    state.currency = e.target.value
    persist()
    updateCalcStats()
    renderJobsInto('jobs-h', 'history')
    renderJobsInto('jobs-g', 'gcode')
    if (activeTab === 'groups') renderGroups()
  }

  // get missing thumbnails (fetch from the printer, store data: URLs locally)
  const thumbsBtn = document.getElementById('btn-getthumbs')
  if (thumbsBtn) thumbsBtn.onclick = async () => {
    thumbsBtn.disabled = true
    thumbsBtn.textContent = 'Fetching from the printer…'
    const status = document.getElementById('getthumbs-status')
    if (status) status.textContent = 'Fetching…'
    let saved = 0
    try { saved = await backfillThumbs() } catch (e) { }
    thumbsBtn.disabled = false
    thumbsBtn.textContent = 'Get missing thumbnails (save locally)'
    const n = state.history.filter(j => j.thumb).length
    toast(`Thumbnails saved: ${saved}. (${n}/${state.history.length} now have an image.)`, saved > 0 || n > 0)
    if (status) status.textContent = (saved ? `Saved ${saved}. ` : 'Nothing new (all missing prints are 404 on the printer, or it’s not reachable right now). ') + 'The bytes are in this device — they show offline and anywhere.'
  }

  // clear imported data (all History + Gcode rows + material overrides); keep settings/filaments
  const clearEl = document.getElementById('btn-clear')
  if (clearEl) clearEl.onclick = () => {
    const n = state.history.length
    if (!n) { toast('Nothing imported to clear.'); return }
    if (!confirm('Clear all ' + n + ' imported print(s) and their material overrides? Settings, filaments, currency and printer URL are kept.')) return
    state.history = []
    state.materialOverrides = {}
    persist()
    renderVisible()
    toast('Imported data cleared.')
  }

  document.querySelectorAll('[data-m]').forEach(inp => inp.oninput = e => {
    const i = +inp.dataset.i, k = inp.dataset.m
    if (k === 'n') state.filaments[i].name = e.target.value
    if (k === 'p') state.filaments[i].price = num(e.target.value)
    if (k === 'd') state.filaments[i].density = num(e.target.value)
    persist()
  })
  document.querySelectorAll('[data-delf]').forEach(b => b.onclick = () => {
    state.filaments.splice(+b.dataset.delf, 1); persist(); renderSettings()
  })
  document.getElementById('add-mat').onclick = () => {
    state.filaments.push({ name: 'New', price: 20, density: 1.24 }); persist(); renderSettings()
  }
}

// Parse a print duration from a gcode filename: "4h14m", "28m59s", or "48m"
function parseTimeName(name) {
  const n = String(name).replace(/\.gcode$/i, '')
  let m = n.match(/(\d+)h(\d+)m/)
  if (m) return (+m[1]) * 3600 + (+m[2]) * 60
  m = n.match(/(\d+)m(\d+)s/)
  if (m) return (+m[1]) * 60 + (+m[2])
  m = n.match(/(\d+)m$/)
  if (m) return (+m[1]) * 60
  return 0
}

// ---------- 3D gcode viewer ----------
let viewerClose = null
function printerBaseNow() {
  const b = state.printerBase
  if (b) return b
  try { return baseFromWs(state.printerUrl) } catch (e) { return 'http://' + (hostOf(state.printerUrl) || state.printerUrl).replace(/:\d+$/, '') }
}
function ensureModal() {
  let m = document.getElementById('v3d-modal')
  if (m) return m
  m = document.createElement('div')
  m.id = 'v3d-modal'
  m.className = 'v3d-modal'
  m.innerHTML = `
    <div class="v3d-card">
      <div class="v3d-head">
        <span class="v3d-title"></span>
        <button class="v3d-x" title="Close">✕</button>
      </div>
      <div class="v3d-scene"></div>
      <div class="v3d-info"></div>
    </div>`
  document.body.appendChild(m)
  const closeBtn = m.querySelector('.v3d-x')
  closeBtn.onclick = close3d
  m.onclick = e => { if (e.target === m) close3d() }
  return m
}
function close3d() {
  const m = document.getElementById('v3d-modal')
  if (!m) return
  m.classList.remove('on')
  setTimeout(() => m && m.remove(), 250)
  if (viewerClose) { try { viewerClose() } catch (e) {} viewerClose = null }
}
async function open3d(j, btn) {
  if (!j) return
  const m = ensureModal()
  const title = m.querySelector('.v3d-title')
  const scene = m.querySelector('.v3d-scene')
  const info = m.querySelector('.v3d-info')
  title.textContent = j.gcodeName
  info.textContent = 'Opening… (downloading gcode from the printer)'
  m.classList.add('on')
  // download the gcode from the row's ORIGIN printer
  const _op = printerById(j.printer)
  const base = (_op && _op.url) ? baseFromWs(_op.url) : printerBaseNow()
  try {
    const handle = await openViewer3d({ base, gcodePath: j.filename || j.gcodeName, gcodeName: j.gcodeName, el: scene, onStatus: t => { info.textContent = t } }, fetchGcode)
    viewerClose = handle.close
    info.innerHTML = `
      <div class="v3d-stat">Z height</div>
      <div class="v3d-stat">segments</div>
      <div class="v3d-stat">layers</div>
      <div class="v3d-stat">slicer</div>
      <div class="v3d-sub">${fmtMm(j.materialMm)} filament · drag to orbit, pinch to zoom</div>`
    const s = handle.info
    const stats = info.querySelectorAll('.v3d-stat')
    stats[0].textContent = Math.round((s.bbox.z[1] - s.bbox.z[0])) + ' mm'
    stats[1].textContent = s.segs.toLocaleString()
    stats[2].textContent = s.layers || '—'
    stats[3].textContent = s.slicer || '—'
  } catch (e) {
    info.textContent = '3D failed: ' + (e.message || e)
    setTimeout(close3d, 2200)
  }
}

// ---------- import from printer (cumulative merge) ----------
let hydrating = false
// Pull thumbnails for rows stored WITHOUT one (imported by an older build, or a
// run where the fetch failed) and keep them as data: URLs in localStorage.
// Once the bytes are stored the rendered <img> is same-origin, so it works from
// any origin and offline. Serial fetch; 404/no-file rows
// simply stay thumbless (their <img> never renders). Returns rows saved.
async function backfillThumbs() {
  if (hydrating) return 0
  const rows = state.history.filter(j => !j.thumb && j.thumbUrl && j.filename)
  if (!rows.length) return 0
  hydrating = true
  let saved = 0
  for (const j of rows) {
    // thumbUrl is a FULL URL on the row's ORIGIN printer (stock :80 or
    // Moonraker :7125) — fetch it directly; routing via the ACTIVE printer
    // would send Moonraker rows down the stock path and find nothing.
    let b = await fetchThumbDirect(j.thumbUrl)
    if (!b) {
      // The Neo answers stock :9999 but its :80 thumbs send no CORS headers,
      // so fetch() can't store them. Fall back to that printer's Moonraker
      // endpoint (:7125, ACAO: *) which carries real slicer thumbnails.
      const pr = printerById(j.printer || state.activePrinterId)
      if (pr && pr.url) {
        const u2 = await thumbUrlFallback(pr.url, j.filename)
        if (u2) b = await fetchThumbDirect(u2)
      }
    }
    if (b) { j.thumb = await fixDarkThumb(await blobToDataUrl(b)); saved++ }
  }
  hydrating = false
  if (saved) { persist(); renderVisible() }
  return saved
}

// Plain image fetch with timeout (Moonraker sends CORS *; stock thumbs are
// same pattern). Returns a Blob or null.
async function fetchThumbDirect(url) {
  try {
    const r = await fetch(url, { mode: 'cors', signal: AbortSignal.timeout(8000) })
    if (!r.ok) return null
    const b = await r.blob()
    return b.type.startsWith('image/') ? b : null
  } catch { return null }
}

async function hydrateJob(j, base) {
  const ov = state.materialOverrides[j.gcodeName]
  j.material = ov || parseMaterial(j.gcodeName)
  if (j.thumb) return
  if (j.thumbUrl) {
    let b = await fetchThumbDirect(j.thumbUrl)
    if (!b) {
      const ap = activePrinter()
      if (ap && ap.url) {
        const u2 = await thumbUrlFallback(ap.url, j.filename)
        if (u2) b = await fetchThumbDirect(u2)
      }
    }
    if (b) j.thumb = await fixDarkThumb(await blobToDataUrl(b))
  }
}

async function importHistory() {
  const btn = document.getElementById('btn-import')
  const status = document.getElementById('import-status-h')
  const a = activePrinter()
  if (!a || !fleetOk(a.id)) {
    toast(`${a ? a.name : 'No printer'} not reachable — check you're on its LAN.`, false)
    refreshPrinterStatus()
    return
  }
  importing = true; syncImportButtons()
  btn.disabled = true
  try {
    const { base, jobs } = await fetchHistory(a.url, {
      onProgress: p => status.textContent = '… ' + p.step,
    })
    status.textContent = `got ${jobs.length} jobs — fetching thumbnails…`
    let got = 0
    for (const j of jobs) {
      await hydrateJob(j, base)
    }
    const byKey = new Map()
    state.history.forEach(j => byKey.set(jobKey(normalizeRow(j)), j))
    let added = 0
    for (const j of jobs) {
      normalizeRow(j).fromHistory = true
      j.printer = a.id   // tag origin: same filename on two printers = two rows
      const k = jobKey(j)
      if (!byKey.has(k)) { byKey.set(k, j); added++ }
      else {
        // this file is already known (it may have come from the gcode library
        // only) — keep the existing row and just mark it as history as well.
        const e = normalizeRow(byKey.get(k))
        e.fromHistory = true
        if (!e.timeSec && j.timeSec) e.timeSec = j.timeSec
        if (!e.thumb && j.thumb) e.thumb = j.thumb
      }
    }
    state.history = [...byKey.values()].sort((a, b) => b.start - a.start)
    state.printerBase = base
    // PERSIST FIRST. The rows (and their fromHistory/fromFile flags) used to
    // live only in memory: backfillThumbs() only calls persist() when it
    // actually saved a thumbnail, so an import with no thumbnails was lost on
    // the next reload. Persist unconditionally, then backfill.
    persist()
    const saved = await backfillThumbs()
    status.textContent = `imported +${added} new · ${saved} thumb(s) saved (list ${state.history.length})`
    toast(`+${added} new — list ${state.history.length}.`)
    setTab('history')
  } catch (e) {
    status.textContent = 'failed: ' + (e.message || e)
    toast('Import failed: ' + (e.message || e), false)
  } finally {
    importing = false
    syncImportButtons()
    // re-sync both Import buttons to the fresh reachability result
    refreshPrinterStatus()
  }
}

async function importAllGcodes() {
  const btn = document.getElementById('btn-importall')
  const status = document.getElementById('import-status-g')
  const ap = activePrinter()
  if (!ap || !fleetOk(ap.id)) {
    toast(`${ap ? ap.name : 'No printer'} not reachable — check you're on its LAN.`, false)
    refreshPrinterStatus()
    return
  }
  importing = true; syncImportButtons()
  btn.disabled = true
  try {
    const { base, files } = await fetchLibrary(ap.url, { onProgress: p => status.textContent = '… ' + p.step })
    status.textContent = `got ${files.length} gcode files…`
    state.printerBase = base
    // A gcode file may ALREADY be a row because it was imported as history.
    // The old code skipped those keys outright, so importing history first
    // left the Gcode tab permanently empty. Merge instead: flag the row as a
    // file row and fill in only the fields the SD listing knows better.
    const byKey = new Map()
    state.history.forEach(j => byKey.set(jobKey(normalizeRow(j)), j))
    let added = 0
    for (const j of files) {
      normalizeRow(j).fromFile = true
      j.printer = ap.id   // tag origin: same filename on two printers = two rows
      const k = jobKey(j)
      const e = byKey.get(k)
      if (!e) { j.timeSec = j.timeSec || parseTimeName(j.gcodeName)
        j.material = state.materialOverrides[j.gcodeName] || parseMaterial(j.gcodeName)
        byKey.set(k, j); added++; continue }
      // same file already present (imported as history) — do NOT skip it.
      e.fromFile = true
      if (e.delPath == null) e.delPath = j.delPath
      if (e.filename == null) e.filename = j.filename
      if (!e.thumbUrl) e.thumbUrl = j.thumbUrl
      if (!e.timeSec) e.timeSec = j.timeSec || parseTimeName(j.gcodeName)
      if (e.material == null) e.material = state.materialOverrides[j.gcodeName] || parseMaterial(j.gcodeName)
      if (!e.start && j.start) e.start = j.start
      if (!e.materialMm && j.materialMm) e.materialMm = j.materialMm
    }
    state.history = [...byKey.values()].sort((a, b) => (b.start || 0) - (a.start || 0))
    // thumbnails for these rows too: fetch at import time, store as data: URLs
    const saved = await backfillThumbs()
    persist()
    status.textContent = `imported +${added} gcode · ${saved} thumb(s) saved (tab ${rowsFor('gcode').length})`
    toast(`+${added} gcode files.`)
    setTab('gcode')
  } catch (e) {
    status.textContent = 'failed: ' + (e.message || e)
    toast('Import all failed: ' + (e.message || e), false)
  } finally {
    importing = false
    syncImportButtons()
    // re-sync both Import buttons to the fresh reachability result
    refreshPrinterStatus()
  }
}

// ---------- shell ----------
function render() {
  app.innerHTML = `
    <header class="top">
      <div class="top-row">
        <div class="brand">
          <img class="brand-ic" src="icon-192.png" alt="" width="28" height="28">
          <h1>PrintDock 3KE</h1>
        </div>
        <div class="top-actions">
          <button id="btn-cog" class="cog" title="Settings" aria-label="Settings">
            <svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true"><path d="M19.4 13.5c0-.32.02-.64-.02-.94l1.8-1.15c.15-.09.21-.25.18-.43a10 10 0 01-.32-.94.68.68 0 01-.15-.16l-2.12-.86a.66.66 0 01-.44-.1l-1.13-1.95a.62.62 0 01-.44-.27h-1.21a.62.62 0 01-.44-.14l-1.13-1.95a.6.6 0 01-.44-.27h-1.03a.62.62 0 01-.44.14l-1.13 1.95a.62.62 0 01-.44.14H9.02a.62.62 0 01-.44.14l-1.13-1.95a.6.6 0 01-.44-.14H6.02a.6.6 0 01-.44.14L4.45 7.98a.66.66 0 01-.44.1L1.89 8.94c-.15.09-.21.25-.18.43l.02.03a10 10 0 01.32.94.68.68 0 01.15.16l2.12.86a.66.66 0 01.44.1l1.13 1.95a.62.62 0 01.44.27h.9a.62.62 0 01.44-.14l1.13 1.95a.62.62 0 01.44.27h.44l-1.13 1.95a.62.62 0 01-.44.27H7.6a.62.62 0 01-.44-.14l-2.12-.86a.68.68 0 01-.15-.16 10 10 0 01-.32-.94c-.03-.18-.18-.26-.36-.2l-.35.06a10 10 0 010 1.96c.12 0 .22.08.36.2l2.12.86a.66.66 0 01.44.1l1.13 1.95a.62.62 0 01.44.27h.9a.62.62 0 01.44-.14l1.13-1.95a.62.62 0 01.44-.27h.44a.62.62 0 01.44.14l1.13 1.95a.62.62 0 01.44.14h.44a.62.62 0 01.44-.14l1.13-1.95a.62.62 0 01.44-.14l2.12.86a.68.68 0 01.15.16 10 10 0 01.32.94c.03.18.18.26.36.2l.35-.06a10 10 0 010-1.96zM12 15.5a3.5 3.5 0 110-7 3.5 3.5 0 010 7z"/></svg>
          </button>
        </div>
      </div>
      <div class="chip-row">
        <button id="printer-chip" class="pr-chip" title="Switch printer">
          <span class="dot asleep"></span><span class="nm">…</span><span class="chev">▾</span>
        </button>
      </div>
      <nav>
        <button data-tab="status">Status</button>
        <button data-tab="history">History</button>
        <button data-tab="gcode">Gcode</button>
        <button data-tab="groups">Groups</button>
        <button data-tab="calc">Calc</button>
      </nav>
    </header>
    <main>
      <section id="view-status" class="tabview"><div id="status"></div></section>
      <section id="view-calc" class="tabview"><div id="calc"></div></section>
      <section id="view-history" class="tabview">
        <div class="bar">
          <button id="btn-import" class="primary">⟳ Import (last 50)</button>
          <span id="import-status-h" class="hint"></span>
        </div>
        <div id="jobs-h"></div>
      </section>
      <section id="view-groups" class="tabview"><div id="jobs-grp"></div></section>
      <section id="view-gcode" class="tabview">
        <div class="bar">
          <button id="btn-importall" class="primary">Import ALL gcode files</button>
          <span id="import-status-g" class="hint"></span>
        </div>
        <div class="sel-bar">
          <label class="sel-all"><input type="checkbox" id="sel-all" aria-label="Select all"> select all</label>
          <span class="cnt" id="sel-count">0</span>
          <button id="btn-del-sel" class="danger" disabled>Delete selected (0)</button>
        </div>
        <div id="jobs-g"></div>
      </section>
      <section id="view-settings" class="tabview"><div id="settings"></div></section>
    </main>
  `
  document.querySelectorAll('[data-tab]').forEach(b => b.onclick = () => setTab(b.dataset.tab))
  // cog (top-right) opens Settings; tap again while open to leave
  document.getElementById('btn-cog').onclick = () => {
    setTab(activeTab === 'settings' ? 'calc' : 'settings')
  }
  document.getElementById('btn-import').onclick = importHistory
  document.getElementById('btn-importall').onclick = importAllGcodes

  // multi-select controls (gcode tab)
  const all = document.getElementById('sel-all')
  all.onchange = () => {
    const rows = rowsFor('gcode')
    if (all.checked) rows.forEach(({ j }) => sel.add(j.gcodeName))
    else rows.forEach(({ j }) => sel.delete(j.gcodeName))
    // reflect into the rendered checkboxes
    document.querySelectorAll('.sel-box').forEach(cb => { cb.checked = sel.has(cb.dataset.nm) })
    updateSelUI(rows)
  }
  document.getElementById('btn-del-sel').onclick = () => {
    const jobs = rowsFor('gcode').filter(({ j }) => sel.has(j.gcodeName)).map(({ j }) => j)
    if (jobs.length) openDeleteDialog(jobs)
  }

  renderCalc()
  syncImportButtons()
  refreshPrinterStatus()
  const chip = document.getElementById('printer-chip')
  if (chip) chip.onclick = openPrinterSheet
  renderChip()
}
// The header's only live part is the printer chip — "re-render header" = chip.
function renderHeader() { renderChip() }

window.addEventListener('load', () => {
  document.querySelectorAll('img[data-lazy]').forEach(img => {
    img.addEventListener('load', () => {}, { once: true })
  })
})

// Multi-printer mirror: state.printerUrl always reflects the ACTIVE printer,
// so older code paths (and a downgrade to a single-printer build) keep working.
syncPrinterUrl()
if (state.multiMigrated) {
  // one-time notice after the single-printer → fleet upgrade (see state.js)
  setTimeout(() => toast('Your printer moved to Settings — you can add more there.'), 400)
  state.multiMigrated = false
  persist()
}

render()
setTab('status')
statusStartPolling()
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(console.warn)
