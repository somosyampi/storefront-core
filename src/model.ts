import type { Cashback, Combo, Kit, SpendTier, Tier } from '@useyampi/store-components/lib/offers'
import type { Facet, ListingState } from '@useyampi/store-components/lib/routes'
import type { CardProduct, Category, Checkout, Flag, Installment, Prices, Question, Ratings, Review, Sku, Variation } from '@useyampi/store-components/lib/types'
import type { GroupKind, Values } from './theme.ts'

export const MODEL_VERSION = 2 as const

export type Phone = { number: string; formated_number: string }

export type Store = {
  id: number
  name: string
  description: string
  base_url: string
  logo_url: string | null
  categories: Category[]
  promotions: { id: number; name: string; slug: string }[]
  collections: { id: number; name: string; slug: string }[]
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
  base: string
  extra?: Record<string, string>
  facets: Facet[]
  siteUrl?: string
  popular?: string[]
}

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
  spend?: SpendTier[]
  kits: Kit[]
  combos: Combo[]
  groups: Sibling[]
  similars: CardProduct[]
  rated: { reviews: Review[]; ratings: Ratings } | null
  questions: Question[]
  totals: [reviews: number, questions: number]
}

export type ContentPage = { name: string; html: string }

export type LandingPage = { id: string; slug: string }

export type ImageValue = { url: string; alt: string }
export type CategoryValue = { id: number; name: string; slug: string }
export type CollectionValue = { id: number; name: string; slug: string; products: CardProduct[] }
export type ReviewValue = Review & { id: number; product: { name: string; slug: string } | null }
export type SectionModel<Settings extends Values = Values> = { id: string; type: string; settings: Settings }

export type Model = {
  version: typeof MODEL_VERSION
  store: Store
  settings: Values
  sections: SectionModel[]
  groups?: Record<GroupKind, SectionModel[]>
  preview?: boolean
  searchUrl: string
  siteUrl: string
} & (
  | { page: 'listing'; listing: ListingPage }
  | { page: 'home' }
  | { page: 'product'; product: ProductPage }
  | { page: 'landing'; product: ProductPage; landing: LandingPage }
  | { page: 'content'; content: ContentPage }
  | { page: 'search-empty'; popular?: string[] }
  | { page: 'not-found' }
)
