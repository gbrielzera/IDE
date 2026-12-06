import { test, expect, type Page } from '@playwright/test'
import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { Studio } from './helpers'

const s = new Studio()

test.afterEach(async () => {
  await s.stop()
})

const run = (page: Page, id: string) => page.locator(`[data-run-id="${id}"]`)
const err = (page: Page, id: string) => page.getByTestId(`error-${id}`)

async function add(type: string, id: string, x: string, y: string): Promise<void> {
  await s.palette(type).dblclick()
  await s.setField('id', id)
  await s.setField('x', x)
  await s.setField('y', y)
}

test('o painel mostra as propriedades de validação; o código tem validate(), is_valid() e o resto', async () => {
  await s.start()
  await add('TextField', 'txtEmail', '20', '20')
  for (const key of ['required', 'minLength', 'maxLength', 'validation', 'pattern', 'errorMessage', 'validateOnChange', 'validateOnBlur'])
    await expect(s.prop(key)).toBeVisible()
  await expect(s.prop('validateOnBlur')).toBeChecked() // ligado por padrão
  await add('Button', 'btn', '20', '80')
  await expect(s.page.locator('[data-testid="prop-required"]')).toHaveCount(0) // botão não valida

  await s.page.getByTestId('tab-code-Main').click()
  await s.page.locator('.monaco-editor .view-line').first().waitFor()
  await s.focusEditor()
  await s.page.keyboard.press('Control+End')
  await s.page.keyboard.type('\nform.txtEmail.val', { delay: 15 })
  await s.page.waitForTimeout(400)
  expect((await s.suggestionLabels()).join('|')).toContain('validate')
  await s.page.keyboard.press('Escape')
  await s.page.keyboard.type('\nform.vali', { delay: 15 })
  await s.page.waitForTimeout(400)
  expect((await s.suggestionLabels()).join('|')).toContain('validate') // form.validate()
  await s.page.keyboard.press('Escape')
  // Com o código completo, validate/is_valid/clear_errors não são avisados como "ID inexistente".
  await s.page.keyboard.press('Control+a')
  await s.pasteInEditor('ok = form.validate() and form.is_valid() and form.txtEmail.is_valid()\nform.clear_errors()\nform.txtEmail.set_error("x")')
  await s.page.waitForTimeout(600)
  await expect(s.page.locator('.monaco-editor .squiggly-warning')).toHaveCount(0)
  await s.pasteInEditor('\nform.nao_existe()')
  await expect(s.page.locator('.monaco-editor .squiggly-warning').first()).toBeVisible() // o aviso continua valendo para o que não existe
})

test('validação ao sair do campo e a cada mudança, com a mensagem junto do campo', async () => {
  await s.start()
  await add('TextField', 'txtEmail', '20', '20')
  await s.prop('required').check()
  await s.prop('validation').selectOption('email')
  await s.setField('errorMessage', 'Esse e-mail não serve')
  await add('TextField', 'txtNome', '20', '100')
  await s.prop('required').check()
  await s.prop('validateOnChange').check()
  await s.prop('minLength').fill('3')
  await s.prop('minLength').press('Enter')
  await add('TextField', 'txtLivre', '20', '180')

  const rp = await s.runForm()
  const email = run(rp, 'txtEmail').locator('input')
  await email.focus()
  await run(rp, 'txtLivre').locator('input').focus() // saiu do campo vazio
  await expect(err(rp, 'txtEmail')).toHaveText('Esse e-mail não serve') // mensagem própria
  await email.fill('ana@')
  await run(rp, 'txtLivre').locator('input').focus()
  await expect(err(rp, 'txtEmail')).toBeVisible()
  await email.fill('ana@exemplo.com')
  await run(rp, 'txtLivre').locator('input').focus()
  await expect(err(rp, 'txtEmail')).toHaveCount(0) // passou: o erro some

  // A cada mudança: sem precisar sair do campo.
  const nome = run(rp, 'txtNome').locator('input')
  await nome.fill('ab')
  await expect(err(rp, 'txtNome')).toHaveText('Digite pelo menos 3 caracteres.')
  await nome.fill('abc')
  await expect(err(rp, 'txtNome')).toHaveCount(0)

  // Campo opcional e vazio não mostra erro nenhum.
  await run(rp, 'txtLivre').locator('input').focus()
  await email.focus()
  await expect(err(rp, 'txtLivre')).toHaveCount(0)
})

test('form.validate() no botão: mostra os erros, leva o foco ao primeiro e o evento invalid chega ao código', async () => {
  await s.start()
  await add('TextField', 'txtNome', '20', '20')
  await s.prop('required').check()
  await s.prop('validateOnBlur').uncheck()
  await add('TextField', 'txtEmail', '20', '100')
  await s.prop('validation').selectOption('email')
  await s.prop('validateOnBlur').uncheck()
  await add('CheckBox', 'chkAceito', '20', '180')
  await s.prop('required').check()
  await add('Label', 'out', '20', '240')
  await add('Button', 'btn', '20', '280')
  await writeFile(
    join(s.dir, 'Main.py'),
    `
motivos = []

@form.txtNome.on_invalid
def nome_ruim(ev):
    motivos.append("nome: " + ev.message)

@form.btn.on_click
def enviar():
    if form.validate():
        form.out.text = "enviado!"
    else:
        form.out.text = " / ".join(motivos)
`,
    'utf8'
  )
  const rp = await s.runForm()
  await run(rp, 'txtEmail').locator('input').fill('errado')
  await run(rp, 'btn').locator('button').click()

  await expect(err(rp, 'txtNome')).toHaveText('Este campo é obrigatório.')
  await expect(err(rp, 'txtEmail')).toHaveText('Digite um e-mail válido.')
  await expect(err(rp, 'chkAceito')).toHaveText('Marque esta opção para continuar.')
  await expect(run(rp, 'out')).toContainText('nome: Este campo é obrigatório.')
  await expect.poll(() => rp.evaluate(() => document.activeElement?.closest('[data-run-id]')?.getAttribute('data-run-id'))).toBe('txtNome') // foco no primeiro com erro

  // Corrige tudo e envia.
  await run(rp, 'txtNome').locator('input').fill('Ana')
  await run(rp, 'txtEmail').locator('input').fill('ana@exemplo.com')
  await run(rp, 'chkAceito').locator('input').check()
  await run(rp, 'btn').locator('button').click()
  await expect(run(rp, 'out')).toHaveText('enviado!')
  await expect(rp.locator('.r-error')).toHaveCount(0)
  await expect(s.page.locator('.console-line.error')).toHaveCount(0)
})

test('padrão (expressão regular) e padrão inválido: nunca travam a execução', async () => {
  await s.start()
  await add('TextField', 'txtPlaca', '20', '20')
  await s.setField('pattern', '[A-Z]{3}-\\d{4}')
  await s.prop('validateOnChange').check()
  await add('TextField', 'txtRuim', '20', '100')
  await s.setField('pattern', '(')
  await s.prop('validateOnChange').check()
  const rp = await s.runForm()
  const placa = run(rp, 'txtPlaca').locator('input')
  await placa.fill('abc-1234')
  await expect(err(rp, 'txtPlaca')).toHaveText('O formato não é o esperado.')
  await placa.fill('ABC-1234')
  await expect(err(rp, 'txtPlaca')).toHaveCount(0)
  await run(rp, 'txtRuim').locator('input').fill('x')
  await expect(err(rp, 'txtRuim')).toContainText('inválido')
  await expect(s.page.locator('.console-line.error')).toHaveCount(0) // padrão ruim vira mensagem no campo, não erro de execução
})
