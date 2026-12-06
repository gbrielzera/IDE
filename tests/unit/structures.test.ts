import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { formatProp, parsePoints, parseProps, parseTree, visibleIndexes } from '../../src/renderer/src/components/structures'

const V = JSON.parse(readFileSync(resolve('tests/fixtures/structures_vectors.json'), 'utf8')) as {
  tree: Array<{ nodes: string[]; flat: Array<[string, number, string, boolean]>; visible: Array<{ expanded: string[]; out: number[] }> }>
  points: Array<{ items: string[]; out: Array<[string, number]> }>
  formatPoint: Array<[string, number, string]>
  props: Array<{ items: string[]; out: Array<[string, unknown]> }>
  formatProp: Array<[string, unknown, string]>
}

describe('estruturas (TypeScript) com os casos compartilhados com o Python', () => {
  it.each(V.tree.map((c, i) => [i, c] as const))('árvore %i', (_i, c) => {
    const flat = parseTree(c.nodes)
    expect(flat.map((n) => [n.text, n.depth, n.path, n.hasChildren])).toEqual(c.flat)
    for (const v of c.visible) expect(visibleIndexes(flat, new Set(v.expanded))).toEqual(v.out)
  })
  it.each(V.points)('pontos %#', (c) => expect(parsePoints(c.items).map((p) => [p.label, p.value])).toEqual(c.out))
  it.each(V.props)('propriedades %#', (c) => expect(parseProps(c.items).map((p) => [p.name, p.value])).toEqual(c.out))
  it.each(V.formatProp)('formata %j', (name, value, out) => expect(formatProp(name, value)).toBe(out))
})
