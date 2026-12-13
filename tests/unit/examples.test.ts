import { describe, expect, it } from 'vitest'
import { parseFormDocumentEx } from '../../src/renderer/src/core/model'
import { validateForm } from '../../src/renderer/src/core/validate'
import { loadExamples } from '../../tools/manual/examples'
import { buildPages } from '../../tools/manual/pages'

describe('apps de exemplo', () => {
  const examples = loadExamples()

  it('todo formulário é válido, sem avisos, e tem página e foto no manual', () => {
    expect(examples).toHaveLength(5)
    const pages = buildPages()
    for (const ex of examples) {
      const parsed = parseFormDocumentEx(JSON.stringify(ex.form))
      expect(parsed.upgraded, ex.slug).toBe(false)
      expect(validateForm(parsed.doc), ex.slug).toEqual([])
      expect(ex.foto, `${ex.slug} sem tela.png`).not.toBeNull()
      const page = pages.find((p) => p.file === `exemplo-${ex.slug}.html`)
      expect(page?.html, ex.slug).toContain(`exemplo-${ex.slug}.png`)
    }
  })

  it('o código só usa IDs que existem no formulário', () => {
    for (const ex of examples) {
      const ids = new Set([...ex.form.children.map((c) => c.id), 'on_load', 'validate'])
      for (const [, id] of ex.codigo.matchAll(/\bform\.(\w+)/g)) expect(ids.has(id), `${ex.slug}: form.${id}`).toBe(true)
    }
  })
})
