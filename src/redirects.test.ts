import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { test } from 'node:test'
import { REDIRECTED, redirectKeys, redirectPath } from './redirects.ts'

test('compara o caminho sem as barras das pontas e em minúsculas', () => {
  assert.equal(redirectPath('/Bolsas/Hobo/'), 'bolsas/hobo')
  assert.equal(redirectPath('//bolsas//'), 'bolsas')
  assert.equal(redirectPath('/'), '')
})

test('o caminho com acento dá a mesma chave codificado ou digitado, em maiúsculas ou minúsculas', () => {
  for (const path of ['/PROMO%C3%87%C3%83O', '/promo%C3%A7%C3%A3o', '/Promoção/']) assert.equal(redirectPath(path), 'promoção')
  assert.equal(redirectPath('/50%'), '50%')
})

test('a chave e a tag saem do caminho comparado', async () => {
  const hash = createHash('sha256').update('bolsas/hobo').digest('hex')
  assert.deepEqual(await redirectKeys(2, '/Bolsas/Hobo/'), { key: `2:${hash}`, tag: `l2-u${hash.slice(0, 16)}` })
})

test('só as páginas consultam os redirecionamentos', () => {
  for (const kind of ['home', 'product', 'page', 'landing', 'category'] as const) assert.ok(REDIRECTED.has(kind))
  for (const kind of ['product-json', 'sitemap', 'mcp'] as const) assert.ok(!REDIRECTED.has(kind))
})
