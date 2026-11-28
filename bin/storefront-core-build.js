#!/usr/bin/env node
import { transformSync } from 'esbuild'
import { readFileSync } from 'node:fs'
import { registerHooks } from 'node:module'
import { fileURLToPath } from 'node:url'

const src = new URL('../src/', import.meta.url).href
// O Node não tira os tipos de um .ts dentro de node_modules, onde o núcleo fica instalado: quem tira é o esbuild.
registerHooks({
  load: (url, context, nextLoad) =>
    url.startsWith(src) && url.endsWith('.ts')
      ? { format: 'module', source: transformSync(readFileSync(fileURLToPath(url), 'utf8'), { loader: 'ts' }).code, shortCircuit: true }
      : nextLoad(url, context),
})

const [root, out] = process.argv.slice(2)
if (!root || !out) {
  console.error('Uso: storefront-core-build <pasta do tema> <pasta de saída>')
  process.exit(2)
}
const { buildTheme } = await import('../src/build.ts')
try {
  const { theme, version, core } = await buildTheme({ root, out })
  console.log(`${theme} ${version}, com o núcleo ${core}: ${out}`)
} catch (error) {
  console.error(error instanceof Error ? error.message : error)
  process.exit(1)
}
