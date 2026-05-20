import { describe, expect, it } from 'vitest'
import { convert } from './convert'

describe('convert', () => {
  it('converts length', () => {
    expect(convert('Length', 1, 'm', 'cm')).toBe(100)
  })

  it('converts mass', () => {
    const r = convert('Mass', 1, 'kg', 'lb')
    expect(Math.abs(r - 2.2046226218)).toBeLessThan(1e-6)
  })

  it('converts temperature', () => {
    expect(convert('Temperature', 0, 'c', 'f')).toBe(32)
    expect(convert('Temperature', 273.15, 'k', 'c')).toBe(0)
  })
})

