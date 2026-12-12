// Python embutido: monta uma cópia só com o necessário para rodar o runtime (a partir de uma instalação deste computador).
import { execFile } from 'node:child_process'
import { existsSync } from 'node:fs'
import { cp } from 'node:fs/promises'
import { join } from 'node:path'
import type { PythonCommand } from './pythonHost'

/** O que NÃO vai na cópia (testes, interface Tk, IDLE, pip e pacotes que o usuário instalou). */
const SKIP = new Set(['site-packages', 'test', 'tests', 'tkinter', 'idlelib', 'turtledemo', 'ensurepip', 'pydoc_data', '__pycache__', 'lib2to3', 'venv'])
const SKIP_DLL = /^(_tkinter|tcl|tk|_test|_ctypes_test|xxlimited)/i

/** Pasta de instalação do Python encontrado. */
export function pythonHome(python: PythonCommand): Promise<string> {
  return new Promise((resolve, reject) => {
    execFile(python.command, [...python.args, '-X', 'utf8', '-c', 'import sys; print(sys.base_prefix)'], { timeout: 8000, windowsHide: true }, (err, stdout) =>
      err ? reject(err) : resolve(stdout.trim())
    )
  })
}

export async function copyPython(home: string, dest: string): Promise<void> {
  if (!existsSync(join(home, 'python.exe')) || !existsSync(join(home, 'Lib')) || !existsSync(join(home, 'DLLs'))) {
    throw new Error(`Não reconheci a instalação do Python em "${home}" (esperava python.exe, Lib e DLLs). Instale o Python de python.org.`)
  }
  const rootFiles = /^(python(w)?\.exe|python3\d*\.dll|vcruntime140(_1)?\.dll|LICENSE\.txt)$/i
  const { readdir } = await import('node:fs/promises')
  for (const name of await readdir(home)) if (rootFiles.test(name)) await cp(join(home, name), join(dest, name))
  await cp(join(home, 'DLLs'), join(dest, 'DLLs'), { recursive: true, filter: (src) => !SKIP_DLL.test(src.split(/[\\/]/).pop() ?? '') })
  await cp(join(home, 'Lib'), join(dest, 'Lib'), { recursive: true, filter: (src) => !SKIP.has(src.split(/[\\/]/).pop() ?? '') })
}
