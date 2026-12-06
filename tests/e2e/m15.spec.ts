import { test, expect, type Page } from '@playwright/test'
import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { Studio } from './helpers'

const s = new Studio()

test.afterEach(async () => {
  await s.stop()
})

const run = (page: Page, id: string) => page.locator(`[data-run-id="${id}"]`)

async function add(type: string, id: string, x?: string, y?: string): Promise<void> {
  await s.palette(type).dblclick()
  await s.setField('id', id)
  if (x) await s.setField('x', x)
  if (y) await s.setField('y', y)
}

test('os 8 componentes novos entram pela paleta, são desenhados e salvos', async () => {
  await s.start()
  const types = ['TimePicker', 'DateTimePicker', 'MaskedField', 'MultiSelect', 'ColorPicker', 'FilePicker', 'Grid', 'NavigationPanel']
  for (const t of types) await add(t, `c${t}`)
  for (const t of types) await expect(s.node(`c${t}`)).toBeVisible()
  await expect(s.page.locator('.cmp-unknown')).toHaveCount(0)
  await expect(s.node('cMaskedField')).toContainText('(__) _____-____') // a máscara aparece como dica
  await expect(s.node('cNavigationPanel')).toContainText('Cadastros')
  await expect(s.node('cFilePicker')).toContainText('Procurar...')
  await s.page.keyboard.press('Control+s')
  await expect(s.page.locator('.statusbar')).not.toContainText('não salvo')
  const saved = JSON.parse(await readFile(join(s.dir, 'Main.form.json'), 'utf8')) as { children: Array<{ type: string }> }
  expect(saved.children.map((c) => c.type)).toEqual(types)
  await expect(s.page.locator('.console-line.error')).toHaveCount(0)
})

test('Grid: o que é solto dentro entra em colunas, e mudar as colunas reorganiza', async () => {
  await s.start()
  await add('Grid', 'grd', '20', '20')
  await s.setField('width', '320')
  const surface = (await s.surface.boundingBox())!
  const where = async (): Promise<{ x: number; y: number }> => {
    const b = (await s.node('grd').boundingBox())!
    return { x: b.x - surface.x, y: b.y - surface.y }
  }
  for (let i = 0; i < 4; i++) {
    const g = await where()
    await s.dropFrom('Button', s.surface, { x: g.x + 40 + (i % 2) * 120, y: g.y + 20 + Math.floor(i / 2) * 40 })
  }
  for (const id of ['button1', 'button2', 'button3', 'button4']) await expect(s.childOf('grd', id)).toHaveCount(1)
  const box = async (id: string) => (await s.childOf('grd', id).boundingBox())!
  const [a, b2, c] = [await box('button1'), await box('button2'), await box('button3')]
  expect(b2.x).toBeGreaterThan(a.x + a.width - 2) // 2ª coluna à direita da 1ª
  expect(Math.abs(b2.y - a.y)).toBeLessThan(2) // na mesma linha
  expect(c.y).toBeGreaterThan(a.y + a.height - 2) // o 3º vai para a linha de baixo
  expect(Math.abs(c.x - a.x)).toBeLessThan(2) // e volta à 1ª coluna

  await s.node('grd').click()
  await s.setField('columns', '4')
  const [a2, d2] = [await box('button1'), await box('button4')]
  expect(Math.abs(d2.y - a2.y)).toBeLessThan(2) // com 4 colunas cabem todos na mesma linha

  const rp = await s.runForm()
  const ys = await Promise.all(['button1', 'button2', 'button3', 'button4'].map((id) => run(rp, id).evaluate((e) => Math.round(e.getBoundingClientRect().top))))
  expect(new Set(ys).size).toBe(1) // também na janela de execução
})

test('campos novos na execução: horário, máscara, seleção múltipla, cor e menu de navegação', async () => {
  await s.start()
  await add('TimePicker', 'tp', '20', '20')
  await add('MaskedField', 'mf', '20', '70')
  await add('MultiSelect', 'ms', '220', '20')
  await s.setField('maxSelections', '2')
  await s.prop('required').check()
  await add('ColorPicker', 'cp', '20', '120')
  await s.prop('showPalette').check()
  await s.setField('width', '260')
  await add('NavigationPanel', 'nav', '440', '20')
  await add('Label', 'out', '20', '300')
  await add('Button', 'btn', '20', '340')
  await writeFile(
    join(s.dir, 'Main.py'),
    `
log = []

def say(texto):
    log.append(texto)
    form.out.text = " | ".join(log)

@form.tp.on_change
def hora(ev):
    say("hora " + ev.value)

@form.mf.on_change
def mascara(ev):
    say("raw " + ev.raw)

@form.ms.on_select
def marcou(ev):
    say("marcou " + ev.value)

@form.ms.on_deselect
def desmarcou(ev):
    say("desmarcou " + ev.value)

@form.cp.on_change
def cor(ev):
    say("cor " + ev.value)

@form.nav.on_navigate
def foi(ev):
    say("foi " + ev.value)

@form.btn.on_click
def clicou():
    form.tp.set_time("07:45")
    form.mf.set_value("11999998888")
    form.ms.select_all()
    form.cp.set_color("#ff0000")
    form.nav.select_item("Relatórios")
`,
    'utf8'
  )
  const rp = await s.runForm()

  await run(rp, 'tp').locator('input').fill('09:30')
  await expect(run(rp, 'out')).toContainText('hora 09:30')

  const mf = run(rp, 'mf').locator('input')
  await mf.pressSequentially('11987654321')
  await expect(mf).toHaveValue('(11) 98765-4321') // a máscara é aplicada enquanto digita
  await expect(run(rp, 'out')).toContainText('raw 11987654321')
  await mf.fill('abc12')
  await expect(mf).toHaveValue('(12')

  // MultiSelect: máximo de 2 escolhas (o terceiro item fica desabilitado).
  const boxes = run(rp, 'ms').locator('input[type=checkbox]')
  await boxes.nth(0).check()
  await boxes.nth(1).check()
  await expect(boxes.nth(2)).toBeDisabled()
  await expect(run(rp, 'out')).toContainText('marcou Item 2')
  await boxes.nth(0).uncheck()
  await expect(run(rp, 'out')).toContainText('desmarcou Item 1')
  await expect(boxes.nth(2)).toBeEnabled()

  await run(rp, 'cp').getByTitle('#b3261e').click()
  await expect(run(rp, 'out')).toContainText('cor #b3261e')

  await run(rp, 'nav').getByRole('button', { name: 'Cadastros' }).click()
  await expect(run(rp, 'out')).toContainText('foi Cadastros')
  await expect(run(rp, 'nav').getByRole('button', { name: 'Cadastros' })).toHaveAttribute('aria-current', 'page')

  // O script também mexe nos componentes.
  await run(rp, 'btn').locator('button').click()
  await expect(run(rp, 'tp').locator('input')).toHaveValue('07:45')
  await expect(mf).toHaveValue('(11) 99999-8888')
  await expect(run(rp, 'nav').getByRole('button', { name: 'Relatórios' })).toHaveAttribute('aria-current', 'page')
  await expect(run(rp, 'cp').locator('.r-color-hex')).toHaveText('#ff0000')
  await expect(s.page.locator('.console-line.error')).toHaveCount(0)
})

test('FilePicker: a janela de escolha é do Electron; o script recebe o caminho; cancelar avisa; open() abre a janela', async () => {
  await s.start()
  await add('FilePicker', 'fp', '20', '20')
  await s.setField('filters', 'png,jpg')
  await s.setField('dialogTitle', 'Escolha uma imagem')
  await add('Label', 'out', '20', '100')
  await add('Button', 'btn', '20', '140')
  await writeFile(
    join(s.dir, 'Main.py'),
    `
@form.fp.on_select
def escolheu(ev):
    form.out.text = "escolhido: " + ev.path + " existe=" + str(form.fp.exists()) + " total=" + str(len(form.fp.get_paths()))

@form.fp.on_cancel
def cancelou():
    form.out.text = "cancelado"

@form.btn.on_click
def clicou():
    form.fp.open()
`,
    'utf8'
  )
  const arquivo = join(s.dir, 'Main.py')
  // Substitui a janela do sistema por respostas fixas e guarda o que foi pedido.
  await s.app.evaluate(({ dialog }, f) => {
    const g = globalThis as unknown as { __pedidos: unknown[]; __resposta: { canceled: boolean; filePaths: string[] } }
    g.__pedidos = []
    g.__resposta = { canceled: false, filePaths: [f] }
    dialog.showOpenDialog = (async (...args: unknown[]) => {
      g.__pedidos.push(args[args.length - 1])
      return g.__resposta
    }) as typeof dialog.showOpenDialog
  }, arquivo)
  const rp = await s.runForm()

  await run(rp, 'fp').getByRole('button', { name: 'Procurar...' }).click()
  await expect(run(rp, 'out')).toContainText('escolhido: ')
  await expect(run(rp, 'out')).toContainText('Main.py existe=True total=1')
  await expect(run(rp, 'fp').locator('input')).toHaveValue(arquivo)
  const pedido = (await s.app.evaluate(() => (globalThis as unknown as { __pedidos: Array<{ title: string; properties: string[]; filters: Array<{ extensions: string[] }> }> }).__pedidos[0]))
  expect(pedido.title).toBe('Escolha uma imagem')
  expect(pedido.properties).toEqual(['openFile'])
  expect(pedido.filters[0].extensions).toEqual(['png', 'jpg'])

  // Cancelar.
  await s.app.evaluate(() => {
    ;(globalThis as unknown as { __resposta: unknown }).__resposta = { canceled: true, filePaths: [] }
  })
  await run(rp, 'fp').getByRole('button', { name: 'Procurar...' }).click()
  await expect(run(rp, 'out')).toHaveText('cancelado')

  // O script pede a janela com open().
  await s.app.evaluate(() => {
    const g = globalThis as unknown as { __resposta: unknown; __pedidos: unknown[] }
    g.__resposta = { canceled: true, filePaths: [] }
    g.__pedidos.length = 0
  })
  await run(rp, 'btn').locator('button').click()
  await expect.poll(() => s.app.evaluate(() => (globalThis as unknown as { __pedidos: unknown[] }).__pedidos.length)).toBe(1)
  await expect(s.page.locator('.console-line.error')).toHaveCount(0)
})
