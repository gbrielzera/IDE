// Monta a IDE pronta para uso em release/VForm IDE (pasta portátil com o .exe), sem baixar nada:
// o Electron vem do node_modules e o Python é copiado da instalação deste computador.
//   npm run package
import { existsSync } from 'node:fs'
import { cp, mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { findPython } from '../../src/main/pythonHost'
import { copyPython, pythonHome } from '../../src/main/pythonEmbed'

const root = process.cwd()
const out = join(root, 'release', 'VForm IDE')
const resources = join(out, 'resources')
const electron = join(root, 'node_modules', 'electron', 'dist')

for (const needed of [join(root, 'out', 'main', 'index.js'), join(root, 'docs', 'VForm.chm'), join(electron, 'electron.exe')]) {
  if (!existsSync(needed)) throw new Error(`Falta ${needed}. Rode "npm run build" e "npm run manual" antes (e "npm install").`)
}

const version = (JSON.parse(await readFile(join(root, 'package.json'), 'utf8')) as { version: string }).version
await rm(out, { recursive: true, force: true })
await mkdir(out, { recursive: true })
await cp(electron, out, { recursive: true, filter: (src) => !src.endsWith('default_app.asar') })
await cp(join(root, 'out'), join(resources, 'app', 'out'), { recursive: true })
await writeFile(join(resources, 'app', 'package.json'), JSON.stringify({ name: 'vform-ide', productName: 'VForm IDE', version, main: './out/main/index.js' }, null, 2), 'utf8')
await cp(join(root, 'python'), join(resources, 'python'), { recursive: true, filter: (src) => !src.endsWith('__pycache__') })
await cp(join(root, 'registry'), join(resources, 'registry'), { recursive: true })
await cp(join(root, 'docs', 'VForm.chm'), join(resources, 'docs', 'VForm.chm'))
// Exemplos ao lado do .exe (arquivos que o programa grava ao rodar e as fotos do manual não vão).
await cp(join(root, 'examples'), join(out, 'exemplos'), { recursive: true, filter: (src) => !/(__pycache__|tela\.png|tarefas\.json|contatos\.csv)$/.test(src) })
await copyPython(await pythonHome(await findPython()), join(resources, 'python-embed'))
await rename(join(out, 'electron.exe'), join(out, 'VForm IDE.exe'))
console.log(`IDE ${version} pronta em ${out}`)
