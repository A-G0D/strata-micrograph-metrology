import { edgeU } from '../measure.mjs'
import assert from 'node:assert/strict'
import { profiles, fit } from '../edges.mjs'
import { fixture } from './fixtures.mjs'
import { model } from '../model.mjs'
const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length
const round = (n) => +n.toFixed(3)
for (const stress of [false, true]) {
  const n = stress ? 80 : 300,
    results = []
  for (let i = 1; i <= n; i++) {
    const f = fixture((stress ? 7000 : 6000) + i, stress)
    const profile = profiles(f.image, f.points)
    const result = {
      id: f.id,
      seed: 2 * Math.abs(profile.r - f.r),
      contrast: f.amplitude,
      noise: f.sigma,
    }
    for (const method of ['strongest', 'ranked']) {
      try {
        const m = fit(profile, method === 'ranked' ? model.weights : null)
        result[method] = 2 * Math.abs(m.r - f.r)
        if (method === 'ranked') Object.assign(result, { review: m.review, u: edgeU(m.proxy) })
      } catch (e) {
        if (!/Too few|drifted|Ill-conditioned/.test(e.message)) throw e
      }
    }
    results.push(result)
  }
  console.log(stress ? 'Stress' : 'Test', n)
  for (const method of ['seed', 'strongest', 'ranked']) {
    const err = results
      .map((r) => r[method])
      .filter(Number.isFinite)
      .sort((a, b) => a - b)
    console.log(
      method,
      err.length,
      'MAE',
      round(mean(err)),
      'P95',
      round(err[Math.ceil(err.length * 0.95) - 1]),
    )
  }
  const paired = results.filter((r) => Number.isFinite(r.ranked + r.strongest))
  console.log(
    'paired',
    paired.length,
    ...['strongest', 'ranked'].map((k) => round(mean(paired.map((r) => r[k])))),
  )
  let seed = 424242
  const sample = () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296
  const deltas = paired.map((r) => r.ranked - r.strongest)
  const bootstrap = Array.from({ length: 2000 }, () =>
    mean(deltas.map(() => deltas[Math.floor(sample() * paired.length)])),
  ).sort((a, b) => a - b)
  console.log(
    'paired MAE delta, percentile interval',
    round(mean(deltas)),
    round(bootstrap[49]),
    round(bootstrap[1949]),
  )
  for (const review of [false, true]) {
    const a = results.filter((r) => r.review === review).sort((a, b) => b.ranked - a.ranked)
    if (a.length)
      console.log(
        review ? 'review' : 'supported',
        a.length,
        'MAE',
        round(mean(a.map((r) => r.ranked))),
        'within 2u',
        round(mean(a.map((r) => +(r.ranked <= 2 * r.u)))),
        'worst',
        JSON.stringify(a[0], (_, v) => (typeof v === 'number' ? round(v) : v)),
      )
  }
  if (!stress) {
    assert.ok(paired.length >= 285)
    assert.ok(mean(paired.map((r) => r.ranked)) < 2)
  }
}
