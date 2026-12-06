// Estruturas de texto dos componentes de dados: árvore (TreeView), pontos (Chart) e propriedades (PropertyGrid).
// Mesma lógica de python/vform_runtime/structures.py; os dois são testados com tests/fixtures/structures_vectors.json.

const NUMBER = /^-?\d+(\.\d+)?$/

export interface TreeNode {
  text: string
  depth: number
  path: string
  hasChildren: boolean
}

/** Cada texto vira um nó; ">" no começo marca o nível (">>" é filho de filho). Níveis pulados são ajustados. */
export function parseTree(nodes: readonly unknown[]): TreeNode[] {
  const flat: TreeNode[] = []
  const stack: string[] = []
  let prev = -1
  for (const raw of nodes) {
    const original = String(raw)
    let depth = original.length - original.replace(/^>+/, '').length
    const text = original.replace(/^>+/, '').trim()
    if (!text) continue
    depth = Math.min(depth, prev + 1)
    stack.length = Math.min(stack.length, depth)
    stack.push(text)
    flat.push({ text, depth, path: stack.join('/'), hasChildren: false })
    prev = depth
  }
  for (let i = 0; i < flat.length - 1; i++) flat[i].hasChildren = flat[i + 1].depth > flat[i].depth
  return flat
}

/** Índices dos nós visíveis: um nó só aparece se todos os pais estão abertos. */
export function visibleIndexes(flat: readonly TreeNode[], expanded: ReadonlySet<string>): number[] {
  const out: number[] = []
  let hide: number | null = null
  flat.forEach((n, i) => {
    if (hide !== null && n.depth > hide) return
    hide = null
    out.push(i)
    if (n.hasChildren && !expanded.has(n.path)) hide = n.depth
  })
  return out
}

/** Quais nós começam abertos: todos os que têm filhos (se "Abrir tudo") ou nenhum. */
export function initialExpandedPaths(p: Record<string, unknown>): string[] {
  if (p.expandAll !== true) return []
  return parseTree(Array.isArray(p.nodes) ? p.nodes : []).filter((n) => n.hasChildren).map((n) => n.path)
}

export function expandedPathsOf(p: Record<string, unknown>): Set<string> {
  return new Set(Array.isArray(p.expandedPaths) ? p.expandedPaths.map(String) : initialExpandedPaths(p))
}

export interface Point {
  label: string
  value: number
}

/** "Rótulo: valor" → ponto. O valor vem depois do ÚLTIMO ":"; vírgula decimal é aceita; linhas inválidas são ignoradas. */
export function parsePoints(items: readonly unknown[]): Point[] {
  const out: Point[] = []
  for (const raw of items) {
    const text = String(raw)
    const i = text.lastIndexOf(':')
    if (i < 0) continue
    const label = text.slice(0, i).trim()
    const value = text.slice(i + 1).trim().replace(',', '.')
    if (label && NUMBER.test(value)) out.push({ label, value: Number(value) })
  }
  return out
}

export function formatNumberText(value: unknown): string {
  return String(value)
}

export interface PropEntry {
  name: string
  value: string | number | boolean
}

/** "nome = valor" → propriedade, com o tipo deduzido: true/false, número ou texto. */
export function parseProps(items: readonly unknown[]): PropEntry[] {
  const out: PropEntry[] = []
  for (const raw of items) {
    const text = String(raw)
    const i = text.indexOf('=')
    if (i < 0) continue
    const name = text.slice(0, i).trim()
    const value = text.slice(i + 1).trim()
    if (!name) continue
    if (/^(true|false)$/i.test(value)) out.push({ name, value: value.toLowerCase() === 'true' })
    else if (NUMBER.test(value) && !/^-?0\d/.test(value)) out.push({ name, value: Number(value) })
    else out.push({ name, value })
  }
  return out
}

const oneLine = (v: unknown): string => String(v ?? '').replace(/[\r\n]+/g, ' ').trim()

export function formatProp(name: unknown, value: unknown): string {
  const text = value === true ? 'true' : value === false ? 'false' : value === null || value === undefined ? '' : oneLine(value)
  return `${oneLine(name)} = ${text}`
}
