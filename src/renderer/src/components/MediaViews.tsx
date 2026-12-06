// Imagem, visualizador, galeria e lista de arquivos: usados no editor e na janela de execução.
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { baseName, extensionOf, formatSize, useMedia } from './media'

const num = (v: unknown, fallback = 0): number => (typeof v === 'number' && Number.isFinite(v) ? v : fallback)
const str = (v: unknown): string => (typeof v === 'string' ? v : v == null ? '' : String(v))
const strings = (v: unknown): string[] => (Array.isArray(v) ? v.map(String) : [])

/** Tamanho atual de um elemento (acompanha o redimensionamento). */
function useSize<T extends HTMLElement>(): [React.RefObject<T | null>, { w: number; h: number }] {
  const ref = useRef<T | null>(null)
  const [size, setSize] = useState({ w: 0, h: 0 })
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const read = (): void => setSize({ w: el.clientWidth, h: el.clientHeight })
    read()
    const obs = new ResizeObserver(read)
    obs.observe(el)
    return () => obs.disconnect()
  }, [])
  return [ref, size]
}

/** O componente Image: a figura de verdade, com os ajustes "nenhum", "caber" e "preencher". */
export function ImageBox({ source, stretch }: { source: string; stretch: string }): React.JSX.Element {
  const media = useMedia(source, 'image')
  if (source.trim() === '') return <div className="cmp-image-empty">Imagem</div>
  if (media.error) return <div className="cmp-image-empty is-error" title={media.error}>⚠ {media.error}</div>
  if (!media.url) return <div className="cmp-image-empty">…</div>
  const fit = stretch === 'fill' ? 'fill' : stretch === 'none' ? 'none' : 'contain'
  return <img className="media-img" src={media.url} alt="" draggable={false} style={{ objectFit: fit, objectPosition: stretch === 'none' ? 'left top' : 'center' }} />
}

export interface ViewerProps {
  source: string
  fit: string
  zoom: number
  rotation: number
  altText: string
  onLoad?(): void
  onError?(message: string): void
}

/** ImageViewer: ajusta, aproxima, gira e rola. */
export function ImageViewerView({ source, fit, zoom, rotation, altText, onLoad, onError }: ViewerProps): React.JSX.Element {
  const media = useMedia(source, 'image')
  const [ref, box] = useSize<HTMLDivElement>()
  const [nat, setNat] = useState<{ w: number; h: number } | null>(null)
  const err = media.error
  useEffect(() => {
    if (err) onError?.(err)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [err])
  useEffect(() => setNat(null), [media.url])

  const rot = (((Math.round(rotation / 90) * 90) % 360) + 360) % 360
  const swap = rot === 90 || rot === 270
  let content: React.ReactNode = null
  if (source.trim() === '') content = <div className="cmp-image-empty">Sem imagem</div>
  else if (err) content = <div className="cmp-image-empty is-error">⚠ {err}</div>
  else if (media.url && nat && box.w > 0 && box.h > 0) {
    const rw = swap ? nat.h : nat.w
    const rh = swap ? nat.w : nat.h
    const scale = fit === 'fit' ? Math.min(box.w / rw, box.h / rh) : fit === 'fill' ? Math.max(box.w / rw, box.h / rh) : Math.min(8, Math.max(0.1, zoom / 100))
    content = (
      <div className="iv-inner" style={{ width: Math.max(1, rw * scale), height: Math.max(1, rh * scale) }}>
        <img src={media.url} alt={altText} draggable={false} style={{ width: nat.w * scale, height: nat.h * scale, transform: `translate(-50%, -50%) rotate(${rot}deg)` }} data-testid="iv-img" />
      </div>
    )
  }
  return (
    <div className="iv" ref={ref} role="img" aria-label={altText || 'Imagem'}>
      {content}
      {media.url && !nat && !err && (
        <img
          className="iv-probe"
          src={media.url}
          alt=""
          onLoad={(e) => {
            setNat({ w: e.currentTarget.naturalWidth || 1, h: e.currentTarget.naturalHeight || 1 })
            onLoad?.()
          }}
          onError={() => onError?.('o arquivo não é uma imagem válida')}
        />
      )}
    </div>
  )
}

function Thumb({ path, size, selected, onClick, onDouble }: { path: string; size: number; selected: boolean; onClick?(): void; onDouble?(): void }): React.JSX.Element {
  const media = useMedia(path, 'image')
  return (
    <div className={`gal-thumb${selected ? ' on' : ''}`} style={{ width: size, height: size }} title={baseName(path)} onClick={onClick} onDoubleClick={onDouble} role="option" aria-selected={selected} data-path={path}>
      {media.url ? <img src={media.url} alt={baseName(path)} draggable={false} /> : <span className="gal-ph">{media.error ? '⚠' : '…'}</span>}
    </div>
  )
}

export function GalleryView(props: { images: string[]; selectedIndex: number; layout: string; size: number; empty: string; onSelect?(i: number): void; onDouble?(i: number): void }): React.JSX.Element {
  const size = Math.min(400, Math.max(32, props.size))
  return (
    <div className={`gallery ${props.layout === 'strip' ? 'strip' : 'grid'}`} role="listbox" tabIndex={props.onSelect ? 0 : undefined}>
      {props.images.length === 0 && <div className="gal-empty">{props.empty}</div>}
      {props.images.map((path, i) => (
        <Thumb key={`${i}:${path}`} path={path} size={size} selected={props.selectedIndex === i} onClick={props.onSelect ? () => props.onSelect?.(i) : undefined} onDouble={props.onDouble ? () => props.onDouble?.(i) : undefined} />
      ))}
    </div>
  )
}

export interface FileInfo {
  name?: string
  ext?: string
  size?: number
  exists?: boolean
}

export function FileListView(props: {
  files: string[]
  infos: FileInfo[]
  selected: number[]
  showSize: boolean
  showType: boolean
  allowRemove: boolean
  empty: string
  onSelect?(i: number, e: React.MouseEvent): void
  onRemove?(i: number): void
}): React.JSX.Element {
  return (
    <div className="filelist" role="listbox" aria-multiselectable tabIndex={props.onSelect ? 0 : undefined}>
      {props.files.length === 0 && <div className="fl-empty">{props.empty}</div>}
      {props.files.map((path, i) => {
        const info = props.infos[i]
        const missing = info?.exists === false
        const ext = info?.ext ?? extensionOf(path)
        return (
          <div key={`${i}:${path}`} className={`fl-row${props.selected.includes(i) ? ' on' : ''}${missing ? ' missing' : ''}`} role="option" aria-selected={props.selected.includes(i)} onClick={props.onSelect ? (e) => props.onSelect?.(i, e) : undefined} data-path={path}>
            <span className="fl-name" title={path}>
              {info?.name ?? baseName(path)}
            </span>
            {props.showType && <span className="fl-type">{ext ? ext.toUpperCase() : '—'}</span>}
            {props.showSize && <span className="fl-size">{missing ? 'não encontrado' : info?.size !== undefined ? formatSize(info.size) : ''}</span>}
            {props.allowRemove && props.onRemove && (
              <button
                className="fl-remove"
                aria-label={`Remover ${baseName(path)}`}
                onClick={(e) => {
                  e.stopPropagation()
                  props.onRemove?.(i)
                }}
              >
                ×
              </button>
            )}
          </div>
        )
      })}
    </div>
  )
}

export { num, str, strings }
