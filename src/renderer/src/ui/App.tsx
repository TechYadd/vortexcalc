import { useEffect, useMemo, useRef, useState } from 'react'
import { createEngine } from './lib/engine'
import type { AngleUnit, FormatMode } from './lib/engine'
import { convert, unitsByCategory } from './lib/convert'
import type { ConvertCategory } from './lib/convert'

type HistoryItem = {
  expr: string
  out: string
  ts: number
}

type TabId = 'calc' | 'plot' | 'convert' | 'settings'

const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n))

const num = (v: string, fallback: number) => {
  const n = Number(v)
  return Number.isFinite(n) ? n : fallback
}

const STORAGE_KEY = 'vortexcalc:v1'

const readJson = <T,>(raw: string | null): T | null => {
  if (!raw) return null
  try {
    return JSON.parse(raw) as T
  } catch {
    return null
  }
}

export default function App() {
  const engine = useMemo(() => createEngine(), [])
  const rootRef = useRef<HTMLDivElement | null>(null)
  const [tab, setTab] = useState<TabId>('calc')
  const [expr, setExpr] = useState('')
  const [out, setOut] = useState('0')
  const [status, setStatus] = useState<string>('')
  const [statusKind, setStatusKind] = useState<'info' | 'error'>('info')
  const [outPulse, setOutPulse] = useState(0)
  const [showHelp, setShowHelp] = useState(false)
  const [showSci, setShowSci] = useState(true)
  const [history, setHistory] = useState<HistoryItem[]>([])
  const [angle, setAngle] = useState<AngleUnit>(engine.getAngleUnit())
  const [formatMode, setFormatMode] = useState<FormatMode>(engine.getFormat().mode)
  const [precision, setPrecision] = useState<number>(engine.getFormat().precision)
  const [memory, setMemoryState] = useState<number>(engine.getMemory())
  const inputRef = useRef<HTMLInputElement | null>(null)
  const liveRef = useRef<HTMLDivElement | null>(null)
  const helpCloseRef = useRef<HTMLButtonElement | null>(null)
  const helpLastFocusRef = useRef<HTMLElement | null>(null)

  useEffect(() => {
    inputRef.current?.focus()
  }, [])

  useEffect(() => {
    if (!outPulse) return
    const t = window.setTimeout(() => setOutPulse(0), 280)
    return () => window.clearTimeout(t)
  }, [outPulse])

  useEffect(() => {
    if (showHelp) {
      helpLastFocusRef.current = document.activeElement as HTMLElement | null
      requestAnimationFrame(() => helpCloseRef.current?.focus())
      return
    }
    helpLastFocusRef.current?.focus()
  }, [showHelp])

  const announce = (msg: string, kind: 'info' | 'error' = 'info') => {
    setStatus(msg)
    setStatusKind(kind)
    if (liveRef.current) {
      liveRef.current.textContent = ''
      requestAnimationFrame(() => {
        if (liveRef.current) liveRef.current.textContent = msg
      })
    }
  }

  useEffect(() => {
    engine.setAngleUnit(angle)
    announce(angle === 'DEG' ? 'Degrees mode.' : 'Radians mode.')
  }, [angle, engine])

  useEffect(() => {
    const root = rootRef.current
    if (!root) return
    const canTilt = window.matchMedia('(hover: hover) and (pointer: fine)').matches
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    if (!canTilt || reduce) return

    const els = Array.from(root.querySelectorAll<HTMLElement>('[data-tilt="1"]'))
    const cleanups: Array<() => void> = []
    for (const el of els) {
      const onEnter = () => el.classList.add('tilting')
      const onLeave = () => {
        el.classList.remove('tilting')
        el.style.setProperty('--rx', '0deg')
        el.style.setProperty('--ry', '0deg')
      }
      const onMove = (ev: PointerEvent) => {
        const rect = el.getBoundingClientRect()
        const cx = rect.left + rect.width / 2
        const cy = rect.top + rect.height / 2
        const dx = (ev.clientX - cx) / Math.max(1, rect.width / 2)
        const dy = (ev.clientY - cy) / Math.max(1, rect.height / 2)
        const rx = clamp(-dy * 8, -9, 9)
        const ry = clamp(dx * 10, -11, 11)
        const mx = clamp(((ev.clientX - rect.left) / Math.max(1, rect.width)) * 100, 0, 100)
        const my = clamp(((ev.clientY - rect.top) / Math.max(1, rect.height)) * 100, 0, 100)
        el.style.setProperty('--rx', `${rx}deg`)
        el.style.setProperty('--ry', `${ry}deg`)
        el.style.setProperty('--mx', `${mx}%`)
        el.style.setProperty('--my', `${my}%`)
      }
      el.addEventListener('pointerenter', onEnter)
      el.addEventListener('pointerleave', onLeave)
      el.addEventListener('pointermove', onMove)
      cleanups.push(() => {
        el.removeEventListener('pointerenter', onEnter)
        el.removeEventListener('pointerleave', onLeave)
        el.removeEventListener('pointermove', onMove)
      })
    }

    return () => {
      for (const fn of cleanups) fn()
    }
  }, [tab])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const key = e.key.toLowerCase()
      if ((e.ctrlKey || e.metaKey) && key === '/') {
        e.preventDefault()
        setShowHelp((p) => !p)
        return
      }
      if (e.key === 'F1') {
        e.preventDefault()
        setShowHelp(true)
        return
      }
      if ((e.ctrlKey || e.metaKey) && key === 'l') {
        e.preventDefault()
        inputRef.current?.focus()
      }
      if (e.key === 'Escape' && showHelp) {
        e.preventDefault()
        setShowHelp(false)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [showHelp])

  useEffect(() => {
    engine.setFormat({ mode: formatMode, precision })
  }, [engine, formatMode, precision])

  const insertAtCursor = (text: string) => {
    const el = inputRef.current
    if (!el) {
      setExpr((p) => p + text)
      return
    }
    const start = el.selectionStart ?? el.value.length
    const end = el.selectionEnd ?? el.value.length
    const next = el.value.slice(0, start) + text + el.value.slice(end)
    setExpr(next)
    requestAnimationFrame(() => {
      el.focus()
      const pos = start + text.length
      el.setSelectionRange(pos, pos)
    })
  }

  const backspaceAtCursor = () => {
    const el = inputRef.current
    if (!el) {
      setExpr((p) => p.slice(0, -1))
      return
    }
    const start = el.selectionStart ?? el.value.length
    const end = el.selectionEnd ?? el.value.length
    if (start !== end) {
      const next = el.value.slice(0, start) + el.value.slice(end)
      setExpr(next)
      requestAnimationFrame(() => {
        el.focus()
        el.setSelectionRange(start, start)
      })
      return
    }
    if (start <= 0) return
    const next = el.value.slice(0, start - 1) + el.value.slice(end)
    setExpr(next)
    requestAnimationFrame(() => {
      el.focus()
      el.setSelectionRange(start - 1, start - 1)
    })
  }

  const evaluate = () => {
    const res = engine.evaluate(expr)
    if (!res.ok) {
      announce(res.error, 'error')
      return
    }
    setOut(res.text)
    setOutPulse((p) => p + 1)
    setMemoryState(engine.getMemory())
    setHistory((p) => [{ expr, out: res.text, ts: Date.now() }, ...p].slice(0, 80))
    announce('Result updated.')
  }

  const clearAll = () => {
    setExpr('')
    setOut('0')
    announce('Cleared.')
    requestAnimationFrame(() => inputRef.current?.focus())
  }

  const applyMemory = (op: 'MC' | 'MR' | 'M+' | 'M-' | 'MS') => {
    if (op === 'MC') {
      engine.setMemory(0)
      setMemoryState(0)
      announce('Memory cleared.')
      return
    }
    if (op === 'MR') {
      insertAtCursor(String(engine.getMemory()))
      announce('Memory recalled.')
      return
    }
    const currentOut = Number(out)
    const v = Number.isFinite(currentOut) ? currentOut : 0
    if (op === 'MS') {
      engine.setMemory(v)
      setMemoryState(engine.getMemory())
      announce('Memory set.')
      return
    }
    if (op === 'M+') {
      engine.setMemory(engine.getMemory() + v)
      setMemoryState(engine.getMemory())
      announce('Added to memory.')
      return
    }
    if (op === 'M-') {
      engine.setMemory(engine.getMemory() - v)
      setMemoryState(engine.getMemory())
      announce('Subtracted from memory.')
    }
  }

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault()
      evaluate()
    }
    if (e.key === 'Escape') {
      e.preventDefault()
      clearAll()
    }
    if (e.key === 'Backspace' && (e.ctrlKey || e.metaKey)) {
      e.preventDefault()
      setExpr('')
      return
    }
    if (e.key === 'ArrowUp') {
      const first = history[0]
      if (!first) return
      e.preventDefault()
      setExpr(first.expr)
      requestAnimationFrame(() => {
        inputRef.current?.focus()
        inputRef.current?.setSelectionRange(first.expr.length, first.expr.length)
      })
    }
  }

  const [plotExpr, setPlotExpr] = useState('sin(x)')
  const [xMin, setXMin] = useState('-10')
  const [xMax, setXMax] = useState('10')
  const [plotStatus, setPlotStatus] = useState('')
  const canvasRef = useRef<HTMLCanvasElement | null>(null)

  const renderPlot = () => {
    const fn = engine.compileForX(plotExpr)
    if (!fn) {
      setPlotStatus('Invalid function.')
      return
    }
    const min = num(xMin, -10)
    const max = num(xMax, 10)
    if (!(max > min)) {
      setPlotStatus('xMax must be greater than xMin.')
      return
    }
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    const w = canvas.width
    const h = canvas.height

    const samples = 420
    const xs: number[] = []
    const ys: number[] = []
    for (let i = 0; i < samples; i++) {
      const t = i / (samples - 1)
      const x = min + (max - min) * t
      const y = fn(x)
      xs.push(x)
      ys.push(y)
    }
    const finiteYs = ys.filter((y) => Number.isFinite(y))
    const yMin = finiteYs.length ? Math.min(...finiteYs) : -1
    const yMax = finiteYs.length ? Math.max(...finiteYs) : 1
    const pad = 16
    const toPxX = (x: number) => pad + ((x - min) / (max - min)) * (w - pad * 2)
    const toPxY = (y: number) => pad + (1 - (y - yMin) / (yMax - yMin || 1)) * (h - pad * 2)

    ctx.clearRect(0, 0, w, h)
    ctx.fillStyle = '#0b0b12'
    ctx.fillRect(0, 0, w, h)

    ctx.strokeStyle = 'rgba(240,248,255,0.12)'
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.rect(pad, pad, w - pad * 2, h - pad * 2)
    ctx.stroke()

    const zeroX = min <= 0 && max >= 0 ? toPxX(0) : null
    const zeroY = yMin <= 0 && yMax >= 0 ? toPxY(0) : null

    ctx.strokeStyle = 'rgba(240,248,255,0.18)'
    if (zeroX != null) {
      ctx.beginPath()
      ctx.moveTo(zeroX, pad)
      ctx.lineTo(zeroX, h - pad)
      ctx.stroke()
    }
    if (zeroY != null) {
      ctx.beginPath()
      ctx.moveTo(pad, zeroY)
      ctx.lineTo(w - pad, zeroY)
      ctx.stroke()
    }

    ctx.strokeStyle = '#00ffc3'
    ctx.lineWidth = 2
    ctx.beginPath()
    let started = false
    for (let i = 0; i < samples; i++) {
      const y = ys[i]
      if (!Number.isFinite(y)) {
        started = false
        continue
      }
      const px = toPxX(xs[i])
      const py = toPxY(y)
      if (!started) {
        ctx.moveTo(px, py)
        started = true
      } else {
        ctx.lineTo(px, py)
      }
    }
    ctx.stroke()
    setPlotStatus(`y range: ${yMin.toFixed(3)} to ${yMax.toFixed(3)}`)
  }

  useEffect(() => {
    if (tab === 'plot') renderPlot()
  }, [tab])

  const [category, setCategory] = useState<ConvertCategory>('Length')
  const unitOptions = unitsByCategory[category]
  const [fromUnit, setFromUnit] = useState(unitOptions[0].id)
  const [toUnit, setToUnit] = useState(unitOptions[1].id)
  const [convertIn, setConvertIn] = useState('1')
  const [convertOut, setConvertOut] = useState('')

  useEffect(() => {
    const nextOpts = unitsByCategory[category]
    setFromUnit(nextOpts[0].id)
    setToUnit(nextOpts[Math.min(1, nextOpts.length - 1)].id)
  }, [category])

  useEffect(() => {
    const v = num(convertIn, NaN)
    const r = convert(category, v, fromUnit, toUnit)
    setConvertOut(Number.isFinite(r) ? String(r) : '')
  }, [category, convertIn, fromUnit, toUnit])

  useEffect(() => {
    const saved = readJson<{
      tab?: TabId
      expr?: string
      out?: string
      history?: HistoryItem[]
      angle?: AngleUnit
      formatMode?: FormatMode
      precision?: number
      memory?: number
      showSci?: boolean
      plotExpr?: string
      xMin?: string
      xMax?: string
      category?: ConvertCategory
      fromUnit?: string
      toUnit?: string
      convertIn?: string
    }>(localStorage.getItem(STORAGE_KEY))
    if (!saved) return

    if (saved.tab) setTab(saved.tab)
    if (typeof saved.expr === 'string') setExpr(saved.expr)
    if (typeof saved.out === 'string') setOut(saved.out)
    if (Array.isArray(saved.history)) setHistory(saved.history.slice(0, 80))
    if (saved.angle === 'DEG' || saved.angle === 'RAD') setAngle(saved.angle)
    if (saved.formatMode === 'auto' || saved.formatMode === 'fixed' || saved.formatMode === 'scientific') setFormatMode(saved.formatMode)
    if (typeof saved.precision === 'number' && Number.isFinite(saved.precision)) setPrecision(clamp(saved.precision, 0, 12))
    if (typeof saved.memory === 'number' && Number.isFinite(saved.memory)) {
      engine.setMemory(saved.memory)
      setMemoryState(saved.memory)
    }
    if (typeof saved.showSci === 'boolean') setShowSci(saved.showSci)
    if (typeof saved.plotExpr === 'string') setPlotExpr(saved.plotExpr)
    if (typeof saved.xMin === 'string') setXMin(saved.xMin)
    if (typeof saved.xMax === 'string') setXMax(saved.xMax)
    if (saved.category === 'Length' || saved.category === 'Mass' || saved.category === 'Temperature') setCategory(saved.category)
    if (typeof saved.fromUnit === 'string') setFromUnit(saved.fromUnit)
    if (typeof saved.toUnit === 'string') setToUnit(saved.toUnit)
    if (typeof saved.convertIn === 'string') setConvertIn(saved.convertIn)
  }, [engine])

  useEffect(() => {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        tab,
        expr,
        out,
        history: history.slice(0, 80),
        angle,
        formatMode,
        precision,
        memory,
        showSci,
        plotExpr,
        xMin,
        xMax,
        category,
        fromUnit,
        toUnit,
        convertIn
      })
    )
  }, [tab, expr, out, history, angle, formatMode, precision, memory, showSci, plotExpr, xMin, xMax, category, fromUnit, toUnit, convertIn])

  const vars = engine.getVars()
  const varEntries = Object.entries(vars)

  const Chip = ({ active, id, label }: { active: boolean; id: TabId; label: string }) => (
    <button
      type="button"
      className={`tab ${active ? 'active' : ''}`}
      onClick={() => setTab(id)}
      aria-pressed={active}
    >
      {label}
    </button>
  )

  const examples = [
    { label: 'sin(30)', expr: 'sin(30)' },
    { label: 'sqrt(2)', expr: 'sqrt(2)' },
    { label: 'log10(1000)', expr: 'log10(1000)' },
    { label: 'x=5', expr: 'x = 5' },
    { label: 'ans*2', expr: 'ans * 2' }
  ]

  return (
    <div className="root" ref={rootRef}>
      <a className="skip" href="#main">
        Skip to main
      </a>
      <header className="topbar">
        <div className="brand">
          <div className="brand-title">VortexCalc</div>
          <div className="brand-sub">Scientific calculator • plot • convert</div>
        </div>
        <div className="top-actions">
          <button
            type="button"
            className="pill-btn"
            onClick={() => setShowHelp(true)}
            aria-haspopup="dialog"
            aria-expanded={showHelp}
          >
            Help
          </button>
          <div className="pill" aria-label="Angle unit">
            <button type="button" className={angle === 'DEG' ? 'seg on' : 'seg'} onClick={() => setAngle('DEG')}>
              DEG
            </button>
            <button type="button" className={angle === 'RAD' ? 'seg on' : 'seg'} onClick={() => setAngle('RAD')}>
              RAD
            </button>
          </div>
          <div className="pill" aria-label="Memory">
            M: {memory.toFixed(4)}
          </div>
        </div>
      </header>

      <nav className="tabs" aria-label="Views">
        <Chip id="calc" label="Calculator" active={tab === 'calc'} />
        <Chip id="plot" label="Plot" active={tab === 'plot'} />
        <Chip id="convert" label="Convert" active={tab === 'convert'} />
        <Chip id="settings" label="Settings" active={tab === 'settings'} />
      </nav>

      <main id="main" className="main">
        {tab === 'calc' && (
          <div className="view" key={tab}>
            <div className="grid">
              <section className="panel" aria-label="Calculator" data-tilt="1">
              <label className="sr-only" htmlFor="expr">
                Expression
              </label>
              <input
                id="expr"
                ref={inputRef}
                value={expr}
                onChange={(e) => setExpr(e.target.value)}
                onKeyDown={onKeyDown}
                className="expr"
                placeholder="Type: sin(30) + 2^3, x=5, ans*2"
                spellCheck={false}
                autoComplete="off"
                inputMode="text"
              />

              <div className={`out ${outPulse ? 'pulse' : ''}`} aria-label="Result">
                {out}
              </div>

              <div className="row small">
                <button type="button" className={`chip ${showSci ? 'on' : ''}`} onClick={() => setShowSci((p) => !p)} aria-pressed={showSci}>
                  Sci
                </button>
                <div className="chips" aria-label="Examples">
                  {examples.map((ex) => (
                    <button
                      key={ex.label}
                      type="button"
                      className="chip"
                      onClick={() => {
                        setExpr(ex.expr)
                        announce(`Loaded: ${ex.label}`)
                        requestAnimationFrame(() => inputRef.current?.focus())
                      }}
                    >
                      {ex.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="row">
                <button type="button" className="primary" onClick={evaluate}>
                  =
                </button>
                <button type="button" onClick={clearAll}>
                  Clear
                </button>
                <button type="button" onClick={() => insertAtCursor('ans')}>
                  ans
                </button>
                <button type="button" onClick={() => insertAtCursor('pi')}>
                  π
                </button>
                <button type="button" onClick={() => insertAtCursor('e')}>
                  e
                </button>
              </div>

              <div className="keypad" aria-label="Keypad">
                <button type="button" onClick={() => applyMemory('MC')}>
                  MC
                </button>
                <button type="button" onClick={() => applyMemory('MR')}>
                  MR
                </button>
                <button type="button" onClick={() => applyMemory('M+')}>
                  M+
                </button>
                <button type="button" onClick={() => applyMemory('M-')}>
                  M-
                </button>
                <button type="button" onClick={() => applyMemory('MS')}>
                  MS
                </button>

                <button type="button" onClick={() => insertAtCursor('(')}>
                  (
                </button>
                <button type="button" onClick={() => insertAtCursor(')')}>
                  )
                </button>
                <button type="button" onClick={() => insertAtCursor(',')}>
                  ,
                </button>
                <button type="button" onClick={() => insertAtCursor('^')}>
                  ^
                </button>
                <button type="button" onClick={() => backspaceAtCursor()}>
                  ⌫
                </button>

                <button type="button" onClick={() => insertAtCursor('7')}>
                  7
                </button>
                <button type="button" onClick={() => insertAtCursor('8')}>
                  8
                </button>
                <button type="button" onClick={() => insertAtCursor('9')}>
                  9
                </button>
                <button type="button" onClick={() => insertAtCursor('/')}>
                  ÷
                </button>
                <button type="button" onClick={() => insertAtCursor('sqrt(')}>
                  √
                </button>

                <button type="button" onClick={() => insertAtCursor('4')}>
                  4
                </button>
                <button type="button" onClick={() => insertAtCursor('5')}>
                  5
                </button>
                <button type="button" onClick={() => insertAtCursor('6')}>
                  6
                </button>
                <button type="button" onClick={() => insertAtCursor('*')}>
                  ×
                </button>
                <button type="button" onClick={() => insertAtCursor('fact(')}>
                  n!
                </button>

                <button type="button" onClick={() => insertAtCursor('1')}>
                  1
                </button>
                <button type="button" onClick={() => insertAtCursor('2')}>
                  2
                </button>
                <button type="button" onClick={() => insertAtCursor('3')}>
                  3
                </button>
                <button type="button" onClick={() => insertAtCursor('-')}>
                  −
                </button>
                <button type="button" onClick={() => insertAtCursor('ln(')}>
                  ln
                </button>

                <button type="button" onClick={() => insertAtCursor('0')}>
                  0
                </button>
                <button type="button" onClick={() => insertAtCursor('.')}>
                  .
                </button>
                <button type="button" className="primary" onClick={evaluate}>
                  =
                </button>
                <button type="button" onClick={() => insertAtCursor('+')}>
                  +
                </button>
                <button type="button" onClick={() => insertAtCursor('log10(')}>
                  log10
                </button>

                {showSci ? (
                  <>
                    <button type="button" onClick={() => insertAtCursor('sin(')}>
                      sin
                    </button>
                    <button type="button" onClick={() => insertAtCursor('cos(')}>
                      cos
                    </button>
                    <button type="button" onClick={() => insertAtCursor('tan(')}>
                      tan
                    </button>
                    <button type="button" onClick={() => insertAtCursor('asin(')}>
                      asin
                    </button>
                    <button type="button" onClick={() => insertAtCursor('acos(')}>
                      acos
                    </button>

                    <button type="button" onClick={() => insertAtCursor('atan(')}>
                      atan
                    </button>
                    <button type="button" onClick={() => insertAtCursor('%')}>
                      %
                    </button>
                    <button type="button" onClick={() => insertAtCursor('abs(')}>
                      abs
                    </button>
                    <button type="button" onClick={() => insertAtCursor('round(')}>
                      round
                    </button>
                    <button type="button" onClick={() => insertAtCursor('floor(')}>
                      floor
                    </button>
                  </>
                ) : null}
              </div>
              <div className="hint">
                Enter evaluates • Esc clears • Ctrl+Backspace clears input • Ctrl+L focuses input • Ctrl+/ opens help
              </div>
              {status ? <div className={`status ${statusKind}`}>{status}</div> : null}
            </section>

              <aside className="panel" aria-label="History and quick actions" data-tilt="1">
              <div className="panel-title">History</div>
              <div className="history">
                {history.length === 0 ? (
                  <div className="muted">No calculations yet.</div>
                ) : (
                  history.map((h) => (
                    <button
                      type="button"
                      key={h.ts}
                      className="history-item"
                      onClick={() => {
                        setExpr(h.expr)
                        setOut(h.out)
                        announce('History item loaded.')
                        requestAnimationFrame(() => inputRef.current?.focus())
                      }}
                    >
                      <div className="history-expr">{h.expr}</div>
                      <div className="history-out">{h.out}</div>
                    </button>
                  ))
                )}
              </div>
              <div className="row">
                <button
                  type="button"
                  onClick={() => {
                    setHistory([])
                    announce('History cleared.')
                  }}
                >
                  Clear history
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(out)
                      announce('Result copied.')
                    } catch {
                      announce('Copy failed.')
                    }
                  }}
                >
                  Copy result
                </button>
              </div>
            </aside>
          </div>
          </div>
        )}

        {tab === 'plot' && (
          <div className="view" key={tab}>
            <div className="grid single">
              <section className="panel" aria-label="Plot" data-tilt="1">
              <div className="panel-title">Plot f(x)</div>
              <div className="form">
                <label className="field">
                  <span>f(x)</span>
                  <input value={plotExpr} onChange={(e) => setPlotExpr(e.target.value)} spellCheck={false} />
                </label>
                <label className="field">
                  <span>xMin</span>
                  <input value={xMin} onChange={(e) => setXMin(e.target.value)} spellCheck={false} />
                </label>
                <label className="field">
                  <span>xMax</span>
                  <input value={xMax} onChange={(e) => setXMax(e.target.value)} spellCheck={false} />
                </label>
              </div>
              <div className="row">
                <button type="button" className="primary" onClick={renderPlot}>
                  Plot
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPlotExpr('sin(x)')
                    setXMin('-10')
                    setXMax('10')
                    setPlotStatus('')
                  }}
                >
                  Reset
                </button>
              </div>
              <div className="hint">{plotStatus}</div>
              <canvas ref={canvasRef} width={980} height={420} className="canvas" />
            </section>
          </div>
          </div>
        )}

        {tab === 'convert' && (
          <div className="view" key={tab}>
            <div className="grid single">
              <section className="panel" aria-label="Convert" data-tilt="1">
              <div className="panel-title">Unit Converter</div>
              <div className="form">
                <label className="field">
                  <span>Category</span>
                  <select value={category} onChange={(e) => setCategory(e.target.value as ConvertCategory)}>
                    <option value="Length">Length</option>
                    <option value="Mass">Mass</option>
                    <option value="Temperature">Temperature</option>
                  </select>
                </label>
                <label className="field">
                  <span>Value</span>
                  <input value={convertIn} onChange={(e) => setConvertIn(e.target.value)} inputMode="decimal" />
                </label>
                <label className="field">
                  <span>From</span>
                  <select value={fromUnit} onChange={(e) => setFromUnit(e.target.value)}>
                    {unitOptions.map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.label}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="field">
                  <span>To</span>
                  <select value={toUnit} onChange={(e) => setToUnit(e.target.value)}>
                    {unitOptions.map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.label}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <div className="out" aria-label="Converted value">
                {convertOut || '—'}
              </div>
            </section>
          </div>
          </div>
        )}

        {tab === 'settings' && (
          <div className="view" key={tab}>
            <div className="grid single">
              <section className="panel" aria-label="Settings" data-tilt="1">
              <div className="panel-title">Settings</div>

              <div className="form">
                <label className="field">
                  <span>Format</span>
                  <select value={formatMode} onChange={(e) => setFormatMode(e.target.value as FormatMode)}>
                    <option value="auto">Auto</option>
                    <option value="fixed">Fixed</option>
                    <option value="scientific">Scientific</option>
                  </select>
                </label>
                <label className="field">
                  <span>Precision</span>
                  <input
                    value={String(precision)}
                    onChange={(e) => setPrecision(clamp(num(e.target.value, 6), 0, 12))}
                    inputMode="numeric"
                  />
                </label>
              </div>

              <div className="panel-title" style={{ marginTop: '1rem' }}>
                Variables
              </div>
              {varEntries.length === 0 ? (
                <div className="muted">No variables set yet. Try: x=3</div>
              ) : (
                <div className="vars" aria-label="Variables list">
                  {varEntries.map(([k, v]) => (
                    <div className="var" key={k}>
                      <div className="var-k">{k}</div>
                      <div className="var-v">{String(v)}</div>
                    </div>
                  ))}
                </div>
              )}
              <div className="row">
                <button
                  type="button"
                  onClick={() => {
                    engine.clearVars()
                    announce('Variables cleared.')
                    setOut('0')
                  }}
                >
                  Clear variables
                </button>
              </div>
            </section>
          </div>
          </div>
        )}
      </main>

      {showHelp ? (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="help-title"
          onMouseDown={(e) => {
            if (e.currentTarget === e.target) setShowHelp(false)
          }}
        >
          <div className="modal">
            <div className="modal-head">
              <div>
                <div className="panel-title" id="help-title">
                  Help & Shortcuts
                </div>
                <div className="muted">Quick reference for input, keys, and examples.</div>
              </div>
              <button ref={helpCloseRef} type="button" className="primary" onClick={() => setShowHelp(false)}>
                Close
              </button>
            </div>

            <div className="modal-body">
              <div className="panel-title">Shortcuts</div>
              <div className="help-grid" role="list">
                <div className="help-item" role="listitem">
                  <div className="help-k">Enter</div>
                  <div className="help-v">Evaluate expression</div>
                </div>
                <div className="help-item" role="listitem">
                  <div className="help-k">Esc</div>
                  <div className="help-v">Clear input + output</div>
                </div>
                <div className="help-item" role="listitem">
                  <div className="help-k">Ctrl+Backspace</div>
                  <div className="help-v">Clear input</div>
                </div>
                <div className="help-item" role="listitem">
                  <div className="help-k">Ctrl+L</div>
                  <div className="help-v">Focus input</div>
                </div>
                <div className="help-item" role="listitem">
                  <div className="help-k">ArrowUp</div>
                  <div className="help-v">Load latest history item</div>
                </div>
                <div className="help-item" role="listitem">
                  <div className="help-k">Ctrl+/ or F1</div>
                  <div className="help-v">Toggle help</div>
                </div>
              </div>

              <div className="panel-title" style={{ marginTop: '1rem' }}>
                Examples
              </div>
              <div className="chips">
                {examples.map((ex) => (
                  <button
                    key={`help-${ex.label}`}
                    type="button"
                    className="chip"
                    onClick={() => {
                      setShowHelp(false)
                      setTab('calc')
                      setExpr(ex.expr)
                      announce(`Loaded: ${ex.label}`)
                      requestAnimationFrame(() => inputRef.current?.focus())
                    }}
                  >
                    {ex.label}
                  </button>
                ))}
              </div>

              <div className="panel-title" style={{ marginTop: '1rem' }}>
                Notes
              </div>
              <div className="muted">
                Trig functions follow DEG/RAD. Use variables like <span className="mono">x = 3</span> then <span className="mono">x * 10</span>. Use{' '}
                <span className="mono">ans</span> for the last result and <span className="mono">M</span> for memory inside expressions.
              </div>
            </div>
          </div>
        </div>
      ) : null}

      <div className="sr-only" aria-live="polite" aria-atomic="true" ref={liveRef}>
        {status}
      </div>
    </div>
  )
}
