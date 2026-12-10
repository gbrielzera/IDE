import { describe, expect, it } from 'vitest'
import { checkWebUrl, isPrivateHost, normalizeDomains } from '../../src/shared/webpolicy'

const strict = { allowHttp: false, allowedDomains: [] as string[] }

describe('política do WebView', () => {
  it('aceita https público e recusa o resto', () => {
    expect(checkWebUrl('https://exemplo.com/a?b=1', strict)).toEqual({ ok: true, url: 'https://exemplo.com/a?b=1' })
    for (const bad of ['http://exemplo.com', 'file:///C:/x.html', 'javascript:alert(1)', 'data:text/html,<b>', 'vform-media://f/x', 'blob:https://a/b', 'ftp://a.com', 'about:blank', '', 5, null, 'não é url', 'https://u:p@exemplo.com'])
      expect(checkWebUrl(bad, strict).ok, String(bad)).toBe(false)
    expect(checkWebUrl('https://' + 'a'.repeat(3000) + '.com', strict).ok).toBe(false)
  })
  it('bloqueia o próprio computador e a rede local, inclusive disfarçados', () => {
    for (const h of ['localhost', '127.0.0.1', '10.0.0.5', '192.168.1.2', '172.20.0.1', '169.254.1.1', '[::1]', 'x.local', '2130706433', '0x7f000001', '[fd00::1]', '[::ffff:127.0.0.1]'])
      expect(checkWebUrl(`https://${h}/`, strict).ok, h).toBe(false)
    expect(isPrivateHost('172.32.0.1')).toBe(false)
    expect(isPrivateHost('exemplo.com')).toBe(false)
  })
  it('allowHttp libera http e rede local (para testes)', () => {
    expect(checkWebUrl('http://127.0.0.1:8080/', { allowHttp: true, allowedDomains: [] }).ok).toBe(true)
    expect(checkWebUrl('file:///x', { allowHttp: true, allowedDomains: [] }).ok).toBe(false)
  })
  it('lista de domínios aceita o domínio e subdomínios, não parecidos', () => {
    const p = { allowHttp: false, allowedDomains: ['*.Exemplo.com', 'outro.org.'] }
    expect(checkWebUrl('https://exemplo.com/', p).ok).toBe(true)
    expect(checkWebUrl('https://www.exemplo.com/', p).ok).toBe(true)
    expect(checkWebUrl('https://outro.org/', p).ok).toBe(true)
    expect(checkWebUrl('https://malexemplo.com/', p).ok).toBe(false)
    expect(checkWebUrl('https://exemplo.com.evil.io/', p).ok).toBe(false)
  })
  it('normaliza a lista de domínios', () => {
    expect(normalizeDomains(['  A.com ', 3, '', 'a b', '*.b.org'])).toEqual(['a.com', 'b.org'])
    expect(normalizeDomains('x')).toEqual([])
  })
})
