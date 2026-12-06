import assert from 'node:assert/strict'
import { test } from 'node:test'
import Ajv2020 from 'ajv/dist/2020.js'
import { eleganzio, store } from './fixtures.test.ts'
import { KIT } from './kit.ts'
import { configSchema } from './schema.ts'
import { DATETIME, validateConfig, validateTheme } from './validate.ts'

const check = new Ajv2020({ allowUnionTypes: true }).compile(configSchema(eleganzio()))
const both = (change: (config: any) => void) => {
  const config = store()
  change(config)
  return { schema: check(config), validator: validateConfig(eleganzio(), config).length === 0 }
}
const home = (config: any) => config.pages.home.sections
const paragraph = (...children: unknown[]) => [{ type: 'paragraph', children }]

test('o schema aceita e recusa o mesmo que o validador', () => {
  const cases: [string, (config: any) => void, boolean][] = [
    ['a loja de exemplo', () => {}, true],
    ['dado da loja vazio', (c) => (home(c)[0].settings.banners = null), true],
    ['campo que o tema não declara', (c) => (c.settings.removido = 1), false],
    ['campo que a seção não declara', (c) => (home(c)[0].settings.antigo = true), false],
    ['chave que a configuração não usa', (c) => (c.rascunho = {}), false],
    ['cor que não é hexadecimal', (c) => (c.settings.paper = 'red'), false],
    ['texto longo demais', (c) => (c.settings.notice = 'x'.repeat(5_001)), false],
    ['texto com emoji no limite', (c) => (c.settings.notice = 'a'.repeat(4_999) + '😀'), true],
    ['texto com emoji além do limite', (c) => (c.settings.notice = 'a'.repeat(5_000) + '😀'), false],
    ['banner repetido', (c) => (home(c)[0].settings.banners = [10, 10]), false],
    ['id que não é número', (c) => (home(c)[0].settings.banners = [10, 'x']), false],
    ['banners além do máximo', (c) => (home(c)[0].settings.banners = [1, 2, 3, 4, 5, 6, 7]), false],
    ['coleção com id zero', (c) => (home(c)[1].settings.collection = 0), false],
    ['opção que o campo não tem', (c) => (home(c)[1].settings.layout = 'masonry'), false],
    ['número fora dos limites', (c) => (home(c)[1].settings.columns = 9), false],
    ['link com javascript:', (c) => (home(c)[3].settings.link = 'javascript:alert(1)'), false],
    ['link para outro domínio sem protocolo', (c) => (home(c)[3].settings.link = '//outro.com'), false],
    ['link https sem host', (c) => (home(c)[3].settings.link = 'https://'), false],
    ['link https com o host vazio', (c) => (home(c)[3].settings.link = 'https:///bolsas'), false],
    ['link https com host', (c) => (home(c)[3].settings.link = 'https://outro.com/bolsas?cor=preta'), true],
    ['imagem de outro host', (c) => (home(c)[3].settings.image.url = 'https://outro.com/couro.jpg'), false],
    ['imagem com o host em maiúsculas', (c) => (home(c)[3].settings.image.url = 'https://IMAGES.yampi.me/couro.jpg'), false],
    ['imagem com ..', (c) => (home(c)[3].settings.image.url = 'https://images.yampi.me/a/../couro.jpg'), false],
    ['imagem com .. só na query', (c) => (home(c)[3].settings.image.url = 'https://images.yampi.me/couro.jpg?ref=/a/../b'), true],
    ['imagem com .. no fim do caminho, antes da query', (c) => (home(c)[3].settings.image.url = 'https://images.yampi.me/a/..?w=800'), false],
    ['imagem com fragmento', (c) => (home(c)[3].settings.image.url = 'https://images.yampi.me/couro.jpg#topo'), false],
    ['imagem com fragmento vazio', (c) => (home(c)[3].settings.image.url = 'https://images.yampi.me/couro.jpg#'), false],
    ["imagem com ' na query", (c) => (home(c)[3].settings.image.url = "https://images.yampi.me/couro.jpg?ref=a'b"), false],
    ['imagem com %27 na query', (c) => (home(c)[3].settings.image.url = 'https://images.yampi.me/couro.jpg?ref=a%27b'), true],
    ["imagem com ' no caminho", (c) => (home(c)[3].settings.image.url = "https://images.yampi.me/co'uro.jpg"), true],
    ['texto rico em HTML', (c) => (home(c)[3].settings.text = '<p>Couro</p>'), false],
    ['texto rico com link javascript:', (c) => (home(c)[3].settings.text = paragraph({ text: 'Couro', link: 'javascript:alert(1)' })), false],
    ['texto rico com link sem host', (c) => (home(c)[3].settings.text = paragraph({ text: 'Couro', link: 'https://' })), false],
    ['item de lista com texto longo demais', (c) => (home(c)[2].settings.items = [{ icon: 'card', text: 'x'.repeat(5_001) }]), false],
    ['chave que o item da lista não usa', (c) => (home(c)[2].settings.items[0].cor = '#000'), false],
    ['chave que a imagem não usa', (c) => (home(c)[3].settings.image.width = 800), false],
    ['chave que a página não usa', (c) => (c.pages.home.rascunho = true), false],
    ['seção que o tema não tem', (c) => home(c).push({ id: 'contagem', type: 'countdown' }), false],
    ['seção fora da página dela', (c) => home(c).push({ id: 'principal', type: 'product-main' }), false],
    ['chave que a seção não usa', (c) => (home(c)[0].extra = true), false],
    ['seção além do limite', (c) => home(c).push({ id: 'hero-2', type: 'hero' }), false],
    ['mais de 50 seções', (c) => home(c).push(...Array.from({ length: 50 }, (_, index) => ({ id: `perks-${index}`, type: 'perks' }))), false],
    ['seção fixa escondida', (c) => (c.pages.product.sections[0].hidden = true), false],
    ['seção fixa que falta', (c) => c.pages.product.sections.shift(), false],
    ['seção fixa com outro id', (c) => (c.pages.product.sections[0].id = 'outra'), false],
    ['página que não existe', (c) => (c.pages.checkout = { sections: [] }), false],
    ['configurações que não são objeto', (c) => (c.settings = null), false],
  ]
  for (const [name, change, valid] of cases) assert.deepEqual(both(change), { schema: valid, validator: valid }, name)
})

test('nenhum padrão do schema aceita um \\n no fim, nem nos motores em que o $ casa antes dele', () => {
  const patterns = new Set<string>()
  JSON.stringify(configSchema(eleganzio()), (key, value) => (key === 'pattern' && patterns.add(value), value))
  const samples = ['#fff', '/sobre', 'https://images.yampi.me/a.jpg', 'hero']
  for (const pattern of patterns) {
    const multiline = new RegExp(pattern, 'm')
    const valid = samples.filter((sample) => multiline.test(sample))
    assert.ok(valid.length, pattern)
    for (const sample of valid) assert.equal(multiline.test(`${sample}\n`), false, `${pattern} aceita ${JSON.stringify(sample)} com \\n`)
  }
})

test('o que o schema não cobre fica para a plataforma conferir à parte', () => {
  const gaps: [string, (config: any) => void][] = [
    ['id de seção repetido', (c) => home(c).push({ id: 'perks', type: 'perks' })],
    ['texto rico longo demais no total', (c) => (home(c)[3].settings.text = paragraph({ text: 'x'.repeat(15_000) }, { text: 'x'.repeat(15_000) }))],
  ]
  for (const [name, change] of gaps) assert.deepEqual(both(change), { schema: true, validator: false }, name)
})

test('a página sem tipo de seção aceita só a lista vazia', () => {
  const theme: any = eleganzio()
  delete theme.sections['listing-main']
  theme.templates.listing = { sections: [] }
  assert.deepEqual(validateTheme(theme), [])
  const accept = new Ajv2020({ allowUnionTypes: true }).compile(configSchema(theme))
  assert.equal(accept({ pages: { listing: { sections: [] } } }), true)
  assert.equal(accept({ pages: { listing: { sections: [{ id: 'main', type: 'listing-main' }] } } }), false)
})

test('a busca só entra no schema quando o tema tem modelo para ela', () => {
  const theme = eleganzio()
  const pages = () => Object.keys((configSchema(theme) as any).properties.pages.properties)
  assert.equal(pages().includes('search'), false)
  theme.templates.search = { sections: [{ id: 'main', type: 'listing-main' }] }
  theme.sections['listing-main'].pages = ['listing', 'search']
  assert.equal(pages().includes('search'), true)
})

test('os grupos entram no schema com as mesmas regras do validador', () => {
  const theme = eleganzio()
  theme.sections.notice = { name: 'Aviso', pages: [], groups: ['header'], limit: 1, settings: [{ id: 'text', type: 'text', label: 'Texto' }] }
  theme.sections.header = { name: 'Cabeçalho', pages: [], groups: ['header'], static: true, settings: [] }
  theme.groups = { header: { sections: [{ id: 'topo', type: 'header' }] } }
  const accept = new Ajv2020({ allowUnionTypes: true }).compile(configSchema(theme))
  const cases = [
    { groups: { header: { sections: [{ id: 'aviso', type: 'notice', settings: { text: 'Oi' } }, { id: 'topo', type: 'header' }] } } },
    { groups: { header: { sections: [{ id: 'aviso', type: 'notice' }, { id: 'aviso-2', type: 'notice' }, { id: 'topo', type: 'header' }] } } },
    { groups: { header: { sections: [{ id: 'aviso', type: 'notice' }] } } },
    { groups: { header: { sections: [{ id: 'topo', type: 'header' }, { id: 'hero', type: 'hero' }] } } },
    { groups: { footer: { sections: [] } } },
  ]
  for (const config of cases) assert.equal(accept(config), validateConfig(theme, config).length === 0, JSON.stringify(config))
})

test('os matchers de contains ficam abertos e levam o tipo, que a plataforma lê para contar o limite', () => {
  const theme = eleganzio()
  theme.sections.notice = { name: 'Aviso', pages: [], groups: ['header'], limit: 1, settings: [{ id: 'text', type: 'text', label: 'Texto' }] }
  theme.sections.header = { name: 'Cabeçalho', pages: [], groups: ['header'], static: true, settings: [{ id: 'sticky', type: 'boolean', label: 'Fixo' }] }
  theme.groups = { header: { sections: [{ id: 'topo', type: 'header' }] } }
  const schema = configSchema(theme)
  const rules: { contains: { properties: { type?: { const?: unknown } } } }[] = []
  JSON.stringify(schema, (key, value) => (key === 'allOf' && rules.push(...value), value))
  assert.ok(rules.length)
  for (const rule of rules) {
    assert.equal('additionalProperties' in rule.contains, false)
    assert.equal(typeof rule.contains.properties.type?.const, 'string')
  }
  const sections = [{ id: 'aviso', type: 'notice', settings: { text: 'Oi' } }, { id: 'topo', type: 'header', settings: { sticky: true }, hidden: false }]
  assert.equal(new Ajv2020({ allowUnionTypes: true }).compile(schema)({ groups: { header: { sections } } }), true)
})

test('a landing page entra no schema com o kit, e o schema aceita e recusa o mesmo que o validador', () => {
  const theme = eleganzio()
  theme.templates.landing = { sections: [{ id: 'compra', type: 'kit-offer' }] }
  const contract = { ...theme, sections: { ...theme.sections, ...KIT } }
  const accept = new Ajv2020({ allowUnionTypes: true }).compile(configSchema(contract))
  const offer = { id: 'compra', type: 'kit-offer', settings: { button: 'Quero', after_add: 'cart', low_stock: 5 } }
  const countdown = (ends_at: unknown) => ({ id: 'contagem', type: 'kit-countdown', settings: { mode: 'date', ends_at } })
  const cases = [
    [offer, countdown('2026-12-24T23:59:00-03:00'), { id: 'perguntas', type: 'kit-faq', settings: { items: [{ question: 'Tem garantia?', answer: paragraph({ text: 'Sim' }) }] } }],
    [countdown(null)],
    [countdown('2026-12-24T23:59:00')],
    [countdown('2026-02-29T23:59:00-03:00')],
    [countdown('2028-02-29T23:59:00-03:00')],
    [countdown('2026-12-24T23:59:00-03:00\n')],
    [offer, { ...offer, id: 'compra-2' }],
    [{ ...offer, settings: { after_add: 'drawer' } }],
    [{ id: 'pessoas', type: 'kit-visitors', settings: { min: 0 } }],
    [{ id: 'hero', type: 'hero' }],
  ]
  for (const sections of cases) {
    const config = { pages: { landing: { sections } } }
    assert.equal(accept(config), validateConfig(contract, config).length === 0, JSON.stringify(sections))
  }
  assert.equal(new RegExp(DATETIME.source, 'm').test('2026-12-24T23:59:00-03:00\n'), false)
})
