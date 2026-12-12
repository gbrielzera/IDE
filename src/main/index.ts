import { registerHelpIpc } from './help'
import { registerMediaIpc, registerMediaScheme } from './media'
import { showUnlessHidden, WEB_THROTTLING } from './testMode'
import { app, BrowserWindow, shell } from 'electron'
import { basename, join } from 'node:path'
import { forgetWindow, registerProjectIpc } from './projectFs'
import { registerRunIpc } from './runner'
import { programDir, programName, registerExportIpc, startPlayer } from './program'
import { registerSettingsIpc } from './settings'

function createWindow(): void {
  const win = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 960,
    minHeight: 600,
    show: false,
    title: 'VForm IDE',
    backgroundColor: '#1b1d22',
    autoHideMenuBar: true,
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      backgroundThrottling: WEB_THROTTLING
    }
  })
  const id = win.id

  win.once('ready-to-show', () => showUnlessHidden(win))
  win.on('closed', () => forgetWindow(id))

  // Links externos abrem no navegador do sistema, nunca dentro da IDE.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//.test(url)) void shell.openExternal(url)
    return { action: 'deny' }
  })

  const devUrl = process.env['ELECTRON_RENDERER_URL']
  if (!app.isPackaged && devUrl) void win.loadURL(devUrl)
  else void win.loadFile(join(__dirname, '../renderer/index.html'))
}

registerMediaScheme() // o protocolo vform-media precisa ser declarado antes de o app ficar pronto

const program = programDir() // dentro de um programa exportado, abre só o programa (sem a IDE)
if (program && !process.argv.some((a) => a.startsWith('--user-data-dir'))) {
  // Cada programa exportado guarda seus dados (cookies, log de erros) na própria pasta, separada da IDE.
  app.setPath('userData', join(app.getPath('appData'), 'VForm Programas', basename(process.execPath, '.exe')))
}

void app.whenReady().then(() => {
  registerMediaIpc()
  registerProjectIpc()
  registerRunIpc()
  registerHelpIpc()
  registerSettingsIpc()
  if (program) {
    void programName(program).then((name) => app.setName(name))
    const devUrl = process.env['ELECTRON_RENDERER_URL']
    startPlayer(program, join(__dirname, '../preload/index.js'), { url: !app.isPackaged && devUrl ? devUrl : undefined, file: join(__dirname, '../renderer/index.html') })
    return
  }
  registerExportIpc()
  createWindow()
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
