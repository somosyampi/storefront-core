// As rotas do Rocket (routes/web.php), na mesma ordem e com os mesmos parâmetros: a URL de uma loja
// migrada não muda. Como no Laravel, cada método tem a sua lista, a de GET também vale para HEAD e a
// categoria aceita qualquer caminho; por isso ela vem por último e um POST desconhecido recebe 405.

export type Method = 'GET' | 'HEAD' | 'POST' | 'DELETE'

export type Route =
  | { kind: 'home' }
  | { kind: 'product'; slug: string }
  | { kind: 'product-json'; slug: string }
  | { kind: 'placeholder'; resource: string }
  | { kind: 'sitemap'; name: 'sitemap' | 'products' | 'categories' | 'collections' | 'pages' }
  | { kind: 'manifest' }
  | { kind: 'robots' }
  /** O mesmo texto em `/agents.md` e em `/llms.txt`. */
  | { kind: 'agents' }
  | { kind: 'cookie-policy' }
  | { kind: 'page'; slug: string }
  | { kind: 'lead' }
  | { kind: 'facebook-event' }
  | { kind: 'product-action'; productId: string; action: 'reviews' | 'questions' | 'shipping-costs' | 'stock-notifications' }
  | { kind: 'search' }
  | { kind: 'search-json' }
  | { kind: 'ucp-profile' }
  | { kind: 'api-catalog' }
  /** O 404 em JSON de qualquer outro `/.well-known`, em qualquer método. */
  | { kind: 'well-known-missing' }
  | { kind: 'catalog'; action: 'search' | 'lookup' | 'product' }
  | { kind: 'mcp' }
  /** O erro do MCP para GET e DELETE, com status 405. */
  | { kind: 'mcp-rejected' }
  | { kind: 'collection'; slug: string }
  | { kind: 'upload' }
  | { kind: 'promotion'; slug: string }
  /** A subcategoria vem no mesmo slug: `bolsas/carteiras`. */
  | { kind: 'category'; slug: string }
  | { kind: 'track' }
  | { kind: 'view-session' }
  /** O caminho existe em outros métodos: OPTIONS responde 200 com eles, o resto responde 405. */
  | { kind: 'options'; allow: Method[] }
  | { kind: 'method-not-allowed'; allow: Method[] }

type Rule = [pattern: RegExp, route: (...params: string[]) => Route]

// A flag s, como nas rotas compiladas do Laravel: um %0A decodificado ainda é caminho.
const WELL_KNOWN: Rule = [/^\/\.well-known\/.*$/s, () => ({ kind: 'well-known-missing' })]
const MCP_REJECTED: Rule = [/^\/ucp\/mcp$/, () => ({ kind: 'mcp-rejected' })]

const GET: Rule[] = [
  [/^\/$/, () => ({ kind: 'home' })],
  [/^\/([^/]+)\/p$/, (slug) => ({ kind: 'product', slug })],
  [/^\/([^/]+)\/p\.json$/, (slug) => ({ kind: 'product-json', slug })],
  [/^\/placeholders\/([^/]+)$/, (resource) => ({ kind: 'placeholder', resource })],
  [/^\/(?:(products|categories|collections|pages)_)?sitemap\.xml$/, (name) => ({ kind: 'sitemap', name: (name ?? 'sitemap') as 'sitemap' })],
  [/^\/manifest\.json$/, () => ({ kind: 'manifest' })],
  [/^\/robots\.txt$/, () => ({ kind: 'robots' })],
  [/^\/(?:agents\.md|llms\.txt)$/, () => ({ kind: 'agents' })],
  [/^\/atendimento\/politica-de-cookies$/, () => ({ kind: 'cookie-policy' })],
  [/^\/atendimento\/([^/]+)$/, (slug) => ({ kind: 'page', slug })],
  [/^\/busca$/, () => ({ kind: 'search' })],
  [/^\/busca\.json$/, () => ({ kind: 'search-json' })],
  [/^\/\.well-known\/ucp$/, () => ({ kind: 'ucp-profile' })],
  [/^\/\.well-known\/api-catalog$/, () => ({ kind: 'api-catalog' })],
  WELL_KNOWN,
  MCP_REJECTED,
  [/^\/([^/]+)\/l$/, (slug) => ({ kind: 'collection', slug })],
  [/^\/promocoes\/([^/]+)$/, (slug) => ({ kind: 'promotion', slug })],
  [/^\/(.*)$/s, (slug) => ({ kind: 'category', slug })],
]

const POST: Rule[] = [
  [/^\/leads$/, () => ({ kind: 'lead' })],
  [/^\/pixels\/fb\/events$/, () => ({ kind: 'facebook-event' })],
  [
    /^\/products\/([^/]+)\/(reviews|questions|shipping-costs|stock-notifications)$/,
    (productId, action) => ({ kind: 'product-action', productId, action: action as 'reviews' }),
  ],
  WELL_KNOWN,
  [/^\/catalog\/(search|lookup|product)$/, (action) => ({ kind: 'catalog', action: action as 'search' })],
  [/^\/ucp\/mcp$/, () => ({ kind: 'mcp' })],
  [/^\/uploads$/, () => ({ kind: 'upload' })],
  [/^\/api\/track$/, () => ({ kind: 'track' })],
  [/^\/session$/, () => ({ kind: 'view-session' })],
]

const RULES: Record<Method, Rule[]> = { GET, HEAD: GET, POST, DELETE: [WELL_KNOWN, MCP_REJECTED] }

function match(rules: Rule[], path: string) {
  for (const [pattern, route] of rules) {
    const found = pattern.exec(path)
    if (found) return route(...found.slice(1))
  }
  return null
}

const decode = (path: string) => {
  try {
    return decodeURIComponent(path)
  } catch {
    return path
  }
}

export function resolve(method: string, pathname: string): Route {
  // Como o UriValidator do Laravel: a barra no fim não conta, e o caminho é comparado decodificado.
  const path = decode(pathname.replace(/\/+$/, '') || '/')
  // O método chega como o cliente mandou: um nome como toString não pode achar o que o objeto herda.
  const found = match(Object.hasOwn(RULES, method) ? RULES[method as Method] : [WELL_KNOWN], path)
  if (found) return found
  const allow = (Object.keys(RULES) as Method[]).filter((other) => other !== method && match(RULES[other], path))
  return method === 'OPTIONS' ? { kind: 'options', allow } : { kind: 'method-not-allowed', allow }
}
