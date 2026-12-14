import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, relative } from 'node:path'
import { after, test } from 'node:test'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { buildTheme } from './build.ts'
import { eleganzio } from './fixtures.test.ts'
import { KIT } from './kit.ts'
import { MODEL_VERSION } from './model.ts'
import { configSchema } from './schema.ts'

const temp = mkdtempSync(join(tmpdir(), 'tema-'))
after(() => rmSync(temp, { recursive: true, force: true }))
const bin = fileURLToPath(new URL('../bin/storefront-core-build.js', import.meta.url))

const json = (entries: [string, unknown][], path: (name: string) => string) => entries.map(([name, value]): [string, string] => [path(name), JSON.stringify(value)])

function theme(name: string, change: (files: Record<string, string>) => void = () => {}) {
  const { manifest, settings, sections, templates, presets } = eleganzio()
  const files: Record<string, string> = Object.fromEntries([
    ['theme.json', JSON.stringify(manifest)],
    ['config/settings_schema.json', JSON.stringify(settings)],
    ...json(Object.entries(sections), (type) => `sections/${type}/schema.json`),
    ...json(Object.entries(templates), (page) => `templates/${page}.json`),
    ...json(Object.entries(presets ?? {}), (preset) => `config/presets/${preset}.json`),
    ['src/buy.tsx', "'use client'\nexport const Buy = ({ label }: { label: string }) => `<button>${label}</button>`\nexport const BagProvider = () => 'sacola'\nexport const useBag = () => 0\nexport const LIMIT = 3\nexport const Memo = { $$typeof: Symbol.for('react.memo') }\n"],
    ['src/island.tsx', 'export const island = (name: string, Component: (props: any) => string) => (props: any) => `<yampi-island data-c="${name}">${Component(props)}</yampi-island>`\nexport const provider = (Component: () => string) => () => `<raiz>${Component()}</raiz>`\n'],
    ['src/menu.tsx', "'use client'\nexport const Menu = () => '<nav></nav>'\n"],
    ['src/client.tsx', "import { Buy } from './buy'\nconsole.log(Buy)\n"],
    ['src/index.tsx', "import { MODEL_VERSION } from '@useyampi/storefront-core/model'\nimport { BagProvider, Buy, LIMIT, Memo, useBag } from './buy'\nimport { Menu } from './menu'\ndeclare const __CLIENT_SCRIPT__: string\nexport default { fetch: () => new Response([Buy({ label: 'Comprar' }), BagProvider(), useBag(), LIMIT, typeof Memo, Menu(), MODEL_VERSION, __CLIENT_SCRIPT__].join('|')) }\n"],
    ['public/logo.svg', '<svg/>'],
  ])
  change(files)
  const root = join(temp, name)
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true })
    writeFileSync(join(root, path), content)
  }
  return root
}

test('o build gera o Worker, os assets, o contrato, o schema e o manifesto do tema', async () => {
  const out = join(temp, 'saida')
  const manifest = await buildTheme({ root: theme('loja'), out })
  const read = (path: string) => readFileSync(join(out, path), 'utf8')
  const core = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version
  assert.deepEqual(manifest, { theme: 'eleganzio', version: '1.0.0', core, compatibility_date: '2026-09-01', asset_base: '/_yampi/tema/' })
  assert.deepEqual(JSON.parse(read('manifest.json')), manifest)
  const { manifest: own, settings, sections, templates, presets } = eleganzio()
  const sorted = (record: Record<string, unknown>) => Object.fromEntries(Object.entries(record).sort(([a], [b]) => (a < b ? -1 : 1)))
  assert.equal(read('contract.json'), JSON.stringify({ manifest: own, settings, sections: sorted(sections), templates: sorted(templates), groups: {}, presets: sorted(presets ?? {}) }))
  assert.equal(read('schema.json'), `${JSON.stringify(configSchema(JSON.parse(read('contract.json'))), null, 2)}\n`)
  assert.equal(read('assets/logo.svg'), '<svg/>')

  const { default: worker } = await import(pathToFileURL(join(out, 'worker.js')).href)
  const [buy, bag, hook, limit, memo, menu, model, script] = (await (await worker.fetch()).text()).split('|')
  assert.equal(buy, '<yampi-island data-c="Buy"><button>Comprar</button></yampi-island>')
  assert.equal(bag, '<raiz>sacola</raiz>')
  assert.equal(hook, '0')
  assert.equal(limit, '3')
  assert.equal(memo, 'function')
  assert.equal(menu, '<nav></nav>')
  assert.equal(model, String(MODEL_VERSION))
  assert.match(script, /^\/_yampi\/tema\/js\/client\.\w+\.js$/)
  assert.ok(existsSync(join(out, 'assets', script.slice('/_yampi/tema/'.length))))
})

test('o catálogo vai no contrato, e o build confere as imagens dele no que vai do public/ para os assets', async () => {
  const manifest = (src: string) => ({ ...eleganzio().manifest, catalog: { images: [{ src, alt: 'Página inicial' }], demo: 'https://demo.minha-loja.com.br' } })
  const root = theme('catalogo', (files) => {
    files['theme.json'] = JSON.stringify(manifest('catalogo/inicio.webp'))
    files['public/catalogo/inicio.webp'] = 'x'.repeat(1024 * 1024)
    files['public/catalogo/.oculta.webp'] = 'x'
    files['public/.catalogo/inicio.webp'] = 'x'
  })
  const out = join(temp, 'saida-catalogo')
  await buildTheme({ root, out })
  assert.deepEqual(JSON.parse(readFileSync(join(out, 'contract.json'), 'utf8')).manifest, manifest('catalogo/inicio.webp'))
  for (const src of ['catalogo/fim.webp', 'catalogo/Inicio.webp', 'catalogo/.oculta.webp', '.catalogo/inicio.webp']) {
    writeFileSync(join(root, 'theme.json'), JSON.stringify(manifest(src)))
    await assert.rejects(buildTheme({ root, out }), { message: `theme.json catalog.images[0].src: falta o arquivo public/${src}` }, src)
  }
  writeFileSync(join(root, 'theme.json'), JSON.stringify(manifest('catalogo/inicio.webp')))
  writeFileSync(join(root, 'public/catalogo/inicio.webp'), 'x'.repeat(1024 * 1024 + 1))
  await assert.rejects(buildTheme({ root, out }), { message: 'theme.json catalog.images[0].src: esperava uma imagem de até 1 MB' })
})

test('o public/ só leva arquivos e pastas: um link nele, ou ele como link, para o build antes de gravar fora da saída', async () => {
  const outside = join(temp, 'fora-public')
  mkdirSync(outside)
  writeFileSync(join(outside, 'alvo.txt'), 'intacto')
  writeFileSync(join(outside, 'a.css'), 'a{background:url(/_yampi/tema/x.png)}')
  const cases: [string, (root: string) => void, string][] = [
    ['public-arquivo', (root) => symlinkSync(join(outside, 'alvo.txt'), join(root, 'public/alvo.txt')), 'public/alvo.txt: o public/ só leva arquivos e pastas, e não links'],
    ['public-pasta', (root) => symlinkSync(outside, join(root, 'public/js')), 'public/js: o public/ só leva arquivos e pastas, e não links'],
    [
      'public-link',
      (root) => {
        rmSync(join(root, 'public'), { recursive: true })
        symlinkSync(outside, join(root, 'public'))
      },
      'public: precisa ser uma pasta, e não um link',
    ],
  ]
  for (const [name, link, message] of cases) {
    const root = theme(name)
    link(root)
    await assert.rejects(buildTheme({ root, out: join(temp, `saida-${name}`), assetBase: '/_yampi/tema/v2/' }), { message }, name)
  }
  assert.deepEqual(readdirSync(outside).sort(), ['a.css', 'alvo.txt'])
  assert.equal(readFileSync(join(outside, 'a.css'), 'utf8'), 'a{background:url(/_yampi/tema/x.png)}')
})

test('a base dos arquivos vale para o script das ilhas, o CSS e os endereços que o tema escreve, e os arquivos ficam em assets/', async () => {
  const root = theme('base', (files) => {
    files['src/fonts.css'] = '@font-face{src:url(/_yampi/tema/fonts/a.woff2)}'
    files['public/fonts/b.woff2'] = 'wOF2 /_yampi/tema/'
    files['src/buy.tsx'] += "export const ICON = '/_yampi/tema/icone.svg'\n"
    files['src/client.tsx'] += "console.log('/_yampi/tema/navegador.svg')\n"
    files['src/index.tsx'] = "import css from './fonts.css'\nimport { Buy, ICON } from './buy'\ndeclare const __CLIENT_SCRIPT__: string\nexport default { fetch: () => new Response([css, ICON, '</_yampi/tema/fonts/a.woff2>', Buy({ label: 'Comprar' }), __CLIENT_SCRIPT__].join('|')) }\n"
  })
  const sheet = (base: string) => Buffer.from(`@font-face{src:url(${base}fonts/b.woff2)}/* \xe9 */`, 'latin1')
  mkdirSync(join(root, 'public/vendor'))
  writeFileSync(join(root, 'public/vendor/fontes.css'), sheet('/_yampi/tema/'), { mode: 0o444 })
  const cases: [string | undefined, string][] = [
    [undefined, '/_yampi/tema/'],
    ['/_yampi/tema/eleganzio-1-0-1/', '/_yampi/tema/eleganzio-1-0-1/'],
  ]
  for (const [assetBase, base] of cases) {
    const out = join(temp, `saida-base-${assetBase ? 'versao' : 'padrao'}`)
    assert.equal((await buildTheme({ root, out, assetBase })).asset_base, base)
    const { default: worker } = await import(pathToFileURL(join(out, 'worker.js')).href)
    const [css, icon, preload, buy, script] = (await (await worker.fetch()).text()).split('|')
    assert.deepEqual([css, icon, preload, buy], [`@font-face{src:url(${base}fonts/a.woff2)}`, `${base}icone.svg`, `<${base}fonts/a.woff2>`, '<yampi-island data-c="Buy"><button>Comprar</button></yampi-island>'])
    assert.ok(script.startsWith(base))
    assert.match(script.slice(base.length), /^js\/client\.\w+\.js$/)
    assert.ok(readFileSync(join(out, 'assets', script.slice(base.length)), 'utf8').includes(`"${base}navegador.svg"`))
    assert.deepEqual(readFileSync(join(out, 'assets/vendor/fontes.css')), sheet(base))
    assert.equal(statSync(join(out, 'assets/vendor/fontes.css')).mode & 0o777, 0o444)
    assert.equal(readFileSync(join(out, 'assets/fonts/b.woff2'), 'utf8'), 'wOF2 /_yampi/tema/')
  }
})

test('a base dos arquivos começa e termina em / e não tem parte vazia, . nem ..', async () => {
  for (const assetBase of ['_yampi/tema/', '/_yampi/tema', '/_yampi/../tema/', '/./', '//cdn.test/', '/a b/', '/a"/']) {
    await assert.rejects(buildTheme({ root: theme('base-invalida'), out: join(temp, 'saida-base-invalida'), assetBase }), /^Error: a base dos arquivos/, assetBase)
  }
  assert.ok(!existsSync(join(temp, 'saida-base-invalida')))
})

test('o binário passa a --asset-base ao build e recusa a opção sem valor', () => {
  const out = join(temp, 'saida-binario')
  execFileSync(process.execPath, [bin, theme('binario'), out, '--asset-base', '/_yampi/tema/v2/'], { stdio: 'pipe' })
  assert.equal(JSON.parse(readFileSync(join(out, 'manifest.json'), 'utf8')).asset_base, '/_yampi/tema/v2/')
  assert.throws(() => execFileSync(process.execPath, [bin, theme('binario'), out, '--asset-base'], { stdio: 'pipe' }), { status: 2 })
})

test('o build registra as seções que têm index.tsx, e a que só tem schema.json segue valendo', async () => {
  const root = theme('secoes', (files) => {
    files['sections/hero/index.tsx'] = "import type { SectionProps } from '@useyampi/storefront-core/sections'\nexport default ({ id, settings, preview }: SectionProps<{ banners: number[] }>) => `<hero data-id=\"${id}\">${settings.banners.length}${preview}</hero>`\n"
    files['sections/.rascunho/index.tsx'] = "import './nada'\nexport default () => ''\n"
    files['src/index.tsx'] = "import { sections } from '@useyampi/storefront-core/sections'\nexport default { fetch: () => new Response([Object.keys(sections).join(), sections.hero({ id: 'h1', settings: { banners: [7] }, store: {} as never, model: {} as never, preview: true })].join('|')) }\n"
    files['src/client.tsx'] = "import { sections } from '@useyampi/storefront-core/sections'\nconsole.log(sections)\n"
  })
  const out = join(temp, 'saida-secoes')
  await buildTheme({ root, out })
  const { default: worker } = await import(pathToFileURL(join(out, 'worker.js')).href)
  assert.equal(await (await worker.fetch()).text(), 'hero|<hero data-id="h1">1true</hero>')
})

test('com a landing page, o contrato e o schema levam o kit, e o tema desenha todas as seções dele', async () => {
  const landing = (files: Record<string, string>) => {
    files['templates/landing.json'] = JSON.stringify({ sections: [{ id: 'compra', type: 'kit-offer' }] })
    for (const type of Object.keys(KIT)) files[`sections/${type}/index.tsx`] = `export default () => '${type}'\n`
    files['src/index.tsx'] = "import { sections } from '@useyampi/storefront-core/sections'\nexport default { fetch: () => new Response(Object.keys(sections).join()) }\n"
  }
  const out = join(temp, 'saida-landing')
  await buildTheme({ root: theme('landing', landing), out })
  const contract = JSON.parse(readFileSync(join(out, 'contract.json'), 'utf8'))
  assert.deepEqual(Object.keys(contract.sections), [...Object.keys(eleganzio().sections).sort(), ...Object.keys(KIT)])
  assert.deepEqual(contract.sections['kit-countdown'], KIT['kit-countdown'])
  assert.ok(JSON.parse(readFileSync(join(out, 'schema.json'), 'utf8')).properties.pages.properties.landing)
  const { default: worker } = await import(pathToFileURL(join(out, 'worker.js')).href)
  assert.equal(await (await worker.fetch()).text(), Object.keys(KIT).join())

  const incomplete = theme('landing-sem-kit', (files) => {
    landing(files)
    delete files['sections/kit-faq/index.tsx']
    delete files['sections/kit-story/index.tsx']
  })
  const message = (type: string) => `sections/${type}/index.tsx: o tema com templates/landing.json desenha todas as seções do kit de conversão`
  await assert.rejects(buildTheme({ root: incomplete, out: join(temp, 'saida-sem-kit') }), { message: [message('kit-faq'), message('kit-story')].join('\n') })

  const own = theme('landing-com-schema', (files) => {
    landing(files)
    files['sections/kit-faq/schema.json'] = JSON.stringify(KIT['kit-faq'])
  })
  await assert.rejects(buildTheme({ root: own, out: join(temp, 'saida-kit-proprio') }), { message: 'sections/kit-faq/schema.json: o schema das seções do kit vem do núcleo, e a pasta leva só o index.tsx' })
})

test('sem a landing page, o kit não entra, e a pasta de uma seção dele não é lida', async () => {
  const out = join(temp, 'saida-sem-landing')
  await buildTheme({ root: theme('sem-landing', (files) => (files['sections/kit-faq/index.tsx'] = "export default () => 'kit-faq'\n")), out })
  const contract = JSON.parse(readFileSync(join(out, 'contract.json'), 'utf8'))
  assert.deepEqual(Object.keys(contract.sections), Object.keys(eleganzio().sections).sort())
  assert.equal(contract.templates.landing, undefined)
})

test('a diretiva das ilhas vale depois dos comentários do topo, sem demora num arquivo cheio deles, e comentada não vale', async () => {
  const root = theme('diretiva', (files) => {
    files['src/lento.ts'] = `${'/'.repeat(10_000)}\n${'/**/'.repeat(10_000)}\nexport const x = 1\n`
    files['src/comentada.tsx'] = "// 'use client'\nexport const Comentada = () => 'comentada'\n"
    files['src/buy.tsx'] = `// ${'/'.repeat(10_000)}\n/** ilha */\n${files['src/buy.tsx']}`
    files['src/client.tsx'] += "import { x } from './lento'\nimport { Comentada } from './comentada'\nconsole.log(x, Comentada)\n"
    files['src/index.tsx'] = "import { Buy } from './buy'\nimport { Comentada } from './comentada'\nexport default { fetch: () => new Response([Buy({ label: 'Comprar' }), Comentada()].join('|')) }\n"
  })
  const out = join(temp, 'saida-diretiva')
  execFileSync(process.execPath, [bin, root, out], { stdio: 'pipe', timeout: 10_000 })
  const { default: worker } = await import(pathToFileURL(join(out, 'worker.js')).href)
  assert.equal(await (await worker.fetch()).text(), '<yampi-island data-c="Buy"><button>Comprar</button></yampi-island>|comentada')
})

test('o build recusa export default numa ilha, que o src/client.tsx registra pelo nome', async () => {
  const root = theme('padrao', (files) => (files['src/buy.tsx'] += 'export default Buy\n'))
  await assert.rejects(buildTheme({ root, out: join(temp, 'saida-padrao') }), /^Error: src\/buy\.tsx tem export default: exporte o componente da ilha pelo nome/)
  assert.ok(!existsSync(join(temp, 'saida-padrao')))
})

test('o build só aceita os pacotes do ambiente e os arquivos do próprio tema', async () => {
  writeFileSync(join(temp, 'fora.ts'), 'export {}\n')
  const cases: [string, string, RegExp][] = [
    ['pacote', "import 'lodash'", /o tema importa lodash, que não está no ambiente do build/],
    ['fora', "import '../../fora.ts'", /\.\.\/\.\.\/fora\.ts fica fora da pasta do tema/],
    ['fora-nada', "import '../../nada.ts'", /\.\.\/\.\.\/nada\.ts fica fora da pasta do tema/],
    ['node', "import 'node:fs'", /o tema importa node:fs/],
    ['shim', "import 'next/../../../fora'", /next\/\.\.\/\.\.\/\.\.\/fora fica fora da pasta do tema/],
    ['shim-nada', "import 'next/../../../nada'", /next\/\.\.\/\.\.\/\.\.\/nada fica fora da pasta do tema/],
    ['nucleo', `import '@useyampi/storefront-core/${relative(dirname(fileURLToPath(import.meta.url)), join(temp, 'fora'))}'`, /o núcleo não exporta/],
  ]
  for (const [name, line, error] of cases) {
    const root = theme(name, (files) => (files['src/index.tsx'] = `${line}\n${files['src/index.tsx']}`))
    await assert.rejects(buildTheme({ root, out: join(temp, `saida-${name}`) }), error, name)
  }
  const linked = theme('link', (files) => (files['src/index.tsx'] = `import 'next/fora'\n${files['src/index.tsx']}`))
  mkdirSync(join(linked, 'src/shims'))
  symlinkSync(join(temp, 'fora.ts'), join(linked, 'src/shims/fora.ts'))
  await assert.rejects(buildTheme({ root: linked, out: join(temp, 'saida-link') }), /next\/fora fica fora da pasta do tema/)
})

test('o build não lê o tsconfig.json nem o jsconfig.json do tema, que levariam o esbuild a arquivos de fora dele', async () => {
  const root = theme('tsconfig', (files) => {
    files['src/tsconfig.json'] = '{ "extends": "/etc/hosts" }'
    files['jsconfig.json'] = '{ "extends": "/etc/hosts" }'
  })
  await buildTheme({ root, out: join(temp, 'saida-tsconfig') })
})

test('o build acha os arquivos do tema sem ler os package.json dele, que levariam o esbuild a arquivos de fora', async () => {
  const hosts = `${'../'.repeat(30)}etc/hosts`
  const root = theme('package-json', (files) => {
    files['package.json'] = JSON.stringify({ browser: { './src/client.tsx': hosts, './src/buy.tsx': hosts } })
    files['src/package.json'] = '{ quebrado'
  })
  await buildTheme({ root, out: join(temp, 'saida-package-json') })
})

test('um import da pasta do tema acha o index dela, sem olhar os arquivos ao lado da pasta', async () => {
  const root = theme('raiz', (files) => {
    files['index.ts'] = "export const RAIZ = 'raiz'\n"
    files['src/index.tsx'] = "import { RAIZ } from '..'\nexport default { fetch: () => new Response(RAIZ) }\n"
  })
  writeFileSync(`${root}.tsx`, "export const RAIZ = 'vizinho'\n")
  const out = join(temp, 'saida-raiz')
  await buildTheme({ root, out })
  const { default: worker } = await import(pathToFileURL(join(out, 'worker.js')).href)
  assert.equal(await (await worker.fetch()).text(), 'raiz')
})

test('um import que o sistema de arquivos recusa dá o erro do tema, sem o caminho absoluto', async () => {
  const looped = theme('ciclo', (files) => (files['src/index.tsx'] = `import './ciclo'\n${files['src/index.tsx']}`))
  symlinkSync('ciclo', join(looped, 'src/ciclo'))
  await assert.rejects(buildTheme({ root: looped, out: join(temp, 'saida-ciclo') }), { message: 'src/index.tsx:1:8: a pasta do tema não tem ./ciclo' })
  const long = `./${'a'.repeat(300)}`
  const named = theme('nome-longo', (files) => (files['src/index.tsx'] = `import '${long}'\n${files['src/index.tsx']}`))
  await assert.rejects(buildTheme({ root: named, out: join(temp, 'saida-nome-longo') }), { message: `src/index.tsx:1:8: a pasta do tema não tem ${long}` })
})

test('um erro mostra "…" no lugar do caminho de um arquivo de fora da pasta do tema', async () => {
  const exported = theme('fora-export', (files) => (files['src/index.tsx'] = `import { Nada } from '@useyampi/storefront-core/model'\nconsole.log(Nada)\n${files['src/index.tsx']}`))
  await assert.rejects(buildTheme({ root: exported, out: join(temp, 'saida-fora-export') }), { message: 'src/index.tsx:1:10: No matching export in "…" for import "Nada"' })
  const core = theme('fora-nucleo', (files) => (files['src/index.tsx'] = `import '@useyampi/storefront-core/build'\n${files['src/index.tsx']}`))
  await assert.rejects(buildTheme({ root: core, out: join(temp, 'saida-fora-nucleo') }), (error: Error) => /^…:\d+:\d+: /m.test(error.message) && !error.message.includes('../'))
})

test('um JSON do tema que não abre aponta o arquivo, a linha e a coluna, contada em caracteres a partir de 1', async () => {
  const root = theme('json-quebrado', (files) => (files['sections/hero/schema.json'] = '{\n  "name": "Seção de destaque",\n  "settings": [\n    { "id": "título", "label": "Título" },\n  ]\n}\n'))
  await assert.rejects(buildTheme({ root, out: join(temp, 'saida-json-quebrado') }), { message: 'sections/hero/schema.json:4:42: JSON does not support trailing commas' })
  const empty = theme('json-vazio', (files) => (files['theme.json'] = ''))
  await assert.rejects(buildTheme({ root: empty, out: join(temp, 'saida-json-vazio') }), { message: 'theme.json:1:1: Unexpected end of file in JSON' })
  const spaced = theme('json-espaco', (files) => (files['sections/hero/schema.json'] = '{\n  "name": "Seção\u00a0de destaque",\u2028  "settings": []\n}\n'))
  await assert.rejects(buildTheme({ root: spaced, out: join(temp, 'saida-json-espaco') }), /^Error: sections\/hero\/schema\.json:2:31: /)
  for (const digit of ['8', '9']) {
    const escaped = theme(`json-escape-${digit}`, (files) => (files['theme.json'] = `{"name":"abc\\${digit}"}`))
    await assert.rejects(buildTheme({ root: escaped, out: join(temp, `saida-json-escape-${digit}`) }), /^Error: theme\.json:1:14: /, digit)
  }
  const missing = theme('json-ausente', (files) => delete files['config/settings_schema.json'])
  await assert.rejects(buildTheme({ root: missing, out: join(temp, 'saida-json-ausente') }), { message: 'config/settings_schema.json: a pasta do tema não tem este arquivo' })
})

test('o contrato só sai de arquivos da pasta do tema: link para fora e FIFO dão o erro de arquivo ausente, sem nada do destino', async () => {
  const outside = join(temp, 'fora-contrato')
  mkdirSync(outside)
  writeFileSync(join(outside, 'segredo.json'), '{ "MARCADOR": 1 }')

  const file = theme('contrato-link')
  rmSync(join(file, 'theme.json'))
  symlinkSync(join(outside, 'segredo.json'), join(file, 'theme.json'))
  await assert.rejects(buildTheme({ root: file, out: join(temp, 'saida-contrato-link') }), { message: 'theme.json: a pasta do tema não tem este arquivo' })

  const folder = theme('contrato-pasta')
  rmSync(join(folder, 'templates'), { recursive: true })
  symlinkSync(outside, join(folder, 'templates'))
  await assert.rejects(buildTheme({ root: folder, out: join(temp, 'saida-contrato-pasta') }), (error: Error) => error.message.includes('templates/home.json : falta o modelo desta página') && !error.message.includes('segredo'))

  const fifo = theme('contrato-fifo')
  rmSync(join(fifo, 'config/settings_schema.json'))
  execFileSync('mkfifo', [join(fifo, 'config/settings_schema.json')])
  assert.throws(() => execFileSync(process.execPath, [bin, fifo, join(temp, 'saida-contrato-fifo')], { encoding: 'utf8', stdio: 'pipe', timeout: 10_000 }), { stderr: 'config/settings_schema.json: a pasta do tema não tem este arquivo\n' })
})

test('um erro do esbuild sai com o arquivo, a linha e a coluna em caracteres a partir de 1', async () => {
  const root = theme('sintaxe', (files) => (files['src/index.tsx'] += "export const aviso = 'ação' x\n"))
  await assert.rejects(buildTheme({ root, out: join(temp, 'saida-sintaxe') }), { message: 'src/index.tsx:6:29: Expected ";" but found "x"' })
  const based = theme('sintaxe-base', (files) => (files['src/index.tsx'] += "export const aviso = '/_yampi/tema/' x\n"))
  for (const assetBase of ['/x/', '/_yampi/tema/eleganzio-1-0-1/']) {
    await assert.rejects(buildTheme({ root: based, out: join(temp, 'saida-sintaxe-base'), assetBase }), { message: 'src/index.tsx:6:38: Expected ";" but found "x"' }, assetBase)
  }
  const untouched = theme('sintaxe-base-propria', (files) => (files['src/index.tsx'] += "export const aviso = '/x/' x\n"))
  await assert.rejects(buildTheme({ root: untouched, out: join(temp, 'saida-sintaxe-propria'), assetBase: '/x/' }), { message: 'src/index.tsx:6:28: Expected ";" but found "x"' })
  const mixed = theme('sintaxe-base-mista', (files) => (files['src/index.tsx'] += "export const a = '/x/' + '/_yampi/tema/' x\n"))
  await assert.rejects(buildTheme({ root: mixed, out: join(temp, 'saida-sintaxe-mista'), assetBase: '/x/' }), { message: 'src/index.tsx:6:42: Expected ";" but found "x"' })
  const suffixed = theme('sintaxe-base-sufixo', (files) => {
    files['src/aviso.ts'] = "export const aviso = '/_yampi/tema/' x\n"
    files['src/index.tsx'] = `import './aviso.ts?v=1'\n${files['src/index.tsx']}`
  })
  await assert.rejects(buildTheme({ root: suffixed, out: join(temp, 'saida-sintaxe-sufixo'), assetBase: '/x/' }), { message: 'src/aviso.ts?v=1:1:38: Expected ";" but found "x"' })
  for (const [name, newline] of [['cr', '\r'], ['crlf', '\r\n'], ['ls', '\u2028']]) {
    const ended = theme(`sintaxe-base-${name}`, (files) => (files['src/index.tsx'] = `${files['src/index.tsx']}export const aviso = '/_yampi/tema/' x\n`.replaceAll('\n', newline)))
    await assert.rejects(buildTheme({ root: ended, out: join(temp, `saida-sintaxe-base-${name}`), assetBase: '/x/' }), { message: 'src/index.tsx:6:38: Expected ";" but found "x"' }, name)
  }
  const flags = theme('sintaxe-base-padrao', (files) => (files['src/index.tsx'] += 'export const re = /_yampi/tema/\n'))
  await assert.rejects(buildTheme({ root: flags, out: join(temp, 'saida-sintaxe-base-padrao') }), { message: 'src/index.tsx:6:27: Syntax error "t"' })
  await assert.rejects(buildTheme({ root: flags, out: join(temp, 'saida-sintaxe-base-dentro'), assetBase: '/a/b/' }), { message: 'src/index.tsx:6:19: Syntax error "b"' })
  const island = theme('sintaxe-base-ilha', (files) => (files['src/buy.tsx'] += 'export const re = /_yampi/tema/\n'))
  await assert.rejects(buildTheme({ root: island, out: join(temp, 'saida-sintaxe-base-ilha'), assetBase: '/x/' }), { message: 'src/buy.tsx:7:27: Syntax error "t"' })
})

test('o build recusa o schema da configuração acima de 1 MiB, medido como a plataforma mede', async () => {
  const select = (id: string, values: (number | string)[]) => ({ id, type: 'select', label: id, options: values.map((value, index) => ({ value, label: `Opção ${index}` })) })
  const sized = (name: string, fill: string, power = (exponent: number): number | string => exponent) => {
    const root = theme(name, (files) => {
      const settings = JSON.parse(files['config/settings_schema.json'])
      settings.push(select('grande', Array.from({ length: 100 }, (_, index) => `${index}${fill.repeat(6_000)}`)), select('potencias', Array.from({ length: 100 }, (_, index) => power(21 + index))))
      files['config/settings_schema.json'] = JSON.stringify(settings)
    })
    return buildTheme({ root, out: join(temp, `saida-${name}`) }).then(
      () => 0,
      (error: Error) => Number(/^schema\.json: o schema da configuração tem (\d+) bytes e passa do limite de 1048576;/.exec(error.message)?.[1]),
    )
  }
  assert.equal(await sized('schema-letras', 'a'), 0)
  const numbers = await sized('schema-numeros', '/', (exponent) => Number(`1e${exponent}`))
  assert.ok(numbers > 1024 * 1024)
  assert.equal(numbers, await sized('schema-textos', '/', (exponent) => `1e+${exponent}`))
})

test('o build para quando o tema não passa no validador e só recria a saída de outro build', async () => {
  const root = theme('invalido', (files) => delete files['templates/home.json'])
  await assert.rejects(buildTheme({ root, out: join(temp, 'saida-invalido') }), /templates\/home\.json : falta o modelo desta página/)
  const valid = theme('valido', (files) => (files['manifest.json'] = JSON.stringify({ core: '0.0.0', compatibility_date: '2026-09-01' })))
  await assert.rejects(buildTheme({ root: valid, out: valid }), /é a pasta do tema ou fica acima dela/)
  const other = join(temp, 'outra')
  mkdirSync(other)
  writeFileSync(join(other, 'manifest.json'), '{}')
  writeFileSync(join(other, 'notas.txt'), 'notas')
  await assert.rejects(buildTheme({ root: valid, out: other }), /não é a saída de um build/)
  assert.ok(existsSync(join(valid, 'theme.json')))
  assert.ok(existsSync(join(other, 'notas.txt')))
  const out = join(temp, 'saida-valido')
  await buildTheme({ root: valid, out })
  await buildTheme({ root: valid, out })
  assert.ok(existsSync(join(out, 'worker.js')))
})

test('um build que falha deixa a saída anterior como estava, e o seguinte a recria', async () => {
  const out = join(temp, 'saida-falha', 'dist')
  await buildTheme({ root: theme('falha'), out })
  const worker = readFileSync(join(out, 'worker.js'), 'utf8')
  const broken = theme('falha', (files) => (files['src/index.tsx'] = `import './nada'\n${files['src/index.tsx']}`))
  await assert.rejects(buildTheme({ root: broken, out }), /nada/)
  assert.equal(readFileSync(join(out, 'worker.js'), 'utf8'), worker)
  assert.deepEqual(readdirSync(dirname(out)), ['dist'])
  await buildTheme({ root: theme('falha'), out })
  assert.deepEqual(readdirSync(dirname(out)), ['dist'])
})

test('uma pasta só de leitura no public/ não faz falhar o build seguinte, que já trocou a saída', async () => {
  const root = theme('leitura', (files) => (files['public/vendor/logo.svg'] = '<svg/>'))
  chmodSync(join(root, 'public/vendor'), 0o555)
  const out = join(temp, 'saida-leitura', 'dist')
  await buildTheme({ root, out })
  await buildTheme({ root, out })
  assert.equal(readFileSync(join(out, 'assets/vendor/logo.svg'), 'utf8'), '<svg/>')
  for (const name of readdirSync(dirname(out))) chmodSync(join(dirname(out), name, 'assets/vendor'), 0o755)
  chmodSync(join(root, 'public/vendor'), 0o755)
})
