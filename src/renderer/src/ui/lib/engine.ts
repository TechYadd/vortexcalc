import { all, create } from 'mathjs'

export type AngleUnit = 'DEG' | 'RAD'
export type FormatMode = 'auto' | 'fixed' | 'scientific'

export type FormatState = {
  mode: FormatMode
  precision: number
}

export type EvalOk = {
  ok: true
  value: unknown
  text: string
}

export type EvalErr = {
  ok: false
  error: string
}

export type EvalResult = EvalOk | EvalErr

export type Engine = {
  evaluate: (input: string) => EvalResult
  compileForX: (expr: string) => ((x: number) => number) | null
  setAngleUnit: (unit: AngleUnit) => void
  getAngleUnit: () => AngleUnit
  setFormat: (fmt: Partial<FormatState>) => void
  getFormat: () => FormatState
  getMemory: () => number
  setMemory: (v: number) => void
  getVars: () => Record<string, unknown>
  clearVars: () => void
}

const safeNumber = (v: unknown): number | null => {
  if (typeof v === 'number' && Number.isFinite(v)) return v
  if (typeof v === 'bigint') return Number(v)
  return null
}

const formatUnknown = (v: unknown, fmt: FormatState): string => {
  if (v == null) return 'null'
  if (typeof v === 'string') return v
  if (typeof v === 'number') {
    if (!Number.isFinite(v)) return String(v)
    if (fmt.mode === 'fixed') return v.toFixed(Math.max(0, fmt.precision))
    if (fmt.mode === 'scientific') return v.toExponential(Math.max(0, fmt.precision))
    return String(v)
  }
  try {
    return JSON.stringify(v)
  } catch {
    return String(v)
  }
}

export const createEngine = (): Engine => {
  const math = create(all, {
    number: 'number'
  })

  let angleUnit: AngleUnit = 'DEG'
  let formatState: FormatState = { mode: 'auto', precision: 6 }
  let ans: unknown = 0
  let memory = 0
  const vars: Record<string, unknown> = {}

  const toRad = (x: number) => (angleUnit === 'DEG' ? (x * Math.PI) / 180 : x)
  const fromRad = (x: number) => (angleUnit === 'DEG' ? (x * 180) / Math.PI : x)

  const wrapTrig = (fn: (x: number) => number) => (x: unknown) => {
    const n = safeNumber(x)
    if (n == null) return NaN
    return fn(toRad(n))
  }

  const wrapInvTrig = (fn: (x: number) => number) => (x: unknown) => {
    const n = safeNumber(x)
    if (n == null) return NaN
    return fromRad(fn(n))
  }

  const factorialInt = (n: number): number => {
    const k = Math.floor(n)
    if (k < 0) return NaN
    if (k > 170) return Infinity
    let r = 1
    for (let i = 2; i <= k; i++) r *= i
    return r
  }

  math.import(
    {
      sin: wrapTrig(Math.sin),
      cos: wrapTrig(Math.cos),
      tan: wrapTrig(Math.tan),
      asin: wrapInvTrig(Math.asin),
      acos: wrapInvTrig(Math.acos),
      atan: wrapInvTrig(Math.atan),
      ln: (x: unknown) => {
        const n = safeNumber(x)
        if (n == null) return NaN
        return Math.log(n)
      },
      log10: (x: unknown) => {
        const n = safeNumber(x)
        if (n == null) return NaN
        return Math.log10(n)
      },
      fact: (x: unknown) => {
        const n = safeNumber(x)
        if (n == null) return NaN
        return factorialInt(n)
      }
    },
    { override: true }
  )

  const buildScope = (): Record<string, unknown> => ({
    ...vars,
    ans,
    M: memory,
    pi: Math.PI,
    e: Math.E
  })

  const setVarsFromScope = (scope: Record<string, unknown>) => {
    Object.keys(vars).forEach((k) => delete vars[k])
    Object.entries(scope).forEach(([k, v]) => {
      if (k === 'ans' || k === 'M' || k === 'pi' || k === 'e') return
      vars[k] = v
    })
  }

  const evaluate = (input: string): EvalResult => {
    const trimmed = String(input || '').trim()
    if (!trimmed) return { ok: false, error: 'Enter an expression.' }

    const scope = buildScope()
    try {
      const value = math.evaluate(trimmed, scope)
      ans = value
      if (typeof scope.M === 'number' && Number.isFinite(scope.M)) memory = scope.M
      setVarsFromScope(scope)
      const text = formatUnknown(value, formatState)
      return { ok: true, value, text }
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e)
      return { ok: false, error: msg }
    }
  }

  const compileForX = (expr: string) => {
    const trimmed = String(expr || '').trim()
    if (!trimmed) return null
    try {
      const node = math.compile(trimmed)
      return (x: number) => {
        const scope = buildScope()
        scope.x = x
        const v = node.evaluate(scope)
        const n = safeNumber(v)
        return n == null ? NaN : n
      }
    } catch {
      return null
    }
  }

  return {
    evaluate,
    compileForX,
    setAngleUnit: (u) => {
      angleUnit = u
    },
    getAngleUnit: () => angleUnit,
    setFormat: (fmt) => {
      formatState = { ...formatState, ...fmt }
    },
    getFormat: () => formatState,
    getMemory: () => memory,
    setMemory: (v) => {
      memory = Number.isFinite(v) ? v : 0
    },
    getVars: () => ({ ...vars }),
    clearVars: () => {
      Object.keys(vars).forEach((k) => delete vars[k])
      ans = 0
    }
  }
}

