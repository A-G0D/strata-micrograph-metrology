import { scaleOf, distance } from './metrology.mjs'
import { model } from './model.mjs'

export const demo = () => ({
  format: 'strata-1',
  name: 'Mesoporous silica',
  src: 'data/silica.jpg',
  cursor: 0,
  history: [
    {
      cal: { points: [1581, 1469, 2007, 1469], length: 500, unit: 'nm', referenceU: 0, pickU: 1 },
      rows: [
        [418, 257, 584, 257],
        [1074, 895, 1208, 895],
        [1735, 895, 1887, 895],
      ].map((points, i) => ({ points, id: i + 1, kind: 'fit', pickU: 1 })),
      selected: 1,
    },
  ],
})

export function check(ok) {
  if (!ok) throw Error('Invalid project or unsupported image.')
}
export function validate(p, w, h) {
  const line = (v, min) =>
    Array.isArray(v) &&
    v.length === 4 &&
    v.every((x, i) => Number.isFinite(x) && x >= 0 && x <= (i % 2 ? h : w)) &&
    distance(v) >= min
  const u = (x) => Number.isFinite(x) && x >= 0 && x <= 10000
  check(p.format === 'strata-1' && typeof p.name === 'string' && p.name.length <= 300)
  check(
    Array.isArray(p.history) &&
      p.history.length <= 101 &&
      Number.isInteger(p.cursor) &&
      p.history[p.cursor],
  )
  for (const { cal, rows, selected } of p.history) {
    check(Array.isArray(rows) && rows.length <= 100 && (cal || (!rows.length && cal === null)))
    if (cal) {
      check(
        line(cal.points, 2) &&
          cal.length >= 1e-9 &&
          cal.length <= 1e9 &&
          cal.referenceU <= 1e9 &&
          u(cal.pickU),
      )
      scaleOf(cal)
    }
    const ids = new Set()
    for (const r of rows) {
      check(
        ['fit', 'span'].includes(r.kind) && u(r.pickU) && line(r.points, r.kind === 'fit' ? 14 : 2),
      )
      check(Number.isInteger(r.id) && r.id > 0 && r.id <= 1e8 && !ids.has(r.id))
      ids.add(r.id)
    }
    check(selected === null || ids.has(selected))
  }
}

export function outside(m) {
  return m.r && (m.r < 12 || m.r > 40 || m.proxy > model.curve.at(-1).max)
}

export function csv(state, results) {
  const { cal, rows } = state,
    { span, s, relativeU } = scaleOf(cal)
  const header =
    'id,kind,status,outside_simulation,unit,value,u_combined,u_scale,u_edge_or_pick,diameter_or_span_px,u_px,disk_area_unit2,u_area_unit2,edge_fraction,polarity_agreement,center_x,center_y,x1,y1,x2,y2,input_span_px,manual_endpoint_u_px,ref_length,ref_u,ref_endpoint_u_px,ref_x1,ref_y1,ref_x2,ref_y2,ref_px,units_per_px,relative_scale_u'
  return (
    '\uFEFF' +
    [
      header,
      ...rows.map((r, i) => {
        const m = results[i]
        return [
          r.id,
          r.kind,
          m.status,
          !!outside(m),
          cal.unit,
          m.value,
          m.u,
          m.scaleU,
          m.edgeU,
          m.pixels,
          m.pixelU,
          m.area,
          m.areaU,
          m.support,
          m.coherence,
          m.x,
          m.y,
          ...r.points,
          distance(r.points),
          r.kind === 'span' ? r.pickU : null,
          cal.length,
          cal.referenceU,
          cal.pickU,
          ...cal.points,
          span,
          s,
          relativeU,
        ].join(',')
      }),
    ].join('\r\n')
  )
}

let db
export function storage(project) {
  db ??= new Promise((resolve, reject) => {
    const req = indexedDB.open('strata-local', 1)
    req.onupgradeneeded = () => req.result.createObjectStore('projects')
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
  return db.then(
    (database) =>
      new Promise((resolve, reject) => {
        const tx = database.transaction('projects', project ? 'readwrite' : 'readonly')
        const store = tx.objectStore('projects')
        const request = project ? store.put(project, 'current') : store.get('current')
        tx.oncomplete = () => resolve(request.result)
        tx.onabort = () => reject(tx.error)
      }),
  )
}
