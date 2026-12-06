import type { FormNode } from '@shared/project'
import { propDef } from '../components/catalog'

/** Valor da propriedade, caindo no padrão do schema quando o arquivo não a grava. */
export function getProp<T = unknown>(node: FormNode, key: string): T {
  return (key in node.props ? node.props[key] : propDef(node.type, key)?.default) as T
}

export type LayoutMode = 'absolute' | 'vertical' | 'horizontal' | 'grid'
export type LayoutAlign = 'start' | 'center' | 'end' | 'stretch'

export interface LayoutInfo {
  mode: LayoutMode
  /** Espaço entre itens (na grade, entre colunas). */
  gap: number
  /** Só na grade: espaço entre linhas e número de colunas. */
  rowGap: number
  columns: number
  padding: number
  align: LayoutAlign
}

/** Como um container posiciona os filhos. Só o Panel tem auto-layout. */
export function layoutOf(node: FormNode): LayoutInfo {
  if (node.type === 'Grid')
    return {
      mode: 'grid',
      gap: getProp<number>(node, 'columnGap'),
      rowGap: getProp<number>(node, 'rowGap'),
      columns: Math.min(12, Math.max(1, Math.round(getProp<number>(node, 'columns') || 1))),
      padding: getProp<number>(node, 'padding'),
      align: getProp<LayoutAlign>(node, 'align')
    }
  if (node.type !== 'Panel') return { mode: 'absolute', gap: 0, rowGap: 0, columns: 1, padding: 0, align: 'start' }
  const mode = getProp<string>(node, 'layout')
  return {
    mode: mode === 'vertical' || mode === 'horizontal' ? mode : 'absolute',
    gap: getProp<number>(node, 'gap'),
    rowGap: getProp<number>(node, 'gap'),
    columns: 1,
    padding: getProp<number>(node, 'padding'),
    align: getProp<LayoutAlign>(node, 'align')
  }
}

export function isAutoLayout(node: FormNode | null | undefined): boolean {
  return !!node && layoutOf(node).mode !== 'absolute'
}

/** Altura do cabeçalho de cada seção do Accordion. */
export const ACCORDION_HEADER = 28

/** Tabs e Accordion dividem os filhos por "seção" (o campo `tab` de cada filho é o número da seção). */
export function isSectioned(type: string): boolean {
  return type === 'Tabs' || type === 'Accordion'
}

/** Nome da propriedade com a lista de seções/abas do tipo. */
export function sectionsKey(type: string): string {
  return type === 'Accordion' ? 'sections' : 'tabs'
}

/** Aba (ou seção) atualmente selecionada, limitada ao número de abas/seções. */
export function activeTab(node: FormNode): number {
  const count = Math.max(1, (getProp<unknown[]>(node, sectionsKey(node.type)) ?? []).length)
  const sel = getProp<number>(node, 'selectedIndex')
  return Math.min(Math.max(0, Number.isFinite(sel) ? sel : 0), count - 1)
}
