// Contas do Accordion (iguais no editor, na execução e no Python: python/vform_runtime/components.py).
import { ACCORDION_HEADER } from '../core/props'

export function sectionTitles(p: Record<string, unknown>): string[] {
  return Array.isArray(p.sections) ? p.sections.map(String) : []
}

/** Quais seções começam abertas: "first" abre a primeira, "all" todas (só se permitir várias), "none" nenhuma. */
export function initialExpanded(p: Record<string, unknown>): number[] {
  const count = sectionTitles(p).length
  if (count === 0 || p.defaultExpanded === 'none') return []
  if (p.defaultExpanded === 'all' && p.allowMultiple === true) return Array.from({ length: count }, (_, i) => i)
  return [0]
}

/** Seções abertas agora (a lista de execução, ou a inicial enquanto ela ainda não existe). */
export function expandedOf(p: Record<string, unknown>): number[] {
  const list = p.expandedIndexes
  if (!Array.isArray(list)) return initialExpanded(p)
  const count = sectionTitles(p).length
  return [...new Set(list.filter((i): i is number => Number.isInteger(i) && i >= 0 && i < count))].sort((a, b) => a - b)
}

/** Abre ou fecha uma seção respeitando "Permitir várias abertas". */
export function toggledExpanded(p: Record<string, unknown>, index: number, open: boolean): number[] {
  const now = expandedOf(p)
  if (!open) return now.filter((i) => i !== index)
  return p.allowMultiple === true ? [...new Set([...now, index])].sort((a, b) => a - b) : [index]
}

export interface Band {
  headerTop: number
  contentTop: number
  open: boolean
}

/** Posição de cada cabeçalho e do começo do conteúdo de cada seção, com as seções abertas empurrando as de baixo. */
export function accordionBands(p: Record<string, unknown>): { bands: Band[]; total: number } {
  const open = new Set(expandedOf(p))
  const height = typeof p.sectionHeight === 'number' ? p.sectionHeight : 100
  let y = 0
  const bands = sectionTitles(p).map((_, i) => {
    const band = { headerTop: y, contentTop: y + ACCORDION_HEADER, open: open.has(i) }
    y += ACCORDION_HEADER + (band.open ? height : 0)
    return band
  })
  return { bands, total: y }
}
