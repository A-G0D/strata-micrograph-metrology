import { fit, profiles } from './edges.mjs'
import { model } from './model.mjs'
import { distance, budget } from './metrology.mjs'

export function measure(image, row, cal) {
  const span = distance(row.points)
  if (span < 2) throw Error('Draw at least 2 px.')
  if (row.kind === 'span') {
    return { ...budget(cal, span, Math.SQRT2 * row.pickU), status: 'Manual' }
  }
  const m = fit(profiles(image, row.points), model.weights)
  const clipped = m.x - m.r < 0 || m.y - m.r < 0 || m.x + m.r > image.w || m.y + m.r > image.h
  const status = clipped ? 'Clipped' : m.review ? 'Review' : 'Supported'
  const u = edgeU(m.proxy)
  return { ...budget(cal, 2 * m.r, u, true), ...m, status }
}

export function edgeU(proxy) {
  return (model.curve.find((b) => proxy <= b.max) ?? model.curve.at(-1)).rms
}
