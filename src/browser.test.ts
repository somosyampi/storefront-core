import assert from 'node:assert/strict'
import { test } from 'node:test'
import { addedItems, utmsFrom, withFields } from './browser.ts'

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
