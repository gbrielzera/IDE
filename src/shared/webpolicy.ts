// Política de endereços do componente WebView. Roda no processo principal (quem manda é ele) e nos testes.
export interface WebPolicy {
  /** Permite http e endereços da rede local/o próprio computador. Desligado: só https de sites públicos. */
  allowHttp: boolean
  /** Se não estiver vazia, só estes domínios (e seus subdomínios) podem ser abertos. */
  allowedDomains: string[]
}

export type WebCheck = { ok: true; url: string } | { ok: false; reason: string }

const MAX_URL = 2048

/** Endereços do próprio computador ou de redes privadas (um site público não deveria apontar para eles). */
export function isPrivateHost(host: string): boolean {
  const h = host.toLowerCase().replace(/^\[|\]$/g, '')
  if (h === 'localhost' || h.endsWith('.localhost') || h.endsWith('.local') || h.endsWith('.internal') || h === '0.0.0.0') return true
  if (h === '::1' || h === '::' || /^f[cd][0-9a-f]{2}:/.test(h) || h.startsWith('fe80:') || h.startsWith('::ffff:')) return true
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(h)
  if (m) {
    const [a, b] = [Number(m[1]), Number(m[2])]
    return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127)
  }
  return /^\d+$/.test(h) || /^0x[0-9a-f]+$/i.test(h) // formas disfarçadas de IP (decimal, hexadecimal)
}

export function normalizeDomains(raw: unknown): string[] {
  if (!Array.isArray(raw)) return []
  return raw
    .filter((d): d is string => typeof d === 'string')
    .map((d) => d.trim().toLowerCase().replace(/^\*\./, '').replace(/^\.+|\.+$/g, ''))
    .filter((d) => d.length > 0 && d.length <= 253 && /^[a-z0-9.-]+$/.test(d))
    .slice(0, 50)
}

export function checkWebUrl(raw: unknown, policy: WebPolicy): WebCheck {
  if (typeof raw !== 'string' || raw.trim() === '') return { ok: false, reason: 'endereço vazio' }
  if (raw.length > MAX_URL) return { ok: false, reason: 'endereço longo demais' }
  let url: URL
  try {
    url = new URL(raw.trim())
  } catch {
    return { ok: false, reason: 'endereço inválido' }
  }
  if (url.protocol !== 'https:' && !(policy.allowHttp && url.protocol === 'http:')) {
    return { ok: false, reason: url.protocol === 'http:' ? 'só https é permitido (ligue "Permitir http" para testar sites locais)' : `o tipo de endereço "${url.protocol}" não é permitido` }
  }
  if (url.username || url.password) return { ok: false, reason: 'endereços com usuário e senha não são permitidos' }
  const host = url.hostname.toLowerCase()
  if (!host) return { ok: false, reason: 'endereço sem site' }
  if (!policy.allowHttp && isPrivateHost(host)) return { ok: false, reason: 'endereços do próprio computador ou da rede local não são permitidos' }
  const domains = normalizeDomains(policy.allowedDomains)
  if (domains.length > 0 && !domains.some((d) => host === d || host.endsWith('.' + d))) return { ok: false, reason: `o site "${host}" não está na lista de domínios permitidos` }
  return { ok: true, url: url.toString() }
}
