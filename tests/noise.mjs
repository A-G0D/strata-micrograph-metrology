import assert from 'node:assert/strict'
import { measure } from '../measure.mjs'
const cal = { unit: 'mm', length: 1, points: [0, 0, 10, 0], referenceU: 0, pickU: 1 }
let seed = 638193
let supported = 0,
  review = 0,
  refused = 0
for (const r of [8, 10, 15, 25, 40]) {
  for (let i = 0; i < 100; i++) {
    const data = Uint8Array.from(
      { length: 128 ** 2 },
      () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) >>> 24,
    )
    try {
      const m = measure(
        { data, w: 128, h: 128 },
        { kind: 'fit', points: [64 - r, 64, 64 + r, 64] },
        cal,
      )
      if (m.status === 'Supported') supported++
      else review++
    } catch (e) {
      if (!/Too few|drifted|Ill-conditioned/.test(e.message)) throw e
      refused++
    }
  }
}
console.log('500 noise-only patches', { supported, review, refused })
assert.ok(supported <= 5)
