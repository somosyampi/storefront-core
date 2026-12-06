import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { Model } from './model.ts'
import { kondutoTags, pixelCalls, pixelPage, pixelScripts, referrerType, type Call, type PixelConfig, type PixelEvent, type PixelPage } from './pixels.ts'

const bag = { product: 7, sku: 70, name: 'Bolsa Hobo', price: 199.9, quantity: 1, code: 'HB-1', brand: 'Eleganzio', category: 'Bolsas' }
const product: PixelPage = { kind: 'product', item: bag }
const visit = { session: 'abc', referrer: 'direct', utms: { utm_source: 'news' } }

const config = (overrides: Partial<PixelConfig> = {}): PixelConfig => ({
  store: { id: 3, alias: 'loja' },
  pixels: {},
  cart: 'https://pay.example/cart/items',
  page: product,
  ...overrides,
})

const to = (calls: Call[], target: string) => calls.filter((call) => call.to === target)

test('a página de produto leva o primeiro SKU, o preço de venda, a marca, a categoria mais funda e as avaliações e perguntas', () => {
  const model = {
    page: 'product',
    product: {
      id: 7,
      name: 'Bolsa Hobo',
      prices: { price: 199.9, price_sale: 249.9 },
      skus: [{ id: 70, sku: 'HB-1' }, { id: 71 }],
      brand: 'Eleganzio',
      trail: [{ name: 'Acessórios' }, { name: 'Bolsas' }],
      totals: [2, 0],
    },
  } as unknown as Model
  assert.deepEqual(pixelPage(model), { ...product, reviews: 2, questions: 0 })
})

test('a vitrine leva os cards com SKU e, na subcategoria, o caminho; a busca leva o termo e o total', () => {
  const products = [
    { id: 1, sku_id: 10, name: 'A', prices: { data: { price: 10 } } },
    { id: 2, name: 'B', prices: { data: { price: 20 } } },
  ]
  const store = { categories: [{ id: 1, name: 'Acessórios', slug: 'acessorios' }] }
  const listing = (context: string, slug: string, extra?: Record<string, string>) =>
    ({ page: 'listing', store, listing: { context, slug, title: 'Bolsas', products, extra, total: 2 } }) as unknown as Model
  const items = [{ product: 1, sku: 10, name: 'A', price: 10, quantity: 1 }]

  assert.deepEqual(pixelPage(listing('category', 'bolsas')), { kind: 'category', name: 'Bolsas', items })
  assert.deepEqual(pixelPage(listing('category', 'acessorios/bolsas')), { kind: 'category', name: 'Bolsas', items, path: 'Acessórios > Bolsas' })
  assert.deepEqual(pixelPage(listing('collection', 'acessorios/l')), { kind: 'collection', name: 'Bolsas', items })
  assert.deepEqual(pixelPage(listing('search', '', { q: 'bolsa' })), { kind: 'search', term: 'bolsa', items, total: 2 })
  assert.deepEqual(pixelPage({ page: 'home' } as Model), { kind: 'home' })
  assert.deepEqual(pixelPage({ page: 'not-found' } as Model), { kind: 'other' })
})

test('o pixel comum da Meta vai pelo navegador, e o com token, pela rota da API', () => {
  const pixels = { facebook: [{ id: 1, pixel_id: '111', facebook_type: 'default' }, { id: 2, pixel_id: '222', facebook_type: 'api_token' }] }
  const view = { content_ids: ['70'], content_type: 'product', value: 199.9, currency: 'BRL' }

  assert.deepEqual(pixelCalls(config({ pixels, events: 'https://api.example/events' }), { type: 'page', page: product }, visit), [
    { to: 'fbq', args: ['init', '111'] },
    { to: 'fbq', args: ['init', '222'] },
    { to: 'fbq', args: ['track', 'PageView'] },
    { to: 'fbq', args: ['trackSingle', '111', 'ViewContent', view] },
    { to: 'capi', args: ['https://api.example/events', 2, 'ViewContent', view] },
  ])
  assert.equal(to(pixelCalls(config({ pixels }), { type: 'page', page: product }, visit), 'capi').length, 0)
})

test('com o skip_cart, a adição vai a todos os serviços; sem ele, só ao Google, porque o /cart do checkout dispara o resto', () => {
  const pixels = {
    facebook: [{ id: 1, pixel_id: '111', facebook_type: 'default' }],
    google: [{ id: 3, pixel_id: '999' }],
    tiktok: [{ id: 4, pixel_id: 'TT' }],
    pinterest: [{ id: 5, pixel_id: 'PIN' }],
    kwai: [{ id: 6, pixel_id: 'KW' }],
    taboola: [{ id: 7, pixel_id: 'TB' }],
    outbrain: [{ id: 8, pixel_id: 'OB' }],
  }
  const added = { type: 'add_to_cart' as const, items: [{ ...bag, quantity: 2 }] }

  const calls = pixelCalls(config({ pixels, ga4: 'G-1', skipCart: true }), added, visit)
  assert.deepEqual([...new Set(calls.map((call) => call.to))], ['fbq', 'ttq', 'pintrk', 'kwaiq', '_tfa', 'obApi', 'gtag'])
  const google = to(calls, 'gtag')
  assert.deepEqual(
    google.map((call) => (call.args[2] as { send_to: string; value: number }).send_to),
    ['googlePixel', ['storeAnalytics']],
  )
  assert.equal((google[1].args[2] as { value: number }).value, 399.8)
  assert.deepEqual(pixelCalls(config({ pixels, ga4: 'G-1' }), added, visit), google)
})

test('na subcategoria, a Meta e o TikTok levam o caminho da categoria, e o Pinterest, o nome dela em cada item', () => {
  const page: PixelPage = { kind: 'category', name: 'Bolsas', path: 'Acessórios > Bolsas', items: [{ product: 1, sku: 10, name: 'A', price: 10, quantity: 1 }] }
  const pixels = { facebook: [{ id: 1, pixel_id: '111' }], tiktok: [{ id: 4, pixel_id: 'TT' }], pinterest: [{ id: 5, pixel_id: 'PIN' }] }
  const calls = pixelCalls(config({ pixels, page }), { type: 'page', page }, visit)
  const data = (target: string, index: number) => to(calls, target).at(-1)?.args[index] as Record<string, any>

  assert.equal(data('fbq', 3).content_name, 'Bolsas')
  assert.equal(data('fbq', 3).content_category, 'Acessórios > Bolsas')
  assert.equal(data('ttq', 1).content_category, 'Acessórios > Bolsas')
  assert.equal(data('pintrk', 2).line_items[0].product_category, 'Bolsas')
})

test('o GA4 recebe a remoção do carrinho, e a ida ao checkout não vai ao Google', () => {
  const pixels = { google: [{ id: 3, pixel_id: '999' }], facebook: [{ id: 1, pixel_id: '111' }] }
  const removed = { type: 'remove_from_cart' as const, items: [{ ...bag, quantity: 2 }] }
  const item = { item_id: '70', item_name: 'Bolsa Hobo', item_brand: 'Eleganzio', item_variant: 'HB-1', item_category: 'Bolsas', price: 199.9, quantity: 2 }

  assert.deepEqual(pixelCalls(config({ pixels, ga4: 'G-1', skipCart: true }), removed, visit), [
    { to: 'gtag', args: ['event', 'remove_from_cart', { send_to: ['storeAnalytics'], currency: 'BRL', value: 399.8, items: [item] }] },
  ])
  assert.deepEqual(pixelCalls(config({ pixels, ga4: 'G-1', skipCart: true }), { type: 'checkout', items: [bag], total: 199.9 }, visit), [])
})

test('o Google Ads ganha o prefixo AW- e o GA4 da loja fica no grupo dela', () => {
  const calls = pixelCalls(config({ pixels: { google: [{ id: 3, pixel_id: '999' }, { id: 4, pixel_id: 'AW-999' }] }, ga4: 'G-1' }), { type: 'page', page: { kind: 'home' } }, visit)
  assert.deepEqual(calls, [
    { to: 'gtag', args: ['config', 'AW-999', { groups: 'googlePixel' }] },
    { to: 'gtag', args: ['config', 'G-1', { groups: 'storeAnalytics' }] },
  ])
})

test('o GA4 da Yampi recebe os eventos de e-commerce junto com o do lojista, e o GTM dela entra em toda loja', () => {
  const yampi = { gtm: 'GTM-Y', ga4: 'G-Y' }
  const calls = pixelCalls(config({ ga4: 'G-1', yampi }), { type: 'page', page: product }, visit)
  assert.deepEqual(calls.slice(0, 2), [
    { to: 'gtag', args: ['config', 'G-1', { groups: 'storeAnalytics' }] },
    { to: 'gtag', args: ['config', 'G-Y', { groups: 'yampiAnalytics' }] },
  ])
  assert.deepEqual((calls[2].args[2] as { send_to: string[] }).send_to, ['storeAnalytics', 'yampiAnalytics'])
  assert.deepEqual(pixelScripts(config({ yampi })), ['https://www.googletagmanager.com/gtag/js?id=G-Y', 'https://www.googletagmanager.com/gtm.js?id=GTM-Y'])
})

test('o Konduto lê o tipo da página e, no produto, o SKU e o nome', () => {
  assert.deepEqual(kondutoTags(product), [
    ['kdt:page', 'product'],
    ['kdt:product', 'sku=HB-1, name=Bolsa Hobo'],
  ])
  assert.deepEqual(kondutoTags({ kind: 'collection', name: 'Verão', items: [] }), [['kdt:page', 'category']])
  assert.deepEqual(kondutoTags({ kind: 'search', term: 'bolsa', items: [] }), [['kdt:page', 'search']])
})

test('o Ana recebe a página com a sessão, a origem, as UTMs e os SKUs, e a busca com o termo e o total', () => {
  const calls = pixelCalls(config({ ana: 'https://cdn.example/ana' }), { type: 'page', page: product }, { ...visit, recommendation: '42' })
  assert.deepEqual(calls, [
    { to: 'ana', args: ['init', 'rocket'] },
    {
      to: 'ana',
      args: [
        'event',
        'view-product',
        {
          store_id: 3,
          store_profile: 'store_v2',
          session_id: 'abc',
          store_alias: 'loja',
          referrer_type: 'direct',
          utms: { utm_source: 'news' },
          content_type: 'sku',
          content_ids: [70],
          product_id: 7,
          recomm_id: 42,
        },
      ],
    },
  ])
  assert.deepEqual(pixelCalls(config({ ana: 'https://cdn.example/ana' }), { type: 'page', page: { kind: 'search', term: 'bolsa', items: [], total: 12 } }, visit), [
    { to: 'ana', args: ['init', 'rocket'] },
    { to: 'ana', args: ['event', 'search', { store_id: 3, store_profile: 'store_v2', session_id: 'abc', store_alias: 'loja', term: 'bolsa', results: 12 }] },
  ])
  assert.deepEqual(pixelCalls(config(), { type: 'page', page: product }, visit), [])
})

test('o Ana recebe a adição, a remoção e a ida ao checkout com os campos que ele espera', () => {
  const page: PixelPage = { ...product, reviews: 3, questions: 0 }
  const events = (event: PixelEvent) => pixelCalls(config({ ana: 'https://cdn.example/ana', page }), event, visit).map((call) => call.args.slice(1))
  const base = { store_id: 3, store_profile: 'store_v2', session_id: 'abc', store_alias: 'loja' }
  const two = { ...bag, quantity: 2, discount: true }
  const wallet = { product: 8, sku: 80, name: 'Carteira', price: 50, quantity: 1, code: 'CT-1', discount: false }
  const line = { name: 'Bolsa Hobo', sku: 'HB-1', qtd: 2, has_discount: true }
  const other = { name: 'Carteira', amount: 50, sku: 'CT-1', qtd: 1, has_discount: false }

  assert.deepEqual(events({ type: 'add_to_cart', items: [two] }), [
    ['add-to-cart', { ...base, path: 'product', product: { ...line, amount: 399.8, has_review: true, has_doubts: false } }],
  ])
  assert.deepEqual(events({ type: 'add_to_cart', items: [two, wallet], combo: true }), [
    ['add-to-cart', { ...base, path: 'product', is_buy_together: true, products: [{ ...line, amount: 199.9, has_review: true, has_doubts: false }, other] }],
  ])
  assert.deepEqual(events({ type: 'add_to_cart', items: [two, wallet] }), [
    ['add-to-cart', { ...base, path: 'product', products: [{ ...line, amount: 199.9, has_review: true, has_doubts: false }, other] }],
  ])
  assert.deepEqual(events({ type: 'remove_from_cart', items: [two] }), [['remove-from-cart', { ...base, product: { ...line, amount: 399.8 } }]])
  assert.deepEqual(events({ type: 'remove_from_cart', items: [two, wallet], combo: true }), [['remove-from-cart', { ...base, is_buy_together: true, products: [{ ...line, amount: 399.8 }, other] }]])
  assert.deepEqual(events({ type: 'remove_from_cart', items: [two, wallet] }), [['remove-from-cart', { ...base, products: [{ ...line, amount: 399.8 }, other] }]])
  assert.deepEqual(events({ type: 'checkout', items: [two, wallet], total: 449.8 }), [['store-to-checkout', { ...base, cart: { amount: 449.8, items: [{ ...line, amount: 199.9 }, other] } }]])
})

test('os scripts saem só dos serviços configurados, e o do Ana muda uma vez por dia', () => {
  assert.deepEqual(pixelScripts(config()), [])
  const day = 86_400_000
  assert.deepEqual(pixelScripts(config({ pixels: { facebook: [{ id: 1, pixel_id: '111' }], google: [{ id: 3, pixel_id: '999' }] }, gtm: 'GTM-1', ana: 'https://cdn.example/ana' }), 3 * day - 5), [
    'https://connect.facebook.net/en_US/fbevents.js',
    'https://www.googletagmanager.com/gtag/js?id=AW-999',
    'https://www.googletagmanager.com/gtm.js?id=GTM-1',
    `https://cdn.example/ana/ana.min.js?t=${3 * day}`,
  ])
})

test('a origem da visita sai das rotas da loja', () => {
  const origin = 'https://loja.example'
  assert.equal(referrerType('', origin), 'direct')
  assert.equal(referrerType('https://google.com/search?q=bolsa', origin), 'external')
  assert.equal(referrerType(`${origin}/`, origin), 'home')
  assert.equal(referrerType(`${origin}/bolsa-hobo/p`, origin), 'product')
  assert.equal(referrerType(`${origin}/busca?q=bolsa`, origin), 'search')
  assert.equal(referrerType(`${origin}/bolsas`, origin), 'category')
  assert.equal(referrerType(`${origin}/verao/l`, origin), 'category')
  assert.equal(referrerType(`${origin}/atendimento/contato`, origin), 'category')
})

test('a landing page é a página do produto dela, com o id da landing page na Meta, no GA4 e no Ana, que conta a visita como view-landing', () => {
  const model = {
    page: 'landing',
    landing: { id: '5f0c9e7a-3b1d-4c8e-9a2f-6d4b1e0c7a35', slug: 'oferta' },
    product: { id: 7, name: 'Bolsa Hobo', prices: { price: 199.9 }, skus: [{ id: 70, sku: 'HB-1' }], brand: 'Eleganzio', trail: [{ name: 'Bolsas' }], totals: [0, 0] },
  } as unknown as Model
  const page = pixelPage(model)
  const landing = '5f0c9e7a-3b1d-4c8e-9a2f-6d4b1e0c7a35'
  assert.deepEqual(page, { ...product, reviews: 0, questions: 0, landing })
  const calls = pixelCalls(
    config({ page, pixels: { facebook: [{ id: 1, pixel_id: '111' }] }, ga4: 'G-1', ana: 'https://ana.example' }),
    { type: 'page', page },
    visit,
  )
  assert.equal((to(calls, 'fbq').find((call) => call.args[2] === 'ViewContent')?.args[3] as any).landing_page_id, landing)
  assert.equal((to(calls, 'gtag').find((call) => call.args[1] === 'view_item')?.args[2] as any).landing_page_id, landing)
  const [, view] = to(calls, 'ana')
  assert.equal(view.args[1], 'view-landing')
  assert.equal((view.args[2] as any).landing_page_id, landing)
  assert.deepEqual(kondutoTags(page)[0], ['kdt:page', 'product'])
  assert.equal(referrerType('https://loja.example/pages/oferta', 'https://loja.example'), 'product')
})
