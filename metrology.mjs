// Positions are image coordinates. The top-left pixel center is (0.5, 0.5).
export const distance = ([x, y, X, Y]) => Math.hypot(x - X, y - Y)
export const units = ['nm', 'µm', 'mm']

export function scaleOf({ points, length, unit, referenceU, pickU }) {
  const span = distance(points)
  if (
    !units.includes(unit) ||
    ![span, length, referenceU, pickU].every(Number.isFinite) ||
    span < 2 ||
    length <= 0 ||
    referenceU < 0 ||
    pickU < 0
  )
    throw Error('Check reference length, endpoints and uncertainties.')
  const s = length / span
  const relativeU = Math.hypot(referenceU / length, (Math.SQRT2 * pickU) / span)
  if (!(s > 0) || !Number.isFinite(s + relativeU)) throw Error('Scale out of range.')
  return { span, s, relativeU, unit }
}

// One shared scale draw would affect every row. No averaging down that term.
export function budget(cal, pixels, pixelU, disk = false) {
  if (![pixels, pixelU].every(Number.isFinite) || pixels <= 0 || pixelU < 0)
    throw Error('Invalid measurement.')
  const { s, relativeU } = scaleOf(cal)
  const value = pixels * s,
    scaleU = value * relativeU,
    edgeU = pixelU * s
  const u = Math.hypot(scaleU, edgeU)
  const area = disk ? (Math.PI * value ** 2) / 4 : null
  const areaU = disk ? (Math.PI * value * u) / 2 : null
  return { pixels, pixelU, value, scaleU, edgeU, u, area, areaU }
}
