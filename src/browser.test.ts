import assert from 'node:assert/strict'
import { test } from 'node:test'
import { addedItems, start, utmsFrom, withFields } from './browser.ts'
import type { PixelConfig } from './pixels.ts'

const CART = 'https://pay.example/cart/items'
const DAY = 24 * 60 * 60 * 1000

function visit(address: string, config: Partial<PixelConfig> = {}, stored: Record<string, string> = {}, cookie = '') {
  const storage = new Map(Object.entries(stored))
  const sent: { input: unknown; init?: RequestInit }[] = []
  const beacons: URLSearchParams[] = []
  const fakes = {
    window: globalThis,
    location: new URL(address),
    localStorage: { getItem: (key: string) => storage.get(key) ?? null, setItem: (key: string, value: string) => storage.set(key, value), removeItem: (key: string) => storage.delete(key) },
    document: { referrer: '', readyState: 'complete', cookie, head: { append() {} }, createElement: () => ({}) },
    navigator: { sendBeacon: (_url: string, body: URLSearchParams) => beacons.push(body) },
    requestIdleCallback: (callback: () => void) => callback(),
    dataLayer: [],
    google_tag_params: undefined,
    fetch: async (input: unknown, init?: RequestInit) => {
      sent.push({ input, init })
      return Response.json({ cart: { items: [{ product_id: 7, product_option_id: 70, name: 'Bolsa', price: '10' }] } })
    },
  }
  for (const [name, value] of Object.entries(fakes)) Object.defineProperty(globalThis, name, { value, configurable: true, writable: true })
  start({ store: { id: 1, alias: 'loja' }, pixels: {}, cart: CART, page: { kind: 'home' }, ...config })
  return { storage, sent, beacons, body: () => JSON.parse(sent.at(-1)?.init?.body as string) }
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
      { id: 1, product_id: 786880, product_option_id: 814659, name: 'Mochila Executiva Lux', price: '199.90', sku: 'ZK2', brand: { name: 'Eleganzio' }, categories: [] },
      { id: 2, product_id: 9, product_option_id: 90, name: 'Outro', price: '10.00' },
    ],
  }
  assert.deepEqual(addedItems(body, cart), [{ product: 786880, sku: 814659, name: 'Mochila Executiva Lux', price: 199.9, quantity: 2, code: 'ZK2', brand: 'Eleganzio', category: undefined }])
  assert.deepEqual(addedItems('não é json', cart), [])
  assert.deepEqual(addedItems(body, null), [])
})

test('a página de produto deixa o google_tag_params do remarketing antes das tags', () => {
  visit('https://loja.example/bolsa/p', { page: { kind: 'product', item: { product: 7, sku: 70, name: 'Bolsa', price: 10, quantity: 1 } } })
  assert.deepEqual((globalThis as any).google_tag_params, { ecomm_prodid: 70, ecomm_pagetype: 'product', ecomm_totalvalue: 10 })
  visit('https://loja.example/')
  assert.equal((globalThis as any).google_tag_params, undefined)
})
