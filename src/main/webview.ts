// WebView: páginas da internet dentro de uma janela de execução, isoladas do app.
//
// Revisão de segurança (decisões):
//  • NUNCA a tag <webview> nem <iframe>: cada WebView é uma WebContentsView criada AQUI, no processo principal, que decide
//    tudo. A página do formulário só informa onde a vista deve ficar (retângulo) e o que o script pediu; tudo é revalidado.
//  • A vista roda sem preload, sem Node, com sandbox e isolamento de contexto: a página externa não alcança `window.vform`,
//    nem o IPC, nem o disco. Ela não tem como executar nada no app; e o script do formulário não injeta JavaScript nela
//    (não existe "executar script na página").
//  • Cada execução usa uma sessão só em memória (cookies, cache e armazenamento somem ao fechar) separada da do app.
//  • Endereços: só https de sites públicos (http e rede local só com "Permitir http"), sem usuário/senha, e, se houver lista,
//    só os domínios dela. Vale para o endereço pedido, para cada navegação, redirecionamento e subquadro.
//  • Sem janelas novas, sem downloads, sem permissões (câmera, microfone, localização, notificações...), sem DevTools,
//    sem esquemas file:, vform-media: ou ftp: nem nos recursos da página.
import { session, WebContentsView, type BrowserWindow, type Session } from 'electron'
import { checkWebUrl, normalizeDomains, type WebPolicy } from '../shared/webpolicy'

export interface WebHost {
  win: BrowserWindow
  id: number
  ended: boolean
  views: Map<string, WebItem>
  send(msg: { type: 'event'; id: string; name: string; args?: Record<string, unknown> } | { type: 'sync'; id: string; prop: string; value: unknown }): void
  log(level: 'info' | 'warn' | 'error', text: string): void
}

export interface WebItem {
  view: WebContentsView
  policy: WebPolicy
  userNavigation: boolean
  requested: string
  /** Verdadeiro enquanto é o NOSSO código que está pedindo a navegação (e não um clique do usuário na página). */
  programmatic: boolean
}

export interface WebState {
  id: string
  remove?: boolean
  url?: string
  allowHttp?: boolean
  allowedDomains?: unknown
  userNavigation?: boolean
  x?: number
  y?: number
  width?: number
  height?: number
  visible?: boolean
}

const MAX_VIEWS = 4
const SAFE_REQUEST = new Set(['http:', 'https:', 'ws:', 'wss:', 'data:', 'blob:', 'about:', 'devtools:'])
const sessions = new Map<number, Session>()

function sessionFor(host: WebHost): Session {
  let s = sessions.get(host.id)
  if (s) return s
  s = session.fromPartition(`vform-web-${host.id}`) // sem "persist:": só em memória
  s.setPermissionRequestHandler((_wc, _permission, callback) => callback(false))
  s.setPermissionCheckHandler(() => false)
  s.setDevicePermissionHandler(() => false)
  s.on('will-download', (event) => {
    event.preventDefault()
    host.log('warn', 'WebView: um download foi bloqueado.')
  })
  s.webRequest.onBeforeRequest((details, callback) => {
    let protocol = ''
    try {
      protocol = new URL(details.url).protocol
    } catch {
      /* endereço estranho: cai no bloqueio */
    }
    callback({ cancel: !SAFE_REQUEST.has(protocol) })
  })
  sessions.set(host.id, s)
  return s
}

const int = (v: unknown, max: number): number => (typeof v === 'number' && Number.isFinite(v) ? Math.min(Math.max(Math.round(v), 0), max) : 0)

function load(host: WebHost, id: string, item: WebItem, raw: string): void {
  const check = checkWebUrl(raw, item.policy)
  item.requested = raw
  if (!check.ok) {
    host.log('error', `WebView "${id}": endereço bloqueado (${check.reason}): ${raw.slice(0, 200)}`)
    host.send({ type: 'event', id, name: 'blocked', args: { url: raw.slice(0, 2048), reason: check.reason } })
    return
  }
  item.programmatic = true
  void item.view.webContents.loadURL(check.url).catch(() => undefined).finally(() => (item.programmatic = false)) // falhas chegam por did-fail-load
}

function create(host: WebHost, id: string, policy: WebPolicy, userNavigation: boolean): WebItem {
  const view = new WebContentsView({
    webPreferences: {
      session: sessionFor(host),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      nodeIntegrationInSubFrames: false,
      webSecurity: true,
      allowRunningInsecureContent: false,
      webviewTag: false,
      safeDialogs: true,
      spellcheck: false
    }
  })
  const item: WebItem = { view, policy, userNavigation, requested: '', programmatic: false }
  const wc = view.webContents
  wc.setWindowOpenHandler(({ url }) => {
    host.log('warn', `WebView "${id}": a página tentou abrir uma janela nova (bloqueado): ${url.slice(0, 200)}`)
    host.send({ type: 'event', id, name: 'blocked', args: { url: url.slice(0, 2048), reason: 'janelas novas não são permitidas' } })
    return { action: 'deny' }
  })
  wc.on('devtools-opened', () => wc.closeDevTools())
  const guard = (event: { preventDefault(): void }, url: string, isMainFrame: boolean, userClick: boolean): void => {
    // Subquadros só precisam de um endereço seguro; o quadro principal obedece também à lista de domínios.
    const check = checkWebUrl(url, isMainFrame ? item.policy : { allowHttp: item.policy.allowHttp, allowedDomains: [] })
    if (!check.ok || (isMainFrame && userClick && !item.userNavigation)) {
      event.preventDefault()
      const reason = check.ok ? 'a navegação do usuário está desligada neste WebView' : check.reason
      host.log('warn', `WebView "${id}": navegação bloqueada (${reason}): ${url.slice(0, 200)}`)
      host.send({ type: 'event', id, name: 'blocked', args: { url: url.slice(0, 2048), reason } })
    }
  }
  wc.on('will-navigate', (details) => guard(details, details.url, details.isMainFrame, !item.programmatic))
  wc.on('will-frame-navigate', (details) => {
    if (!details.isMainFrame) guard(details, details.url, false, false)
  })
  wc.on('will-redirect', (details) => guard(details, details.url, details.isMainFrame, false))
  const shown = (): void => {
    const url = wc.getURL()
    host.send({ type: 'sync', id, prop: 'currentUrl', value: url })
    host.send({ type: 'sync', id, prop: 'title', value: wc.getTitle() })
    host.send({ type: 'event', id, name: 'navigate', args: { url } })
  }
  wc.on('did-navigate', shown)
  wc.on('did-navigate-in-page', (_e, _u, isMainFrame) => isMainFrame && shown())
  wc.on('page-title-updated', (_e, title) => host.send({ type: 'sync', id, prop: 'title', value: title.slice(0, 500) }))
  wc.on('did-finish-load', () => host.send({ type: 'event', id, name: 'load', args: { url: wc.getURL(), title: wc.getTitle().slice(0, 500) } }))
  wc.on('did-fail-load', (_e, code, description, url, isMainFrame) => {
    if (!isMainFrame || code === -3) return // -3: cancelado (a gente mesma, ao navegar de novo)
    host.send({ type: 'event', id, name: 'error', args: { message: `não foi possível abrir ${url.slice(0, 200)}: ${description}` } })
  })
  wc.on('render-process-gone', () => host.send({ type: 'event', id, name: 'error', args: { message: 'a página parou de funcionar' } }))
  host.win.contentView.addChildView(view)
  return item
}

/** Cria, atualiza ou remove um WebView a pedido da janela de execução (tudo é revalidado aqui). */
export function applyWebState(host: WebHost, raw: unknown): void {
  if (host.ended || typeof raw !== 'object' || raw === null) return
  const m = raw as WebState
  if (typeof m.id !== 'string' || m.id.length > 200) return
  const existing = host.views.get(m.id)
  if (m.remove === true) {
    if (existing) destroy(host, m.id)
    return
  }
  const policy: WebPolicy = { allowHttp: m.allowHttp === true, allowedDomains: normalizeDomains(m.allowedDomains) }
  let item = existing
  if (!item) {
    if (host.views.size >= MAX_VIEWS) {
      host.log('error', `WebView "${m.id}": no máximo ${MAX_VIEWS} WebViews por tela.`)
      return
    }
    item = create(host, m.id, policy, m.userNavigation !== false)
    host.views.set(m.id, item)
  }
  item.policy = policy
  item.userNavigation = m.userNavigation !== false
  const [w, h] = host.win.getContentSize()
  const x = int(m.x, w)
  const y = int(m.y, h)
  item.view.setBounds({ x, y, width: Math.min(int(m.width, 10_000), Math.max(0, w - x)), height: Math.min(int(m.height, 10_000), Math.max(0, h - y)) })
  item.view.setVisible(m.visible !== false)
  if (typeof m.url === 'string' && m.url !== item.requested) load(host, m.id, item, m.url)
}

function destroy(host: WebHost, id: string): void {
  const item = host.views.get(id)
  host.views.delete(id)
  if (!item) return
  try {
    if (!host.win.isDestroyed()) host.win.contentView.removeChildView(item.view)
    if (!item.view.webContents.isDestroyed()) item.view.webContents.close()
  } catch {
    /* já destruída */
  }
}

/** Comandos do script: voltar, avançar, recarregar e parar. */
export function webCommand(host: WebHost, id: string, action: string): void {
  const item = host.views.get(id)
  if (!item || item.view.webContents.isDestroyed()) return
  const wc = item.view.webContents
  if (action === 'back' && wc.navigationHistory.canGoBack()) wc.navigationHistory.goBack()
  else if (action === 'forward' && wc.navigationHistory.canGoForward()) wc.navigationHistory.goForward()
  else if (action === 'reload') wc.reload()
  else if (action === 'stop') wc.stop()
}

/** Ao fechar a execução (ou trocar de tela): nenhuma página fica viva e a sessão some. */
export function disposeWebViews(host: WebHost): void {
  for (const id of [...host.views.keys()]) destroy(host, id)
  const s = sessions.get(host.id)
  sessions.delete(host.id)
  if (s) void s.clearStorageData().catch(() => undefined)
}
