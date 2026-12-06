import { describe, expect, it } from 'vitest'
import { arcPath, colorOf, CHART_COLORS, formatValue, niceScale, pieSlices, shorten } from '../../src/renderer/src/components/chart'

describe('niceScale', () => {
  it('limites e passo "redondos"', () => {
    expect(niceScale(0, 32).ticks).toEqual([0, 10, 20, 30, 40])
    expect(niceScale(0, 100).ticks).toEqual([0, 20, 40, 60, 80, 100])
    expect(niceScale(0, 7)).toMatchObject({ min: 0, max: 8, step: 2 })
    expect(niceScale(-12, 30).ticks[0]).toBe(-20)
    expect(niceScale(0.1, 0.9).ticks.every((t) => Number.isFinite(t))).toBe(true)
  })
  it('todos os valores iguais ou inválidos não quebram', () => {
    const same = niceScale(5, 5)
    expect(same.max).toBeGreaterThan(same.min)
    expect(niceScale(Number.NaN, 3).ticks.length).toBeGreaterThan(1)
  })
  it('sempre cobre o intervalo pedido', () => {
    for (const [a, b] of [[0, 1], [3, 97], [-5, 5], [0, 1234], [100, 100000]] as const) {
      const s = niceScale(a, b)
      expect(s.min).toBeLessThanOrEqual(a)
      expect(s.max).toBeGreaterThanOrEqual(b)
    }
  })
})

describe('pieSlices e arcPath', () => {
  it('as frações somam 1, ignoram zero e negativos, e os ângulos fecham a volta', () => {
    const s = pieSlices([10, 0, 30, -5, 60])
    expect(s.map((x) => x.index)).toEqual([0, 2, 4])
    expect(s.map((x) => Math.round(x.fraction * 100))).toEqual([10, 30, 60])
    expect(s[s.length - 1].end).toBeCloseTo(Math.PI * 2)
    expect(s[0].start).toBe(0)
  })
  it('sem valores positivos não há fatias', () => {
    expect(pieSlices([])).toEqual([])
    expect(pieSlices([0, -1])).toEqual([])
  })
  it('arcPath gera um caminho fechado; 100% vira círculo inteiro; rosca tem dois arcos', () => {
    expect(arcPath(50, 50, 40, 0, 0, Math.PI / 2)).toMatch(/^M50,50 L.* A40,40 0 0 1 .* Z$/)
    expect(arcPath(50, 50, 40, 0, 0, Math.PI * 2)).toContain('A40,40 0 1 1')
    expect(arcPath(50, 50, 40, 20, 0, Math.PI)).toContain('A20,20')
  })
})

describe('textos e cores', () => {
  it('shorten e formatValue', () => {
    expect(shorten('abcdefghij', 5)).toBe('abcd…')
    expect(shorten('abc', 5)).toBe('abc')
    expect(formatValue(2.5)).toBe('2.5')
    expect(formatValue(1234.56)).toContain('1')
    expect(formatValue(0.1 + 0.2)).toBe('0.3')
  })
  it('as cores se repetem em ciclo', () => {
    expect(colorOf(0)).toBe(CHART_COLORS[0])
    expect(colorOf(CHART_COLORS.length)).toBe(CHART_COLORS[0])
  })
})
