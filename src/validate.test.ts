import assert from 'node:assert/strict'
import { test } from 'node:test'
import { eleganzio, store } from './fixtures.test.ts'
import { KIT, KIT_PREFIX } from './kit.ts'
import { validateConfig, validateTheme, type Problem } from './validate.ts'

const broken = (change: (theme: any) => void) => {
  const theme = eleganzio()
  change(theme)
  return validateTheme(theme)
}

const has = (problems: Problem[], file: string, path: string, message: RegExp) =>
  assert.ok(
    problems.some((problem) => problem.file === file && problem.path === path && message.test(problem.message)),
    `faltou ${file} ${path} ${message}; veio:\n${problems.map((problem) => `${problem.file} ${problem.path}: ${problem.message}`).join('\n')}`,
  )

test('o tema de exemplo passa', () => assert.deepEqual(validateTheme(eleganzio()), []))

test('o manifesto pede versão semântica, o modelo da plataforma e origens https', () => {
  const problems = broken((theme) => {
    theme.manifest.version = '1.0'
    theme.manifest.model = 1
    theme.manifest.hosts = { frame: ['http://youtube.com'], iframe: [] }
  })
  has(problems, 'theme.json', 'version', /1\.4\.0/)
  has(problems, 'theme.json', 'model', /modelo 2/)
  has(problems, 'theme.json', 'hosts.frame', /https/)
  has(problems, 'theme.json', 'hosts.iframe', /use connect/)
})

const image = { src: 'catalogo/inicio.webp', alt: 'Página inicial no computador' }
const demo = 'https://demo.minha-loja.com.br'
const listed = (catalog: unknown, files: Record<string, number> = { [image.src]: 1024 * 1024 }) => {
  const theme = eleganzio()
  return validateTheme({ ...theme, manifest: { ...theme.manifest, catalog }, public: files })
}

test('o catálogo leva só descrição, destaques, novidades, imagens, demonstração, segmentos e recursos, e só as imagens e a demonstração são obrigatórias', () => {
  assert.deepEqual(listed({ description: 'd'.repeat(300), highlights: Array(8).fill('h'.repeat(80)), changes: Array(10).fill('c'.repeat(160)), images: Array(8).fill({ ...image, alt: 'a'.repeat(120) }), demo }), [])
  assert.deepEqual(listed({ changes: [], images: [image], demo }), [])
  assert.deepEqual(listed({ images: [image], demo }), [])
  has(listed([image]), 'theme.json', 'catalog', /esperava/)
  has(listed({ images: [image], demo, tags: ['moda'] }), 'theme.json', 'catalog.tags', /não usa/)
  for (const catalog of [{ description: 'Moda feita à mão', demo }, { images: [], demo }, { images: Array(9).fill(image), demo }]) has(listed(catalog), 'theme.json', 'catalog.images', /de 1 a 8/)
  has(listed({ images: [image] }), 'theme.json', 'catalog.demo', /loja de demonstração/)
})

test('o catálogo aceita só os segmentos e os recursos da lista, sem repetir', () => {
  assert.deepEqual(listed({ images: [image], demo, segments: ['moda', 'beleza'], features: ['mega-menu', 'filtros-sem-recarregar'] }), [])
  assert.deepEqual(listed({ images: [image], demo, segments: [], features: [] }), [])
  has(listed({ images: [image], demo, segments: 'moda' }), 'theme.json', 'catalog.segments', /lista de segmentos/)
  has(listed({ images: [image], demo, segments: ['moda', 'roupas'] }), 'theme.json', 'catalog.segments[1]', /um dos segmentos/)
  has(listed({ images: [image], demo, features: ['mega-menu', 42] }), 'theme.json', 'catalog.features[1]', /um dos recursos/)
  has(listed({ images: [image], demo, features: ['cashback', 'cashback'] }), 'theme.json', 'catalog.features[1]', /repetido/)
})

test('a demonstração do catálogo é um endereço https de domínio, sem porta, usuário nem IP', () => {
  for (const url of [demo, 'https://minha-loja.com.br/colecao/verao?cor=azul', 'https://loja.com.br?x=1', 'https://loja.com.br#a', 'https://xn--loj-8ma.com.br'])
    assert.deepEqual(listed({ images: [image], demo: url }), [], url)
  for (const url of ['http://minha-loja.com.br', 'https://minha-loja.com.br:8443', 'https://loja.com:443', 'https://ana:senha@minha-loja.com.br', 'https://127.0.0.1', 'https://[::1]', 'https://localhost', 'https://loja', 'https://lojá.com.br', 'https://Loja.com.br', 'https://minha loja.com.br', 'https://%zz', '//minha-loja.com.br', `https://${'a'.repeat(190)}.com.br`, 42, null])
    has(listed({ images: [image], demo: url }), 'theme.json', 'catalog.demo', /loja de demonstração/)
})

test('a descrição, os destaques e o texto alternativo do catálogo são texto puro, com teto', () => {
  const text = (catalog: object) => listed({ images: [image], demo, ...catalog })
  has(text({ description: '<p>Moda</p>' }), 'theme.json', 'catalog.description', /texto puro/)
  has(text({ description: 'd'.repeat(301) }), 'theme.json', 'catalog.description', /até 300 caracteres/)
  for (const highlights of ['Sacola', Array(9).fill('Sacola lateral')]) has(text({ highlights }), 'theme.json', 'catalog.highlights', /até 8/)
  has(text({ highlights: ['Sacola lateral', ' '] }), 'theme.json', 'catalog.highlights[1]', /texto puro/)
  has(text({ highlights: ['h'.repeat(81)] }), 'theme.json', 'catalog.highlights[0]', /até 80 caracteres/)
  for (const changes of ['Loja de demonstração', Array(11).fill('Loja de demonstração')]) has(text({ changes }), 'theme.json', 'catalog.changes', /até 10 textos/)
  has(text({ changes: ['Loja de demonstração', '<b>Novo</b>'] }), 'theme.json', 'catalog.changes[1]', /texto puro/)
  has(text({ changes: ['c'.repeat(161)] }), 'theme.json', 'catalog.changes[0]', /até 160 caracteres/)
  has(text({ images: [{ src: image.src }] }), 'theme.json', 'catalog.images[0].alt', /texto puro/)
  has(text({ images: [{ ...image, alt: 'a'.repeat(121) }] }), 'theme.json', 'catalog.images[0].alt', /até 120 caracteres/)
})

test('cada imagem do catálogo é { src, alt }, e o src é um arquivo de public/ de até 1 MB', () => {
  has(listed({ images: [image.src] }), 'theme.json', 'catalog.images[0]', /"src"/)
  has(listed({ images: [{ ...image, title: 'Início' }] }), 'theme.json', 'catalog.images[0].title', /não usa/)
  for (const src of ['/catalogo/inicio.webp', 'catalogo/../inicio.webp', 'catalogo\\inicio.webp', 'catalogo/inicio.gif', 'catalogo/inicio', 42])
    has(listed({ images: [{ ...image, src }] }, { [src]: 1 }), 'theme.json', 'catalog.images[0].src', /caminho de public\//)
  has(listed({ images: [image] }, { 'catalogo/fim.webp': 1 }), 'theme.json', 'catalog.images[0].src', /falta o arquivo public\/catalogo\/inicio\.webp/)
  has(broken((theme) => (theme.manifest.catalog = { images: [image], demo })), 'theme.json', 'catalog.images[0].src', /falta o arquivo/)
  has(listed({ images: [image] }, { [image.src]: 1024 * 1024 + 1 }), 'theme.json', 'catalog.images[0].src', /até 1 MB/)
})

test('o public/ não leva _headers nem _redirects, em pasta nenhuma', () => {
  const problems = listed({ images: [image], demo }, { [image.src]: 1, _headers: 1, 'fontes/_redirects': 1, 'fontes/_headers.css': 1 })
  has(problems, 'public/_headers', '', /os cabeçalhos e os redirecionamentos são da plataforma/)
  has(problems, 'public/fontes/_redirects', '', /os cabeçalhos e os redirecionamentos são da plataforma/)
  assert.equal(problems.length, 2)
})

test('o schema só aceita texto puro', () => {
  const problems = broken((theme) => {
    theme.sections.shelf.settings[0].label = '<b>Título</b>'
    theme.sections.shelf.settings[2].options[1].label = 'Grade <3'
  })
  has(problems, 'sections/shelf/schema.json', 'settings[0].label', /texto puro/)
  has(problems, 'sections/shelf/schema.json', 'settings[2].options[1].label', /texto puro/)
})

test('cada campo tem id único, tipo conhecido e só as chaves do tipo', () => {
  const problems = broken((theme) => {
    const settings = theme.sections.shelf.settings
    settings[1].id = 'title'
    settings[1].default = 123
    settings[0].defualt = 'Novidades'
    settings.push({ id: 'Cor', type: 'colour', label: 'Cor' })
  })
  has(problems, 'sections/shelf/schema.json', 'settings[1].id', /repetido/)
  has(problems, 'sections/shelf/schema.json', 'settings[1].default', /dado da loja/)
  has(problems, 'sections/shelf/schema.json', 'settings[0].defualt', /não usa/)
  has(problems, 'sections/shelf/schema.json', 'settings[4].id', /minúsculas/)
  has(problems, 'sections/shelf/schema.json', 'settings[4].type', /desconhecido/)
})

test('o default precisa valer para o campo', () => {
  const problems = broken((theme) => {
    theme.sections.shelf.settings[2].default = 'list'
    theme.sections.shelf.settings[3].default = 9
    theme.settings[0].default = 'branco'
    theme.sections.perks.settings[0].default = [{ icon: 'rocket' }]
    theme.sections.story.settings[2].default = 'javascript:alert(1)'
  })
  has(problems, 'sections/shelf/schema.json', 'settings[2].default', /opções/)
  has(problems, 'sections/shelf/schema.json', 'settings[3].default', /limites/)
  has(problems, 'config/settings_schema.json', '[0].default', /hexadecimal/)
  has(problems, 'sections/perks/schema.json', 'settings[0].default', /item 0, icon/)
  has(problems, 'sections/story/schema.json', 'settings[2].default', /caminho/)
})

test('visible_if aponta para outro campo booleano ou de opções, com um valor que ele aceita', () => {
  const problems = broken((theme) => {
    const settings = theme.sections.shelf.settings
    settings[3].visible_if = { layout: 'list' }
    settings[0].visible_if = { collection: 1 }
    settings[1].visible_if = "layout == 'grid'"
  })
  has(problems, 'sections/shelf/schema.json', 'settings[3].visible_if.layout', /não aceita/)
  has(problems, 'sections/shelf/schema.json', 'settings[0].visible_if.collection', /booleano ou de opções/)
  has(problems, 'sections/shelf/schema.json', 'settings[1].visible_if', /"campo": valor/)
})

test('css só nas configurações globais, em cor, número ou opções, com variável única', () => {
  const problems = broken((theme) => {
    theme.settings[1].css = '--paper'
    theme.settings[2].css = '--notice'
    theme.settings.push({ id: 'accent', type: 'color', label: 'Destaque', css: 'accent' })
    theme.settings.push({ id: 'font', type: 'select', label: 'Fonte', css: '--font', options: [{ value: 'Didot;}body{display:none', label: 'Didot' }] })
    theme.sections.shelf.settings[2].css = '--layout'
  })
  has(problems, 'config/settings_schema.json', '[1].css', /repetida/)
  has(problems, 'config/settings_schema.json', '[2].css', /não usa/)
  has(problems, 'config/settings_schema.json', '[4].css', /variável CSS/)
  has(problems, 'config/settings_schema.json', '[5].options', /não aceitam/)
  has(problems, 'sections/shelf/schema.json', 'settings[2].css', /globais/)
})

test('a lista leva campos e não leva outra lista', () => {
  const problems = broken((theme) => {
    theme.sections.perks.settings[0].fields.push({ id: 'links', type: 'list', label: 'Links', fields: [{ id: 'url', type: 'url', label: 'Link' }] })
    theme.sections.perks.settings.push({ id: 'empty', type: 'list', label: 'Vazia', fields: [] })
  })
  has(problems, 'sections/perks/schema.json', 'settings[0].fields[2].type', /lista dentro de lista/)
  has(problems, 'sections/perks/schema.json', 'settings[1].fields', /ao menos um campo/)
})

test('a lista do tema também não traz dado da loja', () => {
  const picks = { id: 'picks', type: 'list', label: 'Escolhas', fields: [{ id: 'product', type: 'product', label: 'Produto' }] }
  const problems = broken((theme) => {
    theme.sections.perks.settings.push({ ...picks, default: [{ product: 42 }] })
    theme.templates.home.sections[2].settings = { picks: [{ product: 7 }] }
  })
  has(problems, 'sections/perks/schema.json', 'settings[1].default', /dados da loja/)
  has(problems, 'templates/home.json', 'sections[2].settings.picks', /dados da loja/)
  const theme: any = eleganzio()
  theme.sections.perks.settings.push(picks)
  assert.deepEqual(validateConfig(theme, { pages: { home: { sections: [{ id: 'perks', type: 'perks', settings: { picks: [{ product: 7 }] } }] } } }), [])
})

test('nomes que o objeto herda não quebram a validação', () => {
  const problems = broken((theme) => {
    theme.sections.shelf.settings.push({ id: 'extra', type: 'constructor', label: 'Extra' })
    theme.templates.home.sections.push({ id: 'x', type: 'constructor' })
    theme.sections.perks.settings[0].fields.push({ id: 'constructor', type: 'text', label: 'Construtor' })
  })
  has(problems, 'sections/shelf/schema.json', 'settings[4].type', /desconhecido/)
  has(problems, 'templates/home.json', 'sections[4].type', /não tem a seção constructor/)
  assert.equal(problems.filter((problem) => problem.file === 'sections/perks/schema.json').length, 0)
  has(validateConfig(eleganzio(), { pages: { home: { sections: [{ id: 'x', type: 'toString' }] } } }), 'pages/home.json', 'sections[0].type', /não tem a seção toString/)
})

test('entradas montadas para enganar o validador viram problemas, sem derrubá-lo', () => {
  let deep: any = 'x'
  for (let level = 0; level < 5000; level++) deep = [deep]
  const problems = broken((theme) => {
    theme.settings.push({ id: 'font', type: ['select'], label: 'Fonte', css: '--font', options: [{ value: '</style>', label: '<b>Didot</b>' }] })
    theme.settings.push({ id: 'deep', type: deep, label: 'Fundo' })
    theme.settings.push({ id: 'mode', type: 'select', label: 'Modo', css: '--mode', options: [{ value: deep, label: 'Modo' }] })
    theme.sections.shelf.settings.push({ id: 'x', type: 'nope', label: 'X' }, { id: 'x', type: 'text', label: 'X' })
  })
  has(problems, 'config/settings_schema.json', '[4].type', /nome do tipo/)
  has(problems, 'config/settings_schema.json', '[5].type', /nome do tipo/)
  has(problems, 'config/settings_schema.json', '[6].options[0]', /value/)
  has(problems, 'sections/shelf/schema.json', 'settings[5].id', /repetido/)
  has(validateConfig(eleganzio(), { pages: { home: { sections: [{ id: 'x', type: deep }] } } }), 'pages/home.json', 'sections[0].type', /tipo da seção/)
})

test('valores que não viram texto nem número e listas sem fim viram problemas, sem derrubar o validador', () => {
  const opaque = () => ({ valueOf: null, toString: null })
  let nested: any = { id: 'leaf', type: 'text', label: 'Folha' }
  for (let level = 0; level < 5000; level++) nested = { id: 'nested', type: 'list', label: 'Lista', fields: [nested] }
  const problems = broken((theme) => {
    Object.assign(theme.sections.shelf.settings[3], { min: opaque(), step: opaque() })
    theme.sections.hero.limit = opaque()
    theme.sections.perks.settings[0].max = opaque()
    theme.sections.perks.settings[0].fields.push({ id: opaque(), type: 'text', label: 'X' })
    theme.sections.perks.settings.push(nested)
    theme.templates.home.sections[1].settings.columns = 3
    theme.templates.home.sections[2].settings = { items: [{ icon: 'truck', text: 'Frete' }] }
  })
  has(problems, 'sections/shelf/schema.json', 'settings[3].min', /número/)
  has(problems, 'sections/shelf/schema.json', 'settings[3].step', /número/)
  has(problems, 'sections/hero/schema.json', 'limit', /de 1/)
  has(problems, 'sections/perks/schema.json', 'settings[0].max', /de 1/)
  has(problems, 'sections/perks/schema.json', 'settings[0].fields[2].id', /minúsculas/)
  has(problems, 'sections/perks/schema.json', 'settings[1].fields[0].type', /lista dentro de lista/)
  const theme: any = eleganzio()
  theme.sections.hero.settings[0].max = opaque()
  assert.deepEqual(validateConfig(theme, store()), [])
})

test('um select vai até 100 opções, também dentro de uma lista', () => {
  const options = (count: number) => Array.from({ length: count }, (_, index) => ({ value: index, label: `Opção ${index}` }))
  const problems = broken((theme) => {
    theme.settings.push({ id: 'cem', type: 'select', label: 'Cem', options: options(100) })
    theme.sections.perks.settings[0].fields.push({ id: 'muitas', type: 'select', label: 'Muitas', options: options(101) })
  })
  assert.deepEqual(problems, [{ file: 'sections/perks/schema.json', path: 'settings[0].fields[2].options', message: 'no máximo 100 opções' }])
})

test('o tema é conferido até dentro das listas e das opções', () => {
  const problems = broken((theme) => {
    theme.sections.perks.settings[0].default = [{ txt: 'Frete' }]
    const layout = theme.sections.shelf.settings[2]
    layout.display = 'images'
    layout.options = [
      { value: 'carousel', label: 'Carrossel', image: '//evil.com/x.svg' },
      { value: 'grid', label: 'Grade', image: '/../x.svg' },
    ]
  })
  has(problems, 'sections/perks/schema.json', 'settings[0].default', /item 0: campo que o schema não declara: txt/)
  has(problems, 'sections/shelf/schema.json', 'settings[2].options[0].image', /public/)
  has(problems, 'sections/shelf/schema.json', 'settings[2].options[1].image', /public/)
})

test('versão, passo, visible_if, preset e modelo seguem o formato à risca', () => {
  const problems = broken((theme) => {
    theme.manifest.version = '01.0.0'
    theme.sections.shelf.settings[3].step = 1
    theme.sections.shelf.settings[3].default = 3.5
    theme.sections.shelf.settings[3].visible_if = { layout: [] }
    theme.presets.escuro = { name: 'Escuro' }
    theme.templates.home.layout = 'wide'
  })
  has(problems, 'theme.json', 'version', /1\.4\.0/)
  has(problems, 'sections/shelf/schema.json', 'settings[3].default', /passos de 1/)
  has(problems, 'sections/shelf/schema.json', 'settings[3].visible_if.layout', /não aceita/)
  has(problems, 'config/presets/escuro.json', 'settings', /configurações globais/)
  has(problems, 'templates/home.json', 'layout', /não usa/)
})

test('a seção declara páginas conhecidas e um limite positivo', () => {
  const problems = broken((theme) => {
    theme.sections.hero.pages = ['checkout']
    theme.sections.hero.limit = 0
  })
  has(problems, 'sections/hero/schema.json', 'pages', /home, product/)
  has(problems, 'sections/hero/schema.json', 'limit', /de 1/)
})

test('os modelos usam seções do tema, nas páginas e na quantidade que elas aceitam', () => {
  const problems = broken((theme) => {
    delete theme.templates.page
    theme.templates.listing.sections = []
    theme.templates.home.sections.push({ id: 'hero', type: 'hero' }, { id: 'faq', type: 'faq' })
    theme.templates.product.sections.push({ id: 'shelf', type: 'shelf' })
    theme.templates.home.sections[1].settings.collection = 42
  })
  has(problems, 'templates/page.json', '', /falta o modelo/)
  has(problems, 'templates/listing.json', 'sections', /falta a seção fixa listing-main/)
  has(problems, 'templates/home.json', 'sections[4].id', /repetido/)
  has(problems, 'templates/home.json', 'sections[4].type', /no máximo 1/)
  has(problems, 'templates/home.json', 'sections[5].type', /não tem a seção faq/)
  has(problems, 'templates/product.json', 'sections[2].type', /não vale em product/)
  has(problems, 'templates/home.json', 'sections[1].settings.collection', /dados da loja/)
})

test('o preset só preenche configurações globais, com valores válidos', () => {
  const problems = broken((theme) => {
    theme.presets.escuro.settings.paper = 'preto'
    theme.presets.escuro.settings.font = 'Didot'
    theme.presets.Claro = { name: 'Claro', settings: {} }
  })
  has(problems, 'config/presets/escuro.json', 'settings.paper', /hexadecimal/)
  has(problems, 'config/presets/escuro.json', 'settings.font', /não declara/)
  has(problems, 'config/presets/Claro.json', '', /nome do arquivo/)
})

test('a configuração de uma loja passa, e o que o tema não declara vira problema', () => {
  assert.deepEqual(validateConfig(eleganzio(), store()), [])
  const config = store()
  config.settings.removido = 1
  config.pages.home.sections[0].settings.antigo = true
  config.rascunho = {}
  const problems = validateConfig(eleganzio(), config)
  has(problems, 'settings.json', 'removido', /não declara/)
  has(problems, 'pages/home.json', 'sections[0].settings.antigo', /não declara/)
  has(problems, 'rascunho', '', /não usa/)
})

test('a seção fixa não sai nem se esconde, e as fixas mantêm entre si a ordem do modelo', () => {
  const above = store()
  above.pages.product.sections.reverse()
  assert.deepEqual(validateConfig(eleganzio(), above), [])
  const theme = eleganzio()
  theme.sections.reviews = { name: 'Avaliações', pages: ['product'], static: true, settings: [] }
  theme.templates.product.sections.push({ id: 'reviews', type: 'reviews' })
  assert.deepEqual(validateTheme(theme), [])
  const product = (...sections: object[]) => validateConfig(theme, { pages: { product: { sections } } })
  has(product({ id: 'reviews', type: 'reviews' }, { id: 'main', type: 'product-main' }), 'pages/product.json', 'sections', /ordem do modelo/)
  has(product({ id: 'main', type: 'product-main' }, { id: 'reviews', type: 'reviews' }, { id: 'more', type: 'reviews' }), 'pages/product.json', 'sections[2]', /não está no modelo/)
  has(validateConfig(eleganzio(), { pages: { product: { sections: [{ id: 'perks', type: 'perks' }] } } }), 'pages/product.json', 'sections', /falta a seção fixa main/)
  has(validateConfig(eleganzio(), { pages: { product: { sections: [{ id: 'main', type: 'perks' }] } } }), 'pages/product.json', 'sections', /falta a seção fixa main/)
  has(validateConfig(eleganzio(), { pages: { listing: { sections: [{ id: 'main', type: 'listing-main', hidden: true }] } } }), 'pages/listing.json', 'sections[0].hidden', /não se esconde/)
  assert.deepEqual(validateConfig(eleganzio(), { pages: { listing: { sections: [{ id: 'main', type: 'listing-main', hidden: false }] } } }), [])
})

test('dado da loja vazio vale igual no modelo e na loja', () => {
  const theme = eleganzio()
  theme.templates.home.sections[0].settings = { banners: null }
  assert.deepEqual(validateTheme(theme), [])
  assert.deepEqual(validateConfig(theme, { pages: { home: theme.templates.home } }), [])
})

test('imagem e link são guardados como vieram, sem truque de endereço', () => {
  const config = store()
  const story = config.pages.home.sections[3]
  const check = (settings: object) => {
    story.settings = settings
    return validateConfig(eleganzio(), config)
  }
  for (const url of [['https://images.yampi.me/a.jpg'], 'https://images.yampi.me/a.jpg 1x, https://evil.com/b.jpg 2x', 'https://images.yampi.me/a.jpg\r\nSet-Cookie: x=1'])
    has(check({ image: { url } }), 'pages/home.json', 'sections[3].settings.image', /images\.yampi\.me/)
  has(check({ image: { url: 'https://images.yampi.me/a.jpg', alt: 'x'.repeat(301) } }), 'pages/home.json', 'sections[3].settings.image', /images\.yampi\.me/)
  has(check({ link: '/\\evil.com' }), 'pages/home.json', 'sections[3].settings.link', /caminho/)
})

test('a página e os ids da loja têm teto', () => {
  const config = store()
  config.pages.home.sections[1].settings.collection = 2 ** 53 + 2
  config.pages.home.sections.push(...Array.from({ length: 50 }, (_, index) => ({ id: `p${index}`, type: 'perks' })))
  const problems = validateConfig(eleganzio(), config)
  has(problems, 'pages/home.json', 'sections[1].settings.collection', /id de um item/)
  has(problems, 'pages/home.json', 'sections', /no máximo 50 seções/)
})

test('os valores da loja seguem o tipo de cada campo', () => {
  const config = store()
  const [hero, shelf, , story] = config.pages.home.sections
  config.settings.paper = 'red'
  hero.settings.banners = [10, 10]
  shelf.settings.collection = 'bolsas'
  shelf.settings.columns = 12
  story.settings = { image: { url: 'https://outro.site/couro.jpg' }, link: 'javascript:alert(1)' }
  config.pages.home.sections.push({ id: 'p1', type: 'perks', settings: { items: [{ icon: 'card', text: 1 }] } })
  const problems = validateConfig(eleganzio(), config)
  has(problems, 'settings.json', 'paper', /hexadecimal/)
  has(problems, 'pages/home.json', 'sections[0].settings.banners', /sem repetir/)
  has(problems, 'pages/home.json', 'sections[1].settings.collection', /id de um item/)
  has(problems, 'pages/home.json', 'sections[1].settings.columns', /limites/)
  has(problems, 'pages/home.json', 'sections[3].settings.image', /images\.yampi\.me/)
  has(problems, 'pages/home.json', 'sections[3].settings.link', /caminho/)
  has(problems, 'pages/home.json', 'sections[4].settings.items', /item 0, text/)
})

test('o texto rico é JSON de parágrafos, listas e trechos marcados, nunca HTML', () => {
  const problems = (text: unknown) => {
    const config = store()
    config.pages.home.sections[3].settings.text = text
    return validateConfig(eleganzio(), config)
  }
  const paragraph = (...children: unknown[]) => ({ type: 'paragraph', children })
  const at = 'sections[3].settings.text'
  assert.deepEqual(problems([paragraph({ text: 'Couro ' }, { text: 'legítimo', bold: true }, { text: 'veja', link: '/sobre', italic: true }), { type: 'list', ordered: true, items: [[{ text: 'Um' }], [{ text: 'Dois' }]] }]), [])
  has(problems('<p>Couro</p>'), 'pages/home.json', at, /blocos/)
  has(problems([{ type: 'html', html: '<b>Couro</b>' }]), 'pages/home.json', at, /paragraph/)
  has(problems([paragraph({ text: 'Couro', html: '<b>Couro</b>' })]), 'pages/home.json', at, /trecho/)
  has(problems([paragraph({ text: 'Couro', link: 'javascript:alert(1)' })]), 'pages/home.json', at, /link/)
  has(problems([paragraph({ text: 'Couro', bold: 'sim' })]), 'pages/home.json', at, /bold/)
  has(problems([{ type: 'list', items: [[{ text: 'Um' }], 'Dois'] }]), 'pages/home.json', at, /trechos/)
  has(problems([paragraph({ text: 'x'.repeat(20_001) })]), 'pages/home.json', at, /20000/)
  has(
    broken((theme) => {
      theme.sections.story.settings[1].default = '<p>Couro</p>'
    }),
    'sections/story/schema.json',
    'settings[1].default',
    /blocos/,
  )
})

test('o modelo da busca é opcional, e só um tema com ele aceita configuração da busca', () => {
  const theme = eleganzio()
  assert.deepEqual(validateTheme(theme), [])
  assert.deepEqual(
    validateConfig(theme, { pages: { search: { sections: [] } } }).map((problem) => problem.file),
    ['pages/search.json'],
  )
  theme.templates.search = { sections: [{ id: 'main', type: 'listing-main' }] }
  assert.deepEqual(
    validateTheme(theme).map((problem) => problem.file),
    ['templates/search.json'],
  )
  theme.sections['listing-main'].pages = ['listing', 'search']
  assert.deepEqual(validateTheme(theme), [])
  assert.deepEqual(validateConfig(theme, { pages: { search: { sections: [{ id: 'main', type: 'listing-main' }] } } }), [])
})

test('os grupos seguem as regras das páginas: grupo conhecido, seção que vale nele e a fixa no modelo', () => {
  const theme: any = eleganzio()
  theme.sections.notice = { name: 'Aviso', pages: [], groups: ['header'], settings: [] }
  theme.sections.header = { name: 'Cabeçalho', pages: [], groups: ['header'], static: true, settings: [] }
  theme.groups = { header: { sections: [{ id: 'aviso', type: 'notice' }, { id: 'topo', type: 'header' }] } }
  assert.deepEqual(validateTheme(theme), [])
  theme.groups = { header: { sections: [{ id: 'aviso', type: 'notice' }, { id: 'vantagens', type: 'perks' }] }, sidebar: { sections: [] } }
  assert.deepEqual(
    validateTheme(theme).map((problem) => `${problem.file} ${problem.path}`),
    ['groups/header.json sections[1].type', 'groups/sidebar.json ', 'groups/header.json sections'],
  )
  theme.sections.orphan = { name: 'Solta', pages: [], settings: [] }
  assert.ok(validateTheme(theme).some((problem) => problem.file === 'sections/orphan/schema.json' && problem.path === 'pages'))
})

test('a loja só configura os grupos que o tema tem', () => {
  const theme = eleganzio()
  assert.deepEqual(
    validateConfig(theme, { groups: { header: { sections: [] } } }).map((problem) => problem.message),
    ['o tema não tem o grupo header'],
  )
  theme.sections.header = { name: 'Cabeçalho', pages: [], groups: ['header'], static: true, settings: [] }
  theme.groups = { header: { sections: [{ id: 'topo', type: 'header' }] } }
  assert.deepEqual(validateConfig(theme, { groups: { header: { sections: [{ id: 'topo', type: 'header' }] } } }), [])
  assert.deepEqual(
    validateConfig(theme, { groups: { header: { sections: [] } } }).map((problem) => problem.message),
    ['falta a seção fixa topo'],
  )
})

test('as seções do kit seguem as regras de qualquer seção', () => {
  const theme: any = eleganzio()
  for (const [type, schema] of Object.entries(KIT)) theme.sections[type.replace(KIT_PREFIX, 'landing-')] = schema
  assert.deepEqual(validateTheme(theme), [])
})

test('o modelo da landing page é opcional; com ele, o tema ganha o kit, e o modelo usa o kit e as seções que valem em landing', () => {
  const theme: any = eleganzio()
  assert.deepEqual(validateTheme(theme), [])
  theme.sections.perks.pages.push('landing')
  theme.templates.landing = { sections: [{ id: 'compra', type: 'kit-offer' }, { id: 'perks', type: 'perks' }, { id: 'perguntas', type: 'kit-faq' }] }
  assert.deepEqual(validateTheme(theme), [])
  theme.templates.landing.sections.push({ id: 'hero', type: 'hero' }, { id: 'compra-2', type: 'kit-offer' })
  const problems = validateTheme(theme)
  has(problems, 'templates/landing.json', 'sections[3].type', /não vale em landing/)
  has(problems, 'templates/landing.json', 'sections[4].type', /no máximo 1/)
})

test('sem o modelo da landing page, a configuração dela é recusada com o motivo dela', () => {
  const problems = validateConfig(eleganzio(), { pages: { landing: { sections: [] } } })
  assert.deepEqual(problems.map(({ file, message }) => [file, message]), [['pages/landing.json', 'o tema não desenha landing page: falta o templates/landing.json']])
})

test('o tema não declara seção do kit, nem seção fixa na landing page', () => {
  const problems = broken((theme) => {
    theme.sections['kit-offer'] = { name: 'Compra', pages: ['landing'], settings: [] }
    theme.sections['product-main'].pages.push('landing')
  })
  has(problems, 'sections/kit-offer/schema.json', '', /prefixo das seções do kit/)
  has(problems, 'sections/product-main/schema.json', 'static', /não leva seção fixa/)
})

test('o aviso de valor manual é texto puro de até 300 caracteres', () => {
  const manual = (text: unknown) => broken((theme) => (theme.sections.perks.manual = text))
  assert.deepEqual(manual('a'.repeat(300)), [])
  for (const text of ['a'.repeat(301), '<b>Atenção</b>', '', 42]) has(manual(text), 'sections/perks/schema.json', 'manual', /até 300 caracteres/)
})

test('data e hora levam o fuso, e a loja pode deixá-las vazias', () => {
  const theme: any = eleganzio()
  theme.sections.timer = { name: 'Contagem', pages: ['home'], settings: [{ id: 'ends_at', type: 'datetime', label: 'Fim' }] }
  assert.deepEqual(validateTheme(theme), [])
  const ends = (value: unknown) => validateConfig(theme, { pages: { home: { sections: [{ id: 'timer', type: 'timer', settings: { ends_at: value } }] } } })
  for (const value of ['2026-12-24T23:59:00-03:00', '2026-12-24T23:59-03:00', '2026-12-25T02:59:00.000Z', '2028-02-29T12:00:00Z', '2000-02-29T12:00:00Z', null])
    assert.deepEqual(ends(value), [], String(value))
  for (const value of ['2026-12-24T23:59:00', '2026-12-24 23:59:00-03:00', '24/12/2026 23:59', '2026-13-01T00:00:00Z', '2026-12-24T24:00:00Z', '2026-02-29T12:00:00Z', '2100-02-29T12:00:00Z', '2026-02-30T12:00:00Z', '2026-04-31T12:00:00Z', 1766631540000, ''])
    has(ends(value), 'pages/home.json', 'sections[0].settings.ends_at', /fuso/)
  theme.sections.timer.settings[0].default = '2026-12-24T23:59:00-03:00'
  has(validateTheme(theme), 'sections/timer/schema.json', 'settings[0].default', /não usa/)
})
