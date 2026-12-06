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

test('key_down, key_up, submit e mouse_enter/mouse_leave', async () => {
  await s.start()
  await add('TextField', 'txt', '10', '10')
  await add('TextArea', 'area', '10', '60')
  await add('Label', 'out', '10', '200')
  await writeFile(
    join(s.dir, 'Main.py'),
    `
log = []

def say(t):
    log.append(t)
    form.out.text = " ".join(log)

@form.txt.on_key_down
def kd(ev):
    say("kd:" + ev.key + ("+ctrl" if ev.ctrl else ""))

@form.txt.on_key_up
def ku(ev):
    say("ku:" + ev.key)

@form.txt.on_submit
def sub(ev):
    say("sub:" + ev.value)

@form.area.on_key_down
def kda(ev):
    say("area:" + ev.key)

@form.area.on_mouse_enter
def me():
    say("entrou")

@form.area.on_mouse_leave
def ml():
    say("saiu")
`,
    'utf8'
  )
  const rp = await s.runForm()
  const txt = run(rp, 'txt').locator('input')
  await txt.click()
  await rp.keyboard.type('a')
  await rp.keyboard.press('Enter')
  await expect(run(rp, 'out')).toContainText('kd:a ku:a kd:Enter sub:a')
  await run(rp, 'area').locator('textarea').click() // entra com o mouse
  await rp.keyboard.press('Enter') // Enter no TextArea não é submit
  await expect(run(rp, 'out')).toContainText('entrou')
  await expect(run(rp, 'out')).toContainText('area:Enter')
  await expect(run(rp, 'out')).not.toContainText('sub:a kd:Enter sub')
  await rp.mouse.move(700, 5)
  await expect(run(rp, 'out')).toContainText('saiu')
})

test('MaskedField com maskCharacter e ListView com item_action (Enter)', async () => {
  await s.start()
  await add('MaskedField', 'mk', '10', '10')
  await s.setField('mask', '###-##')
  await s.setField('maskCharacter', '•')
  await add('ListView', 'lv', '10', '60')
  await add('Label', 'out', '10', '260')
  await writeFile(
    join(s.dir, 'Main.py'),
    `
@form.on_load
def inicio():
    form.lv.set_items(["Um", "Dois", "Três"])

@form.lv.on_item_action
def acao(ev):
    form.out.text = "acao:" + str(ev.index) + ":" + ev.value
`,
    'utf8'
  )
  const rp = await s.runForm()
  await expect(run(rp, 'mk').locator('input')).toHaveAttribute('placeholder', '•••-••')
  await run(rp, 'lv').getByText('Dois').click()
  await rp.keyboard.press('Enter')
  await expect(run(rp, 'out')).toContainText('acao:1:Dois')
})

test('Chart.export_image grava um PNG dentro do projeto e recusa sair dele', async () => {
  await s.start()
  await add('Chart', 'ch', '10', '10')
  await add('Label', 'out', '10', '300')
  await writeFile(
    join(s.dir, 'Main.py'),
    `
@form.on_load
def inicio():
    form.ch.set_data([["A", 3], ["B", 5]])
    form.ch.export_image("saida/grafico.png")

@form.ch.on_error
def falhou(ev):
    form.out.text = "erro:" + ev.message
`,
    'utf8'
  )
  const rp = await s.runForm()
  await expect.poll(async () => (await readFile(join(s.dir, 'saida', 'grafico.png')).catch(() => Buffer.alloc(0))).subarray(1, 4).toString()).toBe('PNG')
  await writeFile(
    join(s.dir, 'Main.py'),
    `
@form.on_load
def inicio():
    form.ch.set_data([["A", 3]])
    form.ch.export_image("../fora.png")

@form.ch.on_error
def falhou(ev):
    form.out.text = "erro:" + ev.message
`,
    'utf8'
  )
  const rp2 = await s.runForm()
  await expect(run(rp2, 'out')).toContainText('erro:', { timeout: 15000 })
})
