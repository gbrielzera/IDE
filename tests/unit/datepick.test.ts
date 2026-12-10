import { describe, expect, it } from 'vitest'
import { formatDate, inRange, monthGrid, parseDate, validIso, weekdayLabels } from '../../src/renderer/src/components/datepick'

describe('DatePicker: formatos e calendário', () => {
  it('formata e lê em cada formato', () => {
    expect(formatDate('2026-03-07', 'dd/MM/yyyy')).toBe('07/03/2026')
    expect(formatDate('2026-03-07', 'MM/dd/yyyy')).toBe('03/07/2026')
    expect(formatDate('2026-03-07', 'yyyy-MM-dd')).toBe('2026-03-07')
    expect(formatDate('2026-03-07', 'dd.MM.yyyy')).toBe('07.03.2026')
    expect(formatDate('lixo', 'dd/MM/yyyy')).toBe('')
    expect(parseDate('7/3/2026', 'dd/MM/yyyy')).toBe('2026-03-07')
    expect(parseDate('03/07/2026', 'MM/dd/yyyy')).toBe('2026-03-07')
    expect(parseDate('2026-3-7', 'yyyy-MM-dd')).toBe('2026-03-07')
  })
  it('recusa datas que não existem ou mal escritas', () => {
    for (const t of ['30/02/2026', '31/04/2026', '1/1/26', 'a/b/c', '', '01-01-2026', '1/2'])
      expect(parseDate(t, 'dd/MM/yyyy'), t).toBeNull()
    expect(validIso('2024-02-29')).toBe(true)
    expect(validIso('2026-02-29')).toBe(false)
  })
  it('a grade do mês respeita o primeiro dia da semana', () => {
    const dom = monthGrid(2026, 2, 0) // março de 2026 começa numa domingo
    expect(dom[0].iso).toBe('2026-03-01')
    expect(dom).toHaveLength(42)
    const seg = monthGrid(2026, 2, 1)
    expect(seg[0].iso).toBe('2026-02-23')
    expect(seg[0].inMonth).toBe(false)
    expect(weekdayLabels(1)[0]).toBe('seg')
    expect(weekdayLabels(0)[0]).toBe('dom')
  })
  it('limites mínimo e máximo', () => {
    expect(inRange('2026-05-10', '2026-05-01', '2026-05-31')).toBe(true)
    expect(inRange('2026-06-01', '2026-05-01', '2026-05-31')).toBe(false)
    expect(inRange('2026-06-01', '', '')).toBe(true)
  })
})
