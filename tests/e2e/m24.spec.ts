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

test('on_resize avisa o código e form.width/form.height acompanham a janela', async () => {
  await s.start()
  await add('Label', 'out', '10', '10')
  await writeFile(
    join(s.dir, 'Main.py'),
    `
@form.on_resize
def mudou(ev):
    form.out.text = "tam=" + str(ev.width) + "x" + str(ev.height) + " " + str(form.width) + "x" + str(form.height)
`,
    'utf8'
  )
  const rp = await s.runForm()
  await s.app.evaluate(({ BrowserWindow }) => {
    const win = BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().includes('#run'))
    win?.setContentSize(500, 420)
  })
  await expect(run(rp, 'out')).toContainText(/tam=(\d+)x(\d+) \1x\2/, { timeout: 10000 }) // o tamanho exato depende da tela
})

test('DatePicker: formato à escolha, calendário e segunda-feira como primeiro dia', async () => {
  await s.start()
  await add('DatePicker', 'dt', '10', '10')
  await s.setField('value', '2026-03-07')
  await s.prop('format').selectOption('MM/dd/yyyy')
  await s.prop('firstDayOfWeek').selectOption('monday')
  await add('Label', 'out', '10', '80')
  await writeFile(
    join(s.dir, 'Main.py'),
    `
@form.dt.on_change
def mudou(ev):
    form.out.text = "valor=" + ev.value + " lido=" + form.dt.value
`,
    'utf8'
  )
  const rp = await s.runForm()
  const input = run(rp, 'dt').locator('input')
  await expect(input).toHaveValue('03/07/2026') // mês/dia/ano
  await input.fill('12/25/2026')
  await expect(run(rp, 'out')).toContainText('valor=2026-12-25 lido=2026-12-25')
  await input.fill('02/30/2026') // não existe: nada muda e o texto volta ao certo ao sair
  await input.blur()
  await expect(input).toHaveValue('12/25/2026')
  await run(rp, 'dt').getByRole('button', { name: 'Abrir o calendário' }).click()
  await expect(rp.locator('.r-cal-wd').first()).toHaveText('seg')
  await rp.getByRole('button', { name: '2026-12-10', exact: true }).click()
  await expect(run(rp, 'out')).toContainText('valor=2026-12-10')
  await expect(input).toHaveValue('12/10/2026')
})
