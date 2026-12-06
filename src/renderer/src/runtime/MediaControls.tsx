// Controles de mídia da janela de execução: visualizador, galeria, áudio, vídeo, lista de arquivos e área de soltar.
import { useEffect, useRef, useState } from 'react'
import { checkDrop, useMedia } from '../components/media'
import { FileListView, GalleryView, ImageViewerView, num, str, strings, type FileInfo } from '../components/MediaViews'
import type { DataCtl } from './DataControls'

export function ImageViewerControl({ id, p, fire }: DataCtl): React.JSX.Element {
  return (
    <div className="r-iv" onClick={() => fire(id, 'click')}>
      <ImageViewerView
        source={str(p.source)}
        fit={str(p.fit) || 'fit'}
        zoom={num(p.zoom, 100)}
        rotation={num(p.rotation, 0)}
        altText={str(p.altText)}
        onLoad={() => fire(id, 'load')}
        onError={(message) => fire(id, 'error', { message })}
      />
    </div>
  )
}

export function GalleryControl({ id, p, disabled, change, fire }: DataCtl): React.JSX.Element {
  const images = strings(p.images)
  return (
    <GalleryView
      images={images}
      selectedIndex={num(p.selectedIndex, -1)}
      layout={str(p.layout) || 'grid'}
      size={num(p.thumbnailSize, 96)}
      empty={str(p.emptyMessage) || 'Sem imagens'}
      onSelect={(i) => !disabled && change(id, 'selectedIndex', i, { name: 'select', args: { index: i, path: images[i] } })}
      onDouble={(i) => !disabled && fire(id, 'double_click', { index: i, path: images[i] })}
    />
  )
}

/** Áudio e vídeo: o elemento nativo, com o estado (duração, posição, tocando) devolvido ao Python. */
export function PlayerControl({ id, p, disabled, change, fire, kind }: DataCtl & { kind: 'audio' | 'video' }): React.JSX.Element {
  const media = useMedia(str(p.source), kind)
  const el = useRef<HTMLMediaElement | null>(null)
  const lastSync = useRef(0)
  const volume = Math.min(1, Math.max(0, num(p.volume, 80) / 100))
  const message = media.error
  useEffect(() => {
    if (message) fire(id, 'error', { message })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [message])
  useEffect(() => {
    if (el.current) el.current.volume = volume
  }, [volume, media.url])

  const common = {
    ref: (node: HTMLMediaElement | null) => {
      el.current = node
    },
    src: media.url ?? undefined,
    controls: p.showControls !== false,
    loop: p.loop === true,
    autoPlay: p.autoplay === true,
    'data-media-id': id,
    preload: 'metadata' as const,
    onLoadedMetadata: (e: React.SyntheticEvent<HTMLMediaElement>) => {
      const d = e.currentTarget.duration
      change(id, 'duration', Number.isFinite(d) ? d : 0)
    },
    onTimeUpdate: (e: React.SyntheticEvent<HTMLMediaElement>) => {
      const now = Date.now()
      if (now - lastSync.current < 250) return
      lastSync.current = now
      const t = e.currentTarget.currentTime
      change(id, 'currentTime', t)
      if (kind === 'video') fire(id, 'time_update', { time: t })
    },
    onPlay: () => change(id, 'playing', true, { name: 'play' }),
    onPause: (e: React.SyntheticEvent<HTMLMediaElement>) => {
      change(id, 'currentTime', e.currentTarget.currentTime)
      if (!e.currentTarget.ended) change(id, 'playing', false, { name: 'pause' })
    },
    onEnded: () => change(id, 'playing', false, { name: 'ended' }),
    onError: () => fire(id, 'error', { message: 'o arquivo não pôde ser tocado (formato não suportado ou arquivo estragado)' })
  }
  return (
    <div className={`r-player ${kind}${disabled ? ' is-disabled' : ''}`}>
      {message && <div className="r-player-error">⚠ {message}</div>}
      {kind === 'video' ? <video {...common} muted={p.muted === true} className="r-video" /> : <audio {...common} className="r-audio" />}
    </div>
  )
}

export function FileListControl({ id, p, disabled, change, fire }: DataCtl): React.JSX.Element {
  const files = strings(p.files)
  const infos = (Array.isArray(p.infos) ? p.infos : []) as FileInfo[]
  const selected = (Array.isArray(p.selectedIndexes) ? p.selectedIndexes : []).filter((i): i is number => Number.isInteger(i))
  const multiple = p.multiple === true
  return (
    <FileListView
      files={files}
      infos={infos}
      selected={selected}
      showSize={p.showSize !== false}
      showType={p.showType !== false}
      allowRemove={p.allowRemove !== false && !disabled}
      empty={str(p.emptyMessage) || 'Nenhum arquivo'}
      onSelect={(i, e) => {
        if (disabled) return
        const next = multiple && (e.ctrlKey || e.metaKey) ? (selected.includes(i) ? selected.filter((j) => j !== i) : [...selected, i].sort((a, b) => a - b)) : [i]
        change(id, 'selectedIndexes', next, { name: 'select', args: { index: i, path: files[i] } })
      }}
      onRemove={(i) => {
        const path = files[i]
        change(id, 'infos', infos.filter((_, j) => j !== i))
        change(id, 'selectedIndexes', [])
        change(id, 'files', files.filter((_, j) => j !== i), { name: 'remove', args: { path } })
      }}
    />
  )
}

export function FileDropZoneControl({ id, p, disabled, change, fire }: DataCtl): React.JSX.Element {
  const files = strings(p.files)
  const [over, setOver] = useState(false)
  const depth = useRef(0) // dragenter/dragleave também disparam nos filhos: conta a entrada para não piscar
  return (
    <div
      className={`r-dropzone${over ? ' over' : ''}${disabled ? ' is-disabled' : ''}`}
      data-testid={`drop-${id}`}
      onDragEnter={(e) => {
        e.preventDefault()
        if (disabled) return
        if (depth.current++ === 0) {
          setOver(true)
          fire(id, 'drag_enter')
        }
      }}
      onDragOver={(e) => {
        e.preventDefault()
        e.dataTransfer.dropEffect = disabled ? 'none' : 'copy'
      }}
      onDragLeave={() => {
        if (--depth.current <= 0) {
          depth.current = 0
          setOver(false)
          if (!disabled) fire(id, 'drag_leave')
        }
      }}
      onDrop={(e) => {
        e.preventDefault()
        depth.current = 0
        setOver(false)
        if (disabled) return
        // Quem informa o caminho de cada arquivo é o sistema (preload), nunca o texto da página.
        const entries = Array.from(e.dataTransfer.files).map((f) => ({ name: f.name, size: f.size, path: window.vform.run.pathOfFile(f) }))
        const multiple = p.multiple !== false
        const result = checkDrop(entries, multiple ? files : [], { multiple, filters: str(p.filters), maxFiles: Math.max(1, num(p.maxFiles, 10)), maxFileSizeMb: Math.max(0, num(p.maxFileSize, 50)) })
        for (const r of result.rejected) fire(id, 'reject', { file: r.file, reason: r.reason })
        if (result.accepted.length > 0) change(id, 'files', multiple ? [...files, ...result.accepted] : result.accepted, { name: 'drop', args: { paths: result.accepted } })
      }}
    >
      <span className="r-drop-icon" aria-hidden="true">
        ⇩
      </span>
      <span>{str(p.message) || 'Solte os arquivos aqui'}</span>
      {files.length > 0 && (
        <small>
          {files.length} arquivo{files.length === 1 ? '' : 's'}
        </small>
      )}
    </div>
  )
}
