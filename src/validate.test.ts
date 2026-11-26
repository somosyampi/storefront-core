import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { Theme } from './theme.ts'
import { validateConfig, validateTheme, type Problem } from './validate.ts'

const eleganzio = (): Theme => ({
  manifest: { name: 'Eleganzio', version: '1.0.0', model: 1, hosts: { frame: ['https://www.youtube-nocookie.com'] } },
  settings: [
    { id: 'paper', type: 'color', label: 'Fundo', group: 'Cores', default: '#fff', css: '--paper' },
    { id: 'ink', type: 'color', label: 'Texto', group: 'Cores', default: '#171614', css: '--ink' },
    { id: 'notice', type: 'text', label: 'Aviso no topo', group: 'Cabeçalho', placeholder: 'Frete grátis acima de R$ 299' },
    { id: 'notice_only_home', type: 'boolean', label: 'Aviso só na home', group: 'Cabeçalho', default: false },
  ],
  sections: {
    hero: { name: 'Banner principal', icon: 'image', pages: ['home'], limit: 1, settings: [{ id: 'banners', type: 'banners', label: 'Banners', max: 6 }] },
    shelf: {
      name: 'Vitrine de coleção',
      icon: 'grid',
      pages: ['home'],
      limit: 4,
      settings: [
        { id: 'title', type: 'text', label: 'Título', group: 'Conteúdo', default: 'Novidades' },
        { id: 'collection', type: 'collection', label: 'Coleção', group: 'Conteúdo', products: 8 },
        {
          id: 'layout',
          type: 'select',
          label: 'Estilo',
          group: 'Aparência',
          default: 'carousel',
          display: 'buttons',
          options: [
            { value: 'carousel', label: 'Carrossel' },
            { value: 'grid', label: 'Grade' },
          ],
        },
        { id: 'columns', type: 'number', label: 'Colunas no desktop', group: 'Aparência', default: 4, min: 2, max: 6, visible_if: { layout: 'grid' } },
      ],
    },
    perks: {
      name: 'Vantagens',
      icon: 'star',
      pages: ['home', 'product'],
      settings: [
        {
          id: 'items',
          type: 'list',
          label: 'Itens',
          max: 4,
          fields: [
            {
              id: 'icon',
              type: 'select',
              label: 'Ícone',
              options: [
                { value: 'truck', label: 'Caminhão' },
                { value: 'card', label: 'Cartão' },
              ],
            },
            { id: 'text', type: 'text', label: 'Texto' },
          ],
          default: [{ icon: 'truck', text: 'Frete grátis acima de R$ 299' }],
        },
      ],
    },
    story: {
      name: 'História',
      icon: 'text',
      pages: ['home'],
      settings: [
        { id: 'image', type: 'image', label: 'Foto' },
        { id: 'text', type: 'richtext', label: 'Texto', default: [{ type: 'paragraph', children: [{ text: 'Feita à mão, ' }, { text: 'peça por peça', bold: true }, { text: '.' }] }] },
        { id: 'link', type: 'url', label: 'Link', default: '/sobre' },
      ],
    },
    'product-main': { name: 'Produto', pages: ['product'], static: true, settings: [{ id: 'zoom', type: 'boolean', label: 'Zoom na foto', default: true }] },
    'listing-main': { name: 'Vitrine', pages: ['listing'], static: true, settings: [] },
    'page-content': { name: 'Conteúdo', pages: ['page'], static: true, settings: [] },
  },
  templates: {
    home: {
      sections: [
        { id: 'hero', type: 'hero' },
        { id: 'shelf', type: 'shelf', settings: { title: 'Mais vendidos' } },
        { id: 'perks', type: 'perks' },
        { id: 'story', type: 'story' },
      ],
    },
    product: {
      sections: [
        { id: 'main', type: 'product-main' },
        { id: 'perks', type: 'perks' },
      ],
    },
    listing: { sections: [{ id: 'main', type: 'listing-main' }] },
    page: { sections: [{ id: 'main', type: 'page-content' }] },
  },
  presets: { escuro: { name: 'Escuro', settings: { paper: '#14120f', ink: '#f3efe8' } } },
})

const store = (): any => ({
  settings: { paper: '#14120f', notice: 'Frete grátis <3', removed_in_new_version: 1 },
  pages: {
    home: {
      sections: [
        { id: 'hero', type: 'hero', settings: { banners: [10, 11] } },
        { id: 'k3j9x', type: 'shelf', settings: { title: 'Bolsas', collection: 42, layout: 'grid', columns: 3 }, hidden: false },
        { id: 'perks', type: 'perks', settings: { items: [{ icon: 'card', text: 'Até 6x sem juros' }] } },
        { id: 'story', type: 'story', settings: { image: { url: 'https://images.yampi.me/assets/stores/eleganzio/couro.jpg', alt: 'Couro' }, link: '/bolsas' } },
      ],
    },
    product: {
      sections: [
        { id: 'main', type: 'product-main', settings: { zoom: false } },
        { id: 'perks', type: 'perks', hidden: true },
      ],
    },
  },
})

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
    theme.manifest.model = 2
    theme.manifest.hosts = { frame: ['http://youtube.com'], iframe: [] }
  })
  has(problems, 'theme.json', 'version', /1\.4\.0/)
  has(problems, 'theme.json', 'model', /modelo 1/)
  has(problems, 'theme.json', 'hosts.frame', /https/)
  has(problems, 'theme.json', 'hosts.iframe', /use connect/)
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

test('a configuração de uma loja passa, com valor antigo que o tema já não declara', () => assert.deepEqual(validateConfig(eleganzio(), store()), []))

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
