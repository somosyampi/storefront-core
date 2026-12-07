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
    // O painel de filtros aberto volta aberto: o novo, com o mesmo id, substitui o antigo.
    const open = [...old.querySelectorAll<HTMLElement>('[popover]:popover-open, dialog[open]')].flatMap((panel) => (panel.id ? [[panel.id, panel.matches(':modal')] as const] : []))
    const next = document.importNode(loaded.area, true)
    old.replaceWith(next)
    document.title = loaded.title
    if (mode === 'push') history.pushState(null, '', url)
    for (const [id, modal] of open) {
      const panel = document.getElementById(id)
      if (panel instanceof HTMLDialogElement) modal ? panel.showModal() : panel.show()
      else panel?.showPopover?.()
    }
    if (paging) next.scrollIntoView({ block: 'start', behavior: reduced() ? 'auto' : 'smooth' })
    return next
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
