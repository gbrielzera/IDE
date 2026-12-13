// Os apps de exemplo (pasta examples/): o manual é montado a partir dos MESMOS arquivos que os testes abrem e usam
// (tests/e2e/m26.spec.ts), então o que está escrito lá é o que foi testado.
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { CATALOG_BY_TYPE } from '../../src/renderer/src/components/catalog'
import type { FormDocument, FormNode } from '../../src/shared/project'

export const EXAMPLES_DIR = 'examples'

export interface Example {
  slug: string
  titulo: string
  resumo: string
  aprende: string[]
  teste: string
  form: FormDocument
  codigo: string
  foto: Buffer | null
}

/** Fim de linha do Windows vira "\n": o git pode converter os arquivos, e o manual tem de sair sempre igual. */
const text = (path: string): string => readFileSync(path, 'utf8').replace(/\r\n/g, '\n')

export function loadExamples(root = process.cwd()): Example[] {
  const base = join(root, EXAMPLES_DIR)
  return readdirSync(base, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => d.name)
    .sort()
    .map((slug) => {
      const dir = join(base, slug)
      const info = JSON.parse(text(join(dir, 'exemplo.json'))) as Pick<Example, 'titulo' | 'resumo' | 'aprende' | 'teste'>
      const photo = join(dir, 'tela.png')
      return {
        slug,
        titulo: info.titulo,
        resumo: info.resumo,
        aprende: info.aprende,
        teste: info.teste,
        form: JSON.parse(text(join(dir, 'Main.form.json'))) as FormDocument,
        codigo: text(join(dir, 'Main.py')).trimEnd(),
        foto: existsSync(photo) ? readFileSync(photo) : null
      }
    })
}

function show(value: unknown): string {
  if (typeof value === 'boolean') return value ? 'ligado' : 'desligado'
  if (Array.isArray(value)) return value.length === 0 ? '(apague tudo: lista vazia)' : value.join(' ; ')
  return value === '' ? '(apague o texto)' : String(value)
}

/** Só o que precisa ser mudado no painel Propriedades (o resto já vem assim ao soltar o componente). */
export function changedProps(node: FormNode): Array<{ label: string; value: string }> {
  const schema = CATALOG_BY_TYPE[node.type]?.schema ?? []
  return schema.filter((p) => p.key in node.props && JSON.stringify(node.props[p.key]) !== JSON.stringify(p.default)).map((p) => ({ label: p.label, value: show(node.props[p.key]) }))
}
