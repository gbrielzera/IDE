import { test, expect, type Page } from '@playwright/test'
import { readFile, writeFile } from 'node:fs/promises'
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

test('DataGrid, ListView e LogViewer entram pela paleta, são desenhados e salvos', async () => {
  await s.start()
  for (const t of ['DataGrid', 'ListView', 'LogViewer']) await add(t, `c${t}`, '20', t === 'DataGrid' ? '20' : t === 'ListView' ? '260' : '460')
  for (const t of ['DataGrid', 'ListView', 'LogViewer']) await expect(s.node(`c${t}`)).toBeVisible()
  await expect(s.page.locator('.cmp-unknown')).toHaveCount(0)
  await expect(s.node('cDataGrid')).toContainText('Coluna 1')
  await expect(s.node('cListView')).toContainText('detalhe do primeiro')
  await expect(s.node('cLogViewer')).toContainText('Mensagem de exemplo')
  await expect(s.page.locator('.palette-category', { hasText: 'Dados' })).toBeVisible()
  await s.page.keyboard.press('Control+s')
  await expect(s.page.locator('.statusbar')).not.toContainText('não salvo')
  await expect(s.page.locator('.console-line.error')).toHaveCount(0)
})

test('DataGrid: ordenar, filtrar, paginar, selecionar, editar e exportar CSV', async () => {
  await s.start()
  await add('DataGrid', 'dg', '10', '10')
  await s.setField('width', '440')
  await s.setField('height', '260')
  await s.prop('filterable').check()
  await s.prop('pagination').check()
  await s.setField('pageSize', '3')
  await s.prop('editable').check()
  await s.prop('selectionMode').selectOption('multiple')
  await add('Label', 'out', '10', '290')
  await add('Button', 'btn', '10', '330')
  const csv = join(s.dir, 'saida.csv').replace(/\\/g, '/')
  await writeFile(
    join(s.dir, 'Main.py'),
    `
log = []

def say(t):
    log.append(t)
    form.out.text = " | ".join(log)

@form.on_load
def inicio():
    form.dg.columns = ["Nome", "Idade"]
    form.dg.set_data([["Bruno", 27], ["ana", 31], ["Carla", None], ["Davi", 5], ["Érica", 100], ["bia", 40]])

@form.dg.on_sort
def ordenou(ev):
    say("sort " + str(ev.column) + (" desc" if ev.descending else " asc"))

@form.dg.on_selection_change
def selecionou(ev):
    say("sel " + str(ev.indexes))

@form.dg.on_cell_edit
def editou(ev):
    say("edit " + str(ev.row) + "," + str(ev.column) + "=" + str(ev.value))

@form.dg.on_page_change
def pagina(ev):
    say("pag " + str(ev.page))

@form.dg.on_row_double_click
def duplo(ev):
    say("duplo " + ev.row[0])

@form.btn.on_click
def exportar():
    n = form.dg.export_csv("${csv}")
    say("exportou " + str(n) + " selecionadas=" + str(form.dg.get_selected_rows()))
`,
    'utf8'
  )
  const rp = await s.runForm()
  const grid = run(rp, 'dg')
  const names = () => grid.locator('tbody tr td:first-child').allTextContents()

  await expect.poll(names).toEqual(['Bruno', 'ana', 'Carla']) // 1ª página, 3 por página, na ordem dos dados
  await expect(rp.getByTestId('pager-dg')).toHaveText('Página 1 de 2 · 6 linhas')

  // Ordenar clicando no cabeçalho: crescente, decrescente, sem ordem.
  await grid.getByRole('columnheader', { name: 'Nome' }).first().click()
  expect(await names()).toEqual(['ana', 'bia', 'Bruno']) // sem diferenciar maiúsculas
  await expect(run(rp, 'out')).toContainText('sort 0 asc')
  await grid.getByRole('columnheader', { name: /Nome/ }).first().click()
  expect(await names()).toEqual(['Érica', 'Davi', 'Carla'])
  await grid.getByRole('columnheader', { name: /Nome/ }).first().click()
  expect(await names()).toEqual(['Bruno', 'ana', 'Carla']) // voltou à ordem dos dados
  await grid.getByRole('columnheader', { name: 'Idade' }).first().click()
  expect(await names()).toEqual(['Davi', 'Bruno', 'ana']) // 5, 27, 31 (vazio vai para o fim)

  // Páginas.
  await grid.getByRole('button', { name: 'Próxima página' }).click()
  expect(await names()).toEqual(['bia', 'Érica', 'Carla'])
  await expect(run(rp, 'out')).toContainText('pag 1')
  await expect(grid.getByRole('button', { name: 'Próxima página' })).toBeDisabled()

  // Filtro: volta à 1ª página e mostra só o que contém o texto.
  await grid.getByLabel('Filtrar Nome').fill('A')
  await expect(rp.getByTestId('pager-dg')).toHaveText('Página 1 de 2 · 5 linhas') // ana, bia, Carla, Davi, Érica
  expect(await names()).toEqual(['Davi', 'ana', 'bia']) // 3 por página, ainda ordenado pela Idade
  await grid.getByLabel('Filtrar Nome').fill('')

  // Seleção múltipla com Ctrl; o código recebe os números nos dados (não os da tela).
  await expect(rp.getByTestId('pager-dg')).toHaveText('Página 1 de 2 · 6 linhas') // sem filtro, de volta à 1ª página
  await grid.locator('tbody tr', { hasText: 'Davi' }).click()
  await grid.locator('tbody tr', { hasText: 'Bruno' }).click({ modifiers: ['Control'] })
  await expect(run(rp, 'out')).toContainText('sel [0, 3]')
  await expect(grid.locator('tbody tr.on')).toHaveCount(2)

  // Editar uma célula (dois cliques): números continuam números.
  await grid.locator('tbody tr', { hasText: 'Davi' }).locator('td').nth(1).dblclick()
  await grid.locator('.r-cell-edit').fill('6')
  await grid.locator('.r-cell-edit').press('Enter')
  await expect(run(rp, 'out')).toContainText('edit 3,1=6')
  await expect(grid.locator('tbody tr', { hasText: 'Davi' }).locator('td').nth(1)).toHaveText('6')
  await grid.locator('tbody tr', { hasText: 'ana' }).dblclick()
  await expect(run(rp, 'out')).toContainText('duplo ana')

  // Exportar CSV: o que está visível (com a ordem escolhida).
  await run(rp, 'btn').locator('button').click()
  await expect(run(rp, 'out')).toContainText('exportou 6 selecionadas=[1]')
  const lines = (await readFile(csv, 'utf8')).replace(/^﻿/, '').split(/\r?\n/).filter(Boolean)
  expect(lines[0]).toBe('Nome;Idade')
  expect(lines.slice(1, 3)).toEqual(['Davi;6', 'Bruno;27']) // ordenado por Idade crescente, com a edição
  expect(lines[lines.length - 1]).toBe('Carla;') // vazio no fim
  await expect(s.page.locator('.console-line.error')).toHaveCount(0)
})

test('ListView: itens com título e detalhe, seleção única e múltipla, duplo clique', async () => {
  await s.start()
  await add('ListView', 'lv', '10', '10')
  await s.prop('selectionMode').selectOption('multiple')
  await add('Label', 'out', '10', '240')
  await writeFile(
    join(s.dir, 'Main.py'),
    `
@form.on_load
def inicio():
    form.lv.set_items(["Ana | gerente", "Bruno | analista", "Carla"])

@form.lv.on_change
def mudou(ev):
    form.out.text = "sel=" + str(ev.indexes) + " ultimo=" + ev.value.split("|")[0].strip()

@form.lv.on_double_click
def duplo(ev):
    form.out.text = "duplo " + str(ev.index)
`,
    'utf8'
  )
  const rp = await s.runForm()
  const lv = run(rp, 'lv')
  await expect(lv.locator('.r-lv-item')).toHaveCount(3)
  await expect(lv.locator('.r-lv-detail')).toHaveText(['gerente', 'analista'])
  await lv.locator('.r-lv-item').nth(0).click()
  await expect(run(rp, 'out')).toHaveText('sel=[0] ultimo=Ana')
  await lv.locator('.r-lv-item').nth(2).click({ modifiers: ['Control'] })
  await expect(run(rp, 'out')).toHaveText('sel=[0, 2] ultimo=Carla')
  await lv.locator('.r-lv-item').nth(1).dblclick()
  await expect(run(rp, 'out')).toContainText('duplo 1')
  await expect(s.page.locator('.console-line.error')).toHaveCount(0)
})

test('LogViewer: mensagens com hora e nível, filtro, clique, exportar e rolar até o fim', async () => {
  await s.start()
  await add('LogViewer', 'lg', '10', '10')
  await s.setField('height', '120')
  await add('Label', 'out', '10', '160')
  await add('Button', 'btn', '10', '200')
  const arquivo = join(s.dir, 'log.txt').replace(/\\/g, '/')
  await writeFile(
    join(s.dir, 'Main.py'),
    `
@form.on_load
def inicio():
    form.lg.info("importação iniciada")
    form.lg.warning("linha 3 sem telefone")
    form.lg.error("falhou a linha 7")
    for i in range(30):
        form.lg.info("linha " + str(i))

@form.lg.on_entry_click
def clicou(ev):
    form.out.text = "clicou " + str(ev.index) + " " + ev.level

@form.btn.on_click
def salvar():
    form.out.text = "gravou " + str(form.lg.export("${arquivo}"))
`,
    'utf8'
  )
  const rp = await s.runForm()
  const lg = run(rp, 'lg')
  await expect(lg.locator('.r-log-line')).toHaveCount(33)
  await expect(lg.locator('.r-log-line.error')).toContainText('falhou a linha 7')
  await expect(lg.locator('.r-log-time').first()).toHaveText(/^\d{2}:\d{2}:\d{2}$/)
  // Rolou sozinho até a última mensagem.
  await expect.poll(() => lg.locator('.r-log-body').evaluate((e) => e.scrollHeight - e.scrollTop - e.clientHeight)).toBeLessThan(4)

  await lg.getByRole('combobox').selectOption('warning')
  await expect(lg.locator('.r-log-line')).toHaveCount(2) // aviso e erro
  await lg.locator('.r-log-line.error').click()
  await expect(run(rp, 'out')).toHaveText('clicou 2 error') // o índice é o da lista completa
  await lg.getByRole('combobox').selectOption('all')

  await run(rp, 'btn').locator('button').click()
  await expect(run(rp, 'out')).toHaveText('gravou 33')
  const text = await readFile(arquivo, 'utf8')
  expect(text).toContain('[ERROR] falhou a linha 7')
  expect(text.trim().split('\n')).toHaveLength(33)
  await expect(s.page.locator('.console-line.error')).toHaveCount(0)
})
