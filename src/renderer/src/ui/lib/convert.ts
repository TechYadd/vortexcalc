export type ConvertCategory = 'Length' | 'Mass' | 'Temperature'

export type UnitOption = {
  id: string
  label: string
}

export const unitsByCategory: Record<ConvertCategory, UnitOption[]> = {
  Length: [
    { id: 'm', label: 'meters (m)' },
    { id: 'km', label: 'kilometers (km)' },
    { id: 'cm', label: 'centimeters (cm)' },
    { id: 'mm', label: 'millimeters (mm)' },
    { id: 'in', label: 'inches (in)' },
    { id: 'ft', label: 'feet (ft)' },
    { id: 'yd', label: 'yards (yd)' },
    { id: 'mi', label: 'miles (mi)' }
  ],
  Mass: [
    { id: 'kg', label: 'kilograms (kg)' },
    { id: 'g', label: 'grams (g)' },
    { id: 'mg', label: 'milligrams (mg)' },
    { id: 'lb', label: 'pounds (lb)' },
    { id: 'oz', label: 'ounces (oz)' }
  ],
  Temperature: [
    { id: 'c', label: 'Celsius (°C)' },
    { id: 'f', label: 'Fahrenheit (°F)' },
    { id: 'k', label: 'Kelvin (K)' }
  ]
}

const lengthToMeters: Record<string, number> = {
  m: 1,
  km: 1000,
  cm: 0.01,
  mm: 0.001,
  in: 0.0254,
  ft: 0.3048,
  yd: 0.9144,
  mi: 1609.344
}

const massToKg: Record<string, number> = {
  kg: 1,
  g: 0.001,
  mg: 0.000001,
  lb: 0.45359237,
  oz: 0.028349523125
}

export const convert = (category: ConvertCategory, value: number, from: string, to: string): number => {
  if (!Number.isFinite(value)) return NaN
  if (from === to) return value

  if (category === 'Length') {
    const a = lengthToMeters[from]
    const b = lengthToMeters[to]
    if (!a || !b) return NaN
    return (value * a) / b
  }

  if (category === 'Mass') {
    const a = massToKg[from]
    const b = massToKg[to]
    if (!a || !b) return NaN
    return (value * a) / b
  }

  if (category === 'Temperature') {
    const toC = (v: number): number => {
      if (from === 'c') return v
      if (from === 'f') return ((v - 32) * 5) / 9
      if (from === 'k') return v - 273.15
      return NaN
    }

    const fromC = (c: number): number => {
      if (to === 'c') return c
      if (to === 'f') return (c * 9) / 5 + 32
      if (to === 'k') return c + 273.15
      return NaN
    }

    const c = toC(value)
    if (!Number.isFinite(c)) return NaN
    return fromC(c)
  }

  return NaN
}

