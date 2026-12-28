import { measure } from './measure.mjs'
import { distance, scaleOf } from './metrology.mjs'
import { demo, check, validate, storage, csv, outside } from './project.mjs'

const $ = (id) => document.getElementById(id)
const view = $('view'),
  ctx = view.getContext('2d')
const clamp = (v, a, b) => Math.max(a, Math.min(b, v))
const fmt = (v, n = 2) =>
  v !== 0 && (Math.abs(v) < 10 ** -n || Math.abs(v) > 1e6) ? v.toExponential(2) : +v.toFixed(n)
const num = (id) => String(id).padStart(2, '0')
let project,
  state,
  image,
  results,
  mode = 'fit',
  visible = true,
  drag,
  timer,
  pending
let z = 1,
  ox = 0,
  oy = 0,
  W,
  H,
  version = 0
const selected = () => state.rows.find((r) => r.id === state.selected)
function toast(message) {
  clearTimeout(timer)
  $('toast').hidden = false
  $('toast').textContent = message
  timer = setTimeout(() => ($('toast').hidden = true), 4600)
}
async function save() {
  const v = ++version
  $('saved').textContent = 'Saving…'
  try {
    await storage(project)
    if (v === version) $('saved').textContent = '✓  Saved locally'
  } catch {
    if (v === version) {
      $('saved').textContent = 'Unsaved'
      toast('Local storage unavailable. Export JSON to save.')
    }
  }
}
function calculate(img, s) {
  return s.rows.map((r) => measure(img, r, s.cal))
}
function commit(next) {
  const history = project.history.slice(0, project.cursor + 1)
  history.push(next)
  if (history.length > 101) history.shift()
  const p = { ...project, history, cursor: history.length - 1 }
  validate(p, image.w, image.h)
  results = calculate(image, next)
  project = p
  state = next
  visible = true
  render()
  save()
}
function edit(row) {
  const next = structuredClone(state)
  const index = next.rows.findIndex((r) => r.id === row.id)
  if (index < 0 && next.rows.length >= 100)
    throw Error('100 measurements reached. Export this project first.')
  next.rows[index < 0 ? next.rows.length : index] = row
  next.selected = row.id
  commit(next)
}
function undo(dir) {
  const s = project.history[project.cursor + dir]
  if (!s) return
  results = calculate(image, s)
  project.cursor += dir
  state = s
  setMode(s.cal ? (selected()?.kind ?? 'fit') : 'scale')
  save()
}
async function load(p) {
  check(
    typeof p.src === 'string' &&
      (p.src === 'data/silica.jpg' ||
        /^data:image\/(jpeg|png);base64,[A-Za-z0-9+/]+=*$/.test(p.src)),
  )
  const img = new Image()
  img.src = p.src
  await img.decode()
  const w = img.naturalWidth,
    h = img.naturalHeight
  if (w * h > 12000000 || w > 8192 || h > 8192 || w < 8 || h < 8)
    throw Error('Use an image up to 12 MP, 8–8192 px per side.')
  validate(p, w, h)
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  const g = c.getContext('2d')
  g.fillStyle = 'white'
  g.fillRect(0, 0, w, h)
  g.drawImage(img, 0, 0)
  const rgba = g.getImageData(0, 0, w, h).data,
    data = new Uint8Array(w * h)
  for (let i = 0; i < data.length; i++)
    data[i] = Math.round(0.299 * rgba[4 * i] + 0.587 * rgba[4 * i + 1] + 0.114 * rgba[4 * i + 2])
  const next = { w, h, img: c, data }
  // A project made here can introduce at most one new chord per revision.
  // Check every historical fit now so undo cannot land on an unusable shape.
  const checked = new Set()
  for (const snapshot of p.history)
    for (const row of snapshot.rows) {
      if (row.kind !== 'fit') continue
      const key = row.points.join(',')
      if (checked.has(key)) continue
      checked.add(key)
      check(checked.size <= 200)
      measure(next, row, snapshot.cal)
    }
  const current = p.history[p.cursor]
  const measured = calculate(next, current)
  image = next
  project = p
  state = current
  results = measured
  resize()
  setMode(state.cal ? (selected()?.kind ?? 'fit') : 'scale')
}
function fileData(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result)
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(file)
  })
}
$('file').onchange = async (e) => {
  const f = e.target.files[0]
  e.target.value = ''
  if (!f) return
  try {
    if (f.size > 20000000) throw Error('File exceeds 20 MB.')
    let p
    if (f.name.toLowerCase().endsWith('.json')) p = JSON.parse(await f.text())
    else {
      if (f.size > 8000000) throw Error('Image exceeds 8 MB.')
      p = {
        format: 'strata-1',
        name: f.name,
        src: await fileData(f),
        cursor: 0,
        history: [{ rows: [], selected: null, cal: null }],
      }
    }
    if (
      (state.rows.length || state.cal) &&
      !confirm('Replace the local project? Export JSON first to keep it.')
    )
      return
    await load(p)
    save()
  } catch (err) {
    toast(err instanceof SyntaxError ? 'Invalid project JSON.' : err.message)
  }
}
$('open').onclick = () => $('file').click()
$('example').onclick = async () => {
  if (!confirm('Replace the local project with the example?')) return
  $('guide').close()
  await load(demo())
  save()
}
$('about').onclick = () => $('guide').showModal()
$('export').onclick = () => $('exports').showModal()
document
  .querySelectorAll('[data-close]')
  .forEach((b) => (b.onclick = () => b.closest('dialog').close()))
function download(ext, data, mime) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([data], { type: mime }))
  a.download = 'strata.' + ext
  a.click()
  $('exports').close()
  setTimeout(() => URL.revokeObjectURL(a.href), 30000)
}
$('json').onclick = () => download('json', JSON.stringify(project), 'application/json')
$('csv').onclick = () => download('csv', csv(state, results), 'text/csv;charset=utf-8')
$('undo').onclick = () => undo(-1)
$('redo').onclick = () => undo(1)
$('overlay').onclick = () => {
  visible = !visible
  render()
}

function calibrate(points) {
  if (distance(points) < 2) throw Error('Draw a longer reference.')
  pending = points
  const cal = state.cal ?? { length: '', unit: 'µm', referenceU: 0, pickU: 1 }
  for (const id of ['length', 'unit', 'referenceU', 'pickU']) $(id).value = cal[id]
  $('span').textContent = fmt(distance(points)) + ' px between reference endpoints'
  $('redraw').disabled = !state.cal
  $('calibration').showModal()
}
$('reference').onclick = () => (state.cal ? calibrate(state.cal.points) : setMode('scale'))
$('redraw').onclick = () => {
  $('calibration').close()
  setMode('scale')
  fitView()
}
$('form').onsubmit = (e) => {
  e.preventDefault()
  const cal = { points: pending, unit: $('unit').value }
  for (const id of ['length', 'referenceU', 'pickU']) cal[id] = $(id).valueAsNumber
  commit({ ...structuredClone(state), cal })
  $('calibration').close()
  setMode('fit')
}
const hints = {
  scale: 'Drag from one end of the scale bar to the other.',
  fit: 'Drag a diameter to fit a circle. Move either handle to refine.',
  span: 'Drag between two points. Adjust handles to correct the span.',
  pan: 'Drag to pan. Scroll to zoom around the pointer.',
}
function setMode(next) {
  if (!state || (!state.cal && ['fit', 'span'].includes(next))) return
  mode = next
  drag = null
  visible = true
  render()
}
document.querySelectorAll('[data-mode]').forEach((b) => (b.onclick = () => setMode(b.dataset.mode)))
window.onkeydown = (e) => {
  if (!state || document.querySelector('dialog[open]') || e.target.matches('input,select')) return
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
    e.preventDefault()
    undo(e.shiftKey ? 1 : -1)
    return
  }
  if (e.ctrlKey || e.metaKey || e.altKey) return
  const m = { k: 'scale', c: 'fit', l: 'span', p: 'pan' }[e.key.toLowerCase()]
  if (m) setMode(m)
  if (e.key === 'Escape') {
    drag = null
    draw()
  }
}

function inspect() {
  const box = $('inspector'),
    r = selected()
  if (!r) {
    box.innerHTML = state.cal
      ? '<h2>Measure a feature</h2><p class="note">Fit a round boundary or draw a manual span.</p>'
      : '<h2>Set the scale first</h2><p class="note">Drag across a reference of known length to enable measurements.</p>'
    return
  }
  const m = results[state.rows.indexOf(r)],
    fit = r.kind === 'fit',
    unit = state.cal.unit
  const warn = ['Review', 'Clipped'].includes(m.status)
  const dt = (key, value) => '<dt>' + key + '</dt><dd>' + value + '</dd>'
  box.innerHTML = `
    <div class="row"><h2>${fit ? 'Diameter' : 'Span'} ${num(r.id)}</h2><span class="tag ${warn ? 'warn' : ''}">${m.status}</span></div>
    <div class="number">${fmt(m.value, 1)} <span>± ${fmt(m.u)} ${unit}</span></div>
    <small>Combined standard uncertainty · k = 1</small>
    <dl>
    ${dt('Scale contribution', fmt(m.scaleU) + ' ' + unit)}
    ${dt(fit ? 'Segmentation estimate' : 'Endpoint contribution', fmt(m.edgeU) + ' ' + unit)}
    ${
      fit
        ? dt('Input chord', fmt(distance(r.points) * scaleOf(state.cal).s, 1) + ' ' + unit) +
          dt('Edge support', m.edges.length + ' / 72') +
          dt('Contrast agreement', fmt(m.coherence * 100, 0) + '%') +
          dt('Disk area', fmt(m.area, 1) + ' ± ' + fmt(m.areaU, 1) + ' ' + unit + '²')
        : ''
    }
    </dl>
    ${
      fit
        ? `<p class="note">${warn ? 'Check the boundary before use. ' : ''}${outside(m) ? 'Outside simulated range. ' : 'Simulation-based estimate. '}Real-image uncertainty is unverified.</p>`
        : `<label>Endpoint u (px)<input type="number" id="manualU" min="0" max="10000" step="any" required value="${r.pickU}"></label>`
    }
    <div class="row"><button class="text" id="convert">${fit ? 'Use manual span' : 'Fit circle'}</button>
    <button class="text" id="focus">Center</button><button class="text danger" id="remove">Delete</button></div>`
  if (!fit)
    $('manualU').onchange = (e) => {
      if (e.target.checkValidity()) edit({ ...r, pickU: e.target.valueAsNumber })
      else {
        e.target.value = r.pickU
        toast('Endpoint u must be between 0 and 10000 px.')
      }
    }
  $('convert').onclick = () => {
    try {
      edit({ ...r, kind: fit ? 'span' : 'fit' })
      setMode(fit ? 'span' : 'fit')
    } catch (e) {
      toast(e.message)
    }
  }
  $('focus').onclick = () => focusRow(r)
  $('remove').onclick = () => {
    const next = structuredClone(state)
    next.rows = next.rows.filter((v) => v.id !== r.id)
    next.selected = next.rows.at(-1)?.id ?? null
    commit(next)
  }
}
function render() {
  $('name').textContent = project.name
  $('source').textContent =
    image.w +
    ' × ' +
    image.h +
    ' px' +
    (project.src === demo().src ? '  ·  SEM example' : '  ·  Local file')
  $('scale').textContent = state.cal
    ? fmt(scaleOf(state.cal).s, 5) + ' ' + state.cal.unit + '/px'
    : 'Set reference'
  $('hint').textContent = hints[mode]
  $('count').textContent = '(' + state.rows.length + ')'
  $('undo').disabled = !project.cursor
  $('redo').disabled = project.cursor === project.history.length - 1
  $('csv').disabled = !state.rows.length
  $('overlay').textContent = visible ? 'Hide marks' : 'Show marks'
  view.classList.toggle('pan', mode === 'pan')
  document.querySelectorAll('[data-mode]').forEach((b) => {
    b.classList.toggle('active', b.dataset.mode === mode)
    b.setAttribute('aria-pressed', b.dataset.mode === mode)
    b.disabled = !state.cal && ['fit', 'span'].includes(b.dataset.mode)
  })
  inspect()
  $('records').replaceChildren(
    ...state.rows.map((r, i) => {
      const m = results[i],
        b = document.createElement('button')
      b.className = 'record' + (r.id === state.selected ? ' active' : '')
      b.innerHTML = `<span class="badge">${num(r.id)}</span><span>${r.kind === 'fit' ? 'Diameter' : 'Span'}<small>${m.status}</small></span><span>${fmt(m.value, 1)} ${state.cal.unit}</span>`
      b.onclick = () => {
        state.selected = r.id
        setMode(r.kind)
        focusRow(r)
        save()
      }
      return b
    }),
  )
  draw()
}

function fitView() {
  z = Math.min((W - 28) / image.w, (H - 28) / image.h)
  ox = (W - image.w * z) / 2
  oy = (H - image.h * z) / 2
  draw()
}
function resize() {
  W = view.clientWidth
  H = view.clientHeight
  view.width = W * devicePixelRatio
  view.height = H * devicePixelRatio
  fitView()
}
function focusRow(r) {
  const [a, b, A, B] = r.points
  z = Math.min(30, (Math.min(W, H) * 0.52) / distance(r.points))
  ox = W / 2 - ((a + A) / 2) * z
  oy = H / 2 - ((b + B) / 2) * z
  visible = true
  render()
}
function zoom(by, x = W / 2, y = H / 2) {
  const nz = clamp(
    z * by,
    Math.min(W / image.w, H / image.h) * 0.25,
    Math.max(40, W / image.w, H / image.h),
  )
  ox = x - ((x - ox) * nz) / z
  oy = y - ((y - oy) * nz) / z
  z = nz
  draw()
}
$('fitView').onclick = fitView
$('in').onclick = () => zoom(1.4)
$('out').onclick = () => zoom(1 / 1.4)
view.onwheel = (e) => {
  e.preventDefault()
  if (!drag) zoom(e.deltaY > 0 ? 0.84 : 1 / 0.84, e.offsetX, e.offsetY)
}
const screen = (points) => points.map((p, i) => p * z + (i % 2 ? oy : ox))
function line(points, color, dash = false, handles = false, label = '') {
  const [a, b, A, B] = screen(points)
  ctx.save()
  ctx.strokeStyle = color
  ctx.lineWidth = 2
  ctx.setLineDash(dash ? [4, 4] : [])
  ctx.beginPath()
  ctx.moveTo(a, b)
  ctx.lineTo(A, B)
  ctx.stroke()
  ctx.setLineDash([])
  if (handles)
    for (const [x, y] of [
      [a, b],
      [A, B],
    ]) {
      ctx.beginPath()
      ctx.arc(x, y, 5, 0, Math.PI * 2)
      ctx.fillStyle = '#0f2223'
      ctx.fill()
      ctx.stroke()
    }
  if (label && Math.max(a, A) > 0 && Math.min(a, A) < W && Math.max(b, B) > 0 && Math.min(b, B) < H)
    tag((a + A) / 2, (b + B) / 2 - 18, label, color)
  ctx.restore()
}
function tag(x, y, s, color) {
  ctx.font = '600 12px system-ui'
  const w = ctx.measureText(s).width + 14
  x = clamp(x, w / 2 + 2, W - w / 2 - 2)
  y = clamp(y, 13, H - 13)
  ctx.fillStyle = '#0e1d21'
  ctx.beginPath()
  ctx.roundRect(x - w / 2, y - 11, w, 22, 5)
  ctx.fill()
  ctx.fillStyle = color
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(s, x, y)
}
function draw() {
  if (!image) return
  $('ratio').textContent = Math.round(z * 100) + '%'
  ctx.setTransform(devicePixelRatio, 0, 0, devicePixelRatio, 0, 0)
  ctx.clearRect(0, 0, W, H)
  ctx.imageSmoothingEnabled = z < 3
  ctx.drawImage(image.img, ox, oy, image.w * z, image.h * z)
  if (visible) {
    if (state.cal)
      line(
        state.cal.points,
        '#ffd479',
        false,
        mode === 'scale',
        mode === 'scale' ? state.cal.length + ' ' + state.cal.unit : '',
      )
    state.rows.forEach((row, i) => {
      const m = results[i],
        active = row.id === state.selected
      const color = active
        ? '#71ffce'
        : m.status === 'Review' || m.status === 'Clipped'
          ? '#ffe099'
          : '#ffffff'
      let [a, b, A, B] = screen(row.points),
        x = (a + A) / 2,
        y = (b + B) / 2
      if (m.r) {
        x = ox + z * m.x
        y = oy + z * m.y
        ctx.lineWidth = active ? 2 : 1.6
        ctx.strokeStyle = color
        ctx.beginPath()
        ctx.arc(x, y, m.r * z, 0, Math.PI * 2)
        ctx.stroke()
        if (active) {
          ctx.fillStyle = color
          for (const [X, Y] of m.edges) ctx.fillRect(ox + z * X - 1.6, oy + z * Y - 1.6, 3.2, 3.2)
        }
      }
      if (!m.r || active) line(row.points, color, !!m.r, active && mode === row.kind)
      const d = (m.r ?? 0) * z
      if (x + d > 0 && x - d < W && y + d > 0 && y - d < H)
        tag(
          x,
          y - d - 17,
          num(row.id) + (active ? '  ·  ' + fmt(m.value, 1) + ' ' + state.cal.unit : ''),
          color,
        )
    })
  }
  if (drag?.points) line(drag.points, '#ffd479', false, true, fmt(distance(drag.points), 1) + ' px')
}
function point(e) {
  return [clamp((e.offsetX - ox) / z, 0, image.w), clamp((e.offsetY - oy) / z, 0, image.h)]
}
view.onpointerdown = (e) => {
  if (!image || drag || e.button !== 0) return
  view.setPointerCapture(e.pointerId)
  if (mode === 'pan' || e.shiftKey) {
    drag = { id: e.pointerId, pan: true, x: e.offsetX - ox, y: e.offsetY - oy }
    return
  }
  const p = point(e),
    r = selected()
  if (
    e.offsetX < ox ||
    e.offsetY < oy ||
    e.offsetX > ox + z * image.w ||
    e.offsetY > oy + z * image.h
  ) {
    toast('Start inside the image.')
    return
  }
  const old = mode === 'scale' ? state.cal : r?.kind === mode ? r : null
  if (visible && old) {
    const [x, y, X, Y] = screen(old.points)
    const d0 = Math.hypot(x - e.offsetX, y - e.offsetY),
      d1 = Math.hypot(X - e.offsetX, Y - e.offsetY)
    if (Math.min(d0, d1) <= 11) {
      drag = { id: e.pointerId, old, points: [...old.points], index: d0 < d1 ? 0 : 2 }
      return
    }
  }
  drag = { id: e.pointerId, points: [...p, ...p], index: 2 }
}
view.onpointermove = (e) => {
  if (!drag || drag.id !== e.pointerId) return
  if (drag.pan) {
    ox = clamp(e.offsetX - drag.x, 30 - image.w * z, W - 30)
    oy = clamp(e.offsetY - drag.y, 30 - image.h * z, H - 30)
  } else drag.points.splice(drag.index, 2, ...point(e))
  draw()
}
view.onpointercancel = () => {
  drag = null
  draw()
}
view.onpointerup = (e) => {
  if (!drag || drag.id !== e.pointerId) return
  view.onpointermove(e)
  const { points, old } = drag
  drag = null
  if (!points) return
  try {
    if (distance(points) < 2) throw Error('Drag across a feature to measure it.')
    if (mode === 'scale') calibrate(points)
    else
      edit({
        ...(old ?? { kind: mode, id: Math.max(0, ...state.rows.map((r) => r.id)) + 1, pickU: 1 }),
        points,
      })
  } catch (err) {
    toast(err.message)
  }
  draw()
}
async function start() {
  let p
  try {
    p = await storage()
  } catch {
    toast('Use JSON export to keep changes.')
  }
  try {
    await load(p ?? demo())
  } catch {
    await load(demo())
    toast('Could not restore the last project. Loaded example.')
  }
  $('saved').textContent = p ? '✓  Restored locally' : 'Local example'
  new ResizeObserver(resize).observe(view)
}
start()
