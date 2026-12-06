import { watchListing } from './listing.ts'
import { kondutoTags, pixelCalls, pixelScripts, referrerType, type Call, type Item, type PixelConfig, type PixelEvent, type PixelPage, type Visit } from './pixels.ts'

const CART_TOKEN = 'yampi_cart_token'
const SESSION = 'yampi_session'
const UTMS = 'yampi_utms'
const UTM_KEYS = ['utm_source', 'utm_campaign', 'utm_term', 'utm_content', 'utm_medium', 'utm_name', 'utm_email']
const PERSONAL = ['utm_name', 'utm_email']
const UTMS_MAX_AGE = 30 * 24 * 60 * 60 * 1000

type CheckoutItem = {
  id: number
  product_id: number
  product_option_id: number
  name: string
  price: number | string
  quantity?: number | string
  sku?: string | null
  brand?: { name?: string } | null
  categories?: { name?: string }[]
  has_price_discount?: boolean
  bundle_id?: number | null
  kit_id?: number | null
}
type CheckoutCart = { items?: CheckoutItem[]; prices?: { total?: number | string } }

const host = globalThis as any

const withoutPersonal = (utms: Record<string, string>) => Object.fromEntries(Object.entries(utms).filter(([key]) => !PERSONAL.includes(key)))

export function utmsFrom(search: string): Record<string, string> {
  const params = new URLSearchParams(search)
  return Object.fromEntries(UTM_KEYS.flatMap((key) => (params.get(key) ? [[key, params.get(key) as string]] : [])))
}

export function withFields(body: string, fields: Record<string, unknown>) {
  if (!Object.keys(fields).length) return body
  try {
    const data: unknown = JSON.parse(body)
    return data && typeof data === 'object' && !Array.isArray(data) ? JSON.stringify({ ...fields, ...data }) : body
  } catch {
    return body
  }
}

// A compra que sai da landing page leva a origem no carrinho, que o checkout grava ao criá-lo, e em cada item, que vale num carrinho que já existia.
export function withLanding(body: string, landing: string) {
  try {
    const data = JSON.parse(body)
    if (!data || typeof data !== 'object' || Array.isArray(data)) return body
    const lines = ([] as unknown[]).concat(data.product_option_id ?? [])
    const items: unknown[] = Array.isArray(data.item_metadata) ? data.item_metadata : []
    return JSON.stringify({
      ...data,
      metadata: { ...data.metadata, source_platform: 'landing_page', landing_page_id: landing },
      item_metadata: lines.map((_, index) => ({ ...(items[index] as object), landing_page_id: landing })),
    })
  } catch {
    return body
  }
}

const toItem = (item: CheckoutItem, quantity: unknown = item.quantity): Item => ({
  product: item.product_id,
  sku: Number(item.product_option_id),
  name: item.name,
  price: Number(item.price),
  quantity: Number(quantity ?? 1) || 1,
  code: item.sku ?? undefined,
  brand: item.brand?.name,
  category: item.categories?.[0]?.name,
  discount: item.has_price_discount,
})

export function addedItems(body: string, cart: CheckoutCart | null | undefined): Item[] {
  let request: { product_option_id?: unknown; quantity?: unknown }
  try {
    request = JSON.parse(body)
  } catch {
    return []
  }
  const skus = ([] as unknown[]).concat(request.product_option_id ?? [])
  const quantities = ([] as unknown[]).concat(request.quantity ?? [])

  return skus.flatMap((sku, index): Item[] => {
    const item = cart?.items?.find((candidate) => Number(candidate.product_option_id) === Number(sku))
    return item ? [toItem(item, quantities[index] ?? 1)] : []
  })
}

// O checkout tira pelo id de um item o kit ou o "compre junto" inteiro dele.
export function removal(before: CheckoutCart | null, after: CheckoutCart, id: number): Extract<PixelEvent, { type: 'remove_from_cart' }> | null {
  const target = before?.items?.find((item) => item.id === id)
  if (!target) return null
  const kept = new Set((after.items ?? []).map((item) => item.id))
  const together = (item: CheckoutItem) =>
    item.id === id || (!!target.bundle_id && item.bundle_id === target.bundle_id) || (!!target.kit_id && item.kit_id === target.kit_id)
  const gone = (before?.items ?? []).filter((item) => together(item) && !kept.has(item.id))
  return gone.length ? { type: 'remove_from_cart', items: gone.map((item) => toItem(item)), combo: Boolean(target.kit_id) } : null
}

const isCombo = (body: string) => {
  try {
    return Boolean(JSON.parse(body).kit_id)
  } catch {
    return false
  }
}

export function start(config: PixelConfig) {
  const visit: Visit = {
    session: session(),
    referrer: referrerType(document.referrer, location.origin),
    utms: storedUtms(),
    recommendation: new URLSearchParams(location.search).get('recomm_id') ?? undefined,
  }

  const queue: PixelEvent[] = [{ type: 'page', page: config.page }]
  let ready = false
  const emit = (event: PixelEvent) => {
    if (ready) pixelCalls(config, event, visit).forEach(run)
    else queue.push(event)
  }

  const cart = watchCart(config.cart, visit, emit, config.page.kind === 'product' ? config.page.landing : undefined)
  watchListing((page) => {
    config.page = page
    emit({ type: 'page', page, again: true })
  })
  if (config.checkout) watchCheckout(config.checkout, () => emit({ type: 'checkout', ...cart() }))

  const boot = () => {
    stubs(config)
    pixelScripts(config).forEach((src) => inject(src))
    if (config.konduto) konduto(config.konduto, config.page, visit.session)
    ready = true
    queue.splice(0).forEach(emit)
  }
  const later = () => (typeof requestIdleCallback === 'function' ? requestIdleCallback(boot, { timeout: 3000 }) : setTimeout(boot, 1))
  if (document.readyState === 'complete') later()
  else addEventListener('load', later, { once: true })
}

// Criar o token do carrinho já na primeira página faria o carrinho consultar o checkout em toda página.
function session() {
  try {
    const known = localStorage.getItem(CART_TOKEN) ?? localStorage.getItem(SESSION)
    if (known) return known
    const id = hex(crypto.getRandomValues(new Uint8Array(20)))
    localStorage.setItem(SESSION, id)
    return id
  } catch {
    return undefined
  }
}

function storedUtms(): Record<string, string> {
  const fresh = utmsFrom(location.search)
  try {
    const now = Date.now()
    const saved = Object.keys(fresh).length ? null : JSON.parse(localStorage.getItem(UTMS) ?? 'null')
    const utms: Record<string, string> = saved ? (saved.at > now - UTMS_MAX_AGE ? saved.utms : {}) : fresh
    const kept = withoutPersonal(utms)
    if (Object.keys(kept).length) localStorage.setItem(UTMS, JSON.stringify({ at: saved ? saved.at : now, utms: kept }))
    else localStorage.removeItem(UTMS)
    return utms
  } catch {
    return fresh
  }
}

function watchCart(cart: string, { utms, recommendation }: Visit, emit: (event: PixelEvent) => void, landing?: string) {
  const items = new URL(cart)
  const original = window.fetch
  const campaign = withoutPersonal(utms)
  let last: CheckoutCart | null = null
  let requests = 0
  let newest = 0
  let changes = 0

  window.fetch = (input: RequestInfo | URL, init?: RequestInit) => {
    const request = input instanceof Request ? input : null
    let url: URL
    try {
      url = new URL(request ? request.url : String(input), location.href)
    } catch {
      return original(input, init)
    }
    if (url.origin !== items.origin) return original(input, init)

    const body = init?.body
    const method = (init?.method ?? request?.method ?? 'GET').toUpperCase()
    const changing = typeof body === 'string' && url.pathname.startsWith(items.pathname)
    const adding = changing && method === 'POST' && url.pathname === items.pathname
    const recommended = adding && recommendation ? { has_recomm: true, item_metadata: [{ recomm_id: Number(recommendation) || recommendation }] } : {}
    const fields = changing ? withFields(body, { ...campaign, ...recommended }) : null
    const sent = fields !== null && adding && landing ? withLanding(fields, landing) : fields
    const mutation = method !== 'GET' && method !== 'HEAD'
    if (mutation) changes++
    const [order, at, before] = [++requests, changes, last]
    const response = original(input, sent === null ? init : { ...init, body: sent })
    response
      .then((answer) => {
        if (mutation) changes++
        return answer.ok ? answer.clone().json() : null
      })
      .then((data: { cart?: CheckoutCart; error?: unknown } | null) => {
        if (!data?.cart || data.error) return
        // A leitura que cruzou uma mudança e a resposta de uma mudança mais antiga trazem um carrinho que já mudou.
        if (mutation ? order > newest : at === changes) {
          last = data.cart
          if (mutation) newest = order
        }
        if (adding && sent !== null) {
          const added = addedItems(sent, data.cart)
          if (added.length) emit({ type: 'add_to_cart', items: added, combo: isCombo(sent) })
        } else if (method === 'DELETE') {
          const id = url.pathname.match(/\/(\d+)\/delete$/)?.[1]
          const removed = id && removal(before, data.cart, Number(id))
          if (removed) emit(removed)
        }
      })
      .catch(() => {})
    return response
  }

  return () => ({ items: (last?.items ?? []).map((item) => toItem(item)), total: last?.prices ? Number(last.prices.total) : undefined })
}

// Sem a Navigation API, a ida ao checkout só se vê pelo aviso que o botão dá antes de sair.
function watchCheckout(checkout: string, leaving: () => void) {
  if (!host.navigation) return addEventListener('yampi:checkout', leaving)
  let target: URL
  try {
    target = new URL(checkout)
  } catch {
    return
  }
  // A compra direta pula o carrinho: vai ao /checkout, ao lado do /cart.
  const paths = [target.pathname, target.pathname.replace(/\/cart$/, '/checkout')]
  host.navigation.addEventListener('navigate', ({ destination }: { destination: { url: string } }) => {
    const url = new URL(destination.url)
    if (url.origin === target.origin && paths.includes(url.pathname)) leaving()
  })
}

function inject(src: string, onload?: () => void, id?: string) {
  const script = document.createElement('script')
  script.async = true
  script.src = src
  if (id) script.id = id
  if (onload) script.onload = onload
  document.head.append(script)
}

const hex = (bytes: Uint8Array) => Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')

// O id do cliente no Konduto é o SHA-1 da sessão, que vira o token do carrinho: liga a visita à análise da compra.
function konduto(key: string, page: PixelPage, session?: string) {
  for (const [name, content] of kondutoTags(page)) {
    const meta = document.createElement('meta')
    meta.name = name
    meta.content = content
    document.head.append(meta)
  }
  host.__kdt = host.__kdt || []
  host.__kdt.push({ public_key: key })
  inject(
    'https://i.k-analytix.com/k.js',
    async () => {
      if (!session || typeof host.Konduto?.setCustomerID !== 'function') return
      host.Konduto.setCustomerID(hex(new Uint8Array(await crypto.subtle.digest('SHA-1', new TextEncoder().encode(session)))))
    },
    'kdtjs',
  )
}

function run({ to, method, instance, args }: Call) {
  try {
    if (to === 'capi') {
      sendServerEvent(...(args as [string, number, string, Record<string, unknown>]))
      return
    }
    const target = instance ? host[to].instance(instance) : host[to]
    ;(method ? target[method] : target).apply(target, args)
  } catch {
  }
}

function sendServerEvent(events: string, pixel: number, event: string, data: Record<string, unknown>) {
  const body = new URLSearchParams({ pixel_id: String(pixel), event, event_id: crypto.randomUUID(), source_url: location.href })
  const fields: [string, unknown][] = [...Object.entries(data), ['fbp', cookie('_fbp')], ['fbc', cookie('_fbc') ?? clickId()]]
  for (const [key, value] of fields) {
    if (Array.isArray(value)) value.forEach((each) => body.append(`${key}[]`, String(each)))
    else if (value !== undefined && value !== null) body.append(key, String(value))
  }
  navigator.sendBeacon?.(events, body)
}

function clickId() {
  const fbclid = new URLSearchParams(location.search).get('fbclid')
  return fbclid ? `fb.1.${Date.now()}.${fbclid}` : undefined
}

function cookie(name: string) {
  return document.cookie
    .split('; ')
    .find((pair) => pair.startsWith(`${name}=`))
    ?.slice(name.length + 1)
}

function stubs({ pixels, ga4, gtm, ana, yampi, page }: PixelConfig) {
  if (page.kind === 'product') host.google_tag_params = { ecomm_prodid: page.item.sku, ecomm_pagetype: 'product', ecomm_totalvalue: page.item.price }

  if (pixels.facebook?.length && !host.fbq) {
    const fbq: any = function () {
      if (fbq.callMethod) fbq.callMethod.apply(fbq, arguments)
      else fbq.queue.push(arguments)
    }
    Object.assign(fbq, { push: fbq, loaded: true, version: '2.0', queue: [] })
    host.fbq = host._fbq = fbq
  }

  if (pixels.google?.length || ga4 || gtm || yampi?.ga4 || yampi?.gtm) {
    host.dataLayer = host.dataLayer || []
    if (!host.gtag) {
      // O gtag.js só reconhece o objeto `arguments`, não uma lista com os mesmos valores.
      host.gtag = function () {
        host.dataLayer.push(arguments)
      }
      host.gtag('js', new Date())
    }
    if (gtm || yampi?.gtm) host.dataLayer.push({ 'gtm.start': Date.now(), event: 'gtm.js' })
  }

  if (pixels.tiktok?.length) queueing('ttq', 'TiktokAnalyticsObject', 'https://analytics.tiktok.com/i18n/pixel/events.js')
  if (pixels.kwai?.length) queueing('kwaiq', 'KwaiAnalyticsObject', 'https://s1.kwai.net/kos/s101/nlav11187/pixel/events.js')

  if (pixels.pinterest?.length && !host.pintrk) {
    const pintrk: any = function () {
      pintrk.queue.push(Array.prototype.slice.call(arguments))
    }
    Object.assign(pintrk, { queue: [], version: '3.0' })
    host.pintrk = pintrk
  }

  if (pixels.taboola?.length) host._tfa = host._tfa || []

  if (pixels.outbrain?.length && !host.obApi) {
    const obApi: any = function () {
      if (obApi.dispatch) obApi.dispatch.apply(obApi, arguments)
      else obApi.queue.push(arguments)
    }
    Object.assign(obApi, { version: '1.1', loaded: true, marketerId: pixels.outbrain.map(({ pixel_id }) => pixel_id), queue: [] })
    host.obApi = obApi
  }

  if (ana && !host.ana) {
    const stub: any = function () {
      if (stub.process) stub.process.apply(stub, arguments)
      else stub.queue.push(arguments)
    }
    Object.assign(stub, { queue: [], t: Date.now() })
    host.ana = stub
  }
}

function queueing(name: string, marker: string, script: string) {
  if (host[name]) return
  host[marker] = name
  const methods = ['page', 'track', 'identify', 'instances', 'debug', 'on', 'off', 'once', 'ready', 'alias', 'group', 'enableCookie', 'disableCookie']
  const defer = (target: any, method: string) => {
    target[method] = function () {
      target.push([method, ...Array.prototype.slice.call(arguments)])
    }
  }
  const queue: any = []
  methods.forEach((method) => defer(queue, method))
  Object.assign(queue, {
    methods,
    instance(id: string) {
      const target = queue._i[id] || []
      methods.forEach((method) => defer(target, method))
      return target
    },
    load(id: string, options?: object) {
      queue._i = queue._i || {}
      queue._i[id] = []
      queue._i[id]._u = script
      queue._t = queue._t || {}
      queue._t[id] = Date.now()
      queue._o = queue._o || {}
      queue._o[id] = options || {}
      inject(`${script}?sdkid=${encodeURIComponent(id)}&lib=${name}`)
    },
  })
  host[name] = queue
}
