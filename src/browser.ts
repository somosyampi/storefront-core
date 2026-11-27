import { kondutoTags, pixelCalls, pixelScripts, referrerType, type Call, type Item, type PixelConfig, type PixelEvent, type PixelPage, type Visit } from './pixels.ts'

const CART_TOKEN = 'yampi_cart_token'
const SESSION = 'yampi_session'
const UTMS = 'yampi_utms'
const UTM_KEYS = ['utm_source', 'utm_campaign', 'utm_term', 'utm_content', 'utm_medium', 'utm_name', 'utm_email']
// O nome e o e-mail que a campanha põe no endereço são dados pessoais: valem na página que os trouxe e não ficam guardados.
const PERSONAL = ['utm_name', 'utm_email']
// As UTMs valem por 30 dias desde a página que as trouxe: voltar à loja não estende a campanha.
const UTMS_MAX_AGE = 30 * 24 * 60 * 60 * 1000

/** Só os campos do item do carrinho do checkout que os eventos usam. */
type CheckoutItem = {
  product_id: number
  product_option_id: number
  name: string
  price: number | string
  sku?: string | null
  brand?: { name?: string } | null
  categories?: { name?: string }[]
}

// Os stubs dos serviços seguem os snippets oficiais, que guardam as chamadas em propriedades da própria função.
const host = globalThis as any

export function utmsFrom(search: string): Record<string, string> {
  const params = new URLSearchParams(search)
  return Object.fromEntries(UTM_KEYS.flatMap((key) => (params.get(key) ? [[key, params.get(key) as string]] : [])))
}

/** O corpo de uma chamada ao carrinho com os campos da plataforma; o que o carrinho já mandou fica. */
export function withFields(body: string, fields: Record<string, unknown>) {
  if (!Object.keys(fields).length) return body
  try {
    const data: unknown = JSON.parse(body)
    return data && typeof data === 'object' && !Array.isArray(data) ? JSON.stringify({ ...fields, ...data }) : body
  } catch {
    return body
  }
}

export function addedItems(body: string, cart: { items?: CheckoutItem[] } | null | undefined): Item[] {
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
    if (!item) return []
    return [
      {
        product: item.product_id,
        sku: Number(sku),
        name: item.name,
        price: Number(item.price),
        quantity: Number(quantities[index] ?? 1) || 1,
        code: item.sku ?? undefined,
        brand: item.brand?.name,
        category: item.categories?.[0]?.name,
      },
    ]
  })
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

  watchCart(config.cart, visit, (items) => emit({ type: 'add_to_cart', items }))

  // Os serviços de fora só entram depois que a página carregou, para não disputar a rede com ela.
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

// O Ana usa o token do carrinho como sessão. Antes do carrinho, vale um id no mesmo formato, que o carrinho adota ao nascer:
// criar o próprio token já na primeira página faria o carrinho consultar o checkout em toda página.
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
    const kept = Object.fromEntries(Object.entries(utms).filter(([key]) => !PERSONAL.includes(key)))
    if (Object.keys(kept).length) localStorage.setItem(UTMS, JSON.stringify({ at: saved ? saved.at : now, utms: kept }))
    else localStorage.removeItem(UTMS)
    return utms
  } catch {
    // Com o armazenamento bloqueado, valem só as UTMs desta página.
    return fresh
  }
}

// O carrinho é do tema, mas fala direto com o checkout: observar essas chamadas vale para qualquer carrinho.
function watchCart(cart: string, { utms, recommendation }: Visit, added: (items: Item[]) => void) {
  const items = new URL(cart)
  const original = window.fetch

  window.fetch = (input: RequestInfo | URL, init?: RequestInit) => {
    const request = input instanceof Request ? input : null
    let url: URL
    try {
      url = new URL(request ? request.url : String(input), location.href)
    } catch {
      // O endereço inválido segue para o fetch do navegador, que rejeita a promessa em vez de lançar, como quem chamou espera.
      return original(input, init)
    }
    const body = init?.body
    if (url.origin !== items.origin || !url.pathname.startsWith(items.pathname) || typeof body !== 'string') return original(input, init)

    const method = (init?.method ?? request?.method ?? 'GET').toUpperCase()
    const adding = method === 'POST' && url.pathname === items.pathname
    // A recomendação que levou ao produto vai com a adição, como o checkout espera.
    const recommended = adding && recommendation ? { has_recomm: true, item_metadata: [{ recomm_id: Number(recommendation) || recommendation }] } : {}
    const sent = withFields(body, { ...utms, ...recommended })
    const response = original(input, { ...init, body: sent })
    if (adding) {
      response
        .then((answer) => (answer.ok ? answer.clone().json() : null))
        .then((data) => {
          const found = data && !data.error ? addedItems(sent, data.cart) : []
          if (found.length) added(found)
        })
        .catch(() => {})
    }
    return response
  }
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
    // Um serviço que falha não leva os outros junto.
  }
}

// sendBeacon manda o evento sem esperar resposta e sem CORS, mesmo que o visitante já esteja saindo da página.
function sendServerEvent(events: string, pixel: number, event: string, data: Record<string, unknown>) {
  const body = new URLSearchParams({ pixel_id: String(pixel), event, event_id: crypto.randomUUID(), source_url: location.href })
  const fields: [string, unknown][] = [...Object.entries(data), ['fbp', cookie('_fbp')], ['fbc', cookie('_fbc') ?? clickId()]]
  for (const [key, value] of fields) {
    if (Array.isArray(value)) value.forEach((each) => body.append(`${key}[]`, String(each)))
    else if (value !== undefined && value !== null) body.append(key, String(value))
  }
  navigator.sendBeacon?.(events, body)
}

// Na página de chegada, o fbevents.js ainda não criou o _fbc: o clique sai do fbclid do endereço, no formato que a Meta pede.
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

function stubs({ pixels, ga4, gtm, ana, yampi }: PixelConfig) {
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

// O TikTok e o Kwai usam a mesma fila: cada pixel ganha uma instância, e `load` traz o script dele.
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
