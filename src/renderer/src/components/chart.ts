// Contas dos gráficos (escala, fatias, arcos). Funções puras, testadas em tests/unit/chart.test.ts.

export const CHART_COLORS = ['#41618a', '#e8710a', '#2e7d32', '#b3261e', '#7b3fa0', '#d4a900', '#1a73e8', '#8d6e63']

export const colorOf = (i: number): string => CHART_COLORS[i % CHART_COLORS.length]

export interface Scale {
  min: number
  max: number
  step: number
  ticks: number[]
}

/** Escala "redonda" para o eixo: limites e passo em 1, 2, 5 ou 10 vezes uma potência de dez. */
export function niceScale(min: number, max: number, wanted = 5): Scale {
  let lo = min
  let hi = max
  if (!Number.isFinite(lo) || !Number.isFinite(hi)) {
    lo = 0
    hi = 1
  }
  if (hi === lo) {
    hi = lo + 1
  }
  const raw = (hi - lo) / Math.max(1, wanted)
  const mag = Math.pow(10, Math.floor(Math.log10(raw)))
  const norm = raw / mag
  const step = (norm <= 1 ? 1 : norm <= 2 ? 2 : norm <= 5 ? 5 : 10) * mag
  const start = Math.floor(lo / step) * step
  const end = Math.ceil(hi / step) * step
  const ticks: number[] = []
  for (let v = start; v <= end + step / 2; v += step) ticks.push(Number(v.toPrecision(12)))
  return { min: start, max: end, step, ticks }
}

export interface Slice {
  index: number
  fraction: number
  start: number
  end: number
}

/** Fatias de uma pizza: só valores positivos entram; os ângulos vão de 0 a 2π a partir do topo. */
export function pieSlices(values: readonly number[]): Slice[] {
  const total = values.reduce((s, v) => s + (v > 0 ? v : 0), 0)
  if (total <= 0) return []
  let angle = 0
  const out: Slice[] = []
  values.forEach((v, index) => {
    if (!(v > 0)) return
    const fraction = v / total
    out.push({ index, fraction, start: angle, end: angle + fraction * Math.PI * 2 })
    angle += fraction * Math.PI * 2
  })
  return out
}

const point = (cx: number, cy: number, r: number, a: number): [number, number] => [cx + r * Math.sin(a), cy - r * Math.cos(a)]

/** Caminho SVG de uma fatia (ou de um pedaço de rosca, se `inner` > 0). Uma fatia de 100% vira um círculo inteiro. */
export function arcPath(cx: number, cy: number, outer: number, inner: number, start: number, end: number): string {
  const full = end - start >= Math.PI * 2 - 1e-9
  const stop = full ? start + Math.PI * 2 - 1e-4 : end
  const large = stop - start > Math.PI ? 1 : 0
  const [x1, y1] = point(cx, cy, outer, start)
  const [x2, y2] = point(cx, cy, outer, stop)
  if (inner <= 0) return `M${cx},${cy} L${x1},${y1} A${outer},${outer} 0 ${large} 1 ${x2},${y2} Z`
  const [x3, y3] = point(cx, cy, inner, stop)
  const [x4, y4] = point(cx, cy, inner, start)
  return `M${x1},${y1} A${outer},${outer} 0 ${large} 1 ${x2},${y2} L${x3},${y3} A${inner},${inner} 0 ${large} 0 ${x4},${y4} Z`
}

/** Texto curto para o rótulo de um eixo. */
export function shorten(text: string, max: number): string {
  return text.length > max ? `${text.slice(0, Math.max(1, max - 1))}…` : text
}

export function formatValue(v: number): string {
  if (Math.abs(v) >= 1000) return v.toLocaleString('pt-BR', { maximumFractionDigits: 1 })
  return String(Number(v.toPrecision(6)))
}
