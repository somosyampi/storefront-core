import type { Block, Chrome, Curated } from '@yampi/store-components/lib/home'
import type { Cashback, Combo, Kit, Tier } from '@yampi/store-components/lib/offers'
import type { Facet, ListingState } from '@yampi/store-components/lib/routes'
import type { CardProduct, Category, Checkout, Flag, Installment, Prices, Question, Ratings, Review, Sku, Variation } from '@yampi/store-components/lib/types'

// O contrato entre a plataforma e o tema: o modelo de cada página, só com dados públicos.
// A versão sobe só numa mudança que quebra temas publicados; campo novo e opcional não a muda.
export const MODEL_VERSION = 1

export type Phone = { number: string; formated_number: string }

export type Store = {
  id: number
  name: string
  description: string
  base_url: string
  logo_url: string | null
  categories: Category[]
  promotions: { id: number; name: string; slug: string }[]
  pages: { name: string; slug: string }[]
  cookies: { slug: string } | null
  payments: { alias: string; name: string }[]
  payment_methods: { type: string; discount_percent: number; installments?: { interest_free: number } | null }[]
  checkout: Checkout
  cashbacks: Cashback[]
  company: {
    cnpj: string | null
    razao_social: string | null
    email: string | null
    address: { full_address: string | null }
    phone: Phone | null
    whatsapp: Phone | null
    social: Record<string, string | null>
  }
}

export type ListingPage = {
  context: 'category' | 'collection' | 'promotion' | 'search'
  slug: string
  title: string
  description: string | null
  products: CardProduct[]
  total: number
  pages: number
  state: ListingState
  /** O caminho da vitrine, de onde saem os links de filtro, ordem e página. */
  base: string
  /** Parâmetros que seguem em todos os links da vitrine, como o termo da busca. */
  extra?: Record<string, string>
  facets: Facet[]
  /** Só na vitrine sem filtros: a trilha vai para os buscadores uma vez só. */
  siteUrl?: string
}

export type HomePage = {
  blocks: Block[]
  /** Os produtos da primeira prateleira. */
  shelf: CardProduct[]
  /** As peças de cada bloco de destaque, pela posição do bloco. */
  picks: Record<number, (Curated & { prices: Prices })[]>
  collections: { id: number; name: string; slug: string }[]
}

/** Outro produto do mesmo grupo. */
export type Sibling = Pick<CardProduct, 'id' | 'name' | 'slug' | 'images'>

export type ProductPage = {
  id: number
  name: string
  slug: string
  brand?: string
  images: { url: string }[]
  prices: Prices
  installments?: Installment[]
  variations: Variation[]
  skus: Sku[]
  flags?: Flag[]
  warranty?: number
  video: string | null
  description: string | null
  specifications: string | null
  trail: { name: string; href: string }[]
  tiers: Tier[]
  kits: Kit[]
  combos: Combo[]
  groups: Sibling[]
  similars: CardProduct[]
  rated: { reviews: Review[]; ratings: Ratings } | null
  questions: Question[]
  totals: [reviews: number, questions: number]
}

export type ContentPage = { name: string; html: string }

export type Model = {
  version: typeof MODEL_VERSION
  store: Store
  chrome: Chrome
  /** O serviço de busca, que o navegador chama nas sugestões. */
  searchUrl: string
  /** A origem da loja, para os endereços absolutos dos dados estruturados e da trilha. */
  siteUrl: string
} & (
  | { page: 'listing'; listing: ListingPage }
  | { page: 'home'; home: HomePage }
  | { page: 'product'; product: ProductPage }
  | { page: 'content'; content: ContentPage }
  | { page: 'search-empty' }
  | { page: 'not-found' }
)
