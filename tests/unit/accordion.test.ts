import { describe, expect, it } from 'vitest'
import { accordionBands, expandedOf, initialExpanded, toggledExpanded } from '../../src/renderer/src/components/accordion'
import { contentSize, minContentSize, nodeContentSize } from '../../src/renderer/src/core/bounds'
import { createNode, addNode, setProp } from '../../src/renderer/src/core/commands'
import { activeTab } from '../../src/renderer/src/core/props'
import { insetTop } from '../../src/renderer/src/core/tree'
import { newFormDocument } from '../../src/shared/project'

const base = { sections: ['A', 'B', 'C'], sectionHeight: 100, allowMultiple: false, defaultExpanded: 'first' }

describe('Accordion: seções abertas', () => {
  it('estado inicial: first, all (só com várias abertas) e none', () => {
    expect(initialExpanded(base)).toEqual([0])
    expect(initialExpanded({ ...base, defaultExpanded: 'all' })).toEqual([0]) // não permite várias: só a primeira
    expect(initialExpanded({ ...base, defaultExpanded: 'all', allowMultiple: true })).toEqual([0, 1, 2])
    expect(initialExpanded({ ...base, defaultExpanded: 'none' })).toEqual([])
    expect(initialExpanded({ ...base, sections: [] })).toEqual([])
  })
  it('expandedOf usa a lista de execução e descarta lixo e índices que não existem', () => {
    expect(expandedOf(base)).toEqual([0]) // ainda sem lista
    expect(expandedOf({ ...base, expandedIndexes: [2, 1, 1, 9, -1, 'x', 1.5] })).toEqual([1, 2])
    expect(expandedOf({ ...base, expandedIndexes: [] })).toEqual([])
  })
  it('abrir uma seção fecha as outras, a menos que permita várias', () => {
    expect(toggledExpanded({ ...base, expandedIndexes: [0] }, 2, true)).toEqual([2])
    expect(toggledExpanded({ ...base, allowMultiple: true, expandedIndexes: [0] }, 2, true)).toEqual([0, 2])
    expect(toggledExpanded({ ...base, allowMultiple: true, expandedIndexes: [0, 2] }, 0, false)).toEqual([2])
  })
  it('as seções abertas empurram as de baixo', () => {
    const { bands, total } = accordionBands({ ...base, expandedIndexes: [1] })
    expect(bands.map((b) => b.headerTop)).toEqual([0, 28, 156])
    expect(bands[1]).toMatchObject({ contentTop: 56, open: true })
    expect(total).toBe(28 + (28 + 100) + 28)
  })
})

describe('Accordion e ScrollArea: geometria no editor', () => {
  function docWith(type: string): { doc: ReturnType<typeof newFormDocument>; id: string } {
    const doc = newFormDocument('F')
    const n = createNode(doc, type, 0, 0)!
    addNode(doc, null, n)
    return { doc, id: n.id }
  }

  it('o conteúdo do Accordion começa abaixo do cabeçalho da seção em edição e tem a altura da seção', () => {
    const { doc, id } = docWith('Accordion')
    const node = doc.children[0]
    expect(insetTop(node)).toBe(28) // seção 0
    expect(nodeContentSize(node)).toEqual({ width: 280, height: 100 })
    setProp(doc, id, 'selectedIndex', 2)
    expect(activeTab(node)).toBe(2)
    expect(insetTop(node)).toBe(84) // três cabeçalhos acima do conteúdo
    expect(contentSize(doc, id).height).toBe(Math.min(190 - 84, 100))
  })

  it('o ScrollArea guarda filhos na área do conteúdo (maior que a janela visível) e não limita o encolhimento', () => {
    const { doc, id } = docWith('ScrollArea')
    expect(contentSize(doc, id)).toEqual({ width: 400, height: 400 })
    setProp(doc, id, 'contentHeight', 900)
    expect(contentSize(doc, id).height).toBe(900)
    expect(minContentSize([{ x: 300, y: 800, width: 50, height: 50 } as never], doc.children[0])).toEqual({ width: 0, height: 0 })
  })

  it('filhos novos do Accordion ficam na seção em edição', () => {
    const { doc, id } = docWith('Accordion')
    setProp(doc, id, 'selectedIndex', 1)
    const b = createNode(doc, 'Button', 4, 4)!
    addNode(doc, id, b)
    expect(b.tab).toBe(1)
  })
})
