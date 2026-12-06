import assert from 'node:assert/strict'
import { test } from 'node:test'
import { assemble, assembleLanding, type Loader } from './assemble.ts'
import { eleganzio, store } from './fixtures.test.ts'
import { KIT } from './kit.ts'
import type { Theme } from './theme.ts'

const product = (id: number) => ({ id, name: `Bolsa ${id}`, slug: `bolsa-${id}` })
const banner = (id: number) => ({ id, name: `Banner ${id}`, link: '/bolsas', image_url: `https://images.yampi.me/banners/${id}.jpg` })

const shop =(calls: unknown[] = []): Loader => {
  const own =
    (kind: string, items: { id: number }[]) =>
    async (ids: number[], ...rest: unknown[]): Promise<any[]> => {
      calls.push([kind, ids, ...rest])
      return items.filter((item) => ids.includes(item.id))
    }
  return {
    categories: own('categories', []),
    collections: own('collections', [{ id: 42, name: 'Bolsas', slug: 'bolsas', products: Array.from({ length: 12 }, (_, index) => product(index + 1)) } as any]),
    products: own('products', [product(1)]),
    banners: own('banners', [banner(10), banner(11)]),
    reviews: own('reviews', []),
  }
}

const settingsOf = async (...args: Parameters<typeof assemble>) => (await assemble(...args)).sections.map((section) => section.settings)

test('monta a home com os valores da loja, os padrões do tema e uma leitura por tipo de dado', async () => {
  const calls: unknown[] = []
  const page = await assemble(eleganzio(), store(), 'home', shop(calls))
  assert.deepEqual(page.settings, { paper: '#14120f', ink: '#171614', notice: 'Frete grátis <3', notice_only_home: false })
  assert.equal(page.css, ':root{--paper:#14120f;--ink:#171614}')
  assert.deepEqual(
    page.sections.map(({ id, type }) => `${id}:${type}`),
    ['hero:hero', 'k3j9x:shelf', 'perks:perks', 'story:story'],
  )
  const [hero, shelf, perks, story] = page.sections.map((section) => section.settings)
  assert.deepEqual(hero.banners, [banner(10), banner(11)])
  assert.deepEqual(shelf, { title: 'Bolsas', collection: { id: 42, name: 'Bolsas', slug: 'bolsas', products: [1, 2, 3, 4, 5, 6, 7, 8].map(product) }, layout: 'grid', columns: 3 })
  assert.deepEqual(perks.items, [{ icon: 'card', text: 'Até 6x sem juros' }])
  assert.deepEqual(story, {
    image: { url: 'https://images.yampi.me/assets/stores/eleganzio/couro.jpg', alt: 'Couro' },
    text: (eleganzio().sections.story.settings[1] as { default?: unknown }).default,
    link: '/bolsas',
  })
  assert.deepEqual(calls, [
    ['collections', [42], 8],
    ['banners', [10, 11]],
  ])
})

test('o que a loja não devolve sai da página, e o que vem sem ser pedido não entra', async () => {
  const config = store()
  config.pages.home.sections[0].settings.banners = [77, 10]
  config.pages.home.sections[1].settings.collection = 99
  const load: Loader = { ...shop(), banners: async (): Promise<any[]> => [banner(10), banner(12)] }
  const [hero, shelf] = await settingsOf(eleganzio(), config, 'home', load)
  assert.deepEqual(hero.banners, [banner(10)])
  assert.equal(shelf.collection, null)
})

test('a configuração vale como estava na chamada, mesmo que mude enquanto a loja é lida', async () => {
  const config = store()
  const [hero, , , story] = config.pages.home.sections.map((section: any) => section.settings)
  const load: Loader = {
    ...shop(),
    banners: async (): Promise<any[]> => {
      hero.banners.push(12)
      story.image.url = 'javascript:alert(1)'
      return [banner(10), banner(11), banner(12)]
    },
  }
  const sections = await settingsOf(eleganzio(), config, 'home', load)
  assert.deepEqual(sections[0].banners, [banner(10), banner(11)])
  assert.deepEqual(sections[3].image, { url: 'https://images.yampi.me/assets/stores/eleganzio/couro.jpg', alt: 'Couro' })
})

test('valor que o tema não aceita volta ao padrão, e seção que o tema não tem ou que não cabe na página sai', async () => {
  const config = store()
  config.settings = { paper: 'red', ink: '#000', removido: 1 }
  Object.assign(config.pages.home.sections[1].settings, { title: 42, layout: 'masonry', columns: 9, collection: null })
  config.pages.home.sections.push({ id: 'old', type: 'countdown' }, { id: 'main', type: 'product-main' }, { id: 'more', type: 'perks', hidden: true })
  const page = await assemble(eleganzio(), config, 'home', shop())
  assert.deepEqual(page.settings, { paper: '#fff', ink: '#000', notice: null, notice_only_home: false })
  assert.equal(page.css, ':root{--paper:#fff;--ink:#000}')
  assert.deepEqual(
    page.sections.map((section) => section.id),
    ['hero', 'k3j9x', 'perks', 'story'],
  )
  assert.deepEqual(page.sections[1].settings, { title: 'Novidades', collection: null, layout: 'carousel', columns: 4 })
})

test('na lista, o campo inválido volta ao padrão só no item dele', async () => {
  const config = store()
  config.pages.home.sections[2].settings = { items: [{ icon: 'card', text: 'Até 6x sem juros' }, { icon: 'rocket', text: 'Troca grátis' }] }
  const page = await assemble(eleganzio(), config, 'home', shop())
  assert.deepEqual(page.sections.find((section) => section.id === 'perks')!.settings.items, [
    { icon: 'card', text: 'Até 6x sem juros' },
    { icon: null, text: 'Troca grátis' },
  ])
})

test('o tema que baixa o máximo de uma lista corta o que passa dele', async () => {
  const theme = eleganzio()
  Object.assign(theme.sections.hero.settings[0], { max: 1 })
  Object.assign(theme.sections.perks.settings[0], { max: 1 })
  const config = store()
  config.pages.home.sections[2].settings.items.push({ icon: 'truck', text: 'Troca grátis' })
  const [hero, , perks] = await settingsOf(theme, config, 'home', shop())
  assert.deepEqual(hero.banners, [banner(10)])
  assert.deepEqual(perks.items, [{ icon: 'card', text: 'Até 6x sem juros' }])
})

test('seção com id inválido ou repetido sai da página', async () => {
  const config = store()
  config.pages.home.sections.push({ id: 'perks', type: 'perks' }, { id: 'Vantagens', type: 'perks' }, { id: 'hero\n', type: 'hero' })
  const page = await assemble(eleganzio(), config, 'home', shop())
  assert.deepEqual(
    page.sections.map(({ id }) => id),
    ['hero', 'k3j9x', 'perks', 'story'],
  )
})

test('a seção fixa que o tema ganhou entra na página que a loja já gravou, depois do que vem antes dela no modelo', async () => {
  const theme = eleganzio()
  theme.sections.reviews = { name: 'Avaliações', pages: ['product'], static: true, settings: [] }
  theme.templates.product.sections.push({ id: 'reviews', type: 'reviews' })
  theme.sections.crumbs = { name: 'Trilha', pages: ['listing'], static: true, settings: [] }
  theme.sections.perks.pages.push('listing')
  theme.templates.listing.sections.unshift({ id: 'perks', type: 'perks' }, { id: 'crumbs', type: 'crumbs' })
  const ids = async (page: 'product' | 'listing', sections: any[]) =>
    (await assemble(theme, { pages: { [page]: { sections } } }, page, shop())).sections.map(({ id }) => id)
  assert.deepEqual(await ids('product', [{ id: 'main', type: 'product-main' }, { id: 'perks', type: 'perks' }]), ['main', 'perks', 'reviews'])
  assert.deepEqual(await ids('product', [{ id: 'perks', type: 'perks' }, { id: 'main', type: 'product-main' }]), ['perks', 'main', 'reviews'])
  assert.deepEqual(await ids('listing', [{ id: 'main', type: 'listing-main' }, { id: 'perks', type: 'perks' }]), ['crumbs', 'main', 'perks'])
})

test('um tipo de dado que a loja não entrega some da página, sem derrubá-la', async () => {
  const load: Loader = { ...shop(), banners: async () => Promise.reject(new Error('a API respondeu 500')) }
  const [hero, shelf] = await settingsOf(eleganzio(), store(), 'home', load)
  assert.deepEqual(hero.banners, [])
  assert.equal((shelf.collection as { id: number }).id, 42)
})

test('sem configuração da página vale o modelo do tema, e a seção fixa não se esconde', async () => {
  const calls: unknown[] = []
  const [hero, shelf, perks] = await settingsOf(eleganzio(), {}, 'home', shop(calls))
  assert.deepEqual(hero, { banners: [] })
  assert.equal(shelf.title, 'Mais vendidos')
  assert.deepEqual(perks.items, [{ icon: 'truck', text: 'Frete grátis acima de R$ 299' }])
  assert.deepEqual(calls, [])
  const config = store()
  config.pages.product.sections[0].hidden = true
  const product = await assemble(eleganzio(), config, 'product', shop())
  assert.deepEqual(
    product.sections.map(({ id, settings }) => [id, settings]),
    [['main', { zoom: false }]],
  )
})

test('a busca sem modelo próprio usa o da vitrine e a configuração dela; com modelo, o seu', async () => {
  const theme = eleganzio()
  const ids = async (config: any) => (await assemble(theme, config, 'search', shop())).sections.map(({ id, type }) => `${id}:${type}`)
  assert.deepEqual(await ids({ pages: { listing: { sections: [{ id: 'vitrine', type: 'listing-main' }] } } }), ['vitrine:listing-main'])
  theme.templates.search = { sections: [{ id: 'busca', type: 'listing-main' }] }
  theme.sections['listing-main'].pages = ['listing', 'search']
  assert.deepEqual(await ids({}), ['busca:listing-main'])
})

const withGroups = () => {
  const theme = eleganzio()
  theme.sections.notice = { name: 'Aviso', pages: [], groups: ['header'], limit: 1, settings: [{ id: 'text', type: 'text', label: 'Texto', default: 'Frete grátis' }] }
  theme.sections.header = { name: 'Cabeçalho', pages: [], groups: ['header'], static: true, settings: [{ id: 'banners', type: 'banners', label: 'Banners' }] }
  theme.groups = { header: { sections: [{ id: 'aviso', type: 'notice' }, { id: 'topo', type: 'header' }] } }
  return theme
}

test('monta os grupos com os da loja ou os do tema, e lê os dados deles com os da página', async () => {
  const theme = withGroups()
  const calls: unknown[] = []
  const config = { pages: { home: { sections: [{ id: 'hero', type: 'hero', settings: { banners: [10] } }] } }, groups: { header: { sections: [{ id: 'topo', type: 'header', settings: { banners: [11] } }, { id: 'perks', type: 'perks' }] } } }
  const page = await assemble(theme, config, 'home', shop(calls))
  assert.deepEqual(page.groups.header, [{ id: 'topo', type: 'header', settings: { banners: [banner(11)] } }])
  assert.deepEqual(page.groups.footer, [])
  assert.deepEqual(calls, [['banners', [10, 11]]])
  const published = await assemble(theme, {}, 'home', shop())
  assert.deepEqual(published.groups.header.map(({ id }) => id), ['aviso', 'topo'])
  assert.equal(published.groups.header[0].settings.text, 'Frete grátis')
})

const withLanding = (): Theme => {
  const theme = eleganzio()
  theme.sections.perks.pages.push('landing')
  theme.sections.notice = { name: 'Aviso', pages: [], groups: ['header', 'footer'], static: true, settings: [{ id: 'banners', type: 'banners', label: 'Banners' }] }
  theme.groups = { header: { sections: [{ id: 'aviso', type: 'notice', settings: { banners: [10] } }] }, footer: { sections: [{ id: 'aviso', type: 'notice', settings: { banners: [11] } }] } }
  theme.templates.landing = { sections: [{ id: 'compra', type: 'kit-offer' }] }
  return { ...theme, sections: { ...theme.sections, ...KIT } }
}

test('a landing page monta as seções dela, e não as do modelo nem as que a loja gravou no tema', async () => {
  const config = { ...store(), pages: { landing: { sections: [{ id: 'gravada', type: 'kit-faq' }] } } }
  const landing = {
    sections: [
      { id: 'contagem', type: 'kit-countdown', settings: { mode: 'date', ends_at: '2026-12-24T23:59:00-03:00' } },
      { id: 'compra', type: 'kit-offer', settings: { button: 'Quero o meu', low_stock: 99 } },
      { id: 'perks', type: 'perks' },
      { id: 'hero', type: 'hero' },
      { id: 'antiga', type: 'testimonials' },
    ],
  }
  const page = await assembleLanding(withLanding(), config, landing, shop())
  assert.equal(page.page, 'landing')
  assert.deepEqual(
    page.sections.map(({ id, type }) => `${id}:${type}`),
    ['contagem:kit-countdown', 'compra:kit-offer', 'perks:perks'],
  )
  const [countdown, offer] = page.sections.map((section) => section.settings)
  assert.deepEqual(countdown, { mode: 'date', ends_at: '2026-12-24T23:59:00-03:00', title: 'A oferta termina em', ended: 'hide', ended_text: 'Oferta encerrada' })
  assert.equal(offer.button, 'Quero o meu')
  assert.equal(offer.low_stock, 10)
  assert.equal(offer.after_add, 'checkout')
  assert.equal(page.settings.paper, '#14120f')
})

test('a landing page nasce sem cabeçalho e rodapé, que nem pedem dados, e cada um volta quando ela pede', async () => {
  const theme = withLanding()
  const config = { groups: { header: { sections: [{ id: 'aviso', type: 'notice', settings: { banners: [10] } }] } } }
  const groups = async (settings?: object) => {
    const calls: unknown[] = []
    const { header, footer } = (await assembleLanding(theme, config, { settings, sections: [] }, shop(calls))).groups
    return [header.length, footer.length, calls]
  }
  assert.deepEqual(await groups(), [0, 0, []])
  assert.deepEqual(await groups({ header: true }), [1, 0, [['banners', [10]]]])
  assert.deepEqual(await groups({ header: true, footer: true }), [1, 1, [['banners', [10, 11]]]])
})

test('grupos nulos na loja ou no tema contam como ausentes, sem derrubar a landing page', async () => {
  const theme = withLanding()
  const page = await assembleLanding(theme, { groups: null } as any, { settings: { header: true }, sections: [] }, shop())
  assert.equal(page.groups.header.length, 1)
  const bare = await assembleLanding({ ...theme, groups: null } as any, {}, { settings: { header: true, footer: true }, sections: [] }, shop())
  assert.deepEqual([bare.groups.header, bare.groups.footer], [[], []])
})

test('o tema sem landing page monta a página do produto, e uma landing page quebrada monta vazia', async () => {
  const product = await assembleLanding(eleganzio(), store(), { sections: [{ id: 'compra', type: 'kit-offer' }] }, shop())
  assert.equal(product.page, 'product')
  assert.deepEqual(
    product.sections.map(({ id }) => id),
    ['main'],
  )
  const broken = await assembleLanding(withLanding(), {}, { sections: 'compra' } as any, shop())
  assert.deepEqual(broken.sections, [])
})
