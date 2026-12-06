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

async function dropInto(container: string, type: string, dx: number, dy: number): Promise<void> {
  const surface = (await s.surface.boundingBox())!
  const box = (await s.node(container).boundingBox())!
  await s.dropFrom(type, s.surface, { x: box.x - surface.x + dx, y: box.y - surface.y + dy })
}

test('Accordion no editor: cabeçalhos selecionam a seção; cada seção tem seus filhos', async () => {
  await s.start()
  await add('Accordion', 'acd', '20', '20')
  await s.setField('width', '320')
  await s.setField('height', '300')
  await expect(s.node('acd').locator('.cmp-acc-head')).toHaveCount(3)

  await dropInto('acd', 'Button', 40, 50) // seção 1 (em edição): abaixo do 1º cabeçalho
  await expect(s.childOf('acd', 'button1')).toHaveCount(1)
  await s.node('acd').locator('.cmp-acc-head').nth(1).click() // edita a seção 2
  await expect(s.childOf('acd', 'button1')).toHaveCount(0) // os filhos da seção 1 saem de cena
  await dropInto('acd', 'Label', 40, 90)
  await expect(s.childOf('acd', 'label1')).toHaveCount(1)
  await s.node('acd').locator('.cmp-acc-head').nth(0).click()
  await expect(s.childOf('acd', 'button1')).toHaveCount(1)
  await expect(s.childOf('acd', 'label1')).toHaveCount(0)

  // O conteúdo da seção em edição fica logo abaixo do cabeçalho dela.
  const head = (await s.node('acd').locator('.cmp-acc-head').nth(0).boundingBox())!
  const kid = (await s.childOf('acd', 'button1').boundingBox())!
  expect(kid.y).toBeGreaterThanOrEqual(head.y + head.height - 1)

  await s.page.keyboard.press('Control+s')
  await expect(s.page.locator('.statusbar')).not.toContainText('não salvo')
  const saved = JSON.parse(await readFile(join(s.dir, 'Main.form.json'), 'utf8')) as { children: Array<{ children: Array<{ id: string; tab: number }> }> }
  expect(saved.children[0].children.map((c) => [c.id, c.tab])).toEqual([['button1', 0], ['label1', 1]])
})

test('Accordion na execução: abre e fecha seções, uma por vez ou várias, com eventos e métodos', async () => {
  await s.start()
  await add('Accordion', 'acd', '20', '20')
  await s.setField('width', '320')
  await s.setField('height', '330')
  await dropInto('acd', 'Button', 40, 50)
  await s.setField('id', 'btnA')
  await s.node('acd').locator('.cmp-acc-head').nth(1).click()
  await dropInto('acd', 'Label', 40, 90)
  await s.setField('id', 'lblB')
  await s.setField('text', 'conteúdo B')
  await add('Label', 'out', '20', '380')
  await add('Button', 'btn', '200', '380')
  await writeFile(
    join(s.dir, 'Main.py'),
    `
log = []

def say(t):
    log.append(t)
    form.out.text = " | ".join(log)

@form.acd.on_expand
def abriu(ev):
    say("abriu " + ev.value)

@form.acd.on_collapse
def fechou(ev):
    say("fechou " + ev.value)

@form.btn.on_click
def clicou():
    form.acd.expand(2)
    say("abertas " + str(form.acd.expanded_indexes))
`,
    'utf8'
  )
  const rp = await s.runForm()
  const head = (i: number) => run(rp, 'acd').locator('.r-acc-head').nth(i)

  // Começa com a primeira aberta: o filho da seção 1 aparece, o da 2 não.
  await expect(run(rp, 'btnA')).toBeVisible()
  await expect(run(rp, 'lblB')).toHaveCount(0)
  await expect(head(0)).toHaveAttribute('aria-expanded', 'true')

  // Abrir a seção 2 fecha a 1 (uma por vez) e o conteúdo dela aparece abaixo do cabeçalho.
  await head(1).click()
  await expect(run(rp, 'lblB')).toBeVisible()
  await expect(run(rp, 'btnA')).toHaveCount(0)
  await expect(run(rp, 'out')).toContainText('abriu Seção 2')
  const h1 = (await head(1).boundingBox())!
  const lbl = (await run(rp, 'lblB').boundingBox())!
  expect(lbl.y).toBeGreaterThanOrEqual(h1.y + h1.height - 1)
  expect(lbl.y).toBeLessThan(h1.y + h1.height + 100)

  // Fechar.
  await head(1).click()
  await expect(run(rp, 'lblB')).toHaveCount(0)
  await expect(run(rp, 'out')).toContainText('fechou Seção 2')

  // O script abre a seção 3.
  await run(rp, 'btn').locator('button').click()
  await expect(head(2)).toHaveAttribute('aria-expanded', 'true')
  await expect(run(rp, 'out')).toContainText('abertas [2]')
  await expect(s.page.locator('.console-line.error')).toHaveCount(0)
})

test('Accordion permitindo várias abertas: as de cima empurram as de baixo', async () => {
  await s.start()
  await add('Accordion', 'acd', '20', '20')
  await s.setField('width', '320')
  await s.setField('height', '400')
  await s.prop('allowMultiple').check()
  await s.prop('defaultExpanded').selectOption('all')
  const rp = await s.runForm()
  const heads = run(rp, 'acd').locator('.r-acc-head')
  for (let i = 0; i < 3; i++) await expect(heads.nth(i)).toHaveAttribute('aria-expanded', 'true')
  const tops = await heads.evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().top)))
  expect(tops[1] - tops[0]).toBe(128) // cabeçalho 28 + seção aberta 100
  expect(tops[2] - tops[1]).toBe(128)
  await heads.nth(0).click()
  const after = await heads.evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().top)))
  expect(after[1] - after[0]).toBe(28) // fechou a 1ª: a 2ª sobe
})

test('ScrollArea: o editor rola o conteúdo grande, e a execução rola e avisa o código', async () => {
  await s.start()
  await add('ScrollArea', 'scr', '20', '20')
  await s.setField('width', '240')
  await s.setField('height', '160')
  await s.setField('contentWidth', '300')
  await s.setField('contentHeight', '700')
  // O filho pode ficar lá embaixo, fora da parte visível (o conteúdo é maior que a janela).
  await dropInto('scr', 'Button', 30, 40)
  await s.setField('id', 'btnFundo')
  await s.setField('y', '600')
  const view = s.page.getByTestId('scroll-scr')
  expect(await view.evaluate((e) => e.scrollHeight)).toBeGreaterThanOrEqual(700)
  expect(await view.evaluate((e) => e.clientHeight)).toBeLessThan(300)
  await expect(s.page.locator('[data-node-id="scr"] [data-node-id="btnFundo"]')).toHaveCount(1) // dentro da área rolável

  await add('Label', 'out', '20', '240')
  await add('Button', 'btnBaixo', '20', '300')
  await add('Button', 'btnTopo', '140', '300')
  await writeFile(
    join(s.dir, 'Main.py'),
    `
@form.scr.on_scroll
def rolou(ev):
    form.out.text = "y=" + str(ev.y) + " lido=" + str(form.scr.scroll_y)

@form.btnBaixo.on_click
def baixo():
    form.scr.scroll_to_bottom()

@form.btnTopo.on_click
def topo():
    form.scr.scroll_to(0, 0)
`,
    'utf8'
  )
  const rp = await s.runForm()
  const area = rp.locator('[data-scroll-id="scr"]')
  expect(await area.evaluate((e) => e.scrollTop)).toBe(0)
  expect(await area.evaluate((e) => e.scrollHeight)).toBeGreaterThanOrEqual(700)

  await run(rp, 'btnBaixo').locator('button').click()
  await expect.poll(() => area.evaluate((e) => e.scrollTop)).toBeGreaterThan(400) // foi até o fim
  await expect(run(rp, 'out')).toContainText('y=')
  const y = await area.evaluate((e) => Math.round(e.scrollTop))
  await expect(run(rp, 'out')).toContainText(`y=${y} lido=${y}`) // o código lê a posição certa

  await run(rp, 'btnTopo').locator('button').click()
  await expect.poll(() => area.evaluate((e) => e.scrollTop)).toBe(0)
  // Rolar com o mouse também avisa.
  await area.hover()
  await rp.mouse.wheel(0, 200)
  await expect(run(rp, 'out')).toContainText('y=')
  await expect(s.page.locator('.console-line.error')).toHaveCount(0)
})
