// Controles de edição da janela de execução: PdfViewer, RichTextEditor e CodeEditor.
import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { PdfView } from '../components/PdfView'
import { formatDate, inRange, monthGrid, MONTHS, parseDate, pickFormat, validIso, weekdayLabels } from '../components/datepick'
import { isSafeLink, sanitizeHtml, textLength } from '../components/richtext'
import type { DataCtl } from './DataControls'
import { registerEditor } from './editorBridge'

const num = (v: unknown, fallback = 0): number => (typeof v === 'number' && Number.isFinite(v) ? v : fallback)
const str = (v: unknown): string => (typeof v === 'string' ? v : v == null ? '' : String(v))

export function PdfViewerControl({ id, p, change, fire }: DataCtl): React.JSX.Element {
  return (
    <div className="r-pdf">
      <PdfView
        source={str(p.source)}
        page={num(p.page, 1)}
        zoom={num(p.zoom, 100)}
        fitWidth={p.fitWidth !== false}
        showToolbar={p.showToolbar !== false}
        onLoad={(pages) => {
          change(id, 'pageCount', pages)
          fire(id, 'load', { pages })
        }}
        onError={(message) => fire(id, 'error', { message })}
        onPage={(page) => page !== num(p.page, 1) && change(id, 'page', page, { name: 'page_change', args: { page } })}
        onZoom={(delta) => {
          change(id, 'fitWidth', false)
          change(id, 'zoom', Math.min(400, Math.max(25, num(p.zoom, 100) + delta)))
        }}
        onFit={() => change(id, 'fitWidth', true)}
      />
    </div>
  )
}

const BUTTONS: Array<{ label: string; title: string; cmd: string; arg?: string }> = [
  { label: 'N', title: 'Negrito', cmd: 'bold' },
  { label: 'I', title: 'Itálico', cmd: 'italic' },
  { label: 'S', title: 'Sublinhado', cmd: 'underline' },
  { label: '•', title: 'Lista com marcadores', cmd: 'insertUnorderedList' },
  { label: '1.', title: 'Lista numerada', cmd: 'insertOrderedList' },
  { label: 'H1', title: 'Título grande', cmd: 'formatBlock', arg: 'h1' },
  { label: 'H2', title: 'Título médio', cmd: 'formatBlock', arg: 'h2' },
  { label: '¶', title: 'Parágrafo normal', cmd: 'formatBlock', arg: 'p' },
  { label: '✕', title: 'Limpar a formatação', cmd: 'removeFormat' }
]

export function RichTextControl({ id, p, disabled, change, fire }: DataCtl): React.JSX.Element {
  const ref = useRef<HTMLDivElement>(null)
  const last = useRef('') // o HTML limpo que está na tela e no Python
  const atFocus = useRef('')
  const [linkBox, setLinkBox] = useState<string | null>(null)
  const readOnly = p.readOnly === true || disabled
  const allowLinks = p.allowLinks !== false
  const max = Math.max(0, Math.round(num(p.maxLength, 0)))

  // Valor mudou por fora (o código do programa): mostra o novo, já limpo.
  useEffect(() => {
    const clean = sanitizeHtml(str(p.value), allowLinks)
    if (ref.current && clean !== last.current && ref.current.innerHTML !== clean) ref.current.innerHTML = clean
    last.current = clean
  }, [p.value, allowLinks])

  const emitInput = (): void => {
    const el = ref.current
    if (!el) return
    const html = sanitizeHtml(el.innerHTML, allowLinks)
    if (max > 0 && textLength(html) > max) {
      el.innerHTML = last.current // passou do limite: desfaz esta edição
      return
    }
    if (html === last.current) return
    last.current = html
    const box = document.createElement('div')
    box.innerHTML = html
    change(id, 'value', html, { name: 'input', args: { value: html, text: box.textContent ?? '' } })
  }

  const run = (cmd: string, arg?: string): void => {
    ref.current?.focus()
    document.execCommand(cmd, false, arg)
    emitInput()
  }

  const applyLink = (url: string): void => {
    setLinkBox(null)
    if (!isSafeLink(url)) return
    const sel = window.getSelection()
    ref.current?.focus()
    if (sel && !sel.isCollapsed && ref.current?.contains(sel.anchorNode)) document.execCommand('createLink', false, url.trim())
    else document.execCommand('insertHTML', false, `<a href="${url.trim().replace(/"/g, '%22')}">${url.trim().replace(/[<>&]/g, '')}</a>`)
    emitInput()
  }

  useEffect(
    () =>
      registerEditor(id, {
        insertText: (text) => {
          const el = ref.current
          if (!el || readOnly) return
          el.focus()
          const sel = window.getSelection()
          if (sel && !el.contains(sel.anchorNode)) {
            const r = document.createRange()
            r.selectNodeContents(el)
            r.collapse(false)
            sel.removeAllRanges()
            sel.addRange(r)
          }
          document.execCommand('insertText', false, text)
          emitInput()
        },
        insertLink: (url) => allowLinks && !readOnly && applyLink(url),
        format: () => undefined
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [id, readOnly, allowLinks]
  )

  return (
    <div className={`r-rte${readOnly ? ' readonly' : ''}`}>
      {p.toolbar !== false && !readOnly && (
        <div className="r-rte-bar" role="toolbar" aria-label="Formatação">
          {BUTTONS.map((b) => (
            <button key={b.title} title={b.title} aria-label={b.title} onMouseDown={(e) => e.preventDefault()} onClick={() => run(b.cmd, b.arg)}>
              {b.label}
            </button>
          ))}
          {allowLinks && (
            <button title="Inserir link" aria-label="Inserir link" onMouseDown={(e) => e.preventDefault()} onClick={() => setLinkBox(linkBox === null ? 'https://' : null)}>
              🔗
            </button>
          )}
          {linkBox !== null && (
            <input
              className="r-rte-link"
              aria-label="Endereço do link"
              autoFocus
              value={linkBox}
              onChange={(e) => setLinkBox(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') applyLink(linkBox)
                else if (e.key === 'Escape') setLinkBox(null)
              }}
            />
          )}
        </div>
      )}
      <div
        ref={ref}
        className="r-rte-body"
        contentEditable={!readOnly}
        suppressContentEditableWarning
        role="textbox"
        aria-multiline="true"
        aria-readonly={readOnly}
        data-placeholder={str(p.placeholder)}
        onInput={emitInput}
        onFocus={() => (atFocus.current = last.current)}
        onBlur={() => {
          if (last.current !== atFocus.current) fire(id, 'change', { value: last.current })
          atFocus.current = last.current
        }}
        onPaste={(e) => {
          e.preventDefault() // cola só o texto: nada de HTML de fora
          document.execCommand('insertText', false, e.clipboardData.getData('text/plain'))
        }}
        onClick={(e) => {
          const a = (e.target as HTMLElement).closest('a')
          if (!a) return
          e.preventDefault() // nunca navega dentro da janela
          const href = a.getAttribute('href') ?? ''
          if ((readOnly || e.ctrlKey || e.metaKey) && isSafeLink(href)) window.vform.run.openUrl(href)
        }}
      />
    </div>
  )
}

const CodeBox = lazy(() => import('./CodeBox'))

export function CodeEditorControl({ id, p, disabled, change, fire }: DataCtl): React.JSX.Element {
  const last = useRef(str(p.value))
  const atFocus = useRef(str(p.value))
  return (
    <div className="r-code" data-testid={`code-${id}`}>
      <Suspense fallback={<div className="r-code-loading">Carregando o editor...</div>}>
        <CodeBox
          id={id}
          value={str(p.value)}
          language={str(p.language) || 'python'}
          readOnly={p.readOnly === true || disabled}
          theme={str(p.theme) || 'auto'}
          lineNumbers={p.lineNumbers !== false}
          minimap={p.minimap === true}
          wordWrap={p.wordWrap === true}
          fontSize={Math.round(num(p.fontSize, 13))}
          onInput={(value) => {
            last.current = value
            change(id, 'value', value, { name: 'input', args: { value } })
          }}
          onFocus={() => {
            atFocus.current = last.current
            fire(id, 'focus')
          }}
          onBlur={() => {
            if (last.current !== atFocus.current) fire(id, 'change', { value: last.current })
            atFocus.current = last.current
            fire(id, 'blur')
          }}
        />
      </Suspense>
    </div>
  )
}

/**
 * WebView: aqui fica só o "buraco" onde a página aparece. A página de verdade é uma vista isolada do processo principal
 * (veja src/main/webview.ts); esta tela só diz onde ela deve ficar e o que o script pediu, e o principal revalida tudo.
 */
export function WebViewControl({ id, p, disabled }: DataCtl): React.JSX.Element {
  const box = useRef<HTMLDivElement>(null)
  const latest = useRef({ p, disabled })
  latest.current = { p, disabled }
  const sent = useRef('')
  const pushRef = useRef<() => void>(() => undefined)

  useEffect(() => {
    const push = (): void => {
      const el = box.current
      if (!el) return
      const r = el.getBoundingClientRect()
      const { p: q, disabled: off } = latest.current
      const domains = Array.isArray(q.allowedDomains) ? q.allowedDomains.filter((d): d is string => typeof d === 'string') : []
      const state = {
        id,
        url: str(q.url),
        allowHttp: q.allowHttp === true,
        allowedDomains: domains,
        userNavigation: q.userNavigation !== false,
        x: Math.round(r.left),
        y: Math.round(r.top),
        width: Math.round(r.width),
        height: Math.round(r.height),
        visible: !off && r.width > 0 && r.height > 0
      }
      const key = JSON.stringify(state)
      if (key === sent.current) return
      sent.current = key
      window.vform.run.webView(state)
    }
    pushRef.current = push
    push()
    const ro = new ResizeObserver(push)
    if (box.current) ro.observe(box.current)
    window.addEventListener('resize', push)
    document.addEventListener('scroll', push, true)
    const timer = window.setInterval(push, 250) // pega mudanças de posição que nenhum evento avisa (pais se movendo)
    return () => {
      ro.disconnect()
      window.removeEventListener('resize', push)
      document.removeEventListener('scroll', push, true)
      window.clearInterval(timer)
      window.vform.run.webView({ id, remove: true })
    }
  }, [id])

  // Mudou o endereço ou uma regra: manda de novo na hora.
  useEffect(() => pushRef.current(), [p.url, p.allowHttp, p.allowedDomains, p.userNavigation, disabled])

  return <div ref={box} className="r-webview" data-testid={`web-${id}`} />
}

/** DatePicker: texto no formato escolhido + calendário (primeiro dia da semana à escolha). O valor guardado é sempre AAAA-MM-DD. */
export function DatePickerControl({ id, p, disabled, change }: DataCtl): React.JSX.Element {
  const format = pickFormat(p.format)
  const first: 0 | 1 = p.firstDayOfWeek === 'monday' ? 1 : 0
  const value = validIso(str(p.value)) ? str(p.value) : ''
  const min = str(p.minDate)
  const max = str(p.maxDate)
  const [text, setText] = useState(formatDate(value, format))
  const [open, setOpen] = useState(false)
  const [view, setView] = useState(() => {
    const base = value || new Date().toLocaleDateString('sv-SE')
    return { y: Number(base.slice(0, 4)), m: Number(base.slice(5, 7)) - 1 }
  })
  const box = useRef<HTMLDivElement>(null)
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null)

  useEffect(() => setText(formatDate(value, format)), [value, format])
  useEffect(() => {
    if (!open) return
    const close = (e: MouseEvent): void => {
      if (!box.current?.contains(e.target as Node) && !(e.target as HTMLElement).closest('.r-cal')) setOpen(false)
    }
    document.addEventListener('mousedown', close)
    return () => document.removeEventListener('mousedown', close)
  }, [open])

  const setDate = (iso: string): void => {
    if (iso !== value) change(id, 'value', iso, { name: 'change', args: { value: iso } })
  }
  const toggle = (): void => {
    if (!open && box.current) {
      const r = box.current.getBoundingClientRect()
      setPos({ left: Math.max(0, Math.min(r.left, window.innerWidth - 214)), top: r.bottom + 214 > window.innerHeight ? Math.max(0, r.top - 214) : r.bottom })
      const base = value || new Date().toLocaleDateString('sv-SE')
      setView({ y: Number(base.slice(0, 4)), m: Number(base.slice(5, 7)) - 1 })
    }
    setOpen(!open)
  }
  const shift = (delta: number): void => {
    const d = new Date(Date.UTC(view.y, view.m + delta, 1))
    setView({ y: d.getUTCFullYear(), m: d.getUTCMonth() })
  }
  const grid = monthGrid(view.y, view.m, first)

  return (
    <div className="r-password" ref={box}>
      <input
        className="r-input"
        type="text"
        value={text}
        placeholder={format.replace('yyyy', 'aaaa').replace('dd', 'dd').toLowerCase()}
        disabled={disabled}
        onChange={(e) => {
          setText(e.target.value)
          const iso = parseDate(e.target.value, format)
          if (iso && inRange(iso, min, max)) setDate(iso)
          else if (e.target.value.trim() === '' && p.allowClear === true) setDate('')
        }}
        onBlur={() => setText(formatDate(value, format))} // texto que não virou data volta ao valor certo
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown' && e.altKey) toggle()
        }}
      />
      <button className="r-button r-eye" disabled={disabled} title="Abrir o calendário" aria-label="Abrir o calendário" onClick={toggle}>
        ▦
      </button>
      {p.showTodayButton === true && (
        <button className="r-button r-mini" disabled={disabled} onClick={() => setDate(new Date().toLocaleDateString('sv-SE'))}>
          Hoje
        </button>
      )}
      {p.allowClear === true && (
        <button className="r-button r-eye" disabled={disabled || value === ''} title="Limpar a data" onClick={() => setDate('')}>
          ×
        </button>
      )}
      {open && pos && (
        <div className="r-cal" role="dialog" aria-label="Calendário" style={{ left: pos.left, top: pos.top }}>
          <div className="r-cal-head">
            <button aria-label="Mês anterior" onClick={() => shift(-1)}>
              ‹
            </button>
            <span>
              {MONTHS[view.m]} de {view.y}
            </span>
            <button aria-label="Próximo mês" onClick={() => shift(1)}>
              ›
            </button>
          </div>
          <div className="r-cal-grid">
            {weekdayLabels(first).map((w) => (
              <span key={w} className="r-cal-wd">
                {w}
              </span>
            ))}
            {grid.map((c) => (
              <button
                key={c.iso}
                className={`r-cal-day${c.inMonth ? '' : ' out'}${c.iso === value ? ' on' : ''}`}
                disabled={!inRange(c.iso, min, max)}
                aria-label={c.iso}
                onClick={() => {
                  setDate(c.iso)
                  setOpen(false)
                }}
              >
                {c.day}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
