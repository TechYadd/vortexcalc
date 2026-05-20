import { describe, expect, it } from 'vitest'
import { createEngine } from './engine'

describe('engine', () => {
  it('evaluates basic expressions and keeps ans', () => {
    const e = createEngine()
    const r1 = e.evaluate('2^3 + 1')
    expect(r1.ok).toBe(true)
    if (!r1.ok) return
    expect(Number(r1.text)).toBe(9)

    const r2 = e.evaluate('ans * 2')
    expect(r2.ok).toBe(true)
    if (!r2.ok) return
    expect(Number(r2.text)).toBe(18)
  })

  it('supports variables', () => {
    const e = createEngine()
    const r1 = e.evaluate('x = 5')
    expect(r1.ok).toBe(true)
    const r2 = e.evaluate('x * 10')
    expect(r2.ok).toBe(true)
    if (!r2.ok) return
    expect(Number(r2.text)).toBe(50)
  })

  it('supports trig in DEG and RAD', () => {
    const e = createEngine()
    e.setAngleUnit('DEG')
    const d = e.evaluate('sin(30)')
    expect(d.ok).toBe(true)
    if (!d.ok) return
    expect(Math.abs(Number(d.text) - 0.5)).toBeLessThan(1e-10)

    e.setAngleUnit('RAD')
    const r = e.evaluate('sin(pi/6)')
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(Math.abs(Number(r.text) - 0.5)).toBeLessThan(1e-10)
  })

  it('supports memory symbol M', () => {
    const e = createEngine()
    e.setMemory(10)
    const r = e.evaluate('M + 5')
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(Number(r.text)).toBe(15)
  })

  it('compiles for x for plotting', () => {
    const e = createEngine()
    const fn = e.compileForX('x^2')
    expect(fn).not.toBeNull()
    if (!fn) return
    expect(fn(3)).toBe(9)
  })
})

