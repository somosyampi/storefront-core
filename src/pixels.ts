import type { CardProduct } from '@yampi/store-components/lib/types'
import type { Model } from './model.ts'
import { resolve } from './routes.ts'

type Service = 'facebook' | 'google' | 'tiktok' | 'pinterest' | 'kwai' | 'taboola' | 'outbrain'

/** De GET …/public/catalog/pixels: `id` é o do cadastro na Yampi; `pixel_id`, o do serviço. */
export type Pixel = { id: number; pixel_id: string; facebook_type?: string | null }
export type Pixels = Partial<Record<Service, Pixel[]>>

export type Item = { product: number; sku: number; name: string; price: number; quantity: number; code?: string; brand?: string; category?: string }

export type PixelPage =
  | { kind: 'home' | 'other' }
  | { kind: 'product'; item: Item }
  | { kind: 'category' | 'collection' | 'promotion'; name: string; items: Item[] }
  | { kind: 'search'; term: string; items: Item[] }

export type PixelConfig = {
  store: { id: number; alias: string }
  pixels: Pixels
  ga4?: string
  gtm?: string
  /** O endereço do script do Ana, que vem do ambiente da plataforma. */
  ana?: string
  /** O GTM e o GA4 da própria Yampi, em toda loja; os ids vêm do ambiente da plataforma. */
  yampi?: { gtm?: string; ga4?: string }
  /** A chave pública do Konduto, o antifraude do Yampi Pay. */
  konduto?: string
  /** A rota pública da API que leva à Meta os eventos dos pixels com token (API de Conversões). */
  events?: string
  /** O endereço de itens do carrinho no checkout: um POST que dá certo nele é uma adição. */
  cart: string
  /** Sem ele, o /cart do checkout manda o AddToCart da Meta, TikTok, Pinterest, Kwai, Taboola e Outbrain. */
  skipCart: boolean
  page: PixelPage
}

export type PixelEvent = { type: 'page'; page: PixelPage } | { type: 'add_to_cart'; items: Item[] }

export type Visit = { session?: string; referrer: string; utms: Record<string, string>; recommendation?: string }

/** Uma chamada a um serviço: `window[to]`, ou o método dele, ou o de uma instância. `capi` vai à rota pública da API. */
export type Call = { to: string; method?: string; instance?: string; args: unknown[] }

const BRL = 'BRL'
const ADS_GROUP = 'googlePixel'
const STORE_GROUP = 'storeAnalytics'
const YAMPI_GROUP = 'yampiAnalytics'
// No Ana, a vitrine nova é a store_v3, como o Rocket é a store_v2.
const ANA_APP = 'store_v3'
const ANA_EVENTS = {
  home: 'view-home',
  product: 'view-product',
  category: 'view-category',
  collection: 'view-collection',
  promotion: 'view-promotion',
  other: 'pageview',
} as const

export function pixelPage(model: Model): PixelPage {
  if (model.page === 'home') return { kind: 'home' }

  if (model.page === 'product') {
    const { id, name, prices, skus, brand, trail } = model.product
    const [sku] = skus
    if (!sku) return { kind: 'other' }
    return { kind: 'product', item: { product: id, sku: sku.id, name, price: prices.price, quantity: 1, code: sku.sku ?? undefined, brand, category: trail.at(-1)?.name } }
  }

  if (model.page === 'listing') {
    const { context, title, products, extra } = model.listing
    const items = products.flatMap(cardItem)
    return context === 'search' ? { kind: 'search', term: extra?.q ?? '', items } : { kind: context, name: title, items }
  }

  return { kind: 'other' }
}

const cardItem = ({ id, sku_id, name, prices }: CardProduct): Item[] =>
  sku_id ? [{ product: id, sku: sku_id, name, price: prices.data.price, quantity: 1 }] : []

const total = (items: Item[]) => Math.round(items.reduce((sum, item) => sum + item.price * item.quantity, 0) * 100) / 100
const skuIds = (items: Item[]) => items.map((item) => String(item.sku))
const isList = (page: PixelPage): page is Extract<PixelPage, { name: string }> => page.kind === 'category' || page.kind === 'collection' || page.kind === 'promotion'

export function pixelScripts(config: PixelConfig, now = Date.now()): string[] {
  const { pixels, ga4, gtm, ana, yampi = {} } = config
  const google = ga4 || adsAccounts(pixels.google)[0] || yampi.ga4
  const [taboola] = pixels.taboola ?? []

  return [
    pixels.facebook?.length && 'https://connect.facebook.net/en_US/fbevents.js',
    google && `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(google)}`,
    gtm && `https://www.googletagmanager.com/gtm.js?id=${encodeURIComponent(gtm)}`,
    yampi.gtm && `https://www.googletagmanager.com/gtm.js?id=${encodeURIComponent(yampi.gtm)}`,
    pixels.pinterest?.length && 'https://s.pinimg.com/ct/core.js',
    taboola && `https://cdn.taboola.com/libtrc/unip/${encodeURIComponent(taboola.pixel_id)}/tfa.js`,
    pixels.outbrain?.length && 'https://amplify.outbrain.com/cp/obtp.js',
    // O parâmetro muda uma vez por dia, para o navegador buscar a versão nova do Ana.
    ana && `${ana}/ana.min.js?t=${86_400_000 * Math.ceil(now / 86_400_000)}`,
  ].filter((script) => typeof script === 'string')
}

export function pixelCalls(config: PixelConfig, event: PixelEvent, visit: Visit): Call[] {
  const { pixels } = config
  return [
    ...facebook(pixels.facebook ?? [], config, event),
    ...google(adsAccounts(pixels.google), config.ga4, config.yampi?.ga4, event),
    ...tiktok(pixels.tiktok ?? [], config, event),
    ...pinterest(pixels.pinterest ?? [], config, event),
    ...kwai(pixels.kwai ?? [], config, event),
    ...taboola(pixels.taboola ?? [], config, event),
    ...outbrain(pixels.outbrain ?? [], config, event),
    ...ana(config, event, visit),
  ]
}

/** As meta tags que o Konduto lê ao carregar para saber que página é. */
export function kondutoTags(page: PixelPage): [string, string][] {
  const kind = page.kind === 'collection' || page.kind === 'promotion' ? 'category' : page.kind
  if (page.kind !== 'product') return [['kdt:page', kind]]
  return [
    ['kdt:page', kind],
    ['kdt:product', `sku=${page.item.code ?? page.item.sku}, name=${page.item.name}`],
  ]
}

/** Como o Ana classifica a página de onde o visitante veio. */
export function referrerType(referrer: string, origin: string) {
  if (!referrer) return 'direct'

  let url: URL
  try {
    url = new URL(referrer)
  } catch {
    return 'external'
  }
  if (url.origin !== origin) return 'external'

  const { kind } = resolve('GET', url.pathname)
  if (kind === 'home' || kind === 'product' || kind === 'search' || kind === 'promotion') return kind
  if (kind === 'category' || kind === 'collection') return 'category'
  return 'external'
}

const adsAccounts = (pixels: Pixel[] = []) => [...new Set(pixels.map(({ pixel_id }) => (pixel_id.startsWith('AW-') ? pixel_id : `AW-${pixel_id}`)))]

const call = (to: string, ...args: unknown[]): Call => ({ to, args })

function facebook(pixels: Pixel[], config: PixelConfig, event: PixelEvent): Call[] {
  if (!pixels.length) return []

  // O pixel com token manda os eventos pelo servidor, e o comum pelo navegador: cada um por um caminho só.
  const track = (name: string, data: object) =>
    pixels.flatMap((pixel): Call[] =>
      pixel.facebook_type === 'api_token'
        ? config.events
          ? [call('capi', pixel.id, name, data)]
          : []
        : [call('fbq', 'trackSingle', pixel.pixel_id, name, data)],
    )

  if (event.type === 'add_to_cart') {
    if (!config.skipCart) return []
    return track('AddToCart', { content_ids: skuIds(event.items), content_type: 'product', value: total(event.items), currency: BRL })
  }

  const { page } = event
  const start = [...pixels.map(({ pixel_id }) => call('fbq', 'init', pixel_id)), call('fbq', 'track', 'PageView')]
  if (page.kind === 'product') return [...start, ...track('ViewContent', { content_ids: [String(page.item.sku)], content_type: 'product', value: page.item.price, currency: BRL })]
  if (page.kind === 'search') return [...start, ...track('Search', { content_ids: skuIds(page.items), content_type: 'product', search_string: page.term })]
  if (isList(page)) return [...start, ...track('ViewCategory', { content_ids: skuIds(page.items), content_type: 'product', content_name: page.name, content_category: page.name })]
  return start
}

function google(accounts: string[], ga4: string | undefined, yampiGa4: string | undefined, event: PixelEvent): Call[] {
  // Os eventos de e-commerce vão ao GA4 do lojista e ao da Yampi, cada um no seu grupo.
  const analytics = [...(ga4 ? [STORE_GROUP] : []), ...(yampiGa4 ? [YAMPI_GROUP] : [])]
  if (!accounts.length && !analytics.length) return []

  const ads = (name: string, data: object) => (accounts.length ? [call('gtag', 'event', name, { send_to: ADS_GROUP, ...data })] : [])
  const store = (name: string, data: object) => (analytics.length ? [call('gtag', 'event', name, { send_to: analytics, ...data })] : [])
  const adsItem = (item: Item) => ({ id: String(item.sku), name: item.name, category: item.category, quantity: item.quantity, google_business_vertical: 'retail' })
  const storeItem = (item: Item) => ({
    item_id: String(item.sku),
    item_name: item.name,
    item_brand: item.brand,
    item_variant: item.code,
    item_category: item.category,
    price: item.price,
    quantity: item.quantity,
  })

  if (event.type === 'add_to_cart') {
    const { items } = event
    const value = total(items)
    return [
      ...ads('add_to_cart', { value, ecomm_prodid: skuIds(items), ecomm_pagetype: 'product', ecomm_totalvalue: value, items: items.map(adsItem) }),
      ...store('add_to_cart', { currency: BRL, value, items: items.map(storeItem) }),
    ]
  }

  const { page } = event
  const start = [
    ...accounts.map((id) => call('gtag', 'config', id, { groups: ADS_GROUP })),
    ...(ga4 ? [call('gtag', 'config', ga4, { groups: STORE_GROUP })] : []),
    ...(yampiGa4 ? [call('gtag', 'config', yampiGa4, { groups: YAMPI_GROUP })] : []),
  ]

  if (page.kind === 'product') {
    const { item } = page
    return [
      ...start,
      ...ads('view_item', { value: item.price, ecomm_prodid: String(item.sku), ecomm_pagetype: 'product', ecomm_totalvalue: item.price, items: [adsItem(item)] }),
      ...store('view_item', { currency: BRL, value: item.price, items: [storeItem(item)] }),
    ]
  }
  if (page.kind === 'search') {
    return [
      ...start,
      ...ads('view_item_list', { ecomm_prodid: skuIds(page.items), ecomm_pagetype: 'searchresults', items: page.items.map(adsItem) }),
      ...store('search', { search_term: page.term }),
    ]
  }
  if (isList(page)) {
    return [
      ...start,
      ...ads('view_item_list', { ecomm_prodid: skuIds(page.items), ecomm_pagetype: 'category', ecomm_category: page.name, items: page.items.map(adsItem) }),
      ...store('view_item_list', { item_list_name: page.name, items: page.items.map(storeItem) }),
    ]
  }
  return start
}

function tiktok(pixels: Pixel[], config: PixelConfig, event: PixelEvent): Call[] {
  if (!pixels.length) return []

  const track = (name: string, data: object): Call => ({ to: 'ttq', method: 'track', args: [name, data] })
  const content = (item: Item) => ({ content_id: String(item.product), content_type: 'product', content_name: item.name, price: item.price, quantity: item.quantity })

  if (event.type === 'add_to_cart') {
    return config.skipCart ? [track('AddToCart', { contents: event.items.map(content), value: total(event.items), currency: BRL })] : []
  }

  const { page } = event
  const start = pixels.flatMap(({ pixel_id }): Call[] => [
    { to: 'ttq', method: 'load', args: [pixel_id] },
    { to: 'ttq', method: 'page', args: [] },
  ])
  if (page.kind === 'product') return [...start, track('ViewContent', { contents: [content(page.item)], value: page.item.price, currency: BRL })]
  if (page.kind === 'search') return [...start, track('Search', { contents: page.items.map(content), query: page.term })]
  if (isList(page)) return [...start, track('ViewContent', { contents: page.items.map(content), content_category: page.name })]
  return start
}

function pinterest(pixels: Pixel[], config: PixelConfig, event: PixelEvent): Call[] {
  if (!pixels.length) return []

  const line = (item: Item) => ({
    product_name: item.name,
    product_id: String(item.product),
    product_variant_id: String(item.sku),
    product_variant: item.code,
    product_category: item.category,
    product_brand: item.brand,
    product_price: item.price,
    product_quantity: item.quantity,
  })

  if (event.type === 'add_to_cart') {
    if (!config.skipCart) return []
    const { items } = event
    return [call('pintrk', 'track', 'addtocart', { value: total(items), order_quantity: items.reduce((sum, item) => sum + item.quantity, 0), currency: BRL, line_items: items.map(line) })]
  }

  const { page } = event
  const start = [...pixels.map(({ pixel_id }) => call('pintrk', 'load', pixel_id)), call('pintrk', 'page')]
  if (page.kind === 'product') return [...start, call('pintrk', 'track', 'pagevisit', { line_items: [line(page.item)] })]
  if (page.kind === 'search') return [...start, call('pintrk', 'track', 'search', { search_query: page.term, line_items: page.items.map(line) })]
  if (isList(page)) return [...start, call('pintrk', 'track', 'viewcategory', { line_items: page.items.map(line) })]
  return [...start, call('pintrk', 'track', 'pagevisit')]
}

function kwai(pixels: Pixel[], config: PixelConfig, event: PixelEvent): Call[] {
  if (!pixels.length) return []

  const track = (name: string, data?: object) =>
    pixels.map(({ pixel_id }): Call => ({ to: 'kwaiq', instance: pixel_id, method: 'track', args: data ? [name, data] : [name] }))
  const content = (item: Item, category = item.category) => ({
    content_id: String(item.sku),
    content_type: 'product',
    content_name: item.name,
    content_category: category,
    quantity: item.quantity,
    price: item.price,
  })

  if (event.type === 'add_to_cart') return config.skipCart ? track('addToCart', { contents: event.items.map((item) => content(item)) }) : []

  const { page } = event
  const start = pixels.flatMap(({ pixel_id }): Call[] => [
    { to: 'kwaiq', method: 'load', args: [pixel_id] },
    { to: 'kwaiq', method: 'page', args: [] },
  ])
  if (page.kind === 'product') return [...start, ...track('contentView', { contents: [content(page.item)] })]
  if (page.kind === 'search') return [...start, ...track('search', { contents: page.items.map((item) => content(item)), query: page.term })]
  if (isList(page)) return [...start, ...track('contentView', { contents: page.items.map((item) => content(item, page.name)) })]
  return [...start, ...track('contentView')]
}

function taboola(pixels: Pixel[], config: PixelConfig, event: PixelEvent): Call[] {
  const notify = (name: string) => pixels.map(({ pixel_id }): Call => ({ to: '_tfa', method: 'push', args: [{ notify: 'event', name, id: pixel_id }] }))

  if (event.type === 'add_to_cart') return config.skipCart ? notify('add_to_cart') : []
  return [...notify('page_view'), ...(event.page.kind === 'product' ? notify('view_content') : [])]
}

function outbrain(pixels: Pixel[], config: PixelConfig, event: PixelEvent): Call[] {
  if (!pixels.length) return []
  if (event.type === 'add_to_cart') return config.skipCart ? [call('obApi', 'track', 'AddToCart', {})] : []
  return [call('obApi', 'track', 'PAGE_VIEW')]
}

function ana(config: PixelConfig, event: PixelEvent, visit: Visit): Call[] {
  if (!config.ana || event.type !== 'page') return []

  const { page } = event
  if (page.kind === 'search') return []
  const params = {
    store_id: config.store.id,
    store_profile: ANA_APP,
    session_id: visit.session,
    store_alias: config.store.alias,
    referrer_type: visit.referrer,
    utms: visit.utms,
    ...(page.kind === 'product' && {
      content_type: 'sku',
      content_ids: [page.item.sku],
      product_id: page.item.product,
      ...(visit.recommendation && { recomm_id: Number(visit.recommendation) || visit.recommendation }),
    }),
    ...(isList(page) && { content_type: 'sku', content_ids: page.items.map((item) => item.sku) }),
  }
  return [call('ana', 'init', ANA_APP), call('ana', 'event', ANA_EVENTS[page.kind], params)]
}
