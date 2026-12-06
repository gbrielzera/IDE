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

test('input a cada tecla, change só ao terminar, focus e blur; o autocompletar oferece os eventos novos', async () => {
  await s.start()
  await add('TextField', 'txt', '20', '20')
  await add('TextField', 'outro', '20', '70')
  await add('Label', 'log', '20', '130')
  await writeFile(
    join(s.dir, 'Main.py'),
    `
eventos = []

def anota(texto):
    eventos.append(texto)
    form.log.text = " | ".join(eventos)

@form.txt.on_focus
def entrou():
    anota("focus")

@form.txt.on_input
def tecla(ev):
    anota("input:" + ev.value)

@form.txt.on_change
def terminou(ev):
    anota("change:" + ev.value)

@form.txt.on_blur
def saiu():
    anota("blur")
`,
    'utf8'
  )
  const rp = await s.runForm()
  const txt = run(rp, 'txt').locator('input')
  const log = run(rp, 'log')

  await txt.click()
  await expect(log).toHaveText('focus')
  await txt.pressSequentially('ab')
  await expect(log).toHaveText('focus | input:a | input:ab') // input a cada tecla, change ainda não
  await run(rp, 'outro').locator('input').click() // sai do campo
  await expect(log).toHaveText('focus | input:a | input:ab | change:ab | blur') // change antes de blur

  // Voltar e sair sem mudar nada: não há change (só focus e blur).
  await txt.click()
  await run(rp, 'outro').locator('input').click()
  await expect(log).toHaveText('focus | input:a | input:ab | change:ab | blur | focus | blur')

  // Enter também termina a edição, e uma vez só: sair depois não repete o change.
  await txt.click()
  await txt.press('End')
  await txt.pressSequentially('c')
  await txt.press('Enter')
  await expect(log).toContainText('change:abc')
  await run(rp, 'outro').locator('input').click()
  expect(((await log.textContent()) ?? '').match(/change:abc/g)).toHaveLength(1)
  await expect(s.page.locator('.console-line.error')).toHaveCount(0)
})

test('Slider e NumericField: input durante a edição, change ao confirmar; botões também avisam focus e blur', async () => {
  await s.start()
  await add('Slider', 'sld', '20', '20')
  await add('NumericField', 'num', '20', '70')
  await add('Button', 'btn', '20', '120')
  await add('Label', 'log', '20', '180')
  await writeFile(
    join(s.dir, 'Main.py'),
    `
eventos = []

def anota(texto):
    eventos.append(texto)
    form.log.text = " | ".join(eventos)

@form.sld.on_input
def passo(ev):
    anota("s-input:" + str(ev.value))

@form.sld.on_change
def solto(ev):
    anota("s-change:" + str(ev.value))

@form.num.on_input
def digitando(ev):
    anota("n-input:" + str(ev.value))

@form.num.on_change
def confirmou(ev):
    anota("n-change:" + str(ev.value))

@form.btn.on_focus
def b1():
    anota("btn-focus")

@form.btn.on_blur
def b2():
    anota("btn-blur")
`,
    'utf8'
  )
  const rp = await s.runForm()
  const log = run(rp, 'log')

  const slider = run(rp, 'sld').locator('input')
  await slider.focus()
  await slider.press('ArrowRight')
  await expect(log).toContainText('s-input:51')
  await expect(log).toContainText('s-change:51') // o teclado confirma a cada passo

  const num = run(rp, 'num').locator('input')
  await num.click()
  await num.fill('7')
  await expect(log).toContainText('n-input:7')
  await expect(log).not.toContainText('n-change')
  await num.press('Enter')
  await expect(log).toContainText('n-change:7')

  await run(rp, 'btn').locator('button').focus()
  await expect(log).toContainText('btn-focus')
  await num.focus()
  await expect(log).toContainText('btn-blur')
  await expect(s.page.locator('.console-line.error')).toHaveCount(0)
})

test('a validação a cada mudança agora acompanha o input; ao sair do campo vale o blur', async () => {
  await s.start()
  await add('TextField', 'txt', '20', '20')
  await s.prop('required').check()
  await s.prop('minLength').fill('3')
  await s.prop('minLength').press('Enter')
  await s.prop('validateOnChange').check()
  await s.prop('validateOnBlur').uncheck()
  const rp = await s.runForm()
  const txt = run(rp, 'txt').locator('input')
  await txt.pressSequentially('ab')
  await expect(rp.getByTestId('error-txt')).toHaveText('Digite pelo menos 3 caracteres.') // sem sair do campo
  await txt.pressSequentially('c')
  await expect(rp.getByTestId('error-txt')).toHaveCount(0)
})

test('o painel e o autocompletar mostram on_input, on_focus e on_blur', async () => {
  await s.start()
  await add('TextField', 'txtA', '20', '20')
  await s.page.getByTestId('tab-code-Main').click()
  await s.page.locator('.monaco-editor .view-line').first().waitFor()
  await s.focusEditor()
  await s.page.keyboard.press('Control+End')
  for (const [typed, word] of [['\n@form.txtA.on_in', 'on_input'], ['\n@form.txtA.on_fo', 'on_focus'], ['\n@form.txtA.on_bl', 'on_blur']] as const) {
    await s.page.keyboard.type(typed, { delay: 15 })
    await s.page.waitForTimeout(400)
    expect((await s.suggestionLabels()).join('|')).toContain(word)
    await s.page.keyboard.press('Escape')
  }
})
