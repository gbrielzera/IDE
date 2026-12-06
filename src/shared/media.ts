// Tipos de mídia compartilhados entre main, preload e renderer.

export type MediaKind = 'image' | 'audio' | 'video' | 'pdf'

export type MediaResolveResult = { ok: true; url: string } | { ok: false; error: string }

export interface MediaApi {
  /** Pede a URL segura de uma imagem, áudio, vídeo ou PDF (relativo à pasta do projeto, ou autorizado pelo script). */
  resolve(source: string, kind: MediaKind): Promise<MediaResolveResult>
}
