// Visualizador de PDF (pdf.js): uma página por vez, com zoom e barra de navegação.
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useMedia } from './media'

type PdfDocument = import('pdfjs-dist').PDFDocumentProxy

const MAX_BYTES = 100 * 1024 * 1024

let pdfjsReady: Promise<typeof import('pdfjs-dist')> | null = null
function loadPdfjs(): Promise<typeof import('pdfjs-dist')> {
  pdfjsReady ??= import('pdfjs-dist').then((lib) => {
    lib.GlobalWorkerOptions.workerSrc = new URL('../../../../node_modules/pdfjs-dist/build/pdf.worker.min.mjs', import.meta.url).toString()
    return lib
  })
  return pdfjsReady
}

export interface PdfProps {
  source: string
  page: number
  zoom: number
  fitWidth: boolean
  showToolbar: boolean
  onLoad?(pages: number): void
  onError?(message: string): void
  onPage?(page: number): void
  onZoom?(delta: number): void
  onFit?(): void
}

const destroyDoc = (d: unknown): unknown => (d as { destroy?: () => unknown }).destroy?.()

export function PdfView(props: PdfProps): React.JSX.Element {
  const { source, zoom, fitWidth, showToolbar } = props
  const media = useMedia(source, 'pdf')
  const [doc, setDoc] = useState<PdfDocument | null>(null)
  const [pages, setPages] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const canvas = useRef<HTMLCanvasElement | null>(null)
  const area = useRef<HTMLDivElement | null>(null)
  const [width, setWidth] = useState(0)
  const cb = useRef(props)
  cb.current = props

  useLayoutEffect(() => {
    const el = area.current
    if (!el) return
    const read = (): void => setWidth(el.clientWidth)
    read()
    const obs = new ResizeObserver(read)
    obs.observe(el)
    return () => obs.disconnect()
  }, [])

  useEffect(() => {
    if (media.error) {
      setError(media.error)
      cb.current.onError?.(media.error)
    }
  }, [media.error])

  // Carrega o documento (os bytes vêm pelo protocolo validado; nenhum caminho passa pela página).
  useEffect(() => {
    setDoc(null)
    setPages(0)
    setError(null)
    if (!media.url) return
    let alive = true
    let loaded: PdfDocument | null = null
    void (async () => {
      try {
        const res = await fetch(media.url as string)
        if (!res.ok) throw new Error('não foi possível ler o arquivo')
        const buf = await res.arrayBuffer()
        if (buf.byteLength > MAX_BYTES) throw new Error('PDF grande demais (mais de 100 MB)')
        const lib = await loadPdfjs()
        loaded = await lib.getDocument({ data: new Uint8Array(buf) }).promise
        if (!alive) return void destroyDoc(loaded)
        setDoc(loaded)
        setPages(loaded.numPages)
        cb.current.onLoad?.(loaded.numPages)
      } catch (err) {
        if (!alive) return
        const message = err instanceof Error && err.message ? err.message : 'o arquivo não é um PDF válido'
        setError(/Invalid PDF|Missing PDF|not.*PDF/i.test(message) ? 'o arquivo não é um PDF válido' : message)
        cb.current.onError?.(message)
      }
    })()
    return () => {
      alive = false
      if (loaded) void destroyDoc(loaded)
    }
  }, [media.url])

  const page = Math.min(Math.max(1, Math.round(props.page) || 1), Math.max(1, pages))

  // Desenha a página.
  useEffect(() => {
    if (!doc || !canvas.current || width <= 0) return
    let cancelled = false
    let task: { cancel(): void; promise: Promise<unknown> } | null = null
    void doc.getPage(page).then((pg) => {
      if (cancelled || !canvas.current) return
      const base = pg.getViewport({ scale: 1 })
      const scale = fitWidth ? Math.max(0.1, (width - 24) / base.width) : Math.min(4, Math.max(0.25, zoom / 100))
      const viewport = pg.getViewport({ scale })
      const ratio = window.devicePixelRatio || 1
      const c = canvas.current
      c.width = Math.floor(viewport.width * ratio)
      c.height = Math.floor(viewport.height * ratio)
      c.style.width = `${Math.floor(viewport.width)}px`
      c.style.height = `${Math.floor(viewport.height)}px`
      const ctx = c.getContext('2d')
      if (ctx) ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
      task = pg.render({ canvas: c, viewport })
      task.promise.catch(() => undefined) // cancelado por uma nova página/zoom
    })
    return () => {
      cancelled = true
      task?.cancel()
    }
  }, [doc, page, zoom, fitWidth, width])

  const go = (n: number): void => {
    if (pages > 0) props.onPage?.(Math.min(Math.max(1, n), pages))
  }

  return (
    <div className="pdf" role="document" aria-label="PDF">
      {showToolbar && (
        <div className="pdf-bar">
          <button disabled={page <= 1} onClick={() => go(page - 1)} aria-label="Página anterior">
            ‹
          </button>
          <span className="pdf-page">
            <input type="number" min={1} max={Math.max(1, pages)} value={page} aria-label="Página" onChange={(e) => go(Number(e.target.value))} disabled={pages === 0} /> / <span data-testid="pdf-count">{pages}</span>
          </span>
          <button disabled={page >= pages} onClick={() => go(page + 1)} aria-label="Próxima página">
            ›
          </button>
          <span className="pdf-sp" />
          <button onClick={() => props.onZoom?.(-25)} aria-label="Diminuir o zoom">
            −
          </button>
          <span className="pdf-zoom">{fitWidth ? 'largura' : `${zoom}%`}</span>
          <button onClick={() => props.onZoom?.(25)} aria-label="Aumentar o zoom">
            +
          </button>
          <button onClick={() => props.onFit?.()} aria-label="Ajustar à largura" disabled={fitWidth}>
            ↔
          </button>
        </div>
      )}
      <div className="pdf-area" ref={area}>
        {source.trim() === '' && <div className="cmp-image-empty">Sem PDF</div>}
        {(error || media.error) && <div className="cmp-image-empty is-error">⚠ {error ?? media.error}</div>}
        {doc && !error && <canvas ref={canvas} className="pdf-canvas" data-testid="pdf-canvas" />}
      </div>
    </div>
  )
}
