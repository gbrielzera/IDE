import { mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { pathKey, resolveMedia } from '../../src/main/media'
import { baseName, checkDrop, extensionOf, formatSize, parseExtensions } from '../../src/renderer/src/components/media'

let root = ''
let project = ''
let outside = ''
let linkOk = true

beforeAll(async () => {
  root = await mkdtemp(join(tmpdir(), 'vform-media-'))
  project = join(root, 'proj')
  outside = join(root, 'fora')
  await mkdir(join(project, 'img'), { recursive: true })
  await mkdir(outside)
  await writeFile(join(project, 'img', 'a.png'), 'x')
  await writeFile(join(project, 'som.wav'), 'x')
  await writeFile(join(outside, 'b.png'), 'x')
  await mkdir(join(project, 'pasta.png')) // uma pasta com nome de imagem
  try {
    await symlink(outside, join(project, 'atalho'), 'junction')
  } catch {
    linkOk = false
  }
})

afterAll(async () => {
  await rm(root, { recursive: true, force: true })
})

const ctx = (allowed: string[] = []): { dir: string; allowed: Set<string> } => ({ dir: project, allowed: new Set(allowed.map(pathKey)) })

describe('resolveMedia: o que a página pode ver', () => {
  it('aceita um arquivo da pasta do projeto, do tipo certo, e devolve uma URL com token', async () => {
    const r = await resolveMedia(ctx(), 'img/a.png', 'image')
    expect(r.ok).toBe(true)
    if (r.ok) expect(r.url).toMatch(/^vform-media:\/\/f\/[0-9a-f-]{36}$/) // nada de caminho na URL
    const again = await resolveMedia(ctx(), 'img/a.png', 'image')
    expect(again.ok && r.ok && again.url !== r.url).toBe(true) // um token novo a cada pedido
  })
  it('recusa tipo errado, extensão desconhecida, origem vazia ou estranha', async () => {
    expect((await resolveMedia(ctx(), 'img/a.png', 'audio')).ok).toBe(false)
    expect((await resolveMedia(ctx(), 'som.wav', 'image')).ok).toBe(false)
    expect((await resolveMedia(ctx(), 'som.wav', 'audio')).ok).toBe(true)
    for (const bad of ['', '   ', 'x'.repeat(5000), 'a\0.png', 'script.js', 'arquivo']) expect((await resolveMedia(ctx(), bad, 'image')).ok, bad).toBe(false)
    expect((await resolveMedia(ctx(), 5, 'image')).ok).toBe(false)
    expect((await resolveMedia(ctx(), 'img/a.png', 'qualquer')).ok).toBe(false)
  })
  it('recusa sair da pasta: .., caminho absoluto sem autorização, link para fora', async () => {
    expect((await resolveMedia(ctx(), '../fora/b.png', 'image')).ok).toBe(false)
    const abs = join(outside, 'b.png')
    const refused = await resolveMedia(ctx(), abs, 'image')
    expect(refused).toMatchObject({ ok: false })
    expect((await resolveMedia({ dir: project, allowed: null }, abs, 'image')).ok).toBe(false) // janela da IDE: nunca absoluto
    if (linkOk) expect((await resolveMedia(ctx(), 'atalho/b.png', 'image')).ok).toBe(false)
  })
  it('um caminho absoluto autorizado pelo script (só ele) é aceito', async () => {
    const abs = join(outside, 'b.png')
    expect((await resolveMedia(ctx([abs]), abs, 'image')).ok).toBe(true)
    expect((await resolveMedia(ctx([abs]), join(outside, 'c.png'), 'image')).ok).toBe(false) // outro arquivo: não
    expect(pathKey(resolve(abs))).toBe(pathKey(abs.replace(/\\/g, '/'))) // comparação independe das barras
  })
  it('arquivo inexistente e pasta com nome de imagem dão mensagens claras', async () => {
    expect(await resolveMedia(ctx(), 'img/nada.png', 'image')).toEqual({ ok: false, error: 'arquivo não encontrado' })
    expect(await resolveMedia(ctx(), 'pasta.png', 'image')).toEqual({ ok: false, error: 'não é um arquivo' })
    expect(await resolveMedia({ dir: undefined as unknown as string, allowed: null }, 'img/a.png', 'image')).toMatchObject({ ok: false })
  })
})

describe('utilitários de mídia do renderer', () => {
  it('nome, extensão e tamanho', () => {
    expect(baseName('C:\\docs\\ficha final.pdf')).toBe('ficha final.pdf')
    expect(baseName('/home/a/b.txt')).toBe('b.txt')
    expect(extensionOf('a/b/Foto.JPG')).toBe('jpg')
    expect(extensionOf('.gitignore')).toBe('')
    expect(extensionOf('semextensao')).toBe('')
    expect(formatSize(500)).toBe('500 B')
    expect(formatSize(2048)).toBe('2.0 KB')
    expect(formatSize(5 * 1024 * 1024)).toBe('5.0 MB')
    expect(formatSize(-1)).toBe('')
  })
  it('extensões aceitas', () => {
    expect(parseExtensions('png, .jpg; *.gif')).toEqual(['png', 'jpg', 'gif'])
    expect(parseExtensions('*')).toEqual([])
    expect(parseExtensions('')).toEqual([])
  })
  const opts = { multiple: true, filters: 'png,jpg', maxFiles: 3, maxFileSizeMb: 1 }
  const f = (name: string, size = 100, path = `C:/x/${name}`) => ({ name, size, path })
  it('soltar: aceita os permitidos e recusa por tipo, tamanho, quantidade e falta de caminho', () => {
    const r = checkDrop([f('a.png'), f('b.exe'), f('grande.jpg', 2 * 1024 * 1024), f('sem.png', 10, ''), f('c.JPG'), f('d.png'), f('e.png')], [], opts)
    expect(r.accepted).toEqual(['C:/x/a.png', 'C:/x/c.JPG', 'C:/x/d.png'])
    expect(r.rejected).toEqual([
      { file: 'b.exe', reason: 'tipo' },
      { file: 'grande.jpg', reason: 'tamanho' },
      { file: 'sem.png', reason: 'caminho' },
      { file: 'e.png', reason: 'quantidade' }
    ])
  })
  it('soltar: conta os que já estavam, ignora repetidos e, sem "vários", aceita só um', () => {
    expect(checkDrop([f('a.png'), f('a.png'), f('b.png')], ['C:/x/z.png', 'C:/x/y.png'], opts).accepted).toEqual(['C:/x/a.png']) // só cabe mais um
    expect(checkDrop([f('a.png')], ['C:/x/a.png'], opts)).toEqual({ accepted: [], rejected: [] }) // já estava
    const single = checkDrop([f('a.png'), f('b.png')], [], { ...opts, multiple: false })
    expect(single.accepted).toEqual(['C:/x/a.png'])
    expect(single.rejected).toEqual([{ file: 'b.png', reason: 'quantidade' }])
    expect(checkDrop([f('x.zip', 5e9)], [], { ...opts, filters: '', maxFileSizeMb: 0 }).accepted).toEqual(['C:/x/x.zip']) // sem limites
  })
})
