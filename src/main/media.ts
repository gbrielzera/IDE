// Mídia (imagens, áudio, vídeo, PDF) para a IDE e para a janela de execução, sem abrir o sistema de arquivos para a página.
//
// A página nunca recebe um caminho de arquivo: ela pede `media:resolve(origem, tipo)` e recebe uma URL com um token
// aleatório (vform-media://f/<token>). Quem decide se o arquivo pode ser mostrado é este módulo:
//   • caminho RELATIVO: precisa ficar dentro da pasta do projeto (links simbólicos e ".." são recusados);
//   • caminho ABSOLUTO: só vale na janela de execução, e só se o script o autorizou (`allow_path`, que o runtime Python
//     envia quando o script define a origem de uma mídia) — o que vem do arquivo do formulário nunca sai da pasta;
//   • só extensões de mídia conhecidas, e só do tipo pedido.
import { BrowserWindow, ipcMain, net, protocol, type IpcMainInvokeEvent } from 'electron'
import { promises as fs } from 'node:fs'
import { extname, isAbsolute, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { randomUUID } from 'node:crypto'
import type { MediaKind, MediaResolveResult } from '@shared/media'
import { insideProjectReal } from './pathSafety'
import { getProjectDir } from './projectFs'
import { runContextOf } from './runner'

export const MEDIA_SCHEME = 'vform-media'

/** Precisa rodar ANTES de o app ficar pronto. */
export function registerMediaScheme(): void {
  protocol.registerSchemesAsPrivileged([{ scheme: MEDIA_SCHEME, privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true } }])
}

const EXTENSIONS: Record<MediaKind, Record<string, string>> = {
  image: { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp', '.bmp': 'image/bmp', '.svg': 'image/svg+xml', '.avif': 'image/avif', '.ico': 'image/x-icon' },
  audio: { '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.ogg': 'audio/ogg', '.oga': 'audio/ogg', '.m4a': 'audio/mp4', '.aac': 'audio/aac', '.flac': 'audio/flac' },
  video: { '.mp4': 'video/mp4', '.m4v': 'video/mp4', '.webm': 'video/webm', '.ogv': 'video/ogg', '.mov': 'video/quicktime' },
  pdf: { '.pdf': 'application/pdf' }
}

export const ALL_MEDIA_EXTENSIONS: ReadonlySet<string> = new Set(Object.values(EXTENSIONS).flatMap((m) => Object.keys(m)))

const MAX_TOKENS = 4000
const tokens = new Map<string, { path: string; type: string }>()

/** Chave de comparação de caminhos (o Windows não diferencia maiúsculas de minúsculas). */
export function pathKey(p: string): string {
  const r = resolve(p)
  return process.platform === 'win32' ? r.toLowerCase() : r
}

function issue(path: string, type: string): string {
  if (tokens.size >= MAX_TOKENS) tokens.delete(tokens.keys().next().value as string) // descarta o mais antigo
  const token = randomUUID()
  tokens.set(token, { path, type })
  return `${MEDIA_SCHEME}://f/${token}`
}

export interface MediaContext {
  dir: string | undefined
  /** Caminhos absolutos autorizados pelo script (só existe na janela de execução). */
  allowed: ReadonlySet<string> | null
}

/** Resolve (e valida) a origem de uma mídia; devolve uma URL de uso único-sessão ou o motivo da recusa. */
export async function resolveMedia(ctx: MediaContext, source: unknown, kind: unknown): Promise<MediaResolveResult> {
  if (typeof kind !== 'string' || !(kind in EXTENSIONS)) return { ok: false, error: 'tipo de mídia inválido' }
  if (typeof source !== 'string' || source.trim() === '' || source.length > 4096 || source.includes('\0')) return { ok: false, error: 'origem vazia ou inválida' }
  const text = source.trim()
  const type = EXTENSIONS[kind as MediaKind][extname(text).toLowerCase()]
  if (!type) return { ok: false, error: `tipo de arquivo não aceito (${extname(text) || 'sem extensão'})` }
  try {
    let full: string
    if (isAbsolute(text)) {
      if (!ctx.allowed?.has(pathKey(text))) return { ok: false, error: 'fora da pasta do projeto: use um arquivo da pasta do projeto (caminho relativo)' }
      full = resolve(text)
    } else {
      if (!ctx.dir) return { ok: false, error: 'nenhum projeto aberto' }
      full = await insideProjectReal(ctx.dir, text)
    }
    if (!(await fs.stat(full)).isFile()) return { ok: false, error: 'não é um arquivo' }
    return { ok: true, url: issue(full, type) }
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code
    return { ok: false, error: code === 'ENOENT' ? 'arquivo não encontrado' : err instanceof Error ? err.message : String(err) }
  }
}

function contextFor(e: IpcMainInvokeEvent): MediaContext {
  const run = runContextOf(e.sender.id)
  if (run) return run
  const win = BrowserWindow.fromWebContents(e.sender)
  return { dir: win ? getProjectDir(win.id) : undefined, allowed: null }
}

export function registerMediaIpc(): void {
  ipcMain.handle('media:resolve', (e, source: unknown, kind: unknown) => resolveMedia(contextFor(e), source, kind))
  protocol.handle(MEDIA_SCHEME, async (request) => {
    const token = new URL(request.url).pathname.replace(/^\//, '')
    const entry = tokens.get(token)
    if (!entry) return new Response('não encontrado', { status: 404 })
    // net.fetch de um arquivo aceita "Range": é o que deixa áudio e vídeo avançarem e voltarem.
    const res = await net.fetch(pathToFileURL(entry.path).toString(), { headers: request.headers, bypassCustomProtocolHandlers: true })
    const headers = new Headers(res.headers)
    headers.set('Content-Type', entry.type)
    headers.set('X-Content-Type-Options', 'nosniff')
    headers.set('Access-Control-Allow-Origin', '*') // a URL só existe dentro do app (token); o PDF é lido por fetch
    return new Response(res.body, { status: res.status, statusText: res.statusText, headers })
  })
}
