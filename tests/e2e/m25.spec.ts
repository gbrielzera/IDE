import { test, expect, _electron as electron } from '@playwright/test'
import { existsSync } from 'node:fs'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Studio } from './helpers'

const s = new Studio()
let dest = ''
let profile = ''

test.beforeEach(async () => {
  dest = await mkdtemp(join(tmpdir(), 'vform-export-'))
  profile = await mkdtemp(join(tmpdir(), 'vform-prog-'))
})
test.afterEach(async () => {
  await s.stop()
  for (const d of [dest, profile]) await rm(d, { recursive: true, force: true, maxRetries: 12, retryDelay: 500 })
})

test('exporta o projeto como .exe e o programa abre sozinho, com o Python embutido', async () => {
  test.setTimeout(240_000)
  await s.start({ VFORM_EXPORT_DIR: dest })
  await s.palette('Label').dblclick()
  await s.setField('id', 'out')
  await writeFile(
    join(s.dir, 'Main.py'),
    `
import sys

@form.on_load
def inicio():
    form.out.text = "rodando " + sys.executable
`,
    'utf8'
  )
  await s.page.getByRole('menuitem', { name: 'Arquivo' }).or(s.page.getByRole('button', { name: 'Arquivo' })).first().click()
  await s.page.getByText('Exportar programa (.exe)...').click()
  await expect.poll(async () => (await s.consoleLines()).join('\n'), { timeout: 180_000 }).toContain('Programa exportado')

  const lines = (await s.consoleLines()).join('\n')
  const exe = /Programa exportado: (.+?\.exe)/.exec(lines)![1]
  expect(existsSync(exe)).toBe(true)
  const root = join(exe, '..')
  expect(existsSync(join(root, 'resources', 'python-embed', 'python.exe'))).toBe(true)
  expect(await readFile(join(root, 'resources', 'program', 'Main.py'), 'utf8')).toContain('rodando')
  expect(existsSync(join(root, 'resources', 'program', '__pycache__'))).toBe(false)

  // Abre o programa exportado como um usuário abriria.
  const app = await electron.launch({ executablePath: exe, args: [`--user-data-dir=${profile}`], env: { ...process.env, VFORM_HIDE_WINDOWS: '1' } as Record<string, string> })
  try {
    let run = app.windows().find((w) => w.url().includes('#run'))
    if (!run) run = await app.waitForEvent('window', { predicate: (w) => w.url().includes('#run'), timeout: 60_000 })
    const out = run.locator('[data-run-id="out"]')
    await expect(out).toContainText('rodando', { timeout: 60_000 })
    await expect(out).toContainText('python-embed') // usa o Python que foi junto, não o do computador
  } finally {
    await app.close().catch(() => undefined)
  }
})
