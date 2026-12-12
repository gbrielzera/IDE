import { contextBridge, ipcRenderer, webUtils, type IpcRendererEvent } from 'electron'
import type { VformApi } from '@shared/project'

/** Assina um canal do main e devolve a função que cancela a assinatura. */
function subscribe<T>(channel: string, cb: (payload: T) => void): () => void {
  const listener = (_e: IpcRendererEvent, payload: T): void => cb(payload)
  ipcRenderer.on(channel, listener)
  return () => ipcRenderer.removeListener(channel, listener)
}

const api: VformApi = {
  newProject: () => ipcRenderer.invoke('project:new'),
  openProject: () => ipcRenderer.invoke('project:open'),
  saveProject: (files, discard) => ipcRenderer.invoke('project:save', files, discard),
  media: { resolve: (source, kind) => ipcRenderer.invoke('media:resolve', source, kind) },
  trustProject: () => ipcRenderer.invoke('project:trust'),
  help: { openManual: () => ipcRenderer.invoke('help:manual') },
  player: {
    load: () => ipcRenderer.invoke('player:load'),
    log: (text) => ipcRenderer.send('player:log', text),
    quit: (failure) => ipcRenderer.send('player:quit', failure)
  },
  exportProgram: () => ipcRenderer.invoke('export:program'),
  settings: {
    get: () => ipcRenderer.invoke('settings:get'),
    set: (patch) => ipcRenderer.invoke('settings:set', patch)
  },
  run: {
    start: (payload) => ipcRenderer.invoke('run:start', payload),
    stop: () => ipcRenderer.invoke('run:stop'),
    onConsole: (cb) => subscribe('run:console', cb),
    onEnded: (cb) => subscribe('run:ended', cb),
    init: () => ipcRenderer.invoke('run:init'),
    ready: () => ipcRenderer.send('run:ready'),
    send: (msg) => ipcRenderer.send('run:send', msg),
    webView: (state) => ipcRenderer.send('run:webview', state),
    openUrl: (url) => ipcRenderer.send('run:open-url', url),
    saveImage: (path, dataUrl) => ipcRenderer.invoke('run:save-image', path, dataUrl),
    pathOfFile: (file) => {
      try {
        return webUtils.getPathForFile(file)
      } catch {
        return ''
      }
    },
    pickFile: (options) => ipcRenderer.invoke('run:pick-file', options),
    onMessage: (cb) => subscribe('run:message', cb),
    onReload: (cb) => subscribe('run:reload', cb)
  }
}

contextBridge.exposeInMainWorld('vform', api)
