import { test, expect, type Page } from '@playwright/test'
import { writeFile } from 'node:fs/promises'
import { createServer, type Server } from 'node:http'
import { join } from 'node:path'
import { Studio } from './helpers'

const s = new Studio()
let server: Server
let base = ''
const reports: string[] = []

test.beforeEach(async () => {
  reports.length = 0
  server = createServer((req, res) => {
    const url = req.url ?? '/'
    if (url.startsWith('/report')) {
      reports.push(decodeURIComponent(url.split('?q=')[1] ?? ''))
      res.writeHead(204).end()
      return
    }
    res.setHeader('Content-Type', 'text/html; charset=utf-8')
    if (url === '/dois') {
      res.end('<title>Página dois</title><body>dois</body>')
      return
    }
    res.end(`<title>Página um</title><body><a id="l" href="/dois">ir</a><script>
      var r = [typeof window.vform, typeof require, typeof process].join(',');
      fetch('file:///C:/Windows/win.ini').then(function(){ r += ',file-ok' }, function(){ r += ',file-bloqueado' }).then(function(){ fetch('/report?q=' + encodeURIComponent(r)) });
    </script></body>`)
  })
  await new Promise<void>((ok) => server.listen(0, '127.0.0.1', ok))
  base = `http://127.0.0.1:${(server.address() as { port: number }).port}`
})

test.afterEach(async () => {
  await s.stop()
  await new Promise((ok) => server.close(ok))
})

const run = (page: Page, id: string) => page.locator(`[data-run-id="${id}"]`)

async function add(type: string, id: string, x: string, y: string): Promise<void> {
  await s.palette(type).dblclick()
  await s.setField('id', id)
  await s.setField('x', x)
  await s.setField('y', y)
}

test('WebView carrega a página isolada (sem acesso ao app nem a arquivos), navega e volta', async () => {
  await s.start()
  await add('WebView', 'web', '10', '10')
  await s.prop('allowHttp').check()
  await add('Label', 'out', '10', '330')
  await add('Button', 'btnVolta', '10', '360')
  await writeFile(
    join(s.dir, 'Main.py'),
    `
log = []

def say(t):
    log.append(t)
    form.out.text = " | ".join(log)

@form.on_load
def inicio():
    form.web.open("${base}/")

@form.web.on_load
def carregou(ev):
    say("load:" + form.web.get_title())

@form.btnVolta.on_click
def volta():
    form.web.go_back()
`,
    'utf8'
  )
  const rp = await s.runForm()
  await expect(run(rp, 'out')).toContainText('load:Página um', { timeout: 20000 })
  await expect.poll(() => reports[0], { timeout: 10000 }).toBe('undefined,undefined,undefined,file-bloqueado')
  expect(await run(rp, 'web').locator('webview, iframe').count()).toBe(0) // nada de <webview>/<iframe> na tela
})

test('WebView recusa endereços inseguros e avisa o código com on_blocked', async () => {
  await s.start()
  await add('WebView', 'web', '10', '10') // allowHttp desligado (padrão)
  await add('Label', 'out', '10', '330')
  await add('Button', 'btn', '10', '360')
  await writeFile(
    join(s.dir, 'Main.py'),
    `
log = []

@form.web.on_blocked
def recusou(ev):
    log.append(ev.reason[:12])
    form.out.text = " | ".join(log)

@form.on_load
def inicio():
    form.web.open("${base}/")          # http e rede local: recusado

@form.btn.on_click
def outro():
    form.web.open("file:///C:/Windows/win.ini")
`,
    'utf8'
  )
  const rp = await s.runForm()
  await expect(run(rp, 'out')).toContainText('só https')
  await run(rp, 'btn').locator('button').click()
  await expect(run(rp, 'out')).toContainText('o tipo de en')
  expect(reports).toEqual([]) // o servidor local nunca recebeu o pedido
})
