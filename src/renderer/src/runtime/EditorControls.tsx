// Controles de edição da janela de execução: PdfViewer, RichTextEditor e CodeEditor.
import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { PdfView } from '../components/PdfView'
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
