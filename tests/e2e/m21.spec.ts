import { test, expect, type Page } from '@playwright/test'
import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { Studio } from './helpers'
import { makePdf } from './media'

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

test('PdfViewer abre um PDF, navega pelas páginas e informa o total ao código', async () => {
  await s.start()
  await writeFile(join(s.dir, 'doc.pdf'), makePdf(3))
  await add('PdfViewer', 'pdf', '10', '10')
  await s.setField('source', 'doc.pdf')
  await add('Label', 'out', '10', '330')
  await add('Button', 'btnNext', '10', '360')
  await writeFile(
    join(s.dir, 'Main.py'),
    `
@form.pdf.on_load
def carregou(ev):
    form.out.text = "paginas=" + str(ev.pages) + " total=" + str(form.pdf.get_page_count())

@form.pdf.on_page_change
def mudou(ev):
    form.out.text = "pagina=" + str(ev.page)

@form.btnNext.on_click
def prox():
    form.pdf.next_page()
`,
    'utf8'
  )
  const rp = await s.runForm()
  await expect(run(rp, 'out')).toContainText('paginas=3 total=3', { timeout: 20000 })
  await expect(rp.getByTestId('pdf-count')).toContainText('3')
  await run(rp, 'btnNext').locator('button').click()
  await expect(run(rp, 'pdf').locator('.pdf-bar input')).toHaveValue('2') // o código mudou a página
  await run(rp, 'pdf').getByRole('button', { name: 'Próxima página' }).click() // o usuário também
  await expect(run(rp, 'out')).toContainText('pagina=3')
})

test('PdfViewer fora da pasta do projeto dispara error', async () => {
  await s.start()
  await add('PdfViewer', 'pdf', '10', '10')
  await add('Label', 'out', '10', '330')
  await writeFile(
    join(s.dir, 'Main.py'),
    `
@form.pdf.on_error
def falhou(ev):
    form.out.text = "erro"

@form.on_load
def inicio():
    form.pdf.open("../fora.pdf")
`,
    'utf8'
  )
  const rp = await s.runForm()
  await expect(run(rp, 'out')).toContainText('erro', { timeout: 15000 })
})

test('RichTextEditor: set_text/get_html, só marcações seguras e markdown', async () => {
  await s.start()
  await add('RichTextEditor', 'rte', '10', '10')
  await add('Label', 'out', '10', '230')
  await add('Button', 'btn', '10', '260')
  await writeFile(
    join(s.dir, 'Main.py'),
    `
@form.on_load
def inicio():
    form.rte.value = '<p>Oi <b>mundo</b><script>alert(1)</script><img src=x onerror=alert(1)></p>'

@form.btn.on_click
def mostrar():
    form.out.text = form.rte.get_markdown() + "|" + form.rte.get_text()
`,
    'utf8'
  )
  const rp = await s.runForm()
  const body = run(rp, 'rte').locator('.r-rte-body')
  await expect(body).toContainText('Oi mundo')
  await expect(body.locator('script, img')).toHaveCount(0)
  await expect(body.locator('b, strong')).toHaveCount(1)
  await run(rp, 'btn').locator('button').click()
  await expect(run(rp, 'out')).toContainText('**mundo**')
  await expect(run(rp, 'out')).not.toContainText('alert')
})

test('CodeEditor: mostra o código, devolve o que foi digitado e troca o valor pelo código', async () => {
  await s.start()
  await add('CodeEditor', 'cod', '10', '10')
  await s.setField('value', 'x = 1')
  await add('Label', 'out', '10', '230')
  await add('Button', 'btn', '10', '260')
  await writeFile(
    join(s.dir, 'Main.py'),
    `
@form.btn.on_click
def ler():
    form.out.text = "[" + form.cod.get_value() + "]"
    form.cod.set_value("y = 2")
`,
    'utf8'
  )
  const rp = await s.runForm()
  const ed = run(rp, 'cod')
  await expect(ed.locator('.monaco-editor')).toBeVisible({ timeout: 20000 })
  await ed.locator('.monaco-editor').click()
  await rp.keyboard.press('Control+End')
  await rp.keyboard.type('0')
  await run(rp, 'btn').locator('button').click()
  await expect(run(rp, 'out')).toContainText(/\[x = 1\s*0\]/)
  await expect(ed.locator('.view-lines')).toContainText('y = 2')
})
