import type { PixelPage } from './pixels.ts'

export const LISTING = 'data-yampi-listing'
export const LOADING = 'data-yampi-loading'
export const SWAPPED = 'yampi:listing'

type Mode = 'push' | 'pop'
export type Loaded = { title: string; area: Element; page?: PixelPage }
type View = { busy(on: boolean): void; swap(loaded: Loaded, url: URL, mode: Mode, paging: boolean): Element | null; assign(url: URL): void }

export function listingTarget(href: string, current: string): URL | null {
  let url: URL
  try {
    url = new URL(href, current)
  } catch {
    return null
  }
  const here = new URL(current)
  return url.origin === here.origin && url.pathname === here.pathname && url.search !== here.search ? url : null
}

const withoutPage = (url: URL) => {
  const params = new URLSearchParams(url.search)
  params.delete('page')
  params.sort()
  return params.toString()
}

export const paging = (from: URL, to: URL) => withoutPage(from) === withoutPage(to) && from.searchParams.get('page') !== to.searchParams.get('page')

export function createListing({
  fetch,
  parse,
  view,
  onPage,
  slow = 150,
}: {
  fetch: (url: URL, init: RequestInit) => Promise<Response>
  parse: (html: string) => Loaded | null
  view: View
  onPage: (page: PixelPage) => void
  slow?: number
}) {
  let current: AbortController | null = null

  return {
    stop() {
      current?.abort()
      current = null
      view.busy(false)
    },
    async go(url: URL, mode: Mode, from: URL) {
      current?.abort()
      const controller = new AbortController()
      current = controller
      const timer = setTimeout(() => view.busy(true), slow)
      controller.signal.addEventListener('abort', () => clearTimeout(timer))
      let loaded: Loaded | null = null
      try {
        const response = await fetch(url, { signal: controller.signal, headers: { accept: 'text/html' } })
        // Outro endereço no fim do redirecionamento é outra página: ela abre inteira.
        if (response.ok && !response.redirected) loaded = parse(await response.text())
      } catch {}
      clearTimeout(timer)
      if (controller.signal.aborted) return
      current = null
      view.busy(false)
      if (!loaded) return view.assign(url)
      const area = view.swap(loaded, url, mode, mode === 'push' && paging(from, url))
      if (!area) return
      dispatchEvent(new CustomEvent(SWAPPED, { detail: { area } }))
      if (loaded.page) onPage(loaded.page)
    },
  }
}

const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches

function parseListing(html: string): Loaded | null {
  const doc = new DOMParser().parseFromString(html, 'text/html')
  const area = doc.querySelector(`[${LISTING}]`)
  if (!area) return null
  let page: PixelPage | undefined
  try {
    page = JSON.parse(doc.getElementById('yampi-loja')?.textContent ?? 'null')?.page
  } catch {}
  return { title: doc.title, area, page }
}

// O painel só fica quando o caminho até a área tem as mesmas tags nas duas versões: um <form> no lugar de um <div> mudaria a que formulário os controles pertencem.
export function sameChain(element: Element, root: Element, twin: Element, other: Element): boolean {
  if (element === root || twin === other) return element === root && twin === other
  if (element.tagName !== twin.tagName || element.namespaceURI !== twin.namespaceURI) return false
  return !!element.parentElement && !!twin.parentElement && sameChain(element.parentElement, root, twin.parentElement, other)
}

const OPEN = '[popover]:popover-open, dialog[open]'

// Só o primeiro painel aberto fica na página; os outros, e ele quando não dá para conservá-lo, abrem de novo pelo id.
export function reopenPanels(opened: (readonly [string, boolean])[]) {
  for (const [id, modal] of opened) {
    const panel = document.getElementById(id)
    if (!panel || panel.matches(OPEN)) continue
    if (panel instanceof HTMLDialogElement) modal ? panel.showModal() : panel.show()
    else {
      // Com o botão que o abre como origem, um popover aberto de dentro de outro não fecha o de fora.
      const sources = [...document.querySelectorAll<HTMLElement>(`[popovertarget="${CSS.escape(id)}"]`)]
      const show = panel.showPopover as ((options?: { source?: HTMLElement }) => void) | undefined
      show?.call(panel, { source: sources.find((source) => source.closest(OPEN)) ?? sources[0] })
    }
  }
}

const CONTROLS = 'a[href], button, input, select, textarea, summary'

// O grupo é a primeira linha do <summary>: o que vem depois, como a contagem de filtros marcados, muda na troca.
function groups(root: Element) {
  const seen = new Map<string, number>()
  return [...root.querySelectorAll('details')].map((details) => {
    const name = details.querySelector('summary')?.firstChild?.textContent?.trim() ?? ''
    const count = seen.get(name) ?? 0
    seen.set(name, count + 1)
    return [`${name}#${count}`, details] as const
  })
}

export const openGroups = (root: Element) => new Map(groups(root).map(([key, details]) => [key, details.open]))

// Grupo que já estava na página fica como o comprador deixou; o novo vem como o servidor mandou.
export function reopen(root: Element, opened: Map<string, boolean>) {
  for (const [key, details] of groups(root)) if (opened.has(key)) details.open = opened.get(key)!
}

// O controle com foco sai na troca: guarda a posição dele no grupo <details> ou no bloco com id mais próximo, ou na área.
// ponytail: fora de um grupo, a posição muda se o bloco ganha ou perde controles antes dele.
export function focusSpot(area: Element, active: Element | null): { index: number; id?: string; group?: string } | null {
  if (!active || !area.contains(active)) return null
  const found = active.parentElement?.closest('details, [id]')
  const root = found && area.contains(found) ? found : area
  const index = [...root.querySelectorAll(CONTROLS)].indexOf(active)
  if (index < 0) return null
  if (root === area) return { index }
  if (root.id) return { id: root.id, index }
  return { group: groups(area).find(([, details]) => details === root)?.[0], index }
}

export function refocus(spot: { index: number; id?: string; group?: string } | null, area: Element) {
  if (!spot) return
  const root = spot.id ? document.getElementById(spot.id) : spot.group ? groups(area).find(([key]) => key === spot.group)?.[1] : area
  root?.querySelectorAll<HTMLElement>(CONTROLS)[spot.index]?.focus({ preventScroll: true })
}

// Troca tudo em volta do painel aberto sem tirá-lo do documento: tirado, ele fecharia e, reaberto, animaria a entrada de novo.
export function graft(old: Element, fresh: Element, keep: Element, twin: Element) {
  for (const { name, value } of [...fresh.attributes]) if (old.getAttribute(name) !== value) old.setAttribute(name, value)
  for (const { name } of [...old.attributes]) if (!fresh.hasAttribute(name) && !(old === keep && name === 'open')) old.removeAttribute(name)
  if (old === keep) return old.replaceChildren(...fresh.childNodes)
  const branch = [...old.children].find((child) => child.contains(keep))!
  const match = [...fresh.children].find((child) => child.contains(twin))!
  for (const node of [...old.childNodes]) if (node !== branch) node.remove()
  const nodes = [...fresh.childNodes]
  const at = nodes.indexOf(match)
  branch.before(...nodes.slice(0, at))
  branch.after(...nodes.slice(at + 1))
  graft(branch, match, keep, twin)
}

const swapView: View = {
  busy(on) {
    const area = document.querySelector(`[${LISTING}]`)
    area?.toggleAttribute(LOADING, on)
    if (on) area?.setAttribute('aria-busy', 'true')
    else area?.removeAttribute('aria-busy')
  },
  swap(loaded, url, mode, paging) {
    const old = document.querySelector(`[${LISTING}]`)
    if (!old) {
      location.assign(url)
      return null
    }
    const fresh = document.importNode(loaded.area, true)
    const opened = [...old.querySelectorAll(OPEN)].flatMap((element) => (element.id ? [[element.id, element.matches(':modal')] as const] : []))
    const panel = old.querySelector(OPEN)
    const twin = panel?.id ? fresh.querySelector(`#${CSS.escape(panel.id)}`) : null
    const kept = !!panel && !!twin && sameChain(panel, old, twin, fresh)
    const spot = focusSpot(old, document.activeElement)
    const groupsOpen = openGroups(old)
    if (kept) graft(old, fresh, panel, twin)
    else old.replaceWith(fresh)
    const area = kept ? old : fresh
    reopenPanels(opened)
    reopen(area, groupsOpen)
    refocus(spot, area)
    document.title = loaded.title
    if (mode === 'push') history.pushState(null, '', url)
    if (paging) area.scrollIntoView({ block: 'start', behavior: reduced() ? 'auto' : 'smooth' })
    return area
  },
  assign: (url) => location.assign(url),
}

export function watchListing(onPage: (page: PixelPage) => void) {
  if (!document.querySelector(`[${LISTING}]`)) return
  // O endereço mostrado só muda com a troca: um pedido ainda pendente não conta para a paginação nem para o popstate.
  let shown = location.href
  let last = location.href
  const view: View = {
    ...swapView,
    swap(...args) {
      const area = swapView.swap(...args)
      if (area) shown = last = args[1].href
      return area
    },
  }
  const listing = createListing({ fetch: (url, init) => fetch(url, init), parse: parseListing, view, onPage })
  const go = (url: URL, mode: Mode) => void listing.go(url, mode, new URL(shown))

  document.addEventListener('click', (event) => {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
    const link = (event.target as Element | null)?.closest?.('a[href]') as HTMLAnchorElement | null
    if (!link?.closest(`[${LISTING}]`) || (link.target && link.target !== '_self') || link.hasAttribute('download')) return
    const url = listingTarget(link.href, location.href)
    if (!url) return
    event.preventDefault()
    go(url, 'push')
  })

  document.addEventListener('submit', (event) => {
    const form = event.target as HTMLFormElement
    const own = event.submitter && ['formaction', 'formmethod', 'formtarget'].some((name) => event.submitter!.hasAttribute(name))
    if (event.defaultPrevented || own || form.method !== 'get' || (form.target && form.target !== '_self') || !form.closest(`[${LISTING}]`)) return
    const action = new URL(form.action, location.href)
    action.search = new URLSearchParams([...new FormData(form, event.submitter)].filter((entry): entry is [string, string] => typeof entry[1] === 'string')).toString()
    const url = listingTarget(action.href, location.href)
    if (!url) return
    event.preventDefault()
    go(url, 'push')
  })

  addEventListener('popstate', () => {
    const before = last.split('#')[0]
    last = location.href
    const here = last.split('#')[0]
    if (here === before) return
    // Voltar ao endereço exibido desfaz o pedido pendente, que trocaria a área sem mudar o endereço.
    if (here === shown.split('#')[0]) return listing.stop()
    go(new URL(last), 'pop')
  })
}
