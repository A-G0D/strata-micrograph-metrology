import assert from 'node:assert/strict'
import { budget, scaleOf } from '../metrology.mjs'
const c = { points: [10, 9, 70, 89], length: 50, unit: 'nm', referenceU: 1, pickU: 0.5 }
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9)
near(scaleOf(c).s, 0.5)
const b = budget(c, 20, 1, true)
near(b.value, 10)
near(b.u ** 2, 0.25 + 0.04 + 0.005)
near(b.area, 25 * Math.PI)
near(b.areaU, 5 * Math.PI * b.u)
for (const bad of [
  { points: [0, 0, 0, 1] },
  { length: 0 },
  { referenceU: -1 },
  { pickU: NaN },
  { unit: 'm' },
])
  assert.throws(() => scaleOf({ ...c, ...bad }))
console.log('Scale, RSS propagation and area derivative passed')
