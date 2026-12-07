import assert from 'node:assert/strict'
import { test, type TestContext } from 'node:test'
import { createListing, focusSpot, graft, reopenPanels, sameChain, listingTarget, openGroups, refocus, reopen, paging, SWAPPED, watchListing, type Loaded } from './listing.ts'
import { pixelCalls, type PixelConfig, type PixelPage } from './pixels.ts'

const BASE = 'https://loja.example/bolsas'
const at = (search: string) => new URL(`${BASE}${search}`)
const page: PixelPage = { kind: 'category', name: 'Bolsas', items: [{ product: 1, sku: 10, name: 'Hobo', price: 99, quantity: 1 }] }

function setup(t: TestContext, answer: (url: URL) => Response | Promise<Response>, slow = 150) {
  const events = new EventTarget()
  Object.defineProperty(globalThis, 'dispatchEvent', { value: events.dispatchEvent.bind(events), configurable: true, writable: true })
  const log: string[] = []
  const pages: PixelPage[] = []
  const swapped: unknown[] = []
  events.addEventListener(SWAPPED, (event) => swapped.push((event as CustomEvent).detail.area))
  const pending: AbortSignal[] = []
  const listing = createListing({
    fetch: async (url, init) => {
      pending.push(init.signal as AbortSignal)
      return answer(url)
    },
    parse: (html) => (html.includes('data-yampi-listing') ? ({ title: html.replace(/<[^>]*>/g, ''), area: { html } as unknown as Element, page } satisfies Loaded) : null),
    view: {
      busy: (on) => log.push(on ? 'busy' : 'idle'),
      swap: (loaded, url, mode, isPaging) => {
        log.push(`swap ${url.search} ${mode}${isPaging ? ' paging' : ''} ${loaded.title}`)
        return { inserted: loaded.title } as unknown as Element
      },
      assign: (url) => log.push(`assign ${url.search}`),
    },
    onPage: (next) => pages.push(next),
    slow,
  })
  t.after(() => Reflect.deleteProperty(globalThis, 'dispatchEvent'))
  return { listing, log, pages, swapped, pending }
}

const html = (body: string) => new Response(`<main data-yampi-listing>${body}</main>`)

test('o link da listagem vale só no mesmo caminho e com outra busca; a paginação muda só a página', () => {
  assert.equal(listingTarget('/bolsas?sort_by=price', BASE)?.href, `${BASE}?sort_by=price`)
  assert.equal(listingTarget('?page=2', `${BASE}?page=1`)?.href, `${BASE}?page=2`)
  for (const href of ['/sapatos?sort_by=price', 'https://outra.example/bolsas?x=1', '/bolsas', '#topo', 'http://[']) assert.equal(listingTarget(href, BASE), null, href)
  assert.equal(paging(at('?sort_by=price&page=1'), at('?page=2&sort_by=price')), true)
  assert.equal(paging(at('?page=2'), at('?page=2&brand_id[]=3')), false)
  assert.equal(paging(at(''), at('?sort_by=price')), false)
})

test('a troca mostra a página nova, entra no histórico, avisa as ilhas e manda a lista aos pixels', async (t) => {
  const { listing, log, pages, swapped } = setup(t, () => html('nova'))
  await listing.go(at('?page=2'), 'push', at(''))
  assert.deepEqual(log, ['idle', 'swap ?page=2 push paging nova'])
  assert.deepEqual(pages, [page])
  assert.deepEqual(swapped, [{ inserted: 'nova' }])
  await listing.go(at('?sort_by=price'), 'pop', at('?page=2'))
  assert.equal(log.at(-1), 'swap ?sort_by=price pop nova')
})

test('o clique novo cancela o pedido anterior, que não troca nada nem manda evento', async (t) => {
  const answers: ((response: Response) => void)[] = []
  const { listing, log, pages, pending } = setup(t, () => new Promise((resolve) => answers.push(resolve)))
  const first = listing.go(at('?page=2'), 'push', at(''))
  const second = listing.go(at('?page=3'), 'push', at('?page=2'))
  assert.equal(pending[0].aborted, true)
  answers[1](html('terceira'))
  answers[0](html('segunda'))
  await Promise.all([first, second])
  assert.deepEqual(log, ['idle', 'swap ?page=3 push paging terceira'])
  assert.equal(pages.length, 1)
})

test('parar desfaz o pedido pendente e tira o carregando, mesmo que a resposta demore', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const answers: ((response: Response) => void)[] = []
  const { listing, log, pages, pending } = setup(t, () => new Promise((resolve) => answers.push(resolve)))
  const first = listing.go(at('?page=1'), 'pop', at('?page=2'))
  listing.stop()
  assert.equal(pending[0].aborted, true)
  t.mock.timers.tick(200)
  answers[0](html('primeira'))
  await first
  assert.deepEqual(log, ['idle'])
  assert.equal(pages.length, 0)
})

test('erro, resposta que não é ok, redirecionamento e página sem a área abrem o endereço inteiro, sem evento', async (t) => {
  const redirected = html('outra')
  Object.defineProperty(redirected, 'redirected', { value: true })
  const answers: (() => Response)[] = [
    () => {
      throw new TypeError('rede')
    },
    () => new Response('', { status: 500 }),
    () => redirected,
    () => new Response('<main>sem a área</main>'),
  ]
  for (const answer of answers) {
    const { listing, log, pages, swapped } = setup(t, answer)
    await listing.go(at('?page=2'), 'push', at(''))
    assert.deepEqual(log, ['idle', 'assign ?page=2'])
    assert.deepEqual([pages.length, swapped.length], [0, 0])
  }
})

test('a resposta lenta marca a área como carregando, e a rápida não', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  let finish = (_: Response) => {}
  const { listing, log } = setup(t, () => new Promise((resolve) => (finish = resolve)))
  const slow = listing.go(at('?page=2'), 'push', at(''))
  t.mock.timers.tick(150)
  assert.deepEqual(log, ['busy'])
  await Promise.resolve()
  finish(html('x'))
  await slow
  assert.deepEqual(log.slice(0, 2), ['busy', 'idle'])
  const quick = setup(t, () => html('y'))
  await quick.listing.go(at('?page=3'), 'push', at(''))
  assert.equal(quick.log.includes('busy'), false)
})

test('a lista da página nova vai aos pixels sem os eventos de início, que já saíram na primeira visita', () => {
  const config: PixelConfig = { store: { id: 1, alias: 'loja' }, pixels: { facebook: [{ id: 1, pixel_id: '111' }], tiktok: [{ id: 2, pixel_id: 'tt' }] }, ga4: 'G-1', ana: 'https://ana.example', cart: 'https://pay.example/cart/items', page }
  const visit = { referrer: 'direct', utms: {} }
  const methods = (again: boolean) => pixelCalls(config, { type: 'page', page, again }, visit).map((call) => `${call.to}.${call.method ?? ''}${call.args.slice(0, 2).join(',')}`)
  assert.deepEqual(methods(true), ['fbq.trackSingle,111', 'ttq.trackViewContent,[object Object]', 'gtag.event,view_item_list', 'ana.event,view-category'])
  assert.ok(methods(false).includes('fbq.init,111') && methods(false).includes('gtag.config,G-1') && methods(false).includes('ana.init,rocket'))
})

test('no histórico, voltar ao endereço exibido cancela o pedido pendente, e uma mudança só de fragmento não', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const area = { toggleAttribute() {}, setAttribute() {}, removeAttribute() {} }
  const location = { href: `${BASE}?page=2` }
  const signals: AbortSignal[] = []
  const listeners: (() => void)[] = []
  const globals = {
    document: { querySelector: () => area, addEventListener() {} },
    location,
    addEventListener: (_: string, listener: () => void) => listeners.push(listener),
    fetch: (_: URL, init: RequestInit) => {
      signals.push(init.signal as AbortSignal)
      return new Promise(() => {})
    },
  }
  for (const [name, value] of Object.entries(globals)) Object.defineProperty(globalThis, name, { value, configurable: true, writable: true })
  t.after(() => Object.keys(globals).forEach((name) => Reflect.deleteProperty(globalThis, name)))
  watchListing(() => {})
  const pop = (href: string) => {
    location.href = href
    listeners.forEach((listener) => listener())
  }
  pop(`${BASE}?page=1`)
  pop(`${BASE}?page=1#topo`)
  assert.deepEqual(signals.map((signal) => signal.aborted), [false])
  pop(`${BASE}?page=2`)
  assert.deepEqual(signals.map((signal) => signal.aborted), [true])
})

class Fake {
  childNodes: Fake[] = []
  parentElement: Fake | null = null
  map = new Map<string, string>()
  tag: string
  constructor(tag: string, attrs: Record<string, string> = {}, kids: Fake[] = []) {
    this.tag = tag
    for (const [name, value] of Object.entries(attrs)) this.map.set(name, value)
    this.append(...kids)
  }
  get attributes() { return [...this.map].map(([name, value]) => ({ name, value })) }
  get children() { return this.childNodes.filter((node) => node.tag !== '#text') }
  getAttribute(name: string) { return this.map.get(name) ?? null }
  setAttribute(name: string, value: string) { this.map.set(name, value) }
  hasAttribute(name: string) { return this.map.has(name) }
  removeAttribute(name: string) { this.map.delete(name) }
  contains(node: Fake | null): boolean { return node === this || this.childNodes.some((child) => child.contains(node)) }
  remove() {
    const parent = this.parentElement
    if (parent) parent.childNodes = parent.childNodes.filter((node) => node !== this)
    this.parentElement = null
  }
  append(...nodes: Fake[]) { for (const node of nodes) { node.remove(); node.parentElement = this; this.childNodes.push(node) } }
  insert(nodes: Fake[], offset: number) {
    const parent = this.parentElement!
    for (const node of nodes) node.remove()
    parent.childNodes.splice(parent.childNodes.indexOf(this) + offset, 0, ...nodes)
    for (const node of nodes) node.parentElement = parent
  }
  before(...nodes: Fake[]) { this.insert(nodes, 0) }
  after(...nodes: Fake[]) { this.insert(nodes, 1) }
  replaceChildren(...nodes: Fake[]) { for (const node of [...this.childNodes]) node.remove(); this.append(...nodes) }
  toString(): string { return this.tag === '#text' ? this.map.get('text')! : `<${this.tag}${this.attributes.map(({ name, value }) => ` ${name}="${value}"`).join('')}>${this.childNodes.join('')}</${this.tag}>` }
}
const text = (value: string) => new Fake('#text', { text: value })

test('a troca mantém no documento o painel aberto e troca só o conteúdo dele e o que está em volta', () => {
  const panel = new Fake('aside', { id: 'filtros', popover: 'auto' }, [text('Cor: Preto')])
  const old = new Fake('div', { 'data-yampi-listing': '', class: 'antes' }, [text('Bolsas 22'), new Fake('div', { class: 'corpo' }, [panel, new Fake('ul', {}, [text('página 1')])])])
  const twin = new Fake('aside', { id: 'filtros', popover: 'auto', class: 'novo' }, [text('Cor: Preto ✓')])
  const fresh = new Fake('div', { 'data-yampi-listing': '' }, [text('Bolsas 11'), new Fake('div', { class: 'corpo' }, [twin, new Fake('ul', {}, [text('página 2')])])])
  graft(old as unknown as Element, fresh as unknown as Element, panel as unknown as Element, twin as unknown as Element)
  assert.equal(String(old), '<div data-yampi-listing="">Bolsas 11<div class="corpo"><aside id="filtros" popover="auto" class="novo">Cor: Preto ✓</aside><ul>página 2</ul></div></div>')
  assert.equal(old.children[0].children[0], panel)
})

test('o <dialog> aberto que fica não perde o open', () => {
  const panel = new Fake('dialog', { id: 'filtros', open: '' }, [text('a')])
  const old = new Fake('div', {}, [panel])
  const twin = new Fake('dialog', { id: 'filtros' }, [text('b')])
  graft(old as unknown as Element, new Fake('div', {}, [twin]) as unknown as Element, panel as unknown as Element, twin as unknown as Element)
  assert.equal(String(old), '<div><dialog id="filtros" open="">b</dialog></div>')
})

const group = (name: string, open: boolean, count = '') => ({ open, querySelector: () => ({ firstChild: { textContent: name }, textContent: name + count }) })
const holder = (items: unknown[]) => ({ querySelectorAll: () => items }) as unknown as Element

test('o grupo que o comprador abriu ou fechou fica assim na troca, e o grupo novo vem como o servidor mandou', () => {
  const before = [group('Cor', true), group('Tamanho', true), group('Preço', false)]
  const opened = openGroups(holder(before))
  const after = [group('Cor', true, ' 1'), group('Tamanho', false), group('Preço', false), group('Marca', true)]
  reopen(holder(after), opened)
  assert.deepEqual(after.map((details) => details.open), [true, true, false, true])
})

test('o foco volta ao controle na mesma posição do grupo, do bloco com id ou da área', (t) => {
  const focused: string[] = []
  const control = (name: string) => ({ name, focus: () => focused.push(name) })
  const details = (name: string, items: unknown[]) => ({ open: true, querySelector: () => ({ firstChild: { textContent: name } }), querySelectorAll: () => items })
  const preto = { ...control('Preto 11'), parentElement: { closest: () => cor } }
  const cor = details('Cor', [control('Cor'), preto])
  const fechar = { ...control('Fechar'), parentElement: { closest: () => panel } }
  const panel = { id: 'filtros', querySelectorAll: () => [fechar] }
  const old = { contains: () => true, querySelectorAll: (selector: string) => (selector === 'details' ? [cor] : [fechar, preto]) } as unknown as Element
  assert.deepEqual(focusSpot(old, preto as unknown as Element), { group: 'Cor#0', index: 1 })
  assert.deepEqual(focusSpot(old, fechar as unknown as Element), { id: 'filtros', index: 0 })
  assert.equal(focusSpot({ contains: () => false } as unknown as Element, preto as unknown as Element), null)

  const fresh = { querySelectorAll: (selector: string) => (selector === 'details' ? [details('Cor', [control('Cor'), control('Preto 5 ✓')])] : [control('Limpar'), control('área')]) } as unknown as Element
  Object.defineProperty(globalThis, 'document', { value: { getElementById: () => ({ querySelectorAll: () => [control('Fechar ✓')] }) }, configurable: true, writable: true })
  t.after(() => Reflect.deleteProperty(globalThis, 'document'))
  refocus({ group: 'Cor#0', index: 1 }, fresh)
  refocus({ id: 'filtros', index: 0 }, fresh)
  refocus({ index: 1 }, fresh)
  assert.deepEqual(focused, ['Preto 5 ✓', 'Fechar ✓', 'área'])
})

test('o painel só fica quando o caminho até a área tem as mesmas tags', () => {
  const chain = (...tags: string[]) => {
    const root = { tagName: 'DIV', namespaceURI: 'html', parentElement: null } as { tagName: string; namespaceURI: string; parentElement: unknown }
    let node = root
    for (const tag of tags) node = { tagName: tag, namespaceURI: 'html', parentElement: node }
    return [node as unknown as Element, root as unknown as Element] as const
  }
  assert.equal(sameChain(...chain('DIV', 'ASIDE'), ...chain('DIV', 'ASIDE')), true)
  assert.equal(sameChain(...chain('DIV', 'ASIDE'), ...chain('FORM', 'ASIDE')), false)
  assert.equal(sameChain(...chain('DIV', 'ASIDE'), ...chain('DIV', 'DIV', 'ASIDE')), false)
})

test('os painéis abertos que não ficaram na página abrem de novo pelo id, e o <dialog> volta modal se era', (t) => {
  const calls: string[] = []
  class Dialog {
    matches = () => false
    showModal = () => calls.push('modal')
    show = () => calls.push('dialog')
  }
  const popover = (id: string, open: boolean) => ({ matches: () => open, showPopover: (options?: { source?: { name: string } }) => calls.push(`${id} ${options?.source?.name}`) })
  const button = (name: string, inside: boolean) => ({ name, closest: () => (inside ? {} : null) })
  const panels: Record<string, unknown> = { filtros: popover('filtros', true), cores: popover('cores', false), guia: new Dialog() }
  const globals = {
    HTMLDialogElement: Dialog,
    CSS: { escape: (value: string) => value },
    document: { getElementById: (id: string) => panels[id] ?? null, querySelectorAll: () => [button('no topo', false), button('nos filtros', true)] },
  }
  for (const [name, value] of Object.entries(globals)) Object.defineProperty(globalThis, name, { value, configurable: true, writable: true })
  t.after(() => Object.keys(globals).forEach((name) => Reflect.deleteProperty(globalThis, name)))
  reopenPanels([['filtros', false], ['cores', false], ['guia', true], ['sumiu', false]])
  assert.deepEqual(calls, ['cores nos filtros', 'modal'])
})
