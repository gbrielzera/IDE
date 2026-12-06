// Monaco enxuto para o componente CodeEditor (janela de execução): só o editor, as linguagens e dois formatadores.
// Não carrega nada específico da IDE (a API do VForm, os avisos do script...); isso fica em editor/monacoSetup.ts.
import * as monaco from '@monaco/editor/editor.api.js'
import '../editor/monacoFeatures'
import '@monaco/languages/definitions/python/register.js'
import '@monaco/languages/definitions/javascript/register.js'
import '@monaco/languages/definitions/html/register.js'
import '@monaco/languages/definitions/css/register.js'
import '@monaco/languages/definitions/markdown/register.js'
import '@monaco/languages/definitions/sql/register.js'
import '@monaco/languages/definitions/xml/register.js'
import '@monaco/languages/definitions/yaml/register.js'
import '@monaco/languages/definitions/ini/register.js'
import '@monaco/languages/definitions/shell/register.js'
import '@monaco/languages/definitions/java/register.js'
import '@monaco/languages/definitions/csharp/register.js'
import '@monaco/languages/definitions/cpp/register.js'

const env = self as unknown as { MonacoEnvironment?: monaco.Environment }
env.MonacoEnvironment ??= {
  getWorker: () => new Worker(new URL('../../../../node_modules/monaco-editor/esm/vs/editor/editor.worker.js', import.meta.url), { type: 'module' })
}

monaco.editor.defineTheme('vform-code-light', { base: 'vs', inherit: true, rules: [], colors: { 'editor.background': '#fdfdfb' } })
monaco.editor.defineTheme('vform-code-dark', { base: 'vs-dark', inherit: true, rules: [], colors: { 'editor.background': '#2a2a27' } })

// JSON: realce simples (o serviço de linguagem do JSON não é empacotado) e formatação por JSON.stringify.
monaco.languages.register({ id: 'json' })
monaco.languages.setMonarchTokensProvider('json', {
  tokenizer: {
    root: [
      [/"(?:[^"\\]|\\.)*"(?=\s*:)/, 'key'],
      [/"(?:[^"\\]|\\.)*"/, 'string'],
      [/-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/, 'number'],
      [/\b(?:true|false|null)\b/, 'keyword'],
      [/[{}[\],:]/, 'delimiter']
    ]
  }
})

const fullRange = (model: monaco.editor.ITextModel): monaco.IRange => model.getFullModelRange()

monaco.languages.registerDocumentFormattingEditProvider('json', {
  provideDocumentFormattingEdits(model) {
    try {
      return [{ range: fullRange(model), text: JSON.stringify(JSON.parse(model.getValue()), null, 2) + '\n' }]
    } catch {
      return [] // JSON inválido: não mexe
    }
  }
})

/** Demais linguagens: tira espaços sobrando no fim das linhas e garante uma quebra de linha final. */
export function tidyText(text: string): string {
  const lines = text.replace(/\r\n/g, '\n').split('\n').map((l) => l.replace(/[ \t]+$/, ''))
  while (lines.length > 1 && lines[lines.length - 1] === '') lines.pop()
  return lines.join('\n') + (text.trim() === '' ? '' : '\n')
}

for (const id of ['plaintext', 'python', 'javascript', 'html', 'css', 'markdown', 'sql', 'xml', 'yaml', 'ini', 'shell', 'java', 'csharp', 'cpp']) {
  monaco.languages.registerDocumentFormattingEditProvider(id, {
    provideDocumentFormattingEdits(model) {
      const next = tidyText(model.getValue())
      return next === model.getValue() ? [] : [{ range: fullRange(model), text: next }]
    }
  })
}

export { monaco }
