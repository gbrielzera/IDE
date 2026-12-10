import { HIDE_WINDOWS, showUnlessHidden, WEB_THROTTLING } from './testMode'
import { app, BrowserWindow, dialog, ipcMain, screen, shell, type IpcMainEvent, type IpcMainInvokeEvent, type Rectangle } from 'electron'
import { existsSync, promises as fs } from 'node:fs'
import { basename, dirname, extname, isAbsolute, join } from 'node:path'
import type { FormDocument } from '@shared/project'
import { NO_PREVIEW_WINDOW, type RunConsoleMessage, type RunEnded, type RunInit, type RunPayload, type RunStartResult, type RunToPython } from '@shared/run'
import type { RunScreen } from '@shared/run'
import { getProjectDir } from './projectFs'
import { ALL_MEDIA_EXTENSIONS, pathKey } from './media'
import { clampText, parsePickFileOptions, sanitizePatch } from './protocol'
import { insideProjectReal } from './pathSafety'
import { applyWebState, disposeWebViews, webCommand, type WebHost } from './webview'
import { findPython, PythonHost, type PyMessage, type PythonCommand } from './pythonHost'

interface Run {
  id: number
  ide: BrowserWindow
  win: BrowserWindow
  /** id do webContents da janela de execução, guardado porque a janela destruída não pode ser consultada. */
  winContentsId: number
  host: PythonHost
  init: RunInit
  scriptPath: string
  script: string
  /** Caminhos absolutos que o script autorizou para mídia (veja media.ts). */
  allowed: Set<string>
  /** Telas do projeto por nome (para `app.open_form`), com o script já lido. */
  screens: Map<string, Screen>
  python: PythonCommand
  runtime: string
  dir: string
  loaded: boolean
  /** Vigia: o script precisa terminar de carregar (mensagem `loaded`) dentro do prazo. */
  loadTimer: ReturnType<typeof setTimeout> | null
  ended: boolean
  /** Quem pediu o fim: a IDE (Parar) ou quem fechou a janela de execução. */
  stopping: boolean
  /** WebViews desta execução (ver webview.ts). */
  web: WebHost
}

interface Screen {
  init: RunInit
  scriptPath: string
  script: string
}

/** Execuções por webContents da janela de execução, e por janela da IDE (uma de cada vez). */
const byRunWindow = new Map<number, Run>()
const byIde = new Map<number, Run>()
let nextRunId = 1

function runtimeScript(): string | null {
  const candidates = [
    join(__dirname, '..', '..', 'python', 'vform_runtime', 'main.py'), // dev e build (out/main → raiz)
    join(process.resourcesPath ?? '', 'python', 'vform_runtime', 'main.py') // empacotado
  ]
  return candidates.find((p) => existsSync(p)) ?? null
}

function parsePayload(raw: unknown): RunPayload | null {
  if (typeof raw !== 'object' || raw === null) return null
  const p = raw as Partial<RunPayload>
  const doc = p.doc as Partial<FormDocument> | undefined
  if (typeof p.formName !== 'string' || typeof p.scriptPath !== 'string') return null
  if (p.script !== undefined && typeof p.script !== 'string') return null
  if (p.reuse !== undefined && typeof p.reuse !== 'boolean') return null
  if (p.dock !== undefined && typeof p.dock !== 'boolean') return null
  if (!doc || typeof doc.width !== 'number' || typeof doc.height !== 'number' || !Array.isArray(doc.children)) return null
  if (typeof p.components !== 'object' || p.components === null) return null
  return p as RunPayload
}

function clearLoadTimer(run: Run): void {
  if (run.loadTimer) clearTimeout(run.loadTimer)
  run.loadTimer = null
}

/** Prazo para o script terminar de carregar (um laço infinito no nível do arquivo trava a execução). */
function loadTimeoutMs(): number {
  const n = Number(process.env['VFORM_LOAD_TIMEOUT_MS'])
  return Number.isFinite(n) && n > 0 ? n : 30_000
}

function toIde(run: Run, channel: string, payload: unknown): void {
  if (!run.ide.isDestroyed()) run.ide.webContents.send(channel, payload)
}

function ideConsole(run: Run, msg: RunConsoleMessage): void {
  toIde(run, 'run:console', msg)
}

/** Tamanho/posição da IDE antes de encaixar a prévia ao lado, para devolvê-la ao fechar a prévia. */
interface DockState {
  bounds: Rectangle
  maximized: boolean
}
const dockStates = new Map<number, DockState>()

/** A IDE precisa de pelo menos isto de largura (é o `minWidth` da janela); o resto da tela vai para a prévia. */
const MIN_IDE_WIDTH = 960
const MIN_PREVIEW_WIDTH = 320

/**
 * Encaixa a janela de execução na direita da tela e reduz a IDE para ocupar o resto (como o Live Preview do
 * VS Code abre a prévia ao lado do código). Sem espaço para as duas, a prévia só abre normalmente.
 */
function dockBeside(ide: BrowserWindow, win: BrowserWindow, contentWidth: number, contentHeight: number): boolean {
  const area = screen.getDisplayMatching(ide.getBounds()).workArea
  const [outerW, outerH] = win.getSize()
  const [innerW, innerH] = win.getContentSize()
  let width = Math.round(contentWidth) + (outerW - innerW) // a moldura do sistema também ocupa espaço
  const height = Math.min(Math.round(contentHeight) + (outerH - innerH), area.height)
  width = Math.min(width, area.width - MIN_IDE_WIDTH, Math.round(area.width * 0.6))
  if (width < MIN_PREVIEW_WIDTH) return false // a tela é pequena demais: abre normalmente

  if (!dockStates.has(ide.id)) dockStates.set(ide.id, { bounds: ide.getBounds(), maximized: ide.isMaximized() })
  if (ide.isMaximized()) ide.unmaximize()
  ide.setBounds({ x: area.x, y: area.y, width: area.width - width, height: area.height })
  win.setBounds({ x: area.x + area.width - width, y: area.y, width, height })
  return true
}

/** Devolve a IDE ao tamanho anterior, a menos que outra prévia tenha acabado de assumir o lugar da que fechou. */
function scheduleDockRestore(ide: BrowserWindow): void {
  const state = dockStates.get(ide.id)
  if (!state) return
  setTimeout(() => {
    if (byIde.has(ide.id)) return // outra execução (F5 de novo) já está em andamento: continua encaixada
    dockStates.delete(ide.id)
    if (ide.isDestroyed()) return
    ide.setBounds(state.bounds)
    if (state.maximized) ide.maximize()
  }, 250)
}

function endRun(run: Run, reason: RunEnded['reason'], code: number | null = null, force = false): void {
  if (run.ended) return
  run.ended = true
  run.web.ended = true
  disposeWebViews(run.web)
  clearLoadTimer(run)
  byRunWindow.delete(run.winContentsId)
  if (byIde.get(run.ide.id) === run) byIde.delete(run.ide.id)
  run.host.stop(force || reason === 'crashed') // script travado: mata na hora, sem esperar o pedido educado
  if (!run.win.isDestroyed()) run.win.close()
  toIde(run, 'run:ended', { runId: run.id, reason, code } satisfies RunEnded)
  scheduleDockRestore(run.ide)
}

export function stopRunFor(ideWindowId: number, force = false): void {
  const run = byIde.get(ideWindowId)
  if (!run) return
  run.stopping = true
  endRun(run, 'stopped', null, force)
}

/**
 * Cria o processo Python de uma execução. Mensagens e término de um processo que já foi SUBSTITUÍDO (na
 * pré-visualização ao vivo) são ignorados: o fim do antigo não pode encerrar a execução nem o que ele ainda
 * diz pode aparecer na tela.
 */
function attachHost(run: Run, python: PythonCommand, runtime: string, dir: string): PythonHost {
  const host: PythonHost = new PythonHost(python, runtime, dir, {
    onMessage: (msg) => {
      if (run.host === host) onPythonMessage(run, msg)
    },
    onExit: (code, stderr) => {
      if (run.ended || run.host !== host) return
      const detail = stderr ? `\n${stderr}` : ''
      ideConsole(run, {
        level: 'error',
        text: `O processo Python terminou inesperadamente (código ${code ?? '?'}).${detail}`
      })
      endRun(run, 'crashed', code)
    }
  })
  run.host = host
  return host
}

function onPythonMessage(run: Run, msg: PyMessage): void {
  switch (msg.type) {
    case 'console': {
      const level = msg.level === 'warn' || msg.level === 'error' ? msg.level : 'info'
      ideConsole(run, {
        level,
        text: clampText(String(msg.text ?? '')),
        line: typeof msg.line === 'number' ? msg.line : undefined,
        file: typeof msg.file === 'string' ? msg.file : undefined
      })
      break
    }
    case 'patch': {
      const { changes, rejected } = sanitizePatch(msg.changes)
      if (rejected > 0) ideConsole(run, { level: 'warn', text: `${rejected} alteração(ões) inválida(s) do runtime foram ignoradas.` })
      if (changes.length > 0 && !run.win.isDestroyed()) run.win.webContents.send('run:message', { type: 'patch', changes })
      break
    }
    case 'command':
      // Pedidos do script à janela de execução (foco). Só os nomes conhecidos, para um id/nome qualquer não passar adiante.
      if (typeof msg.id === 'string' && msg.name === 'media' && ['play', 'pause', 'stop', 'seek', 'volume'].includes(String(msg.action)) && !run.win.isDestroyed()) {
        const value = typeof msg.value === 'number' && Number.isFinite(msg.value) ? Math.min(Math.max(msg.value, 0), 10_000_000) : 0
        run.win.webContents.send('run:message', { type: 'command', id: msg.id, name: 'media', action: msg.action, value })
      } else if (typeof msg.id === 'string' && msg.name === 'web' && ['back', 'forward', 'reload', 'stop'].includes(String(msg.action))) {
        webCommand(run.web, msg.id, String(msg.action))
      } else if (typeof msg.id === 'string' && msg.name === 'export_image' && typeof msg.path === 'string' && msg.path.length <= 4096 && !run.win.isDestroyed()) {
        run.win.webContents.send('run:message', { type: 'command', id: msg.id, name: 'export_image', path: msg.path })
      } else if (typeof msg.id === 'string' && msg.name === 'edit' && ['insert_text', 'insert_link', 'format'].includes(String(msg.action)) && !run.win.isDestroyed()) {
        const text = typeof msg.text === 'string' ? msg.text.slice(0, 100_000) : ''
        run.win.webContents.send('run:message', { type: 'command', id: msg.id, name: 'edit', action: msg.action, text })
      } else if (typeof msg.id === 'string' && (msg.name === 'focus' || msg.name === 'blur' || msg.name === 'pick_file' || msg.name === 'scroll') && !run.win.isDestroyed()) {
        const coord = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? Math.min(Math.max(v, 0), 10_000_000) : 0)
        run.win.webContents.send('run:message', { type: 'command', id: msg.id, name: msg.name, ...(msg.name === 'scroll' ? { x: coord(msg.x), y: coord(msg.y) } : {}) })
      }
      break
    case 'loaded':
      clearLoadTimer(run)
      break
    case 'message':
      if (!run.win.isDestroyed())
        void dialog.showMessageBox(run.win, {
          type: 'info',
          title: String(msg.title ?? ''),
          message: String(msg.text ?? ''),
          buttons: ['OK']
        })
      break
    case 'close':
      if (!run.win.isDestroyed()) run.win.close()
      break
    case 'allow_path': {
      // O script definiu a origem de uma mídia com um caminho absoluto: vale para esta execução (no máximo 500).
      const raw = msg.path
      if (typeof raw === 'string' && raw.length <= 4096 && isAbsolute(raw) && !raw.includes('\0') && ALL_MEDIA_EXTENSIONS.has(extname(raw).toLowerCase()) && run.allowed.size < 500) run.allowed.add(pathKey(raw))
      break
    }
    case 'open_url':
      openLink(run, msg.url)
      break
    case 'navigate':
      if (typeof msg.form === 'string' && !run.win.isDestroyed()) navigate(run, msg.form)
      break
    default:
      break // loaded, pong...
  }
}

/** Lê o script de cada tela (o do editor, se houver; senão o do disco) para a navegação por `app.open_form`. */
async function loadScreens(dir: string, screens: RunScreen[] | undefined): Promise<Map<string, Screen>> {
  const out = new Map<string, Screen>()
  for (const s of screens ?? []) {
    if (typeof s?.formName !== 'string' || typeof s.scriptPath !== 'string' || !s.doc || typeof s.components !== 'object') continue
    let script = ''
    try {
      script = typeof s.script === 'string' ? s.script : await fs.readFile(await insideProjectReal(dir, s.scriptPath), 'utf8')
    } catch {
      // Sem script: a tela abre só com o layout.
    }
    out.set(s.formName, { init: { doc: s.doc, components: s.components }, scriptPath: s.scriptPath, script })
  }
  return out
}

/** Troca a tela exibida: reinicia só o Python (script novo), ajusta o tamanho/título da janela e recarrega o layout. */
function swapScreen(run: Run, init: RunInit, scriptPath: string, script: string, fallbackTitle: string): void {
  disposeWebViews(run.web) // as páginas da tela antiga não sobrevivem à troca
  clearLoadTimer(run)
  const previous = run.init.doc
  const oldHost = run.host
  run.init = init
  run.scriptPath = scriptPath
  run.script = script
  run.loaded = false
  attachHost(run, run.python, run.runtime, run.dir).start()
  oldHost.stop()
  const { doc } = init
  if (previous.width !== doc.width || previous.height !== doc.height)
    run.win.setContentSize(Math.min(Math.max(Math.round(doc.width), 200), 2400), Math.min(Math.max(Math.round(doc.height), 120), 1600))
  run.win.setTitle(doc.title || fallbackTitle)
  run.win.webContents.send('run:reload')
}

const LINK_PROTOCOLS = new Set(['http:', 'https:', 'mailto:'])

/** Abre um endereço pedido por um Link (clique ou `open()`), só se for http, https ou mailto. */
function openLink(run: Run, raw: unknown): void {
  let url: URL | null = null
  try {
    if (typeof raw === 'string' && raw.length <= 2048) url = new URL(raw.trim())
  } catch {
    url = null
  }
  if (!url || !LINK_PROTOCOLS.has(url.protocol)) {
    ideConsole(run, { level: 'error', text: `Link bloqueado: "${clampText(String(raw), 200)}" não é um endereço http, https ou mailto.` })
    return
  }
  ideConsole(run, { level: 'info', text: `Link aberto: ${url.toString()}` })
  if (!HIDE_WINDOWS) void shell.openExternal(url.toString()) // nos testes automáticos não abre o navegador de ninguém
}

function navigate(run: Run, name: string): void {
  const target = run.screens.get(name)
  if (!target) {
    const known = [...run.screens.keys()].join(', ')
    ideConsole(run, { level: 'error', text: `app.open_form: a tela "${name}" não existe. Telas do projeto: ${known || '(nenhuma)'}.` })
    return
  }
  ideConsole(run, { level: 'info', text: `Abrindo a tela "${name}".` })
  swapScreen(run, target.init, target.scriptPath, target.script, name)
}

async function startRun(e: IpcMainInvokeEvent, raw: unknown): Promise<RunStartResult> {
  const ide = BrowserWindow.fromWebContents(e.sender)
  if (!ide) return { ok: false, error: 'Janela não encontrada.' }
  const dir = getProjectDir(ide.id)
  if (!dir) return { ok: false, error: 'Nenhum projeto aberto.' }
  const payload = parsePayload(raw)
  if (!payload) return { ok: false, error: 'Dados de execução inválidos.' }
  const runtime = runtimeScript()
  if (!runtime) return { ok: false, error: 'Arquivos do runtime Python não encontrados (pasta python/).' }

  const existing = byIde.get(ide.id)
  const reuse = payload.reuse === true
  if (reuse && (!existing || existing.ended || existing.win.isDestroyed())) return { ok: false, error: NO_PREVIEW_WINDOW }
  if (!reuse) stopRunFor(ide.id) // só uma execução por vez

  let python
  try {
    python = await findPython()
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) }
  }

  let script = ''
  let scriptPath: string
  try {
    scriptPath = await insideProjectReal(dir, payload.scriptPath)
    script = typeof payload.script === 'string' ? payload.script : await fs.readFile(scriptPath, 'utf8')
  } catch (err) {
    if (!(err instanceof Error) || (err as NodeJS.ErrnoException).code !== 'ENOENT')
      return { ok: false, error: `Não foi possível ler o script: ${err instanceof Error ? err.message : String(err)}` }
    scriptPath = payload.scriptPath // não existe: roda só o layout, avisando no console
  }

  const { doc } = payload

  if (reuse && existing) {
    // Pré-visualização ao vivo: a janela fica (posição e tamanho dela) e só o Python é trocado.
    existing.screens = await loadScreens(dir, payload.screens)
    existing.python = python
    swapScreen(existing, { doc, components: payload.components }, payload.scriptPath, script, payload.formName)
    return { ok: true, runId: existing.id }
  }

  const win = new BrowserWindow({
    useContentSize: true,
    width: Math.min(Math.max(Math.round(doc.width), 200), 2400),
    height: Math.min(Math.max(Math.round(doc.height), 120), 1600),
    minWidth: 200,
    minHeight: 120,
    show: false,
    title: doc.title || payload.formName,
    backgroundColor: '#f6f5f1',
    autoHideMenuBar: true,
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      backgroundThrottling: WEB_THROTTLING
    }
  })
  win.setMenuBarVisibility(false)
  if (payload.dock === true) dockBeside(ide, win, doc.width, doc.height)

  const run: Run = {
    id: nextRunId++,
    ide,
    win,
    winContentsId: win.webContents.id,
    init: { doc, components: payload.components },
    scriptPath: payload.scriptPath,
    script,
    allowed: new Set<string>(),
    screens: await loadScreens(dir, payload.screens),
    python,
    runtime,
    dir,
    loaded: false,
    loadTimer: null,
    ended: false,
    stopping: false,
    host: null as unknown as PythonHost,
    web: null as unknown as WebHost
  }
  run.web = {
    win,
    id: run.id,
    ended: false,
    views: new Map(),
    send: (m) => run.host.send(m),
    log: (level, text) => ideConsole(run, { level, text })
  }
  attachHost(run, python, runtime, dir)

  byRunWindow.set(run.winContentsId, run)
  byIde.set(ide.id, run)
  win.once('ready-to-show', () => showUnlessHidden(win))
  win.on('closed', () => endRun(run, run.stopping ? 'stopped' : 'closed'))
  ide.once('closed', () => stopRunFor(ide.id, true))
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))

  if (!existsSync(scriptPath))
    ideConsole(run, { level: 'warn', text: `Script ${payload.scriptPath} não encontrado: executando só o layout.` })
  ideConsole(run, {
    level: 'info',
    text: `Executando "${payload.formName}" (layout atual + ${basename(payload.scriptPath)} ${typeof payload.script === 'string' ? 'do editor, ainda não salvo' : 'do disco'}, Python ${python.version})`
  })

  run.host.start()
  const devUrl = process.env['ELECTRON_RENDERER_URL']
  if (!app.isPackaged && devUrl) void win.loadURL(`${devUrl}#run`)
  else void win.loadFile(join(__dirname, '../renderer/index.html'), { hash: 'run' })
  return { ok: true, runId: run.id }
}

function isToPython(v: unknown): v is RunToPython {
  if (typeof v !== 'object' || v === null) return false
  const m = v as Record<string, unknown>
  if (typeof m.id !== 'string') return false
  if (m.type === 'sync') return typeof m.prop === 'string'
  if (m.type === 'event') return typeof m.name === 'string'
  return false
}

export function registerRunIpc(): void {
  ipcMain.handle('run:start', startRun)
  ipcMain.handle('run:stop', (e: IpcMainInvokeEvent) => {
    const ide = BrowserWindow.fromWebContents(e.sender)
    if (ide) stopRunFor(ide.id)
  })
  // Chamadas da própria janela de execução (só ela tem uma entrada em byRunWindow):
  ipcMain.handle('run:init', (e: IpcMainInvokeEvent) => byRunWindow.get(e.sender.id)?.init ?? null)
  ipcMain.on('run:ready', (e: IpcMainEvent) => {
    const run = byRunWindow.get(e.sender.id)
    if (!run || run.loaded) return
    run.loaded = true
    const { doc, components } = run.init
    clearLoadTimer(run)
    const host = run.host
    run.loadTimer = setTimeout(() => {
      if (run.ended || run.host !== host) return
      const secs = Math.round(loadTimeoutMs() / 1000)
      ideConsole(run, { level: 'error', text: `O script não terminou de carregar em ${secs} s (laço infinito no nível do arquivo?). A execução foi interrompida.` })
      endRun(run, 'crashed')
    }, loadTimeoutMs())
    run.host.send({
      type: 'load_form',
      form: { name: doc.name, title: doc.title, width: doc.width, height: doc.height },
      components,
      script: run.script,
      script_name: basename(run.scriptPath)
    })
  })
  // Janela de escolha de arquivo: só a janela de execução pode pedir, e o pedido é validado. Quem escolhe é o usuário;
  // o script só recebe o caminho do que ele escolheu (nunca lê nem varre pastas por conta própria).
  ipcMain.handle('run:pick-file', async (e: IpcMainInvokeEvent, raw: unknown) => {
    const run = byRunWindow.get(e.sender.id)
    const options = parsePickFileOptions(raw)
    if (!run || !options || run.win.isDestroyed()) return { canceled: true, paths: [] }
    const res = await dialog.showOpenDialog(run.win, {
      title: options.title || undefined,
      properties: [options.directories ? 'openDirectory' : 'openFile', ...(options.multiple ? (['multiSelections'] as const) : [])],
      filters: options.extensions.length > 0 && !options.directories ? [{ name: 'Arquivos aceitos', extensions: options.extensions }, { name: 'Todos os arquivos', extensions: ['*'] }] : undefined
    })
    return { canceled: res.canceled, paths: res.canceled ? [] : res.filePaths.slice(0, 500) }
  })
  ipcMain.handle('run:save-image', async (e: Electron.IpcMainInvokeEvent, path: unknown, dataUrl: unknown) => {
    const run = byRunWindow.get(e.sender.id)
    if (!run) return { ok: false, error: 'sem execução' }
    const m = typeof dataUrl === 'string' ? /^data:image\/png;base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl) : null
    if (typeof path !== 'string' || !m || m[1].length > 40_000_000) return { ok: false, error: 'pedido inválido' }
    if (extname(path).toLowerCase() !== '.png') return { ok: false, error: 'o arquivo deve terminar em .png' }
    try {
      // Caminho relativo: dentro da pasta do projeto (sem links para fora). Completo: só o que o script autorizou.
      let target: string
      if (isAbsolute(path)) {
        if (!run.allowed.has(pathKey(path))) return { ok: false, error: 'caminho fora do projeto não autorizado' }
        target = path
      } else target = await insideProjectReal(run.dir, path)
      await fs.mkdir(dirname(target), { recursive: true })
      await fs.writeFile(target, Buffer.from(m[1], 'base64'))
      return { ok: true }
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) }
    }
  })
  ipcMain.on('run:webview', (e: IpcMainEvent, msg: unknown) => {
    const run = byRunWindow.get(e.sender.id)
    if (run) applyWebState(run.web, msg)
  })
  ipcMain.on('run:open-url', (e: IpcMainEvent, url: unknown) => {
    const run = byRunWindow.get(e.sender.id)
    if (run) openLink(run, url)
  })
  ipcMain.on('run:send', (e: IpcMainEvent, msg: unknown) => {
    const run = byRunWindow.get(e.sender.id)
    if (run && isToPython(msg)) run.host.send(msg)
  })
  app.on('before-quit', () => [...byIde.keys()].forEach((id) => stopRunFor(id, true))) // ao sair, nenhum Python fica para trás
}

/** Pasta do projeto e caminhos autorizados da execução que abriu esta janela (para o módulo de mídia). */
export function runContextOf(webContentsId: number): { dir: string; allowed: ReadonlySet<string> } | null {
  const run = byRunWindow.get(webContentsId)
  return run ? { dir: run.dir, allowed: run.allowed } : null
}
