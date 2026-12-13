// "Modo programa": o app exportado abre direto o projeto que vai dentro dele (resources/program), sem a IDE.
// E a exportação, que monta essa pasta: cópia deste próprio programa + o projeto + um Python embutido.
import { app, BrowserWindow, dialog, ipcMain, shell, type IpcMainEvent, type IpcMainInvokeEvent } from 'electron'
import { existsSync, promises as fs } from 'node:fs'
import { basename, dirname, isAbsolute, join, relative, resolve } from 'node:path'
import { loadProjectInto, getProjectDir } from './projectFs'
import { findPython } from './pythonHost'
import { copyPython, pythonHome } from './pythonEmbed'
import { HIDE_WINDOWS } from './testMode'

export function programDir(): string | null {
  const dir = process.env['VFORM_PROGRAM'] || join(process.resourcesPath ?? '', 'program')
  return existsSync(join(dir, 'project.json')) ? dir : null
}

/** Nome do programa exportado (do project.json), usado no título das caixas e na pasta de dados. */
export async function programName(dir: string): Promise<string> {
  try {
    const name = (JSON.parse(await fs.readFile(join(dir, 'project.json'), 'utf8')) as { name?: unknown }).name
    if (typeof name === 'string' && name.trim()) return safeName(name)
  } catch {
    /* o erro aparece ao abrir o projeto */
  }
  return 'Programa'
}

export function safeName(name: string): string {
  // eslint-disable-next-line no-control-regex
  const clean = name.replace(/[<>:"/\\|?*\x00-\x1f]/g, ' ').replace(/\s+/g, ' ').trim().replace(/^\.+|[. ]+$/g, '')
  return clean.slice(0, 60) || 'Programa'
}

/** Abre a janela escondida que carrega o projeto e dispara a execução (a mesma da IDE). */
export function startPlayer(dir: string, preload: string, page: { url?: string; file: string }): void {
  const host = new BrowserWindow({
    show: false,
    title: 'Programa',
    webPreferences: { preload, contextIsolation: true, nodeIntegration: false, sandbox: true, backgroundThrottling: false }
  })
  const errors: string[] = []
  const logFile = join(app.getPath('userData'), 'erros.log')
  const isHost = (e: IpcMainEvent | IpcMainInvokeEvent): boolean => e.sender.id === host.webContents.id

  ipcMain.handle('player:load', (e) => (isHost(e) ? loadProjectInto(host.id, dir) : { ok: false, error: 'não permitido' }))
  ipcMain.on('player:log', (e, text: unknown) => {
    if (!isHost(e) || typeof text !== 'string') return
    errors.push(text.slice(0, 4000))
    if (errors.length > 20) errors.shift()
    void fs.appendFile(logFile, `[${new Date().toISOString()}] ${text.slice(0, 4000)}\n`, 'utf8').catch(() => undefined)
  })
  ipcMain.on('player:quit', (e, failure: unknown) => {
    if (!isHost(e)) return
    if (typeof failure === 'string' && failure) {
      const message = [failure, ...errors.slice(-3)].join('\n\n').slice(0, 3000)
      if (HIDE_WINDOWS) console.error(message)
      else dialog.showErrorBox('O programa não pôde continuar', message)
    }
    app.quit()
  })

  if (page.url) void host.loadURL(`${page.url}#player`)
  else void host.loadFile(page.file, { hash: 'player' })
}

// ----- exportação -----

const SKIP_PROJECT = /(^\.)|(^__pycache__$)|(^node_modules$)|(\.(bak|removido|pyc)$)/i

function inside(parent: string, child: string): boolean {
  const back = relative(parent, child)
  return back === '' || (!back.startsWith('..') && !isAbsolute(back))
}

async function withoutAsar<T>(fn: () => Promise<T>): Promise<T> {
  // O Electron trata .asar como pasta; para copiar o arquivo inteiro é preciso desligar isso durante a cópia.
  const before = process.noAsar
  process.noAsar = true
  try {
    return await fn()
  } finally {
    process.noAsar = before
  }
}

export async function exportProgram(projectDir: string, parentDir: string): Promise<string> {
  const name = await programName(projectDir)
  const out = resolve(parentDir, name)
  if (inside(projectDir, out)) throw new Error('Escolha uma pasta fora da pasta do projeto.')
  const shellDir = dirname(process.execPath)
  if (inside(shellDir, out)) throw new Error('Escolha uma pasta fora da pasta de instalação da IDE.')
  if (existsSync(out) && (await fs.readdir(out)).length > 0) throw new Error(`A pasta "${out}" já existe e não está vazia. Escolha outra ou apague-a.`)

  const resources = join(out, 'resources')
  await withoutAsar(async () => {
    const skipShell = [join(shellDir, 'resources', 'program'), join(shellDir, 'resources', 'docs'), join(shellDir, 'exemplos')]
    await fs.cp(shellDir, out, { recursive: true, filter: (src) => !skipShell.includes(src) && !/^Uninstall .*\.exe$/i.test(basename(src)) })
    if (!app.isPackaged) {
      // Em desenvolvimento o "app" não está empacotado: leva o build e o runtime Python.
      const root = join(__dirname, '..', '..') // out/main → raiz do projeto
      const target = join(resources, 'app')
      await fs.cp(join(root, 'out'), join(target, 'out'), { recursive: true })
      await fs.writeFile(join(target, 'package.json'), JSON.stringify({ name, version: '1.0.0', main: './out/main/index.js' }), 'utf8')
      await fs.cp(join(root, 'python'), join(resources, 'python'), { recursive: true, filter: (src) => basename(src) !== '__pycache__' })
      await fs.cp(join(root, 'registry'), join(resources, 'registry'), { recursive: true }) // o runtime lê os componentes daqui
    }
  })
  if (!existsSync(join(resources, 'python-embed', 'python.exe'))) await copyPython(await pythonHome(await findPython()), join(resources, 'python-embed'))
  await fs.cp(projectDir, join(resources, 'program'), { recursive: true, filter: (src) => src === projectDir || !SKIP_PROJECT.test(basename(src)) })
  const exe = join(out, `${name}.exe`)
  await fs.rename(join(out, basename(process.execPath)), exe)
  return exe
}

export function registerExportIpc(): void {
  ipcMain.handle('export:program', async (e: IpcMainInvokeEvent) => {
    const win = BrowserWindow.fromWebContents(e.sender)
    const dir = win ? getProjectDir(win.id) : undefined
    if (!win || !dir) return { ok: false, error: 'Nenhum projeto aberto.' }
    if (process.platform !== 'win32') return { ok: false, error: 'A exportação para .exe só funciona no Windows.' }
    let parent = process.env['VFORM_EXPORT_DIR'] // testes automáticos
    if (!parent) {
      const res = await dialog.showOpenDialog(win, { title: 'Exportar programa: escolha onde criar a pasta', properties: ['openDirectory', 'createDirectory'] })
      if (res.canceled || res.filePaths.length === 0) return { ok: false, canceled: true }
      parent = res.filePaths[0]
    }
    try {
      const exe = await exportProgram(dir, parent)
      if (!HIDE_WINDOWS) shell.showItemInFolder(exe)
      return { ok: true, path: exe }
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) }
    }
  })
}
