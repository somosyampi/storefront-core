export type Method = 'GET' | 'HEAD' | 'POST' | 'DELETE'

export type Route =
  | { kind: 'home' }
  | { kind: 'product'; slug: string }
  | { kind: 'product-json'; slug: string }
  | { kind: 'placeholder'; resource: string }
  | { kind: 'sitemap'; name: 'sitemap' | 'products' | 'categories' | 'collections' | 'pages' }
  | { kind: 'manifest' }
  | { kind: 'robots' }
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
  | { kind: 'well-known-missing' }
  | { kind: 'catalog'; action: 'search' | 'lookup' | 'product' }
  | { kind: 'mcp' }
  | { kind: 'mcp-rejected' }
  | { kind: 'collection'; slug: string }
  | { kind: 'upload' }
  | { kind: 'promotion'; slug: string }
  | { kind: 'landing'; slug: string }
  | { kind: 'category'; slug: string }
  | { kind: 'track' }
  | { kind: 'view-session' }
  | { kind: 'options'; allow: Method[] }
  | { kind: 'method-not-allowed'; allow: Method[] }

type Rule = [pattern: RegExp, route: (...params: string[]) => Route]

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
  [/^\/pages\/([^/]+)$/, (slug) => ({ kind: 'landing', slug })],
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

export const decode = (path: string) => {
  try {
    return decodeURIComponent(path)
  } catch {
    return path
  }
}

export function resolve(method: string, pathname: string): Route {
  const path = decode(pathname.replace(/\/+$/, '') || '/')
  const found = match(Object.hasOwn(RULES, method) ? RULES[method as Method] : [WELL_KNOWN], path)
  if (found) return found
  const allow = (Object.keys(RULES) as Method[]).filter((other) => other !== method && match(RULES[other], path))
  return method === 'OPTIONS' ? { kind: 'options', allow } : { kind: 'method-not-allowed', allow }
}
