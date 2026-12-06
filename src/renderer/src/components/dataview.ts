// Visão de dados da grade (ordenar, filtrar, paginar). Mesma lógica de python/vform_runtime/dataview.py;
// os dois são testados com tests/fixtures/dataview_vectors.json.

export interface ViewState {
  sortColumn: number
  sortDescending: boolean
  /** Filtros por coluna ("0", "2"...) ou em todas as colunas ("*"). */
  filters: Record<string, string>
}

const isNumber = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)
const isEmpty = (v: unknown): boolean => v === null || v === undefined || v === ''

export function cellText(v: unknown): string {
  if (v === null || v === undefined) return ''
  if (v === true) return 'sim'
  if (v === false) return 'não'
  return String(v)
}

function compare(a: unknown, b: unknown): number {
  const na = isNumber(a)
  const nb = isNumber(b)
  if (na && nb) return (a as number) - (b as number)
  if (na !== nb) return na ? -1 : 1 // números antes de textos
  const x = cellText(a).toLowerCase()
  const y = cellText(b).toLowerCase()
  return x < y ? -1 : x > y ? 1 : 0
}

/** Índices (nos dados) das linhas que passam nos filtros, na ordem pedida. Vazios ficam sempre no fim. */
export function viewIndexes(rows: readonly (readonly unknown[])[], st: ViewState): number[] {
  const wanted = Object.entries(st.filters ?? {})
    .filter(([, v]) => String(v) !== '')
    .map(([k, v]) => [k, String(v).toLowerCase()] as const)
  const passes = (row: readonly unknown[]): boolean =>
    wanted.every(([col, needle]) => {
      if (col === '*') return row.some((c) => cellText(c).toLowerCase().includes(needle))
      const i = Number(col)
      return Number.isInteger(i) && i >= 0 && i < row.length && cellText(row[i]).toLowerCase().includes(needle)
    })
  const kept: number[] = []
  rows.forEach((r, i) => {
    if (passes(r)) kept.push(i)
  })
  const width = rows.reduce((m, r) => Math.max(m, r.length), 0)
  const c = st.sortColumn
  if (!(c >= 0 && c < width)) return kept
  const at = (i: number): unknown => rows[i][c]
  const full = kept.filter((i) => !isEmpty(at(i)))
  const blank = kept.filter((i) => isEmpty(at(i)))
  full.sort((i, j) => (st.sortDescending ? -1 : 1) * compare(at(i), at(j))) // sort estável
  return [...full, ...blank]
}

export const pageCount = (total: number, size: number): number => Math.max(1, Math.ceil(total / Math.max(1, size)))

export function pageSlice<T>(items: readonly T[], page: number, size: number, enabled: boolean): T[] {
  if (!enabled) return [...items]
  const s = Math.max(1, size)
  const p = Math.min(Math.max(0, page), pageCount(items.length, s) - 1)
  return items.slice(p * s, p * s + s)
}
