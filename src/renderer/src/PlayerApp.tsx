// Modo programa (app exportado): carrega o projeto embutido e inicia a execução. Esta janela fica escondida.
import { useEffect } from 'react'
import { formatIssue } from '@shared/manifest'
import { parseFormDocumentEx } from './core/model'
import { buildRunComponents } from './core/runstate'
import { validateForm } from './core/validate'

async function start(): Promise<void> {
  const player = window.vform.player
  const res = await player.load()
  if (!res.ok) return player.quit(('error' in res && res.error) || 'não foi possível abrir o programa')
  const { project } = res
  const screens = project.manifest.forms.map((form) => {
    const { doc } = parseFormDocumentEx(project.files[form.layout])
    const errors = validateForm(doc, form.layout).filter((i) => i.severity === 'error')
    if (errors.length > 0) throw new Error(errors.map(formatIssue).join('\n'))
    return { formName: form.name, scriptPath: form.script, doc, components: buildRunComponents(doc) }
  })
  const main = screens[0]
  if (!main) return player.quit('o programa não tem nenhuma tela')
  window.vform.run.onConsole((m) => m.level === 'error' && player.log(m.text))
  window.vform.run.onEnded((e) => player.quit(e.reason === 'crashed' ? 'O programa parou por um erro.' : ''))
  const run = await window.vform.run.start({ reuse: false, dock: false, ...main, screens })
  if (!run.ok) player.quit(run.error)
}

let started = false

export function PlayerApp(): null {
  useEffect(() => {
    if (started) return
    started = true
    void start().catch((err) => window.vform.player.quit(err instanceof Error ? err.message : String(err)))
  }, [])
  return null
}
