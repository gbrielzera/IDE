import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { formatMasked, isMaskComplete, rawMasked } from '../../src/renderer/src/components/mask'

const vectors = JSON.parse(readFileSync(resolve('tests/fixtures/mask_vectors.json'), 'utf8')) as {
  format: Array<{ mask: string; input: string; out: string }>
  raw: Array<{ mask: string; text: string; out: string }>
  complete: Array<{ mask: string; text: string; out: boolean }>
}

describe('máscara (TypeScript) com os casos compartilhados com o Python', () => {
  it.each(vectors.format)('formata $mask ← "$input"', ({ mask, input, out }) => expect(formatMasked(mask, input)).toBe(out))
  it.each(vectors.raw)('valor sem símbolos de $mask ← "$text"', ({ mask, text, out }) => expect(rawMasked(mask, text)).toBe(out))
  it.each(vectors.complete)('completa? $mask ← "$text"', ({ mask, text, out }) => expect(isMaskComplete(mask, text)).toBe(out))
  it('formatar de novo o que já está formatado não muda nada', () => {
    for (const v of vectors.format) expect(formatMasked(v.mask, v.out)).toBe(v.out)
  })
})
