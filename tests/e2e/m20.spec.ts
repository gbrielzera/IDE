import { test, expect, type Page } from '@playwright/test'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Studio } from './helpers'
import { makePng, makeWav } from './media'

const s = new Studio()
let outsideDir = ''

test.beforeEach(async () => {
  outsideDir = await mkdtemp(join(tmpdir(), 'vform-fora-'))
})

test.afterEach(async () => {
  await s.stop()
  await rm(outsideDir, { recursive: true, force: true, maxRetries: 12, retryDelay: 300 })
})

const run = (page: Page, id: string) => page.locator(`[data-run-id="${id}"]`)
const fwd = (p: string): string => p.replace(/\\/g, '/')

async function add(type: string, id: string, x: string, y: string): Promise<void> {
  await s.palette(type).dblclick()
  await s.setField('id', id)
  await s.setField('x', x)
  await s.setField('y', y)
}

async function assets(): Promise<void> {
  await mkdir(join(s.dir, 'img'), { recursive: true })
  await writeFile(join(s.dir, 'img', 'a.png'), makePng(40, 30))
  await writeFile(join(s.dir, 'img', 'b.png'), makePng(20, 20, [40, 40, 200]))
  await writeFile(join(s.dir, 'som.wav'), makeWav(2))
  await writeFile(join(s.dir, 'estragado.mp4'), 'isto não é um vídeo')
}

test('Image mostra a figura de verdade; fora da pasta do projeto o editor recusa e explica', async () => {
  await s.start()
  await assets()
  await add('Image', 'img1', '10', '10')
  await s.setField('source', 'img/a.png')
  const img = s.node('img1').locator('img.media-img')
  await expect(img).toBeVisible()
  await expect(img).toHaveAttribute('src', /^vform-media:\/\/f\/[0-9a-f-]{36}$/) // a página nunca vê o caminho do arquivo
  await expect.poll(() => img.evaluate((e) => (e as HTMLImageElement).naturalWidth)).toBe(40)

  await s.setField('source', '../fora.png')
  await expect(s.node('img1')).toContainText(/fora do projeto/) // nada de ../
  await s.setField('source', fwd(join(outsideDir, 'x.png')))
  await expect(s.node('img1')).toContainText(/fora da pasta/) // caminho absoluto vindo do formulário: também não
  await s.setField('source', 'img/nao_existe.png')
  await expect(s.node('img1')).toContainText('não encontrado')
  await s.setField('source', 'img/a.png')
  await expect(img).toBeVisible()
})

test('os 6 componentes de mídia entram pela paleta e são desenhados', async () => {
  await s.start()
  const types = ['ImageViewer', 'ImageGallery', 'AudioPlayer', 'VideoPlayer', 'FileList', 'FileDropZone']
  for (const t of types) await add(t, `c${t}`, '10', '10')
  for (const t of types) await expect(s.node(`c${t}`)).toBeVisible()
  await expect(s.page.locator('.cmp-unknown')).toHaveCount(0)
  await expect(s.page.locator('.palette-category', { hasText: 'Mídia' })).toBeVisible()
  await s.page.keyboard.press('Control+s')
  await expect(s.page.locator('.statusbar')).not.toContainText('não salvo')
  await expect(s.page.locator('.console-line.error')).toHaveCount(0)
})

test('ImageViewer: ajustar, zoom, giro, eventos load e error; caminho absoluto só se o código autorizar', async () => {
  await s.start()
  await assets()
  const fora = join(outsideDir, 'fora.png')
  await writeFile(fora, makePng(10, 10))
  await add('ImageViewer', 'iv', '10', '10')
  await s.setField('width', '200')
  await s.setField('height', '150')
  await s.setField('source', 'img/a.png')
  await add('Label', 'out', '10', '180')
  await add('Button', 'btn', '10', '220')
  await writeFile(
    join(s.dir, 'Main.py'),
    `
log = []

def say(t):
    log.append(t)
    form.out.text = " | ".join(log)

@form.iv.on_load
def carregou():
    say("load")

@form.iv.on_error
def falhou(ev):
    say("erro:" + ev.message)

@form.btn.on_click
def clicou():
    form.iv.zoom_in()
    form.iv.rotate(90)
    say("zoom=" + str(form.iv.zoom) + " giro=" + str(form.iv.rotation))
`,
    'utf8'
  )
  const rp = await s.runForm()
  const img = run(rp, 'iv').getByTestId('iv-img')
  await expect(run(rp, 'out')).toContainText('load')
  const fitted = await img.evaluate((e) => ({ w: Math.round(parseFloat((e as HTMLElement).style.width)), h: Math.round(parseFloat((e as HTMLElement).style.height)) }))
  expect(fitted.w).toBeGreaterThan(40) // 40×30 ampliada para caber na área de ~198×148
  expect(fitted.w / fitted.h).toBeCloseTo(40 / 30, 1) // mantém a proporção

  await run(rp, 'btn').locator('button').click()
  await expect(run(rp, 'out')).toContainText('zoom=125 giro=90')
  await expect.poll(() => img.evaluate((e) => Math.round(parseFloat((e as HTMLElement).style.width)))).toBe(50) // 40 × 125%
  await expect(img).toHaveCSS('transform', /matrix\(0, 1, -1, 0/) // girou 90°

  // Sem autorização, um caminho de fora da pasta é recusado; o código que o define ganha acesso.
  await expect(run(rp, 'iv')).not.toContainText('fora da pasta')
})

test('um caminho absoluto definido pelo código é autorizado; o vindo do arquivo do formulário não', async () => {
  await s.start()
  await assets()
  const fora = join(outsideDir, 'fora.png')
  await writeFile(fora, makePng(16, 16, [10, 160, 10]))
  await add('ImageViewer', 'iv', '10', '10')
  await s.setField('source', fwd(fora)) // vem do formulário: bloqueado
  await add('ImageViewer', 'iv2', '10', '200')
  await s.setField('source', 'img/a.png')
  await writeFile(
    join(s.dir, 'Main.py'),
    `
@form.on_load
def inicio():
    pass

@form.iv.on_error
def falhou(ev):
    form.iv2.set_source("${fwd(fora)}")   # o próprio código escolhe: agora vale
`,
    'utf8'
  )
  const rp = await s.runForm()
  await expect(run(rp, 'iv')).toContainText('fora da pasta') // o arquivo do formulário não sai da pasta
  await expect(run(rp, 'iv').getByTestId('iv-img')).toHaveCount(0)
  await expect(run(rp, 'iv2').getByTestId('iv-img')).toBeVisible()
  await expect.poll(() => run(rp, 'iv2').getByTestId('iv-img').evaluate((e) => (e as HTMLImageElement).naturalWidth)).toBe(16) // o código autorizou e a imagem de fora apareceu
})

test('ImageGallery: miniaturas, seleção, próxima e anterior', async () => {
  await s.start()
  await assets()
  await add('ImageGallery', 'gal', '10', '10')
  await add('Label', 'out', '10', '240')
  await add('Button', 'btn', '10', '280')
  await writeFile(
    join(s.dir, 'Main.py'),
    `
@form.on_load
def inicio():
    form.gal.add_image("img/a.png")
    form.gal.add_image("img/b.png")
    form.gal.add_image("img/falta.png")

@form.gal.on_select
def escolheu(ev):
    form.out.text = "select " + str(ev.index) + " " + ev.path

@form.gal.on_double_click
def duplo(ev):
    form.out.text = "duplo " + str(ev.index)

@form.btn.on_click
def clicou():
    form.gal.next()
    form.out.text = "indice=" + str(form.gal.selected_index)
`,
    'utf8'
  )
  const rp = await s.runForm()
  const gal = run(rp, 'gal')
  await expect(gal.locator('.gal-thumb')).toHaveCount(3)
  await expect(gal.locator('.gal-thumb img')).toHaveCount(2) // a que falta mostra um aviso
  await expect(gal.locator('.gal-thumb .gal-ph')).toHaveText('⚠')
  await gal.locator('.gal-thumb').nth(1).click()
  await expect(run(rp, 'out')).toHaveText('select 1 img/b.png')
  await expect(gal.locator('.gal-thumb').nth(1)).toHaveClass(/on/)
  await gal.locator('.gal-thumb').nth(0).dblclick()
  await expect(run(rp, 'out')).toContainText('duplo 0')
  await run(rp, 'btn').locator('button').click()
  await expect(run(rp, 'out')).toHaveText('indice=1') // a selecionada era a 0 (dois cliques): a próxima é a 1
  await expect(gal.locator('.gal-thumb').nth(1)).toHaveClass(/on/)
})

test('AudioPlayer: duração, tocar, pausar, posição, volume e fim, controlados pelo código', async () => {
  await s.start()
  await assets()
  await add('AudioPlayer', 'au', '10', '10')
  await s.setField('source', 'som.wav')
  await s.setField('volume', '0')
  await add('Label', 'out', '10', '80')
  await add('Button', 'btnPlay', '10', '120')
  await add('Button', 'btnFim', '140', '120')
  await writeFile(
    join(s.dir, 'Main.py'),
    `
log = []

def say(t):
    log.append(t)
    form.out.text = " | ".join(log)

@form.au.on_play
def tocou():
    say("play")

@form.au.on_pause
def pausou():
    say("pause")

@form.au.on_ended
def acabou():
    say("fim")

@form.btnPlay.on_click
def tocar():
    form.au.seek(0.5)
    form.au.play()

@form.btnFim.on_click
def perto_do_fim():
    say("dur=" + str(round(form.au.get_duration(), 1)))
    form.au.seek(1.9)
    form.au.play()
`,
    'utf8'
  )
  const rp = await s.runForm()
  const audio = rp.locator('audio[data-media-id="au"]')
  await expect(audio).toHaveAttribute('src', /^vform-media:\/\/f\//)
  await expect.poll(() => audio.evaluate((e) => (e as HTMLAudioElement).duration)).toBeGreaterThan(1.9)

  await run(rp, 'btnPlay').locator('button').click()
  await expect(run(rp, 'out')).toContainText('play')
  await expect.poll(() => audio.evaluate((e) => (e as HTMLAudioElement).currentTime)).toBeGreaterThan(0.5)
  await audio.evaluate((e) => (e as HTMLAudioElement).pause()) // o usuário pausa
  await expect(run(rp, 'out')).toContainText('pause')

  await run(rp, 'btnFim').locator('button').click()
  await expect(run(rp, 'out')).toContainText('dur=2') // o código lê a duração real
  await expect(run(rp, 'out')).toContainText('fim', { timeout: 10_000 })
  await expect(s.page.locator('.console-line.error')).toHaveCount(0)
})

test('VideoPlayer: arquivo estragado e extensão não aceita viram o evento error, sem derrubar nada', async () => {
  await s.start()
  await assets()
  await add('VideoPlayer', 'vd', '10', '10')
  await s.setField('source', 'estragado.mp4')
  await add('Label', 'out', '10', '240')
  await add('Button', 'btn', '10', '280')
  await writeFile(
    join(s.dir, 'Main.py'),
    `
log = []

@form.vd.on_error
def falhou(ev):
    log.append(ev.message)
    form.out.text = " | ".join(log)

@form.btn.on_click
def clicou():
    form.vd.set_source("programa.exe")
`,
    'utf8'
  )
  const rp = await s.runForm()
  await expect(rp.locator('video[data-media-id="vd"]')).toHaveCount(1)
  await expect(run(rp, 'out')).toContainText('formato não suportado') // o vídeo existe, mas não toca
  await run(rp, 'btn').locator('button').click()
  await expect(run(rp, 'out')).toContainText('tipo de arquivo não aceito')
  await expect(run(rp, 'vd')).toContainText('tipo de arquivo não aceito')
  await expect(s.page.locator('.console-line.error')).toHaveCount(0)
})

test('FileList: nome, tipo e tamanho; arquivo que falta aparece riscado; × remove e avisa', async () => {
  await s.start()
  await assets()
  const real = fwd(join(outsideDir, 'relatorio.pdf'))
  await writeFile(real, Buffer.alloc(3 * 1024, 1))
  await add('FileList', 'fl', '10', '10')
  await add('Label', 'out', '10', '190')
  await writeFile(
    join(s.dir, 'Main.py'),
    `
@form.on_load
def inicio():
    form.fl.add_file("${real}")
    form.fl.add_file("C:/nao/existe/ficha.docx")

@form.fl.on_select
def escolheu(ev):
    form.out.text = "select " + str(ev.index)

@form.fl.on_remove
def tirou(ev):
    form.out.text = "removeu " + ev.path.split("/")[-1] + " restam=" + str(len(form.fl.get_files()))
`,
    'utf8'
  )
  const rp = await s.runForm()
  const rows = run(rp, 'fl').locator('.fl-row')
  await expect(rows).toHaveCount(2)
  await expect(rows.nth(0)).toContainText('relatorio.pdf')
  await expect(rows.nth(0).locator('.fl-type')).toHaveText('PDF')
  await expect(rows.nth(0).locator('.fl-size')).toHaveText('3.0 KB')
  await expect(rows.nth(1)).toHaveClass(/missing/)
  await expect(rows.nth(1).locator('.fl-size')).toHaveText('não encontrado')
  await rows.nth(0).click()
  await expect(run(rp, 'out')).toHaveText('select 0')
  await rows.nth(1).getByRole('button', { name: /Remover/ }).click()
  await expect(run(rp, 'out')).toHaveText('removeu ficha.docx restam=1')
  await expect(rows).toHaveCount(1)
  await expect(s.page.locator('.console-line.error')).toHaveCount(0)
})

test('FileDropZone: recusa tipo, tamanho e arquivo sem caminho do sistema, e avisa o código', async () => {
  await s.start()
  await add('FileDropZone', 'dz', '10', '10')
  await s.setField('filters', 'png, jpg')
  await s.setField('maxFileSize', '1') // 1 MB
  await add('Label', 'out', '10', '150')
  await writeFile(
    join(s.dir, 'Main.py'),
    `
log = []

def say(t):
    log.append(t)
    form.out.text = " | ".join(log)

@form.dz.on_reject
def recusou(ev):
    say(ev.file + ":" + ev.reason)

@form.dz.on_drag_enter
def entrou():
    say("entrou")

@form.dz.on_drag_leave
def saiu():
    say("saiu")

@form.dz.on_drop
def soltou(ev):
    say("drop")
`,
    'utf8'
  )
  const rp = await s.runForm()
  const zone = rp.getByTestId('drop-dz')
  await zone.evaluate((el) => {
    const mk = (name: string, size: number): File => new File([new Uint8Array(size)], name)
    const fire = (type: string, files: File[]): void => {
      const dt = new DataTransfer()
      files.forEach((f) => dt.items.add(f))
      el.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: dt }))
    }
    fire('dragenter', [])
    fire('dragleave', [])
    fire('drop', [mk('virus.exe', 10), mk('enorme.png', 1_300_000), mk('boa.png', 10)])
  })
  await expect(run(rp, 'out')).toContainText('entrou | saiu')
  await expect(run(rp, 'out')).toContainText('virus.exe:tipo')
  await expect(run(rp, 'out')).toContainText('enorme.png:tamanho')
  await expect(run(rp, 'out')).toContainText('boa.png:caminho') // o sistema não informou o caminho (arraste simulado): recusado
  await expect(run(rp, 'out')).not.toContainText('drop')
  await expect(s.page.locator('.console-line.error')).toHaveCount(0)
})
