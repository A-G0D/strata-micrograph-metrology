import { distance } from './metrology.mjs'

export const count = 72
const median = (a) => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)]
const clamp = (x, l, h) => Math.max(l, Math.min(x, h))
const dot = (a, b) => a.reduce((sum, x, i) => sum + x * b[i], 0)

function sample({ w, h, data }, x, y) {
  x = clamp(x - 0.5, 0, w - 1.001)
  y = clamp(y - 0.5, 0, h - 1.001)
  const i = Math.floor(y) * w + Math.floor(x),
    u = x % 1,
    v = y % 1
  return (
    (1 - v) * ((1 - u) * data[i] + u * data[i + 1]) +
    v * ((1 - u) * data[i + w] + u * data[i + w + 1])
  )
}

// Local gradient peaks with multi-scale context and a weak seed prior.
export function profiles(image, points) {
  const [a, b, A, B] = points,
    x = (a + A) / 2,
    y = (b + B) / 2,
    r = distance(points) / 2
  if (r < 7 || !Number.isFinite(r)) throw Error('Draw a diameter at least 14 px long.')
  const rays = [],
    step = Math.max(1, r / 120),
    n = Math.ceil((0.38 * r) / step)
  for (let k = 0; k < count; k++) {
    const dx = Math.cos((2 * Math.PI * k) / count),
      dy = Math.sin((2 * Math.PI * k) / count)
    const line = []
    for (let j = -n - 5; j <= n + 5; j++) {
      const X = x + dx * (r + j * step),
        Y = y + dy * (r + j * step)
      const read = (t) => sample(image, X - dy * t * step, Y + dx * t * step)
      line.push((read(-2) + 2 * read(0) + read(2)) / 4)
    }
    const diff = (i, s) => line[i - s] - line[i + s]
    const g = (i) => Math.abs(diff(i, 2))
    const peaks = []
    for (let i = 5; i < line.length - 5; i++) {
      const g0 = g(i),
        left = g(i - 1),
        right = g(i + 1)
      if (g0 < 5 || g0 < left || g0 <= right) continue
      const offset = (0.5 * (right - left)) / (2 * g0 - left - right)
      const t = (i - n - 5 + offset) * step,
        X = x + (r + t) * dx,
        Y = y + (r + t) * dy
      if (X < 2 || X > image.w - 2 || Y < 2 || Y > image.h - 2) continue
      const sign = Math.sign(diff(i, 2))
      peaks.push({
        x: X,
        y: Y,
        g: g0,
        sign,
        t,
        features: [
          Math.log(1 + g0 / 10),
          (sign * diff(i, 5)) / 100,
          (sign * diff(i, 1)) / 100,
          -((t / r) ** 2) * 25,
          -Math.abs(t / r) * 5,
          -(Math.abs(line[i - 5] - line[i - 2]) + Math.abs(line[i + 5] - line[i + 2])) / 100,
        ],
      })
    }
    rays.push(peaks)
  }
  const votes = rays.flatMap((ray) => ray.map((p) => p.sign * p.g * Math.exp(-24 * (p.t / r) ** 2)))
  const polarity = votes.reduce((s, v) => s + v, 0) >= 0 ? 1 : -1
  for (const ray of rays) for (const p of ray) p.features.push(p.sign * polarity)
  return { x, y, r, rays, image }
}

// Pivoted 3 × 3 solve for the weighted geometric circle step.
function solve(m) {
  for (let i = 0; i < 3; i++) {
    for (let j = i + 1; j < 3; j++)
      if (Math.abs(m[j][i]) > Math.abs(m[i][i])) [m[i], m[j]] = [m[j], m[i]]
    if (Math.abs(m[i][i]) < 1e-8) throw Error('Ill-conditioned fit. Try a manual span.')
    const d = m[i][i]
    m[i] = m[i].map((v) => v / d)
    for (let j = 0; j < 3; j++) if (j !== i) m[j] = m[j].map((v, k) => v - m[j][i] * m[i][k])
  }
  return m.map((row) => row[3])
}

export function fit(profile, weights) {
  let { x, y, r, rays } = profile
  const score = (p) => (weights ? dot(p.features, weights) : p.g)
  const peaks = rays.map((ray) => ray.reduce((a, p) => (!a || score(p) > score(a) ? p : a), null))
  const found = peaks.filter(Boolean)
  if (found.length < 24) throw Error('Too few edges. Try a manual span.')
  const residual = (p) => Math.hypot(p.x - x, p.y - y) - r
  for (let iteration = 0; iteration < 12; iteration++) {
    const cutoff = Math.max(2, 4 * median(found.map((p) => Math.abs(residual(p)))))
    const matrix = Array.from({ length: 3 }, () => [0, 0, 0, 0])
    for (const p of found) {
      const e = residual(p),
        d = r + e
      if (Math.abs(e) >= cutoff || d < 1e-6) continue
      const w = (1 - (e / cutoff) ** 2) ** 2
      const row = [(p.x - x) / d, (p.y - y) / d, 1, e]
      for (let i = 0; i < 3; i++) for (let j = 0; j < 4; j++) matrix[i][j] += w * row[i] * row[j]
    }
    const [a, b, c] = solve(matrix)
    x += a
    y += b
    r += c
    if (Math.hypot(a, b, c) < 1e-5) break
  }
  if (
    !(r > 0) ||
    Math.abs(r - profile.r) > 0.36 * profile.r ||
    Math.hypot(x - profile.x, y - profile.y) > 0.4 * profile.r
  )
    throw Error('Fit drifted. Redraw closer to the boundary.')
  const tol = Math.max(1.6, 0.055 * r)
  const inliers = peaks.map((p) => (p && Math.abs(residual(p)) <= tol ? p : null))
  const used = inliers.filter(Boolean)
  const support = used.length / count
  const sectors = Array.from(
    { length: 8 },
    (_, i) => inliers.slice(i * 9, i * 9 + 9).filter(Boolean).length,
  )
  const spread = 1.4826 * median(found.map((p) => Math.abs(residual(p))))
  const contrast = median(found.map((p) => p.g))
  const coherence = boundaryAgreement(profile.image, x, y, r)
  const review = coherence < 0.78 || support < 0.67 || Math.min(...sectors) < 2 || contrast < 14
  // Correlated blur, missing sectors and wrong edges prevent a 1/sqrt(72) assumption.
  const proxy = (0.25 + spread) * (1 + 2 * (1 - support))
  return {
    x,
    y,
    r,
    coherence,
    support,
    spread,
    contrast,
    review,
    proxy,
    edges: used.map((p) => [p.x, p.y]),
  }
}

// Use broader context beyond the local gradient search. Small noise patches can
// otherwise align closely with the seed despite having no consistent interior.
function boundaryAgreement(image, x, y, r) {
  let vote = 0
  for (let i = 0; i < count; i++) {
    const theta = (i * 2 * Math.PI) / count
    const read = (t) => sample(image, x + r * t * Math.cos(theta), y + r * t * Math.sin(theta))
    const jump = read(0.72) - read(1.28)
    if (Math.abs(jump) > 3) vote += Math.sign(jump)
  }
  return 0.5 + (0.5 * Math.abs(vote)) / count
}
