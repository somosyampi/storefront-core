import assert from 'node:assert/strict'
import { test } from 'node:test'
import { addedItems, removal, start, utmsFrom, withFields, withLanding } from './browser.ts'
import type { PixelConfig } from './pixels.ts'

const CART = 'https://pay.example/cart/items'
const DAY = 24 * 60 * 60 * 1000

const BAG = { items: [{ product_id: 7, product_option_id: 70, name: 'Bolsa', price: '10' }] }

function visit(address: string, config: Partial<PixelConfig> = {}, stored: Record<string, string> = {}, cookie = '', cart = (_init?: RequestInit): object | Promise<object> => BAG, navigates = true) {
  const storage = new Map(Object.entries(stored))
  const sent: { input: unknown; init?: RequestInit }[] = []
  const beacons: URLSearchParams[] = []
  const listeners: ((event: { destination: { url: string } }) => void)[] = []
  const events = new EventTarget()
  const fakes = {
    window: globalThis,
    location: new URL(address),
    localStorage: { getItem: (key: string) => storage.get(key) ?? null, setItem: (key: string, value: string) => storage.set(key, value), removeItem: (key: string) => storage.delete(key) },
    document: { referrer: '', readyState: 'complete', cookie, head: { append() {} }, createElement: () => ({}), querySelector: () => null },
    navigator: { sendBeacon: (_url: string, body: URLSearchParams) => beacons.push(body) },
    requestIdleCallback: (callback: () => void) => callback(),
    dataLayer: [],
    ana: undefined,
    google_tag_params: undefined,
    navigation: navigates ? { addEventListener: (_type: string, listener: (typeof listeners)[number]) => listeners.push(listener) } : undefined,
    addEventListener: events.addEventListener.bind(events),
    dispatchEvent: events.dispatchEvent.bind(events),
    fetch: async (input: unknown, init?: RequestInit) => {
      sent.push({ input, init })
      return Response.json({ cart: await cart(init) })
    },
  }
  for (const [name, value] of Object.entries(fakes)) Object.defineProperty(globalThis, name, { value, configurable: true, writable: true })
  start({ store: { id: 1, alias: 'loja' }, pixels: {}, cart: CART, page: { kind: 'home' }, ...config })
  return {
    storage,
    sent,
    beacons,
    body: () => JSON.parse(sent.at(-1)?.init?.body as string),
    navigate: (url: string) => listeners.forEach((listener) => listener({ destination: { url } })),
  }
}

const add = () => fetch(CART, { method: 'POST', body: '{"product_option_id":[70],"quantity":[1]}' })

test('as UTMs valem 30 dias desde a página que as trouxe, e o nome e o e-mail do endereço não vão ao carrinho', async () => {
  const landing = visit('https://loja.example/?utm_source=news&utm_email=ana%40x.com&utm_name=Ana')
  await add()
  assert.deepEqual(landing.body(), { utm_source: 'news', product_option_id: [70], quantity: [1] })
  await fetch(`${CART}/70`, { method: 'PUT', body: '{"quantity":2}' })
  assert.deepEqual(landing.body(), { utm_source: 'news', quantity: 2 })
  assert.deepEqual(JSON.parse(landing.storage.get('yampi_utms')!).utms, { utm_source: 'news' })

  const at = Date.now() - 29 * DAY
  const back = visit('https://loja.example/bolsas', {}, { yampi_utms: JSON.stringify({ at, utms: { utm_source: 'news' } }) })
  await add()
  assert.equal(back.body().utm_source, 'news')
  assert.equal(JSON.parse(back.storage.get('yampi_utms')!).at, at)

  for (const old of [{ at: Date.now() - 31 * DAY, utms: { utm_source: 'news' } }, { utm_source: 'news', utm_email: 'ana@x.com' }]) {
    const late = visit('https://loja.example/bolsas', {}, { yampi_utms: JSON.stringify(old) })
    await add()
    assert.equal(late.body().utm_source, undefined)
    assert.equal(late.storage.has('yampi_utms'), false)
  }
})

test('o embrulho do fetch só mexe nas chamadas ao carrinho, e o endereço inválido segue para o fetch do navegador', async () => {
  const page = visit('https://loja.example/', { ga4: 'G-1' })
  const init = { method: 'POST', body: '{"a":1}' }
  await fetch('https://api.example/x', init)
  assert.equal(page.sent.at(-1)?.init, init)
  assert.doesNotThrow(() => fetch('https://exa mple.com'))
  assert.equal(page.sent.at(-1)?.input, 'https://exa mple.com')

  await fetch(`${CART}/70`, { method: 'PUT', body: '{"product_option_id":70,"quantity":2}' })
  await add()
  await new Promise((resolve) => setTimeout(resolve))
  const added = (globalThis as any).dataLayer.filter((entry: IArguments) => entry[1] === 'add_to_cart')
  assert.equal(added.length, 1)
})

test('sem o cookie _fbc, o evento de servidor leva o clique do fbclid do endereço', () => {
  const page: PixelConfig['page'] = { kind: 'product', item: { product: 7, sku: 70, name: 'Bolsa', price: 10, quantity: 1 } }
  const meta = { pixels: { facebook: [{ id: 2, pixel_id: '222', facebook_type: 'api_token' }] }, events: 'https://api.example/events', page }
  assert.match(visit('https://loja.example/bolsa/p?fbclid=ABC', meta).beacons[0].get('fbc') ?? '', /^fb\.1\.\d+\.ABC$/)
  assert.equal(visit('https://loja.example/bolsa/p?fbclid=ABC', meta, {}, '_fbc=fb.1.5.XYZ').beacons[0].get('fbc'), 'fb.1.5.XYZ')
})

test('cada evento de servidor leva um event_id próprio', () => {
  const page: PixelConfig['page'] = { kind: 'product', item: { product: 7, sku: 70, name: 'Bolsa', price: 10, quantity: 1 } }
  const meta = { pixels: { facebook: [{ id: 2, pixel_id: '222', facebook_type: 'api_token' }] }, events: 'https://api.example/events', page }
  const [first, second] = [visit('https://loja.example/bolsa/p', meta), visit('https://loja.example/bolsa/p', meta)].map(({ beacons }) => beacons[0].get('event_id'))
  assert.match(first ?? '', /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/)
  assert.notEqual(first, second)
})

test('as UTMs saem da URL, só as conhecidas', () => {
  assert.deepEqual(utmsFrom('?utm_source=news&utm_medium=email&utm_x=1&q=bolsa'), { utm_source: 'news', utm_medium: 'email' })
  assert.deepEqual(utmsFrom('?q=bolsa'), {})
})

test('os campos da plataforma entram no corpo da chamada ao carrinho sem trocar o que ele já mandou', () => {
  const fields = { utm_source: 'news', utm_campaign: 'verao', has_recomm: true, item_metadata: [{ recomm_id: 42 }] }
  assert.deepEqual(JSON.parse(withFields('{"quantity":[1],"utm_source":"ads"}', fields)), {
    utm_source: 'ads',
    utm_campaign: 'verao',
    has_recomm: true,
    item_metadata: [{ recomm_id: 42 }],
    quantity: [1],
  })
  assert.equal(withFields('quantity=1', fields), 'quantity=1')
  assert.equal(withFields('{"quantity":[1]}', {}), '{"quantity":[1]}')
})

test('a adição junta o pedido ao que o checkout respondeu de cada SKU', () => {
  const body = JSON.stringify({ product_option_id: [814659, 5], quantity: [2, 1] })
  const cart = {
    items: [
      { id: 1, product_id: 786880, product_option_id: 814659, name: 'Mochila Executiva Lux', price: '199.90', sku: 'ZK2', brand: { name: 'Eleganzio' }, categories: [], has_price_discount: true },
      { id: 2, product_id: 9, product_option_id: 90, name: 'Outro', price: '10.00' },
    ],
  }
  assert.deepEqual(addedItems(body, cart), [
    { product: 786880, sku: 814659, name: 'Mochila Executiva Lux', price: 199.9, quantity: 2, code: 'ZK2', brand: 'Eleganzio', category: undefined, discount: true },
  ])
  assert.deepEqual(addedItems('não é json', cart), [])
  assert.deepEqual(addedItems(body, null), [])
  assert.equal(addedItems('{"product_option_id":[90]}', { items: [{ ...cart.items[1], quantity: 3 }] })[0].quantity, 1)
})

test('a remoção leva o item pedido e o kit ou o "compre junto" dele que saíram, e só o "compre junto" é combo', () => {
  const line = (id: number, group: { bundle_id?: number; kit_id?: number } = {}) => ({ id, product_id: id, product_option_id: id * 10, name: `Item ${id}`, price: '10.00', quantity: 1, ...group })
  const kit = removal({ items: [line(1), line(2, { bundle_id: 5 }), line(3, { bundle_id: 5 })] }, { items: [line(1)] }, 2)
  assert.deepEqual([kit?.items.map(({ sku }) => sku), kit?.combo], [[20, 30], false])
  const combo = removal({ items: [line(1), line(2, { kit_id: 9 }), line(3, { kit_id: 9 })] }, { items: [line(1)] }, 3)
  assert.deepEqual([combo?.items.map(({ sku }) => sku), combo?.combo], [[20, 30], true])
  assert.equal(removal({ items: [line(1), line(2)] }, { items: [line(1), line(2)] }, 2), null)
  assert.equal(removal(null, { items: [] }, 1), null)
})

test('a resposta de uma leitura antiga não volta o carrinho para antes da remoção', async () => {
  let release = () => {}
  const late = new Promise<void>((resolve) => (release = resolve))
  const line = (id: number) => ({ id, product_id: id, product_option_id: id * 10, name: `Item ${id}`, price: '10.00', quantity: 1 })
  const carts = { full: { items: [line(1), line(2)], prices: { total: '20.00' } }, left: { items: [line(1)], prices: { total: '10.00' } } }
  const page = visit('https://loja.example/', { ana: 'https://cdn.example/ana', checkout: 'https://pay.example/cart?store_token=t' }, {}, '', (init) =>
    init?.method === 'DELETE' ? carts.left : late.then(() => carts.full),
  )
  const reading = fetch('https://pay.example/cart/json?cart_token=x')
  await fetch(`${CART}/2/delete`, { method: 'DELETE', body: '{}' })
  release()
  await reading
  await new Promise((resolve) => setTimeout(resolve))
  page.navigate('https://pay.example/cart?store_token=t&cart_token=x')
  const leaving = (globalThis as any).ana.queue.filter((entry: IArguments) => entry[1] === 'store-to-checkout')
  assert.deepEqual(
    leaving.map((entry: IArguments) => entry[2].cart.items.map((item: { name: string }) => item.name)),
    [['Item 1']],
  )
})

test('a página de produto deixa o google_tag_params do remarketing antes das tags', () => {
  visit('https://loja.example/bolsa/p', { page: { kind: 'product', item: { product: 7, sku: 70, name: 'Bolsa', price: 10, quantity: 1 } } })
  assert.deepEqual((globalThis as any).google_tag_params, { ecomm_prodid: 70, ecomm_pagetype: 'product', ecomm_totalvalue: 10 })
  visit('https://loja.example/')
  assert.equal((globalThis as any).google_tag_params, undefined)
})

test('a remoção sai do carrinho que o checkout mostrou antes, e a ida ao checkout leva o carrinho de agora', async () => {
  const line = (id: number) => ({ id, product_id: id, product_option_id: id * 10, name: `Item ${id}`, price: '10.00', quantity: 1, sku: `S${id}`, has_price_discount: false })
  const carts = { full: { items: [line(1), line(2)], prices: { total: '20.00' } }, left: { items: [line(1)], prices: { total: '10.00' } } }
  const page = visit('https://loja.example/', { ga4: 'G-1', ana: 'https://cdn.example/ana', checkout: 'https://pay.example/cart?store_token=t' }, {}, '', (init) =>
    init?.method === 'DELETE' ? carts.left : carts.full,
  )
  await fetch('https://pay.example/cart/json?cart_token=x')
  await new Promise((resolve) => setTimeout(resolve))
  await fetch(`${CART}/2/delete`, { method: 'DELETE', body: '{}' })
  await new Promise((resolve) => setTimeout(resolve))
  page.navigate('https://loja.example/bolsas')
  page.navigate('https://pay.example/cart?store_token=t&cart_token=x')

  const removed = (globalThis as any).dataLayer.filter((entry: IArguments) => entry[1] === 'remove_from_cart')
  assert.deepEqual(
    removed.map((entry: IArguments) => entry[2].items.map((item: { item_id: string }) => item.item_id)),
    [['20']],
  )
  const [view, ...events] = (globalThis as any).ana.queue.filter((entry: IArguments) => entry[0] === 'event').map((entry: IArguments) => [entry[1], entry[2]])
  const base = { store_id: 1, store_profile: 'store_v2', session_id: view[1].session_id, store_alias: 'loja' }
  const item = (id: number) => ({ name: `Item ${id}`, sku: `S${id}`, qtd: 1, has_discount: false })
  assert.equal(view[0], 'view-home')
  assert.deepEqual(events, [
    ['remove-from-cart', { ...base, product: { ...item(2), amount: 10 } }],
    ['store-to-checkout', { ...base, cart: { amount: 10, items: [{ ...item(1), amount: 10 }] } }],
  ])
})

test('a leitura que cruza uma mudança e a resposta de uma mudança mais antiga não trocam o carrinho guardado nem a remoção', async () => {
  const line = (id: number) => ({ id, product_id: id, product_option_id: id * 10, name: `Item ${id}`, price: '10.00', quantity: 1 })
  const answers: object[] = []
  const releases: (() => void)[] = []
  const later = () => {
    const cart = answers.shift()!
    return new Promise<object>((resolve) => releases.push(() => resolve(cart)))
  }
  const page = visit('https://loja.example/', { ana: 'https://cdn.example/ana', checkout: 'https://pay.example/cart?store_token=t' }, {}, '', later)
  const settle = () => new Promise((resolve) => setTimeout(resolve))
  const answer = async (request: Promise<Response>) => {
    releases.shift()!()
    await request
    await settle()
  }
  const sent = (name: string) => (globalThis as any).ana.queue.filter((entry: IArguments) => entry[1] === name).map((entry: IArguments) => entry[2])
  const leaving = () => {
    page.navigate('https://pay.example/cart?store_token=t&cart_token=x')
    return sent('store-to-checkout').at(-1).cart.items.map((item: { name: string }) => item.name)
  }

  answers.push({ items: [line(1), line(2)] })
  await answer(fetch('https://pay.example/cart/json?cart_token=x'))
  answers.push({ items: [line(1)] }, { items: [line(1), line(2)] })
  const removing = fetch(`${CART}/2/delete`, { method: 'DELETE', body: '{}' })
  const reading = fetch('https://pay.example/cart/json?cart_token=x')
  await answer(removing)
  await answer(reading)
  assert.deepEqual(leaving(), ['Item 1'])

  answers.push({ items: [] }, { items: [line(3)] })
  const removingFirst = fetch(`${CART}/1/delete`, { method: 'DELETE', body: '{}' })
  const adding = fetch(CART, { method: 'POST', body: '{"product_option_id":[30],"quantity":[1]}' })
  releases.splice(0, 2).reverse().forEach((release) => release())
  await Promise.all([removingFirst, adding])
  await settle()
  assert.deepEqual(
    sent('remove-from-cart').map((event: { product: { name: string } }) => event.product.name),
    ['Item 2', 'Item 1'],
  )
  assert.deepEqual(leaving(), ['Item 3'])
})

test('duas remoções sobrepostas contam cada item uma vez só', async () => {
  const line = (id: number) => ({ id, product_id: id, product_option_id: id * 10, name: `Item ${id}`, price: '10.00', quantity: 1 })
  const answers: object[] = [{ items: [line(1), line(2)] }, { items: [line(2)] }, { items: [] }]
  const releases: (() => void)[] = []
  const later = () => {
    const cart = answers.shift()!
    return new Promise<object>((resolve) => releases.push(() => resolve(cart)))
  }
  visit('https://loja.example/', { ana: 'https://cdn.example/ana' }, {}, '', later)
  const settle = () => new Promise((resolve) => setTimeout(resolve))

  const loading = fetch('https://pay.example/cart/json?cart_token=x')
  releases.shift()!()
  await loading
  await settle()
  const first = fetch(`${CART}/1/delete`, { method: 'DELETE', body: '{}' })
  const second = fetch(`${CART}/2/delete`, { method: 'DELETE', body: '{}' })
  releases.splice(0).forEach((release) => release())
  await Promise.all([first, second])
  await settle()

  const removed = (globalThis as any).ana.queue.filter((entry: IArguments) => entry[1] === 'remove-from-cart').map((entry: IArguments) => entry[2].product.name)
  assert.deepEqual(removed, ['Item 1', 'Item 2'])
})

test('a compra direta, que vai ao /checkout, também conta como ida ao checkout; outra página do checkout, não', () => {
  const page = visit('https://loja.example/', { ana: 'https://cdn.example/ana', checkout: 'https://pay.example/cart?store_token=t' })
  const leaving = () => (globalThis as any).ana.queue.filter((entry: IArguments) => entry[1] === 'store-to-checkout').length
  page.navigate('https://pay.example/account/sales')
  page.navigate('https://pay.example/checkout/payment')
  assert.equal(leaving(), 0)
  page.navigate('https://pay.example/checkout?store_token=t&cart_token=x&skipToCheckout=1')
  page.navigate('https://pay.example/cart?store_token=t&cart_token=x')
  assert.equal(leaving(), 2)
})

test('sem a Navigation API, a ida ao checkout vem do aviso do botão; com ela, o aviso não conta de novo', () => {
  const config = { ana: 'https://cdn.example/ana', checkout: 'https://pay.example/cart?store_token=t' }
  const leaving = () => (globalThis as any).ana.queue.filter((entry: IArguments) => entry[1] === 'store-to-checkout').length

  visit('https://loja.example/', config, {}, '', undefined, false)
  dispatchEvent(new Event('yampi:checkout'))
  assert.equal(leaving(), 1)

  const page = visit('https://loja.example/', config)
  dispatchEvent(new Event('yampi:checkout'))
  page.navigate('https://pay.example/cart?store_token=t&cart_token=x')
  assert.equal(leaving(), 1)
})

test('a adição na landing page leva a origem e o id dela no carrinho e em cada item, sem perder o que o pedido já levava', () => {
  const body = JSON.stringify({ product_option_id: [70, 71], quantity: [1, 2], metadata: { source_platform: 'headless', canal: 'x' }, item_metadata: [{ recomm_id: 9 }] })
  const sent = JSON.parse(withLanding(body, 'lp-1'))
  assert.deepEqual(sent.metadata, { source_platform: 'landing_page', canal: 'x', landing_page_id: 'lp-1' })
  assert.deepEqual(sent.item_metadata, [{ recomm_id: 9, landing_page_id: 'lp-1' }, { landing_page_id: 'lp-1' }])
  assert.equal(withLanding('não é json', 'lp-1'), 'não é json')
})
