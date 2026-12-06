// Limpeza do HTML do RichTextEditor: só entram marcações seguras. Roda SEMPRE antes de o conteúdo ser mostrado,
// guardado ou devolvido ao código Python (o que foi colado, digitado ou escrito pelo script).
import DOMPurify from 'dompurify'

const BASE_TAGS = ['p', 'br', 'b', 'strong', 'i', 'em', 'u', 's', 'strike', 'ul', 'ol', 'li', 'h1', 'h2', 'h3', 'blockquote', 'pre', 'code', 'div', 'span']

const SAFE_URL = /^(?:https?:|mailto:)/i

/** Só http, https e mailto podem ser links. */
export function isSafeLink(url: string): boolean {
  return SAFE_URL.test(url.trim()) && url.length <= 2048
}

let hooked = false
function ensureHook(): void {
  if (hooked) return
  hooked = true
  // Links: sem janela nova, sem enviar o "referrer", e só endereços seguros (o resto perde o link e vira texto).
  DOMPurify.addHook('afterSanitizeAttributes', (node) => {
    if (node.tagName !== 'A') return
    const href = node.getAttribute('href') ?? ''
    if (!isSafeLink(href)) {
      node.removeAttribute('href')
      return
    }
    node.setAttribute('rel', 'noopener noreferrer')
  })
}

export function sanitizeHtml(html: string, allowLinks = true): string {
  ensureHook()
  return DOMPurify.sanitize(String(html ?? '').slice(0, 2_000_000), {
    ALLOWED_TAGS: allowLinks ? [...BASE_TAGS, 'a'] : BASE_TAGS,
    ALLOWED_ATTR: allowLinks ? ['href', 'rel'] : [],
    ALLOWED_URI_REGEXP: SAFE_URL,
    ALLOW_DATA_ATTR: false,
    ALLOW_ARIA_ATTR: false,
    KEEP_CONTENT: true
  })
}

/** Quantos caracteres de texto o HTML tem (para o limite de tamanho). */
export function textLength(html: string): number {
  const box = document.createElement('div')
  box.innerHTML = sanitizeHtml(html)
  return (box.textContent ?? '').length
}
