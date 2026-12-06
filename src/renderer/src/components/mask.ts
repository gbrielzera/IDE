// Máscaras de texto: `#` dígito, `A` letra, `*` letra ou dígito; qualquer outro caractere é fixo.
// Mesma lógica de python/vform_runtime/mask.py (os dois são testados com tests/fixtures/mask_vectors.json).

const SLOTS = new Set(['#', 'A', '*'])
export const MAX_MASK_CHARS = 100

function accepts(slot: string, ch: string): boolean {
  if (slot === '#') return /^[0-9]$/.test(ch)
  if (slot === 'A') return /^\p{L}$/u.test(ch)
  return /^[\p{L}\p{N}]$/u.test(ch)
}

/** Aplica a máscara ao texto (que pode ter só os caracteres úteis ou já vir formatado). */
export function formatMasked(mask: string, text: string): string {
  if (!mask) return text
  const chars = [...text]
  const out: Array<[string, boolean]> = []
  let i = 0
  for (const m of [...mask].slice(0, MAX_MASK_CHARS)) {
    if (SLOTS.has(m)) {
      while (i < chars.length && !accepts(m, chars[i])) i++
      if (i >= chars.length) break
      out.push([chars[i], true])
      i++
    } else out.push([m, false])
  }
  // Símbolos fixos soltos no fim só aparecem quando vem o próximo caractere.
  while (out.length > 0 && !out[out.length - 1][1]) out.pop()
  return out.map(([c]) => c).join('')
}

/** O valor sem os símbolos fixos da máscara. */
export function rawMasked(mask: string, text: string): string {
  if (!mask) return text
  const formatted = [...formatMasked(mask, text)]
  return [...mask]
    .slice(0, MAX_MASK_CHARS)
    .map((m, i) => (SLOTS.has(m) && i < formatted.length ? formatted[i] : ''))
    .join('')
}

/** Todas as posições úteis da máscara estão preenchidas? */
export function isMaskComplete(mask: string, text: string): boolean {
  if (!mask) return true
  const slots = [...mask].slice(0, MAX_MASK_CHARS).filter((m) => SLOTS.has(m)).length
  return [...rawMasked(mask, text)].length === slots
}
