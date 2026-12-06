// Acesso do renderer a imagens, áudio, vídeo e PDF: a URL vem do processo principal, que valida a origem.
import { useEffect, useState } from 'react'
import type { MediaKind } from '@shared/media'

export interface MediaState {
  /** URL (vform-media://...) pronta para <img>, <audio> ou <video>. */
  url: string | null
  error: string | null
  pending: boolean
}

const good = new Map<string, string>()

/**
 * Resolve a origem de uma mídia. Só os sucessos ficam em cache: uma recusa pode deixar de valer (por exemplo, o
 * script autoriza o caminho logo depois), então tenta de novo na próxima vez.
 */
export function useMedia(source: string, kind: MediaKind): MediaState {
  const key = `${kind}|${source}`
  const [state, setState] = useState<MediaState>(() => ({ url: good.get(key) ?? null, error: null, pending: source.trim() !== '' && !good.has(key) }))

  useEffect(() => {
    if (source.trim() === '') return setState({ url: null, error: null, pending: false })
    const cached = good.get(key)
    if (cached) return setState({ url: cached, error: null, pending: false })
    let alive = true
    setState({ url: null, error: null, pending: true })
    window.vform.media
      .resolve(source, kind)
      .then((res) => {
        if (!alive) return
        if (res.ok) {
          good.set(key, res.url)
          setState({ url: res.url, error: null, pending: false })
        } else setState({ url: null, error: res.error, pending: false })
      })
      .catch(() => alive && setState({ url: null, error: 'não foi possível carregar', pending: false }))
    return () => {
      alive = false
    }
  }, [key, source, kind])

  return state
}

/** Nome do arquivo a partir de um caminho do Windows ou de outro sistema. */
export function baseName(path: string): string {
  const i = Math.max(path.lastIndexOf('/'), path.lastIndexOf('\\'))
  return i < 0 ? path : path.slice(i + 1)
}

export function extensionOf(path: string): string {
  const name = baseName(path)
  const i = name.lastIndexOf('.')
  return i <= 0 ? '' : name.slice(i + 1).toLowerCase()
}

export function formatSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return ''
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(bytes < 10 * 1024 ? 1 : 0)} KB`
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)} MB`
  return `${(bytes / 1024 / 1024 / 1024).toFixed(1)} GB`
}

export interface DropEntry {
  name: string
  size: number
  path: string
}

export interface DropOptions {
  multiple: boolean
  /** Extensões aceitas, ex.: "png, jpg" (vazio = qualquer). */
  filters: string
  maxFiles: number
  /** MB; 0 = sem limite. */
  maxFileSizeMb: number
}

export interface DropResult {
  accepted: string[]
  rejected: Array<{ file: string; reason: 'tipo' | 'tamanho' | 'quantidade' | 'caminho' }>
}

export function parseExtensions(filters: string): string[] {
  return filters
    .split(/[,;\s]+/)
    .map((e) => e.replace(/^\*?\./, '').trim().toLowerCase())
    .filter((e) => e !== '' && e !== '*')
}

/** Decide quais arquivos soltos entram: tipo, tamanho, quantidade e se o sistema informou o caminho. */
export function checkDrop(entries: readonly DropEntry[], existing: readonly string[], o: DropOptions): DropResult {
  const exts = parseExtensions(o.filters)
  const accepted: string[] = []
  const rejected: DropResult['rejected'] = []
  const room = o.multiple ? Math.max(0, o.maxFiles - existing.length) : 1
  for (const f of entries) {
    if (exts.length > 0 && !exts.includes(extensionOf(f.name))) rejected.push({ file: f.name, reason: 'tipo' })
    else if (o.maxFileSizeMb > 0 && f.size > o.maxFileSizeMb * 1024 * 1024) rejected.push({ file: f.name, reason: 'tamanho' })
    else if (!f.path) rejected.push({ file: f.name, reason: 'caminho' })
    else if (existing.includes(f.path) || accepted.includes(f.path)) continue // já estava: não é erro
    else if (accepted.length >= room) rejected.push({ file: f.name, reason: 'quantidade' })
    else accepted.push(f.path)
  }
  return { accepted, rejected }
}
