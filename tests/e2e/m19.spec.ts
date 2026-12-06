import { test, expect, type Page } from '@playwright/test'
import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { Studio } from './helpers'

const s = new Studio()

test.afterEach(async () => {
  await s.stop()
})

const run = (page: Page, id: string) => page.locator(`[data-run-id="${id}"]`)

async function add(type: string, id: string, x: string, y: string): Promise<void> {
  await s.palette(type).dblclick()
  await s.setField('id', id)
  await s.setField('x', x)
  await s.setField('y', y)
}

test('TreeView, Chart e PropertyGrid entram pela paleta, são desenhados e salvos', async () => {
  await s.start()
  await add('TreeView', 'trv', '10', '10')
  await add('Chart', 'cht', '250', '10')
  await add('PropertyGrid', 'pg', '10', '240')
  for (const id of ['trv', 'cht', 'pg']) await expect(s.node(id)).toBeVisible()
  await expect(s.page.locator('.cmp-unknown')).toHaveCount(0)
  await expect(s.node('trv')).toContainText('Projeto')
  await expect(s.node('trv')).not.toContainText('Documentos') // começa fechado: os filhos só aparecem com o pai aberto
  await s.node('trv').click()
  await s.prop('expandAll').check()
  await expect(s.node('trv')).toContainText('Relatório.pdf') // "Abrir tudo ao iniciar" abre todos os níveis
  await expect(s.node('cht').locator('svg rect[data-point]')).toHaveCount(4)
  await expect(s.node('cht')).toContainText('Vendas por mês')
  await expect(s.node('pg')).toContainText('Largura')
  await s.node('cht').click()
  await s.prop('kind').selectOption('pie')
  await expect(s.node('cht').locator('svg path[data-point]')).toHaveCount(4)
  await s.prop('kind').selectOption('line')
  await expect(s.node('cht').locator('svg circle[data-point]')).toHaveCount(4)
  await s.prop('kind').selectOption('area')
  await expect(s.node('cht').locator('svg path[fill-opacity], svg path[opacity]')).not.toHaveCount(0)
  await s.page.keyboard.press('Control+s')
  await expect(s.page.locator('.statusbar')).not.toContainText('não salvo')
  await expect(s.page.locator('.console-line.error')).toHaveCount(0)
})

test('TreeView na execução: abre, fecha, seleciona, navega pelo teclado e o código mexe na árvore', async () => {
  await s.start()
  await add('TreeView', 'trv', '10', '10')
  await add('Label', 'out', '10', '240')
  await add('Button', 'btn', '10', '280')
  await writeFile(
    join(s.dir, 'Main.py'),
    `
log = []

def say(t):
    log.append(t)
    form.out.text = " | ".join(log)

@form.trv.on_select
def sel(ev):
    say("sel " + ev.path)

@form.trv.on_expand
def exp(ev):
    say("abriu " + ev.path)

@form.trv.on_collapse
def col(ev):
    say("fechou " + ev.path)

@form.trv.on_double_click
def dbl(ev):
    say("duplo " + ev.text)

@form.btn.on_click
def clicou():
    novo = form.trv.add_node("Novos")
    form.trv.add_node("a.txt", novo)
    form.trv.select(novo + "/a.txt")
    say("selecionado " + form.trv.get_selected_node())
`,
    'utf8'
  )
  const rp = await s.runForm()
  const tree = run(rp, 'trv')
  const row = (path: string) => tree.locator(`[data-path="${path}"]`)

  // Começa fechado: só a raiz aparece.
  await expect(tree.locator('[role=treeitem]')).toHaveCount(2) // Projeto e Arquivo morto
  await row('Projeto').getByRole('button', { name: 'Abrir' }).click()
  await expect(row('Projeto/Documentos')).toBeVisible()
  await expect(row('Projeto/Documentos/Relatório.pdf')).toHaveCount(0)
  await expect(run(rp, 'out')).toContainText('abriu Projeto')

  await row('Projeto/Documentos').click()
  await expect(run(rp, 'out')).toContainText('sel Projeto/Documentos')
  await expect(row('Projeto/Documentos')).toHaveClass(/on/)

  // Teclado: → abre, ↓ desce, ← fecha/volta ao pai.
  await tree.press('ArrowRight')
  await expect(row('Projeto/Documentos/Relatório.pdf')).toBeVisible()
  await tree.press('ArrowDown')
  await expect(run(rp, 'out')).toContainText('sel Projeto/Documentos/Relatório.pdf')
  await tree.press('ArrowLeft') // folha: volta ao pai
  await expect(row('Projeto/Documentos')).toHaveClass(/on/)
  await tree.press('ArrowLeft') // pai aberto: fecha
  await expect(row('Projeto/Documentos/Relatório.pdf')).toHaveCount(0)
  await expect(run(rp, 'out')).toContainText('fechou Projeto/Documentos')

  // Dois cliques num nó com filhos abrem e avisam.
  await row('Projeto/Documentos').dblclick()
  await expect(run(rp, 'out')).toContainText('duplo Documentos')

  // O código acrescenta nós, seleciona (abrindo os pais) e a árvore acompanha.
  await run(rp, 'btn').locator('button').click()
  await expect(row('Novos/a.txt')).toBeVisible()
  await expect(row('Novos/a.txt')).toHaveClass(/on/)
  await expect(run(rp, 'out')).toContainText('selecionado Novos/a.txt')
  await expect(s.page.locator('.console-line.error')).toHaveCount(0)
})

test('Chart na execução: o código troca os dados, o título e o tipo; clicar numa barra e na legenda avisa', async () => {
  await s.start()
  await add('Chart', 'cht', '10', '10')
  await s.setField('width', '380')
  await s.setField('height', '240')
  await add('Label', 'out', '10', '270')
  await add('Button', 'btn', '10', '310')
  await writeFile(
    join(s.dir, 'Main.py'),
    `
@form.on_load
def inicio():
    form.cht.set_data({"Ana": 10, "Bruno": 25.5, "Carla": 0, "Davi": -4})
    form.cht.set_title("Vendas 2026")

@form.cht.on_point_click
def ponto(ev):
    form.out.text = "ponto " + str(ev.index) + " " + ev.label + "=" + str(ev.value)

@form.cht.on_legend_click
def legenda(ev):
    form.out.text = "legenda " + ev.label

@form.btn.on_click
def clicou():
    form.cht.kind = "donut"
    form.cht.add_data("Eva", 7)
`,
    'utf8'
  )
  const rp = await s.runForm()
  const chart = run(rp, 'cht')
  await expect(chart).toContainText('Vendas 2026')
  await expect(chart.locator('rect[data-point]')).toHaveCount(4)
  await chart.locator('rect[data-point="1"]').click()
  await expect(run(rp, 'out')).toHaveText('ponto 1 Bruno=25.5')
  await chart.locator('.chart-legend g').nth(2).click()
  await expect(run(rp, 'out')).toHaveText('legenda Carla')

  await run(rp, 'btn').locator('button').click()
  // Rosca: só valores positivos viram fatias (Ana, Bruno, Eva); a legenda continua listando todos.
  await expect(chart.locator('path[data-point]')).toHaveCount(3)
  await expect(chart.locator('.chart-legend g')).toHaveCount(5)
  await chart.locator('path[data-point]').first().click()
  await expect(run(rp, 'out')).toContainText('ponto 0 Ana=10')
  await expect(s.page.locator('.console-line.error')).toHaveCount(0)
})

test('PropertyGrid na execução: editar com o tipo certo, somente leitura, e o código lê e altera', async () => {
  await s.start()
  await add('PropertyGrid', 'pg', '10', '10')
  await add('Label', 'out', '10', '220')
  await add('Button', 'btn', '10', '260')
  await writeFile(
    join(s.dir, 'Main.py'),
    `
@form.pg.on_change
def mudou(ev):
    form.out.text = "mudou " + ev.property + "=" + repr(ev.value) + " tipo=" + type(ev.value).__name__

@form.pg.on_property_select
def escolheu(ev):
    form.out.text = "escolheu " + ev.property

@form.btn.on_click
def clicou():
    form.pg.set_value("Largura", 800)
    form.pg.set_value("Novo", True)
    form.out.text = str(form.pg.get_properties())
`,
    'utf8'
  )
  const rp = await s.runForm()
  const grid = run(rp, 'pg')

  await grid.getByLabel('Nome').fill('Outro app')
  await grid.getByLabel('Nome').press('Enter')
  await expect(run(rp, 'out')).toHaveText("mudou Nome='Outro app' tipo=str")
  await grid.getByLabel('Largura').fill('1024')
  await grid.getByLabel('Largura').press('Enter')
  await expect(run(rp, 'out')).toHaveText('mudou Largura=1024 tipo=int') // continua número
  await grid.getByLabel('Largura').fill('') // vazio não é número: volta ao valor anterior
  await grid.getByLabel('Largura').press('Enter')
  await expect(grid.getByLabel('Largura')).toHaveValue('1024')
  await grid.getByLabel('Ativo').uncheck()
  await expect(run(rp, 'out')).toHaveText('mudou Ativo=False tipo=bool')
  await grid.getByText('Nome', { exact: true }).click()
  await expect(run(rp, 'out')).toHaveText('escolheu Nome')

  await run(rp, 'btn').locator('button').click()
  await expect(run(rp, 'out')).toContainText("'Largura': 800")
  await expect(run(rp, 'out')).toContainText("'Novo': True")
  await expect(grid.getByLabel('Novo')).toBeChecked() // a propriedade nova aparece
  await expect(s.page.locator('.console-line.error')).toHaveCount(0)
})

test('PropertyGrid somente leitura não deixa editar', async () => {
  await s.start()
  await add('PropertyGrid', 'pg', '10', '10')
  await s.prop('readOnly').check()
  const rp = await s.runForm()
  await expect(run(rp, 'pg').getByLabel('Nome')).toHaveAttribute('readonly', '')
  await expect(run(rp, 'pg').getByLabel('Ativo')).toBeDisabled()
})
