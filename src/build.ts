import { build, transformSync, type Loader, type Location, type Message, type Plugin } from 'esbuild'
import { chmodSync, cpSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, renameSync, statSync, writeFileSync } from 'node:fs'
import { rm } from 'node:fs/promises'
import { basename, dirname, extname, join, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { KIT, KIT_PREFIX, withKit } from './kit.ts'
import { configSchema } from './schema.ts'
import type { Theme } from './theme.ts'
import { validateTheme } from './validate.ts'

export type BuildManifest = { theme: string; version: string; core: string; compatibility_date: string; asset_base: string }

const CORE = fileURLToPath(new URL('..', import.meta.url))
// Da pasta de cima do núcleo, para não achar as cópias que o npm aninha dentro dele.
const ENVIRONMENT = dirname(CORE)
const PACKAGES = ['react', 'react-dom', '@useyampi/store-components', '@useyampi/storefront-core']
const CORE_VERSION: string = JSON.parse(readFileSync(join(CORE, 'package.json'), 'utf8')).version
const COMPATIBILITY_DATE = '2026-09-01'
const ASSETS = '/_yampi/tema/'
const BASE = /^\/(?:(?!\.\.?\/)[\w.-]+\/)*$/
const EXTENSIONS = ['.tsx', '.ts', '.jsx', '.js', '.css', '.json']
const LOADERS: Record<string, Loader> = { '.js': 'js', '.mjs': 'js', '.cjs': 'js', '.jsx': 'jsx', '.ts': 'ts', '.mts': 'ts', '.cts': 'ts', '.tsx': 'tsx', '.css': 'css' }
// Cada comentário vai até o fim dele, de um jeito só: com mais de um, um arquivo sem a diretiva leva tempo exponencial.
const CLIENT = /^(?:\s|\/\/.*(?!.)|\/\*(?:(?!\*\/)[\s\S])*\*\/)*['"]use client['"]/
const NEWLINE = /\r\n|[\r\n\u2028\u2029]/
const OWN = Symbol('own')
// A plataforma mede o teto do schema no JSON escapado: / sai como \/, cada unidade UTF-16 fora do ASCII como \uXXXX e 1e+21 como 1.0e+21.
const MAX_SCHEMA = 1024 * 1024
const escapedLength = (schema: unknown) => {
  let exponents = 0
  const json = JSON.stringify(schema, (_, value) => {
    if (typeof value === 'number' && /^-?\d+e/.test(String(value))) exponents++
    return value
  })
  return json.length + 2 * exponents + (json.match(/\//g)?.length ?? 0) + 5 * (json.match(/[^\x00-\x7f]/g)?.length ?? 0)
}

const inside = (root: string, path: string) => path.startsWith(root + sep) && !path.slice(root.length).split(sep).includes('node_modules')
const packageName = (path: string) => path.split('/').slice(0, path.startsWith('@') ? 2 : 1).join('/')
const built = (dir: string) => {
  try {
    const { core, compatibility_date } = JSON.parse(readFileSync(join(dir, 'manifest.json'), 'utf8'))
    return typeof core === 'string' && typeof compatibility_date === 'string'
  } catch {
    return false
  }
}
const slug = (name: string) =>
  name
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
const located = (error: unknown, swapped = new Map<string, string>(), base = ASSETS) => {
  const errors = (error as { errors?: Message[] }).errors
  if (!errors?.length) return undefined
  const column = ({ file, line, lineText, column }: Location) => {
    const chars = Buffer.from(lineText).subarray(0, column).toString().length
    const original = swapped.get(file)?.split(NEWLINE)[line - 1]
    if (original === undefined) return chars + 1
    let at = 0
    for (let seen = 0; seen < chars && at < original.length; ) {
      const asset = original.startsWith(ASSETS, at)
      if (asset && seen + base.length > chars) break
      at += asset ? ASSETS.length : 1
      seen += asset ? base.length : 1
    }
    return at + 1
  }
  // O esbuild escreve com ../ o caminho de um arquivo de fora do tema, que mostraria as pastas da máquina do build.
  return new Error(errors.map(({ text, location }) => (location ? `${location.file.startsWith('../') ? '…' : location.file}:${location.line}:${column(location)}: ` : '') + text.replace(/"\.\.\/[^"]*"/g, '"…"')).join('\n'))
}

function jsonProblem(text: string, sourcefile: string, message: string) {
  try {
    transformSync(text, { loader: 'json', sourcefile, logLevel: 'silent' })
  } catch (error) {
    return located(error) ?? new Error(`${sourcefile}: ${message}`)
  }
  // O esbuild aceita fora das strings o espaço do JS, como BOM, U+00A0 e U+2028, e nelas \8 e \9; o JSON, não.
  const lines = text.match(/^(?:"(?:[^"\\]|\\[^89])*"|[^"\s]|[\t\n\r ])*(?:"(?:[^"\\]|\\[^89])*\\)?/)![0].split(NEWLINE)
  return new Error(`${sourcefile}:${lines.length}:${lines.at(-1)!.length + 1}: ${message}`)
}

// Link que sai do tema e o que não é arquivo nem pasta, como um FIFO, contam como ausentes: o erro do sistema de arquivos diria o que há no destino.
function readTheme(root: string) {
  const own = (path: string, kind: 'isFile' | 'isDirectory') => {
    try {
      const real = realpathSync(join(root, path))
      return inside(root, real) && statSync(real)[kind]() ? real : undefined
    } catch {
      return undefined
    }
  }
  const read = (path: string) => {
    let text: string
    try {
      const file = own(path, 'isFile')
      if (!file) throw new Error()
      text = readFileSync(file, 'utf8')
    } catch {
      throw new Error(`${path}: a pasta do tema não tem este arquivo`)
    }
    try {
      return JSON.parse(text)
    } catch (error) {
      throw jsonProblem(text, path, (error as Error).message)
    }
  }
  const each = (dir: string, file = '', keep = (_name: string) => true) => {
    const found = own(dir, 'isDirectory')
    return found
      ? Object.fromEntries(
          readdirSync(found)
            .filter((name) => !name.startsWith('.') && keep(name))
            .sort()
            .map((name) => [name.replace(/\.json$/, ''), read(`${dir}/${name}${file}`)]),
        )
      : {}
  }
  const section = (name: string) => {
    if (!name.startsWith(KIT_PREFIX)) return true
    if (own(`sections/${name}/schema.json`, 'isFile')) throw new Error(`sections/${name}/schema.json: o schema das seções do kit vem do núcleo, e a pasta leva só o index.tsx`)
    return false
  }
  return { manifest: read('theme.json'), settings: read('config/settings_schema.json'), sections: each('sections', '/schema.json', section), templates: each('templates'), groups: each('groups'), presets: each('config/presets') }
}

function publicFiles(root: string) {
  const dir = join(root, 'public')
  const found = lstatSync(dir, { throwIfNoEntry: false })
  if (found && !found.isDirectory()) throw new Error('public: precisa ser uma pasta, e não um link')
  return Object.fromEntries(
    (found ? readdirSync(dir, { recursive: true, withFileTypes: true }) : []).flatMap((entry) => {
      const file = join(entry.parentPath, entry.name)
      const path = relative(dir, file).split(sep).join('/')
      if (/(^|\/)\./.test(path)) return []
      if (!entry.isFile() && !entry.isDirectory()) throw new Error(`public/${path}: o public/ só leva arquivos e pastas, e não links`)
      return entry.isFile() ? [[path, statSync(file).size]] : []
    }),
  )
}

function environment(root: string, types: string[]): Plugin {
  return {
    name: 'environment',
    setup(build) {
      build.onResolve({ filter: /.*/ }, async (args) => {
        if (args.pluginData === OWN) return undefined
        if (args.path.startsWith('next/')) {
          const name = args.path.slice('next/'.length)
          if (!inside(root, join(root, 'src/shims', name))) return { errors: [{ text: `${args.path} fica fora da pasta do tema` }] }
          const shim = ['.tsx', '.ts'].map((extension) => join(root, 'src/shims', name + extension)).find((path) => existsSync(path))
          if (!shim) return { errors: [{ text: `falta src/shims/${name}.tsx, que troca o ${args.path} do store-components` }] }
          return inside(root, realpathSync(shim)) ? { path: shim } : { errors: [{ text: `${args.path} fica fora da pasta do tema` }] }
        }
        if (!inside(root, args.kind === 'entry-point' ? resolve(args.resolveDir, args.path) : args.importer)) return undefined
        // O resolvedor do esbuild lê os package.json do tema e segue o main e o browser deles até fora dele.
        // ponytail: sem o import em .js de um arquivo .ts, que o esbuild aceita; acrescente essa troca aqui se um tema precisar.
        if (/^[./]/.test(args.path)) {
          const path = args.path.replace(/[?#].*$/s, '')
          const target = resolve(args.resolveDir, path)
          if (target !== root && !inside(root, target)) return { errors: [{ text: `${args.path} fica fora da pasta do tema` }] }
          const missing = { errors: [{ text: `a pasta do tema não tem ${args.path}` }] }
          // O fs do Node põe o caminho absoluto na mensagem de erros como ELOOP e ENAMETOOLONG.
          try {
            const file = [target, ...EXTENSIONS.map((extension) => target + extension), ...EXTENSIONS.map((extension) => join(target, `index${extension}`))].find((candidate) => inside(root, candidate) && statSync(candidate, { throwIfNoEntry: false })?.isFile())
            const real = file && realpathSync(file)
            return real && inside(root, real) ? { path: real, suffix: args.path.slice(path.length) } : missing
          } catch {
            return missing
          }
        }
        const name = packageName(args.path)
        if (args.path === '@useyampi/storefront-core/sections') return { path: join(root, 'sections'), namespace: 'sections' }
        if (name === '@useyampi/storefront-core') {
          const file = join(CORE, 'src', `${args.path.slice(name.length + 1)}.ts`)
          return inside(join(CORE, 'src'), file) && existsSync(file) ? { path: file } : { errors: [{ text: `o núcleo não exporta ${args.path}` }] }
        }
        if (!PACKAGES.includes(name)) return { errors: [{ text: `o tema importa ${args.path}, que não está no ambiente do build: só ${PACKAGES.join(', ')} e os arquivos do próprio tema` }] }
        const found = await build.resolve(args.path, { kind: args.kind, resolveDir: ENVIRONMENT, pluginData: OWN })
        return found.errors.length ? { errors: [{ text: `o ambiente do build não tem ${args.path}` }] } : found
      })
      build.onLoad({ filter: /.*/, namespace: 'sections' }, ({ path }) => ({ resolveDir: root, contents: registry(path, types) }))
    },
  }
}

function registry(dir: string, types: string[]) {
  const names = types.filter((type) => existsSync(join(dir, type, 'index.tsx')))
  return [
    ...names.map((name, index) => `import section${index} from ${JSON.stringify(join(dir, name, 'index.tsx'))}`),
    `export const sections = { ${names.map((name, index) => `${JSON.stringify(name)}: section${index}`).join(', ')} }`,
  ].join('\n')
}

function islands(root: string, files: Map<string, string[]>): Plugin {
  const wrappers = JSON.stringify(join(root, 'src/island.tsx'))
  return {
    name: 'islands',
    setup(build) {
      build.onLoad({ filter: /\.[cm]?[jt]sx?$/ }, ({ path, suffix }) => {
        const names = suffix === '?original' ? undefined : files.get(path)
        if (!names) return undefined
        const original = JSON.stringify(`${path}?original`)
        const wrap = (name: string) => (name.endsWith('Provider') ? `provider(original.${name})` : `island(${JSON.stringify(name)}, original.${name})`)
        return {
          resolveDir: dirname(path),
          contents: [
            `import * as original from ${original}`,
            `import { island, provider } from ${wrappers}`,
            `export * from ${original}`,
            `const component = (value) => typeof value === 'function' || ['react.memo', 'react.forward_ref', 'react.lazy'].includes(value?.$$typeof?.description)`,
            ...names.filter((name) => /^[A-Z]/.test(name)).map((name) => `export const ${name} = component(original.${name}) ? ${wrap(name)} : original.${name}`),
          ].join('\n'),
        }
      })
    },
  }
}

function assetBase(root: string, base: string, swapped: Map<string, string>): Plugin {
  return {
    name: 'asset-base',
    setup(build) {
      if (base === ASSETS) return
      build.onLoad({ filter: /\.([cm]?[jt]sx?|css)$/ }, ({ path, suffix }) => {
        const contents = inside(root, path) ? readFileSync(path, 'utf8') : ''
        if (!contents.includes(ASSETS)) return undefined
        swapped.set(relative(root, path).split(sep).join('/') + suffix, contents)
        return { contents: contents.replaceAll(ASSETS, base), loader: build.initialOptions.loader?.[extname(path)] ?? LOADERS[extname(path)] }
      })
    },
  }
}

export async function buildTheme(options: { root: string; out: string; assetBase?: string }): Promise<BuildManifest> {
  const base = options.assetBase ?? ASSETS
  if (!BASE.test(base)) throw new Error(`a base dos arquivos tem de começar e terminar com / e só ter letras, números, _, - e ., sem parte vazia, . nem ..: ${base}`)
  const root = realpathSync(resolve(options.root))
  const out = resolve(options.out)
  const declared = readTheme(root)
  const problems = validateTheme({ ...declared, public: publicFiles(root) })
  if (problems.length) throw new Error(problems.map(({ file, path, message }) => `${file} ${path}: ${message}`).join('\n'))
  const theme = withKit(declared)
  const missing = Object.hasOwn(declared.templates, 'landing') ? Object.keys(KIT).filter((type) => !existsSync(join(root, 'sections', type, 'index.tsx'))) : []
  if (missing.length) throw new Error(missing.map((type) => `sections/${type}/index.tsx: o tema com templates/landing.json desenha todas as seções do kit de conversão`).join('\n'))
  const manifest: BuildManifest = { theme: slug(theme.manifest.name), version: theme.manifest.version, core: CORE_VERSION, compatibility_date: COMPATIBILITY_DATE, asset_base: base }
  if (!manifest.theme) throw new Error('theme.json name: o nome do tema precisa de letras ou números, que dão nome ao Worker')
  const schema = configSchema(theme as unknown as Theme)
  const size = escapedLength(schema)
  if (size > MAX_SCHEMA) throw new Error(`schema.json: o schema da configuração tem ${size} bytes e passa do limite de ${MAX_SCHEMA}; diminua os campos e as opções das seções, ou as páginas em que cada uma vale`)

  if (relative(existsSync(out) ? realpathSync(out) : out, root).split(sep)[0] !== '..') throw new Error(`${out} é a pasta do tema ou fica acima dela`)
  if (existsSync(out) && readdirSync(out).length > 0 && !built(out)) throw new Error(`${out} tem outros arquivos e não é a saída de um build`)

  const common = {
    bundle: true,
    format: 'esm',
    target: 'es2022',
    minify: true,
    jsx: 'automatic',
    // Sem isto, o esbuild lê o tsconfig.json e o jsconfig.json das pastas do tema e segue o extends deles até fora dela.
    tsconfigRaw: {},
    absWorkingDir: root,
    define: { 'process.env.NODE_ENV': '"production"' },
    logLevel: 'silent',
  } as const
  const swapped = new Map<string, string>()
  mkdirSync(dirname(out), { recursive: true })
  const work = realpathSync(mkdtempSync(join(dirname(out), `.${basename(out)}-`)))
  const previous = `${work}-anterior`
  try {
    const assets = join(work, 'assets')
    if (existsSync(join(root, 'public'))) cpSync(join(root, 'public'), assets, { recursive: true, filter: (path) => !basename(path).startsWith('.') })
    for (const entry of base !== ASSETS && existsSync(assets) ? readdirSync(assets, { recursive: true, withFileTypes: true }) : []) {
      const file = join(entry.parentPath, entry.name)
      const css = entry.isFile() && entry.name.endsWith('.css') ? readFileSync(file, 'latin1') : ''
      if (!css.includes(ASSETS)) continue
      const mode = statSync(file).mode & 0o777
      chmodSync(file, mode | 0o200)
      writeFileSync(file, css.replaceAll(ASSETS, base), 'latin1')
      chmodSync(file, mode)
    }
    const client = await build({ ...common, entryPoints: ['src/client.tsx'], platform: 'browser', outdir: join(assets, 'js'), entryNames: '[name].[hash]', metafile: true, plugins: [environment(root, Object.keys(theme.sections)), assetBase(root, base, swapped)] })
    const script = resolve(root, Object.keys(client.metafile.outputs).find((file) => file.endsWith('.js'))!)

    const imported = client.metafile.inputs['src/client.tsx'].imports.flatMap((input) => (input.external || input.path.startsWith('sections:') ? [] : [resolve(root, input.path)])).filter((path) => CLIENT.test(readFileSync(path, 'utf8')))
    const scan = imported.length ? await build({ entryPoints: imported, write: false, metafile: true, outdir: work, absWorkingDir: root, tsconfigRaw: common.tsconfigRaw, logLevel: 'silent', plugins: [environment(root, Object.keys(theme.sections))] }).catch((error) => Promise.reject(located(error) ?? error)) : undefined
    const files = new Map(Object.values(scan?.metafile.outputs ?? {}).map((output) => [resolve(root, output.entryPoint!), output.exports]))
    const unnamed = [...files].find(([, names]) => names.includes('default'))?.[0]
    if (unnamed) throw new Error(`${relative(root, unnamed)} tem export default: exporte o componente da ilha pelo nome, que é como o src/client.tsx a registra`)

    await build({
      ...common,
      entryPoints: ['src/index.tsx'],
      platform: 'neutral',
      conditions: ['workerd', 'worker', 'browser'],
      mainFields: ['module', 'main'],
      loader: { '.css': 'text' },
      define: { ...common.define, __CLIENT_SCRIPT__: JSON.stringify(base + relative(assets, script).split(sep).join('/')) },
      outfile: join(work, 'worker.js'),
      plugins: [environment(root, Object.keys(theme.sections)), islands(root, files), assetBase(root, base, swapped)],
    })

    writeFileSync(join(work, 'contract.json'), JSON.stringify(theme))
    writeFileSync(join(work, 'schema.json'), `${JSON.stringify(schema, null, 2)}\n`)
    writeFileSync(join(work, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`)
    if (existsSync(out)) renameSync(out, previous)
    renameSync(work, out)
    return manifest
  } catch (error) {
    if (existsSync(previous) && !existsSync(out)) renameSync(previous, out)
    throw located(error, swapped, base) ?? error
  } finally {
    // ponytail: o que o rm não apaga (pasta só de leitura vinda do public/) sobra ao lado da saída, sem falhar o build; chmod antes, se acontecer.
    await rm(work, { recursive: true, force: true }).catch(() => {})
    if (existsSync(out)) await rm(previous, { recursive: true, force: true }).catch(() => {})
  }
}
