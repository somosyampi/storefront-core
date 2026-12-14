import type { CardProduct } from '@useyampi/store-components/lib/types'
import type { Model } from './model.ts'
import { resolve } from './routes.ts'

type Service = 'facebook' | 'google' | 'tiktok' | 'pinterest' | 'kwai' | 'taboola' | 'outbrain'

export type Pixel = { id: number; pixel_id: string; facebook_type?: string | null }
export type Pixels = Partial<Record<Service, Pixel[]>>

export type Item = { product: number; sku: number; name: string; price: number; quantity: number; code?: string; brand?: string; category?: string; discount?: boolean }

export type PixelPage =
  | { kind: 'home' | 'other' }
  | { kind: 'product'; item: Item; reviews?: number; questions?: number; landing?: string }
  | { kind: 'category' | 'collection' | 'promotion'; name: string; items: Item[]; path?: string }
  | { kind: 'search'; term: string; items: Item[]; total?: number }

export type PixelConfig = {
  store: { id: number; alias: string }
  pixels: Pixels
  ga4?: string
  gtm?: string
  ana?: string
  yampi?: { gtm?: string; ga4?: string }
  konduto?: string
  events?: string
  cart: string
  checkout?: string
  skipCart?: boolean
  page: PixelPage
}

export type PixelEvent =
  | { type: 'page'; page: PixelPage; again?: boolean }
  | { type: 'add_to_cart'; items: Item[]; combo?: boolean }
  | { type: 'remove_from_cart'; items: Item[]; combo?: boolean }
  | { type: 'checkout'; items: Item[]; total?: number }

type Shared = Extract<PixelEvent, { type: 'page' | 'add_to_cart' }>

export type Visit = { session?: string; referrer: string; utms: Record<string, string>; recommendation?: string }

export type Call = { to: string; method?: string; instance?: string; args: unknown[] }

const BRL = 'BRL'
const ADS_GROUP = 'googlePixel'
const STORE_GROUP = 'storeAnalytics'
const YAMPI_GROUP = 'yampiAnalytics'
const ANA_APP = 'rocket'
const ANA_PROFILE = 'store_v2'
const ANA_EVENTS = {
  home: 'view-home',
  product: 'view-product',
  category: 'view-category',
  collection: 'view-collection',
  promotion: 'view-promotion',
  other: 'pageview',
} as const
const ANA_PATHS = { home: 'home', product: 'product', category: 'category', collection: 'category', search: 'category', promotion: 'promotion', other: 'pages' } as const

export function pixelPage(model: Model): PixelPage {
  if (model.page === 'home') return { kind: 'home' }

  if (model.page === 'product' || model.page === 'landing') {
    const { id, name, prices, skus, brand, trail, totals } = model.product
    const [sku] = skus
    if (!sku) return { kind: 'other' }
    return {
      kind: 'product',
      item: { product: id, sku: sku.id, name, price: prices.price, quantity: 1, code: sku.sku ?? undefined, brand, category: trail.at(-1)?.name },
      reviews: totals[0],
      questions: totals[1],
      ...(model.page === 'landing' && { landing: model.landing.id }),
    }
  }

  if (model.page === 'listing') {
    const { context, slug, title, products, extra, total } = model.listing
    const items = products.flatMap(cardItem)
    if (context === 'search') return { kind: 'search', term: extra?.q ?? '', items, total }
    const parent = context === 'category' && slug.includes('/') ? model.store.categories.find((category) => category.slug === slug.split('/')[0]) : undefined
    return { kind: context, name: title, items, ...(parent && { path: `${parent.name} > ${title}` }) }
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
    ana && `${ana}/ana.min.js?t=${86_400_000 * Math.ceil(now / 86_400_000)}`,
  ].filter((script) => typeof script === 'string')
}

export function pixelCalls(config: PixelConfig, event: PixelEvent, visit: Visit): Call[] {
  const { pixels } = config
  // Sem o skip_cart, a sacola leva ao /cart do checkout, que dispara o AddToCart destes pixels.
  const shared = event.type === 'page' || (event.type === 'add_to_cart' && config.skipCart) ? event : null
  return [
    ...(shared
      ? [
          ...facebook(pixels.facebook ?? [], config.events, shared),
          ...tiktok(pixels.tiktok ?? [], shared),
          ...pinterest(pixels.pinterest ?? [], shared),
          ...kwai(pixels.kwai ?? [], shared),
          ...taboola(pixels.taboola ?? [], shared),
          ...outbrain(pixels.outbrain ?? [], shared),
        ]
      : []),
    ...google(adsAccounts(pixels.google), config.ga4, config.yampi?.ga4, event),
    ...ana(config, event, visit),
  ]
}

export function kondutoTags(page: PixelPage): [string, string][] {
  const kind = page.kind === 'collection' || page.kind === 'promotion' ? 'category' : page.kind
  if (page.kind !== 'product') return [['kdt:page', kind]]
  return [
    ['kdt:page', kind],
    ['kdt:product', `sku=${page.item.code ?? page.item.sku}, name=${page.item.name}`],
  ]
}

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
  if (kind === 'landing') return 'product'
  if (kind === 'home' || kind === 'product' || kind === 'search' || kind === 'promotion') return kind
  return 'category'
}

const adsAccounts = (pixels: Pixel[] = []) => [...new Set(pixels.map(({ pixel_id }) => (pixel_id.startsWith('AW-') ? pixel_id : `AW-${pixel_id}`)))]

const call = (to: string, ...args: unknown[]): Call => ({ to, args })

function facebook(pixels: Pixel[], events: string | undefined, event: Shared): Call[] {
  if (!pixels.length) return []

  const track = (name: string, data: object) =>
    pixels.flatMap((pixel): Call[] =>
      pixel.facebook_type === 'api_token'
        ? events
          ? [call('capi', events, pixel.id, name, data)]
          : []
        : [call('fbq', 'trackSingle', pixel.pixel_id, name, data)],
    )

  if (event.type === 'add_to_cart') return track('AddToCart', { content_ids: skuIds(event.items), content_type: 'product', value: total(event.items), currency: BRL })

  const { page } = event
  const start = event.again ? [] : [...pixels.map(({ pixel_id }) => call('fbq', 'init', pixel_id)), call('fbq', 'track', 'PageView')]
  if (page.kind === 'product')
    return [...start, ...track('ViewContent', { content_ids: [String(page.item.sku)], content_type: 'product', value: page.item.price, currency: BRL, ...(page.landing && { landing_page_id: page.landing }) })]
  if (page.kind === 'search') return [...start, ...track('Search', { content_ids: skuIds(page.items), content_type: 'product', search_string: page.term })]
  if (isList(page)) return [...start, ...track('ViewCategory', { content_ids: skuIds(page.items), content_type: 'product', content_name: page.name, content_category: page.path ?? page.name })]
  return start
}

function google(accounts: string[], ga4: string | undefined, yampiGa4: string | undefined, event: PixelEvent): Call[] {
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

  if (event.type === 'checkout') return []
  if (event.type === 'remove_from_cart') return store('remove_from_cart', { currency: BRL, value: total(event.items), items: event.items.map(storeItem) })
  if (event.type === 'add_to_cart') {
    const { items } = event
    const value = total(items)
    return [
      ...ads('add_to_cart', { value, ecomm_prodid: skuIds(items), ecomm_pagetype: 'product', ecomm_totalvalue: value, items: items.map(adsItem) }),
      ...store('add_to_cart', { currency: BRL, value, items: items.map(storeItem) }),
    ]
  }

  const { page } = event
  const configs = [
    ...accounts.map((id) => call('gtag', 'config', id, { groups: ADS_GROUP })),
    ...(ga4 ? [call('gtag', 'config', ga4, { groups: STORE_GROUP })] : []),
    ...(yampiGa4 ? [call('gtag', 'config', yampiGa4, { groups: YAMPI_GROUP })] : []),
  ]
  const start = event.again ? [] : configs

  if (page.kind === 'product') {
    const { item } = page
    return [
      ...start,
      ...ads('view_item', { value: item.price, ecomm_prodid: String(item.sku), ecomm_pagetype: 'product', ecomm_totalvalue: item.price, items: [adsItem(item)] }),
      ...store('view_item', { currency: BRL, value: item.price, items: [storeItem(item)], ...(page.landing && { landing_page_id: page.landing }) }),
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

function tiktok(pixels: Pixel[], event: Shared): Call[] {
  if (!pixels.length) return []

  const track = (name: string, data: object): Call => ({ to: 'ttq', method: 'track', args: [name, data] })
  const content = (item: Item) => ({ content_id: String(item.product), content_type: 'product', content_name: item.name, price: item.price, quantity: item.quantity })

  if (event.type === 'add_to_cart') return [track('AddToCart', { contents: event.items.map(content), value: total(event.items), currency: BRL })]

  const { page } = event
  const loads = pixels.flatMap(({ pixel_id }): Call[] => [
    { to: 'ttq', method: 'load', args: [pixel_id] },
    { to: 'ttq', method: 'page', args: [] },
  ])
  const start = event.again ? [] : loads
  if (page.kind === 'product') return [...start, track('ViewContent', { contents: [content(page.item)], value: page.item.price, currency: BRL })]
  if (page.kind === 'search') return [...start, track('Search', { contents: page.items.map(content), query: page.term })]
  if (isList(page)) return [...start, track('ViewContent', { contents: page.items.map(content), content_category: page.path ?? page.name })]
  return start
}

function pinterest(pixels: Pixel[], event: Shared): Call[] {
  if (!pixels.length) return []

  const line = (item: Item, category = item.category) => ({
    product_name: item.name,
    product_id: String(item.product),
    product_variant_id: String(item.sku),
    product_variant: item.code,
    product_category: category,
    product_brand: item.brand,
    product_price: item.price,
    product_quantity: item.quantity,
  })

  if (event.type === 'add_to_cart') {
    const { items } = event
    return [call('pintrk', 'track', 'addtocart', { value: total(items), order_quantity: items.reduce((sum, item) => sum + item.quantity, 0), currency: BRL, line_items: items.map((item) => line(item)) })]
  }

  const { page } = event
  const start = event.again ? [] : [...pixels.map(({ pixel_id }) => call('pintrk', 'load', pixel_id)), call('pintrk', 'page')]
  if (page.kind === 'product') return [...start, call('pintrk', 'track', 'pagevisit', { line_items: [line(page.item)] })]
  if (page.kind === 'search') return [...start, call('pintrk', 'track', 'search', { search_query: page.term, line_items: page.items.map((item) => line(item)) })]
  if (isList(page)) return [...start, call('pintrk', 'track', 'viewcategory', { line_items: page.items.map((item) => line(item, page.name)) })]
  return [...start, call('pintrk', 'track', 'pagevisit')]
}

function kwai(pixels: Pixel[], event: Shared): Call[] {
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

  if (event.type === 'add_to_cart') return track('addToCart', { contents: event.items.map((item) => content(item)) })

  const { page } = event
  const loads = pixels.flatMap(({ pixel_id }): Call[] => [
    { to: 'kwaiq', method: 'load', args: [pixel_id] },
    { to: 'kwaiq', method: 'page', args: [] },
  ])
  const start = event.again ? [] : loads
  if (page.kind === 'product') return [...start, ...track('contentView', { contents: [content(page.item)] })]
  if (page.kind === 'search') return [...start, ...track('search', { contents: page.items.map((item) => content(item)), query: page.term })]
  if (isList(page)) return [...start, ...track('contentView', { contents: page.items.map((item) => content(item, page.name)) })]
  return [...start, ...track('contentView')]
}

function taboola(pixels: Pixel[], event: Shared): Call[] {
  const notify = (name: string) => pixels.map(({ pixel_id }): Call => ({ to: '_tfa', method: 'push', args: [{ notify: 'event', name, id: pixel_id }] }))

  if (event.type === 'add_to_cart') return notify('add_to_cart')
  return [...(event.again ? [] : notify('page_view')), ...(event.page.kind === 'product' ? notify('view_content') : [])]
}

function outbrain(pixels: Pixel[], event: Shared): Call[] {
  if (!pixels.length) return []
  if (event.type === 'add_to_cart') return [call('obApi', 'track', 'AddToCart', {})]
  return event.again ? [] : [call('obApi', 'track', 'PAGE_VIEW')]
}

function ana(config: PixelConfig, event: PixelEvent, visit: Visit): Call[] {
  if (!config.ana) return []

  const send = (name: string, params: object) =>
    call('ana', 'event', name, { store_id: config.store.id, store_profile: ANA_PROFILE, session_id: visit.session, store_alias: config.store.alias, ...params })
  const line = (item: Item, amount = item.price) => ({ name: item.name, amount, sku: item.code, qtd: item.quantity, has_discount: item.discount })

  if (event.type === 'add_to_cart') {
    const { page } = config
    const added = (item: Item, amount?: number) => ({
      ...line(item, amount),
      ...(page.kind === 'product' && page.item.product === item.product && { has_review: (page.reviews ?? 0) > 0, has_doubts: (page.questions ?? 0) > 0 }),
    })
    const path = ANA_PATHS[page.kind]
    return [
      event.combo || event.items.length > 1
        ? send('add-to-cart', { path, ...(event.combo && { is_buy_together: true }), products: event.items.map((item) => added(item)) })
        : send('add-to-cart', { path, product: added(event.items[0], total(event.items)) }),
    ]
  }
  if (event.type === 'remove_from_cart') {
    const lines = event.items.map((item) => line(item, total([item])))
    return [send('remove-from-cart', event.combo || lines.length > 1 ? { ...(event.combo && { is_buy_together: true }), products: lines } : { product: lines[0] })]
  }
  if (event.type === 'checkout') return [send('store-to-checkout', { cart: { amount: event.total, items: event.items.map((item) => line(item)) } })]

  const { page } = event
  const init = event.again ? [] : [call('ana', 'init', ANA_APP)]
  if (page.kind === 'search') return [...init, send('search', { term: page.term, results: page.total })]
  return [
    ...init,
    send(page.kind === 'product' && page.landing ? 'view-landing' : ANA_EVENTS[page.kind], {
      referrer_type: visit.referrer,
      utms: visit.utms,
      ...(page.kind === 'product' && {
        content_type: 'sku',
        content_ids: [page.item.sku],
        product_id: page.item.product,
        ...(page.landing && { landing_page_id: page.landing }),
        ...(visit.recommendation && { recomm_id: Number(visit.recommendation) || visit.recommendation }),
      }),
      ...(isList(page) && { content_type: 'sku', content_ids: page.items.map((item) => item.sku) }),
    }),
  ]
}
