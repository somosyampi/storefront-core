import assert from 'node:assert/strict'
import { test } from 'node:test'
import { resolve, type Route } from './routes.ts'

// Cada caso é o que o Laravel do Rocket faria com o mesmo pedido, na ordem do routes/web.php.
const CASES: [method: string, path: string, route: Route][] = [
  ['GET', '/', { kind: 'home' }],
  ['GET', '/bolsa-de-couro/p', { kind: 'product', slug: 'bolsa-de-couro' }],
  ['GET', '/bolsa-de-couro/p/', { kind: 'product', slug: 'bolsa-de-couro' }],
  ['GET', '/bolsa%20de%20couro/p', { kind: 'product', slug: 'bolsa de couro' }],
  ['GET', '/bolsa-de-couro/p.json', { kind: 'product-json', slug: 'bolsa-de-couro' }],
  ['HEAD', '/bolsa-de-couro/p', { kind: 'product', slug: 'bolsa-de-couro' }],
  ['GET', '/placeholders/produtos', { kind: 'placeholder', resource: 'produtos' }],
  ['GET', '/sitemap.xml', { kind: 'sitemap', name: 'sitemap' }],
  ['GET', '/products_sitemap.xml', { kind: 'sitemap', name: 'products' }],
  ['GET', '/pages_sitemap.xml', { kind: 'sitemap', name: 'pages' }],
  ['GET', '/manifest.json', { kind: 'manifest' }],
  ['GET', '/robots.txt', { kind: 'robots' }],
  ['GET', '/agents.md', { kind: 'agents' }],
  ['GET', '/llms.txt', { kind: 'agents' }],
  ['GET', '/atendimento/politica-de-cookies', { kind: 'cookie-policy' }],
  ['GET', '/atendimento/contato', { kind: 'page', slug: 'contato' }],
  ['POST', '/leads', { kind: 'lead' }],
  ['POST', '/pixels/fb/events', { kind: 'facebook-event' }],
  ['POST', '/products/123/reviews', { kind: 'product-action', productId: '123', action: 'reviews' }],
  ['POST', '/products/123/stock-notifications', { kind: 'product-action', productId: '123', action: 'stock-notifications' }],
  ['GET', '/busca', { kind: 'search' }],
  ['GET', '/busca.json', { kind: 'search-json' }],
  ['GET', '/.well-known/ucp', { kind: 'ucp-profile' }],
  ['GET', '/.well-known/api-catalog', { kind: 'api-catalog' }],
  ['GET', '/.well-known/security.txt', { kind: 'well-known-missing' }],
  ['POST', '/.well-known/ucp', { kind: 'well-known-missing' }],
  ['PUT', '/.well-known/qualquer/coisa', { kind: 'well-known-missing' }],
  ['POST', '/catalog/search', { kind: 'catalog', action: 'search' }],
  ['POST', '/catalog/product', { kind: 'catalog', action: 'product' }],
  ['POST', '/ucp/mcp', { kind: 'mcp' }],
  ['GET', '/ucp/mcp', { kind: 'mcp-rejected' }],
  ['DELETE', '/ucp/mcp', { kind: 'mcp-rejected' }],
  ['GET', '/novidades/l', { kind: 'collection', slug: 'novidades' }],
  ['POST', '/uploads', { kind: 'upload' }],
  ['GET', '/promocoes/ate-50-off', { kind: 'promotion', slug: 'ate-50-off' }],
  ['GET', '/bolsas', { kind: 'category', slug: 'bolsas' }],
  ['GET', '/bolsas/carteiras', { kind: 'category', slug: 'bolsas/carteiras' }],
  ['GET', '/a/b/c', { kind: 'category', slug: 'a/b/c' }],
  ['POST', '/api/track', { kind: 'track' }],
  ['POST', '/session', { kind: 'view-session' }],
  // A ordem decide: estas caem numa rota anterior do arquivo, como no Rocket.
  ['GET', '/.well-known/p', { kind: 'product', slug: '.well-known' }],
  ['GET', '/.well-known/l', { kind: 'well-known-missing' }],
  ['GET', '/promocoes', { kind: 'category', slug: 'promocoes' }],
  ['GET', '/atendimento', { kind: 'category', slug: 'atendimento' }],
  ['GET', '/catalog/search', { kind: 'category', slug: 'catalog/search' }],
  ['GET', '/leads', { kind: 'category', slug: 'leads' }],
  // Sem rota no método: o caminho sempre existe no GET, por causa da categoria.
  ['POST', '/bolsas', { kind: 'method-not-allowed', allow: ['GET', 'HEAD'] }],
  ['PUT', '/ucp/mcp', { kind: 'method-not-allowed', allow: ['GET', 'HEAD', 'POST', 'DELETE'] }],
  ['OPTIONS', '/catalog/search', { kind: 'options', allow: ['GET', 'HEAD', 'POST'] }],
  // Pedidos montados para quebrar o roteador.
  ['GET', '/bolsas%0Acarteiras', { kind: 'category', slug: 'bolsas\ncarteiras' }],
  ['PUT', '/.well-known/a%0Ab', { kind: 'well-known-missing' }],
  ['toString', '/bolsas', { kind: 'method-not-allowed', allow: ['GET', 'HEAD'] }],
]

for (const [method, path, route] of CASES) {
  test(`${method} ${path}`, () => assert.deepEqual(resolve(method, path), route))
}
