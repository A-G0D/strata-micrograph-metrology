// Independent, continuous disk truth sampled at pixel centers. Deterministic by case.
export function fixture(id, stress = false) {
  let seed = (id * 293879 + 113) >>> 0
  const rnd = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
  const noise = () => rnd() + rnd() + rnd() + rnd() - 2
  const w = 128,
    h = w,
    data = new Float32Array(w * h)
  const x = 60 + 8 * rnd(),
    y = 60 + 8 * rnd(),
    r = 12 + 28 * rnd()
  const blur = 0.45 + 1.85 * rnd(),
    dark = rnd() < 0.5 ? -1 : 1
  const amplitude = (stress ? 9 : 35) + (stress ? 24 : 115) * rnd(),
    sigma = (stress ? 30 : 3) + 22 * rnd()
  const theta = rnd() * 6.283,
    gap = stress ? 1.35 : 1.85 + 0.55 * rnd()
  const X = x + r * gap * Math.cos(theta),
    Y = y + r * gap * Math.sin(theta)
  const other = stress || rnd() < 0.55 ? amplitude * (0.7 + rnd() * 0.6) : 0
  const rim = rnd() * 0.4,
    ramp = 60 * rnd() - 30
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      const a = i + 0.5,
        b = j + 0.5,
        d = (Math.hypot(a - x, b - y) - r) / blur
      const D = (Math.hypot(a - X, b - Y) - r) / blur
      const signal = Math.max(amplitude / (1 + Math.exp(1.6 * d)), other / (1 + Math.exp(1.6 * D)))
      const val =
        128 +
        dark * (signal - 0.5 * amplitude + rim * amplitude * Math.exp((-d * d) / 2)) +
        noise() * sigma +
        (ramp * i) / w
      data[j * w + i] = Math.round(Math.max(0, Math.min(255, val)))
    }
  const u = x + (rnd() - 0.5) * r * 0.22,
    v = y + (rnd() - 0.5) * r * 0.22
  const R = r * (1 + (rnd() - 0.5) * 0.36)
  return {
    id,
    image: { w, h, data },
    x,
    y,
    r,
    points: [u - R, v, u + R, v],
    amplitude,
    sigma,
    blur,
  }
}
