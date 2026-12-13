// Os apps de exemplo que vão no manual: cada um é aberto na IDE, executado e usado como uma pessoa usaria.
// Com VFORM_SHOTS=1 também grava a foto de cada um (examples/<nome>/tela.png), que aparece no manual.
import { test, expect, type Page } from '@playwright/test'
import { cp, mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { launchApp } from './helpers'

let dir = ''
let cleanup: (() => Promise<void>) | undefined
/** Textos das caixas de mensagem (app.show_message): o diálogo nativo é trocado para não abrir na tela. */
let messages: () => Promise<string[]>

test.afterEach(async () => {
  await cleanup?.()
  await rm(dir, { recursive: true, force: true, maxRetries: 12, retryDelay: 300 })
})

const el = (page: Page, id: string) => page.locator(`[data-run-id="${id}"]`)
const input = (page: Page, id: string) => el(page, id).locator('input')
const button = (page: Page, id: string) => el(page, id).getByRole('button').or(el(page, id).and(page.locator('button'))).first()

/** Abre uma cópia do exemplo pela própria IDE, executa (confirmando a confiança) e devolve as duas janelas. */
async function open(slug: string): Promise<{ run: Page; ide: Page }> {
  dir = await mkdtemp(join(tmpdir(), 'vform-ex-'))
  await cp(resolve(__dirname, '../../examples', slug), dir, { recursive: true })
  const launched = await launchApp()
  cleanup = launched.cleanup
  const ide = await launched.app.firstWindow()
  await ide.waitForSelector('.welcome')
  await ide.waitForSelector('html[data-editor-warm]', { state: 'attached', timeout: 30_000 })
  await launched.app.evaluate(({ dialog }, f) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [f] })
    const seen: string[] = ((globalThis as { __messages?: string[] }).__messages = [])
    dialog.showMessageBox = (async (...args: unknown[]) => {
      seen.push((args[args.length - 1] as { message: string }).message)
      return { response: 0, checkboxChecked: false }
    }) as typeof dialog.showMessageBox
  }, dir)
  messages = () => launched.app.evaluate(() => (globalThis as { __messages?: string[] }).__messages ?? [])
  await ide.getByRole('button', { name: /Abrir projeto/ }).click()
  await expect(ide.getByTestId('surface')).toBeVisible()
  const window = launched.app.waitForEvent('window')
  await ide.keyboard.press('F5')
  await ide.getByRole('button', { name: /Confiar/ }).click() // projeto aberto de fora: a IDE pergunta
  const run = await window
  await run.waitForSelector('.run-root')
  return { run, ide }
}

/** Nenhum erro nem aviso no console: o exemplo tem de funcionar limpo. */
async function clean(ide: Page): Promise<void> {
  const text = (await ide.locator('.console-line').allTextContents()).join('\n')
  expect(text).not.toMatch(/Traceback|Error|erro|aviso|desconhecid/i)
}

async function shot(page: Page, slug: string): Promise<void> {
  if (process.env.VFORM_SHOTS) await page.screenshot({ path: resolve(__dirname, '../../examples', slug, 'tela.png'), animations: 'disabled', caret: 'hide' })
}

test('exemplo 1: saudação por clique e por Enter', async () => {
  const { run, ide } = await open('1-saudacao')
  await button(run, 'btnOla').click()
  await expect(el(run, 'lblResposta')).toContainText('Digite o seu nome primeiro.')
  await input(run, 'txtNome').fill('Ana')
  await input(run, 'txtNome').press('Enter')
  await expect(el(run, 'lblResposta')).toContainText('Olá, Ana!')
  await shot(run, '1-saudacao')
  await clean(ide)
})

test('exemplo 2: calculadora faz as quatro contas e recusa dividir por zero', async () => {
  const { run, ide } = await open('2-calculadora')
  const calc = async (a: string, op: string, b: string, expected: string): Promise<void> => {
    await input(run, 'numA').fill(a)
    await el(run, 'cbOperacao').locator('select').selectOption({ label: op })
    await input(run, 'numB').fill(b)
    await button(run, 'btnCalcular').click()
    await expect(el(run, 'lblResultado')).toContainText(expected)
  }
  await calc('7', '+', '5', 'Resultado: 12,00')
  await calc('7', '-', '10', 'Resultado: -3,00')
  await calc('2.5', '×', '4', 'Resultado: 10,00')
  await calc('5', '÷', '0', 'Não dá para dividir por zero.')
  await calc('10', '÷', '4', 'Resultado: 2,50')
  await shot(run, '2-calculadora')
  await clean(ide)
})

test('exemplo 3: tarefas entram, saem e continuam salvas', async () => {
  const { run, ide } = await open('3-tarefas')
  for (const t of ['Comprar pão', 'Estudar Python', 'Pagar a conta']) {
    await input(run, 'txtTarefa').fill(t)
    await input(run, 'txtTarefa').press('Enter')
    await expect(el(run, 'lstTarefas')).toContainText(t)
  }
  await expect(el(run, 'lblTotal')).toContainText('Tarefas: 3')
  await el(run, 'lstTarefas').getByText('Estudar Python').click()
  await button(run, 'btnRemover').click()
  await expect(el(run, 'lblTotal')).toContainText('Tarefas: 2')
  expect(JSON.parse(await readFile(join(dir, 'tarefas.json'), 'utf8'))).toEqual(['Comprar pão', 'Pagar a conta'])
  await shot(run, '3-tarefas')
  // fecha e executa de novo: as tarefas voltam do arquivo
  const closed = run.waitForEvent('close')
  await ide.keyboard.press('Shift+F5')
  await closed
  const [again] = await Promise.all([ide.context().waitForEvent('page'), ide.keyboard.press('F5')])
  await expect(el(again, 'lstTarefas')).toContainText('Pagar a conta')
  await expect(el(again, 'lblTotal')).toContainText('Tarefas: 2')
  await clean(ide)
})

test('exemplo 4: cadastro valida, enche a tabela e exporta', async () => {
  const { run, ide } = await open('4-contatos')
  await button(run, 'btnCadastrar').click()
  await expect(run.getByText(/obrigat/i).first()).toBeVisible()
  await input(run, 'txtNome').fill('Ana Souza')
  await input(run, 'txtEmail').fill('ana')
  await el(run, 'cbCidade').locator('select').selectOption({ label: 'Recife' })
  await button(run, 'btnCadastrar').click()
  await expect(run.getByText(/e-mail/i).nth(1)).toBeVisible()
  await expect(el(run, 'dgContatos')).toContainText('Nenhum contato ainda')
  await input(run, 'txtEmail').fill('ana@exemplo.com')
  await button(run, 'btnCadastrar').click()
  await expect(el(run, 'dgContatos')).toContainText('ana@exemplo.com')
  await expect(input(run, 'txtNome')).toHaveValue('')
  await input(run, 'txtNome').fill('Bruno Lima')
  await input(run, 'txtEmail').fill('bruno@exemplo.com')
  await el(run, 'cbCidade').locator('select').selectOption({ label: 'São Paulo' })
  await button(run, 'btnCadastrar').click()
  await expect(el(run, 'dgContatos')).toContainText('Bruno Lima')
  await shot(run, '4-contatos')
  await button(run, 'btnExportar').click()
  await expect.poll(messages).toContainEqual(expect.stringContaining('2 contato(s) gravado(s)'))
  const csv = await readFile(join(dir, 'contatos.csv'), 'utf8')
  expect(csv).toContain('Ana Souza;ana@exemplo.com;Recife')
  expect(csv).toContain('Bruno Lima;bruno@exemplo.com;São Paulo')
  await clean(ide)
})

test('exemplo 5: gastos somam por categoria no gráfico', async () => {
  const { run, ide } = await open('5-gastos')
  const add = async (category: string, value: string, total: string): Promise<void> => {
    await el(run, 'cbCategoria').locator('select').selectOption({ label: category })
    await input(run, 'numValor').fill(value)
    await button(run, 'btnLancar').click()
    await expect(el(run, 'lblTotal')).toContainText(total)
  }
  await add('Alimentação', '50', 'R$ 50,00')
  await add('Transporte', '20', 'R$ 70,00')
  await add('Alimentação', '30', 'R$ 100,00')
  await add('Lazer', '45', 'R$ 145,00')
  await expect(el(run, 'chtGastos')).toContainText('Alimentação')
  await expect(el(run, 'chtGastos')).toContainText('80')
  await shot(run, '5-gastos')
  await button(run, 'btnLimpar').click()
  await expect(el(run, 'lblTotal')).toContainText('R$ 0,00')
  await button(run, 'btnLancar').click() // valor zero
  await expect.poll(messages).toContain('Digite um valor maior que zero.')
  await clean(ide)
})
