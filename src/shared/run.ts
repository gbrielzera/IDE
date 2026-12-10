// Tipos da execução de um formulário (IDE ⇄ janela de execução ⇄ runtime Python).
import type { FormDocument } from './project'

/** Um componente como o script Python o enxerga: tipo e todas as propriedades (já com os padrões). */
export interface RunComponent {
  type: string
  props: Record<string, unknown>
}

/** Uma tela do projeto, para `app.open_form("Nome")` poder abri-la durante a execução. */
export interface RunScreen {
  formName: string
  scriptPath: string
  /** Texto ainda não salvo do editor; se ausente, o main lê o arquivo do disco. */
  script?: string
  doc: FormDocument
  components: Record<string, RunComponent>
}

export interface RunPayload {
  formName: string
  /** Caminho do script, relativo à pasta do projeto. */
  scriptPath: string
  /** Texto do script alterado no editor e ainda não salvo; se ausente, o main lê o arquivo do disco. */
  script?: string
  /**
   * Pré-visualização ao vivo: atualiza a janela de execução que já está aberta (reiniciando só o Python),
   * em vez de abrir outra. Se não houver janela aberta, não faz nada.
   */
  reuse?: boolean
  /**
   * Abre a janela de execução encaixada AO LADO da IDE (a IDE passa a ocupar o resto da tela), como o Live
   * Preview do VS Code. Ao fechar a prévia, a IDE volta ao tamanho que tinha.
   */
  dock?: boolean
  doc: FormDocument
  components: Record<string, RunComponent>
  /** Todas as telas do projeto (inclusive esta), para a navegação pelo código. */
  screens?: RunScreen[]
}

export interface RunInit {
  doc: FormDocument
  components: Record<string, RunComponent>
}

export type RunStartResult = { ok: true; runId: number } | { ok: false; error: string }

/** Erro devolvido por uma atualização ao vivo quando não há janela aberta (não é uma falha a mostrar). */
export const NO_PREVIEW_WINDOW = 'sem-janela'

export interface RunConsoleMessage {
  level: 'info' | 'warn' | 'error'
  text: string
  line?: number
  file?: string
}

export interface RunEnded {
  /** Qual execução terminou (a IDE ignora avisos de execuções antigas). */
  runId: number
  reason: 'closed' | 'stopped' | 'crashed'
  code: number | null
}

/** Da janela de execução para o Python. */
export type RunToPython =
  | { type: 'sync'; id: string; prop: string; value: unknown }
  | { type: 'event'; id: string; name: string; args?: Record<string, unknown> }

export interface RunChange {
  id: string
  prop: string
  value: unknown
}

/** Do Python para a janela de execução. */
export type RunFromPython = { type: 'patch'; changes: RunChange[] } | { type: 'command'; id: string; name: 'focus' | 'blur' | 'pick_file' | 'scroll'; x?: number; y?: number } | { type: 'command'; id: string; name: 'media'; action: 'play' | 'pause' | 'stop' | 'seek' | 'volume'; value?: number }
  | { type: 'command'; id: string; name: 'export_image'; path: string }
  | { type: 'command'; id: string; name: 'edit'; action: 'insert_text' | 'insert_link' | 'format'; text?: string }

export interface RunApi {
  // --- usadas pela IDE ---
  start(payload: RunPayload): Promise<RunStartResult>
  stop(): Promise<void>
  onConsole(cb: (msg: RunConsoleMessage) => void): () => void
  onEnded(cb: (ended: RunEnded) => void): () => void
  // --- usadas pela janela de execução ---
  init(): Promise<RunInit | null>
  ready(): void
  send(msg: RunToPython): void
  /** Pede ao processo principal que abra um endereço no navegador (ele valida: só http, https e mailto). */
  openUrl(url: string): void
  /** Posição e endereço de um WebView (o processo principal cria a vista isolada e revalida tudo). */
  webView(state: { id: string; remove?: boolean; url?: string; allowHttp?: boolean; allowedDomains?: string[]; userNavigation?: boolean; x?: number; y?: number; width?: number; height?: number; visible?: boolean }): void
  /** Grava a imagem de um gráfico (PNG em data URL). O processo principal valida o caminho. */
  saveImage(path: string, dataUrl: string): Promise<{ ok: boolean; error?: string }>
  /** Caminho no computador de um arquivo arrastado para a janela (só o sistema sabe; a página não consegue inventar um). */
  pathOfFile(file: File): string
  /** Abre a janela do sistema para escolher arquivos (o processo principal valida o pedido). */
  pickFile(options: { title: string; filters: string; multiple: boolean; directories: boolean }): Promise<{ canceled: boolean; paths: string[] }>
  onMessage(cb: (msg: RunFromPython) => void): () => void
  /** A IDE atualizou o formulário/script: busque os dados de novo (`init`) e avise com `ready`. */
  onReload(cb: () => void): () => void
}
