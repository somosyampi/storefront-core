#!/usr/bin/env node
import { transformSync } from 'esbuild'
import { readFileSync } from 'node:fs'
import { registerHooks } from 'node:module'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'

const src = new URL('../src/', import.meta.url).href
// O Node não tira os tipos dentro de node_modules: sem este hook, o binário instalado não roda.
registerHooks({
  load: (url, context, nextLoad) =>
    url.startsWith(src) && url.endsWith('.ts')
      ? { format: 'module', source: transformSync(readFileSync(fileURLToPath(url), 'utf8'), { loader: 'ts' }).code, shortCircuit: true }
      : nextLoad(url, context),
})

let args
try {
  args = parseArgs({ allowPositionals: true, options: { 'asset-base': { type: 'string' } } })
} catch {}
const [root, out, ...rest] = args?.positionals ?? []
if (!root || !out || rest.length) {
  console.error('Uso: storefront-core-build <pasta do tema> <pasta de saída> [--asset-base <base>]')
  process.exit(2)
}
const { buildTheme } = await import('../src/build.ts')
try {
  const { theme, version, core } = await buildTheme({ root, out, assetBase: args.values['asset-base'] })
  console.log(`${theme} ${version}, com o núcleo ${core}: ${out}`)
} catch (error) {
  console.error(error instanceof Error ? error.message : error)
  process.exit(1)
}
