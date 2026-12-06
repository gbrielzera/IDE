// O Monaco do componente CodeEditor (carregado sob demanda: é grande).
import { useEffect, useRef } from 'react'
import { monaco } from '../components/monacoLite'
import { registerEditor } from './editorBridge'

export interface CodeBoxProps {
  id: string
  value: string
  language: string
  readOnly: boolean
  theme: string
  lineNumbers: boolean
  minimap: boolean
  wordWrap: boolean
  fontSize: number
  onInput(value: string): void
  onFocus(): void
  onBlur(): void
}

const themeName = (theme: string): string => {
  const dark = theme === 'dark' || (theme === 'auto' && document.documentElement.dataset.theme === 'dark')
  return dark ? 'vform-code-dark' : 'vform-code-light'
}

export default function CodeBox(props: CodeBoxProps): React.JSX.Element {
  const host = useRef<HTMLDivElement>(null)
  const editor = useRef<monaco.editor.IStandaloneCodeEditor | null>(null)
  const cb = useRef(props)
  cb.current = props
  const echo = useRef(false) // mudanças que nós mesmos fizemos (valor vindo do código) não voltam como "digitação"

  useEffect(() => {
    if (!host.current) return
    const ed = monaco.editor.create(host.current, {
      value: props.value,
      language: props.language,
      theme: themeName(props.theme),
      readOnly: props.readOnly,
      lineNumbers: props.lineNumbers ? 'on' : 'off',
      minimap: { enabled: props.minimap },
      wordWrap: props.wordWrap ? 'on' : 'off',
      fontSize: props.fontSize,
      fontFamily: "'Lucida Console', Consolas, monospace",
      automaticLayout: true,
      scrollBeyondLastLine: false,
      tabSize: 4,
      insertSpaces: true,
      detectIndentation: false,
      fixedOverflowWidgets: true,
      padding: { top: 4 }
    })
    editor.current = ed
    let timer: number | undefined
    const sub = ed.onDidChangeModelContent(() => {
      if (echo.current) return
      window.clearTimeout(timer)
      timer = window.setTimeout(() => cb.current.onInput(ed.getValue()), 150) // junta as teclas rápidas
    })
    const f = ed.onDidFocusEditorText(() => cb.current.onFocus())
    const b = ed.onDidBlurEditorText(() => {
      window.clearTimeout(timer)
      if (ed.getValue() !== cb.current.value) cb.current.onInput(ed.getValue()) // não deixa a última tecla para trás
      cb.current.onBlur()
    })
    const off = registerEditor(props.id, {
      insertText: (text) => {
        if (cb.current.readOnly) return
        ed.focus()
        ed.executeEdits('vform', [{ range: ed.getSelection() ?? ed.getModel()!.getFullModelRange(), text, forceMoveMarkers: true }])
      },
      insertLink: () => undefined,
      format: () => void ed.getAction('editor.action.formatDocument')?.run()
    })
    return () => {
      window.clearTimeout(timer)
      sub.dispose()
      f.dispose()
      b.dispose()
      off()
      ed.dispose()
      editor.current = null
    }
    // O editor é criado uma vez; o resto vem pelos efeitos abaixo.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.id])

  useEffect(() => {
    const ed = editor.current
    if (!ed) return
    if (ed.getValue() !== props.value) {
      echo.current = true
      ed.setValue(props.value) // o código do programa trocou o texto
      echo.current = false
    }
  }, [props.value])

  useEffect(() => {
    const ed = editor.current
    const model = ed?.getModel()
    if (ed && model) {
      monaco.editor.setModelLanguage(model, props.language)
      monaco.editor.setTheme(themeName(props.theme))
      ed.updateOptions({ readOnly: props.readOnly, lineNumbers: props.lineNumbers ? 'on' : 'off', minimap: { enabled: props.minimap }, wordWrap: props.wordWrap ? 'on' : 'off', fontSize: props.fontSize })
    }
  }, [props.language, props.theme, props.readOnly, props.lineNumbers, props.minimap, props.wordWrap, props.fontSize])

  return <div ref={host} className="code-host-run" />
}
