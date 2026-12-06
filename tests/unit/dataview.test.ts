import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { cellText, pageCount, pageSlice, viewIndexes } from '../../src/renderer/src/components/dataview'

const V = JSON.parse(readFileSync(resolve('tests/fixtures/dataview_vectors.json'), 'utf8')) as {
  rows: unknown[][]
  views: Array<{ sort: number; desc: boolean; filters: Record<string, string>; out: number[] }>
  pages: Array<{ total: number; size: number; count: number }>
  cells: Array<[unknown, string]>
}

describe('visão de dados (TypeScript) com os casos compartilhados com o Python', () => {
  it.each(V.views.map((v, i) => [i, v] as const))('visão %i', (_i, v) =>
    expect(viewIndexes(V.rows, { sortColumn: v.sort, sortDescending: v.desc, filters: v.filters })).toEqual(v.out)
  )
  it.each(V.pages)('páginas $total/$size', ({ total, size, count }) => expect(pageCount(total, size)).toBe(count))
  it.each(V.cells)('texto da célula %j', (value, text) => expect(cellText(value)).toBe(text))
  it('pageSlice corta a página pedida e limita a página fora da faixa', () => {
    const items = Array.from({ length: 45 }, (_, i) => i)
    expect(pageSlice(items, 0, 20, true)).toHaveLength(20)
    expect(pageSlice(items, 2, 20, true)).toEqual([40, 41, 42, 43, 44])
    expect(pageSlice(items, 99, 20, true)[0]).toBe(40)
    expect(pageSlice(items, 5, 20, false)).toHaveLength(45) // sem paginação mostra tudo
  })
})
