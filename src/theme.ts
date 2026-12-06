export const PAGES = ['home', 'product', 'listing', 'search', 'page', 'landing'] as const
export type PageKind = (typeof PAGES)[number]

export const DIRECTIVES = ['connect', 'font', 'frame', 'img', 'media', 'script'] as const
export type Directive = (typeof DIRECTIVES)[number]

export const IMAGE_HOSTS: readonly string[] = ['images.yampi.me', 'king-assets.yampi.me']

export type Manifest = {
  name: string
  version: string
  model: number
  hosts?: Partial<Record<Directive, string[]>>
  catalog?: { description?: string; highlights?: string[]; changes?: string[]; images: { src: string; alt: string }[]; demo: string }
}

type Primitive = string | number | boolean

type Base<Type extends string> = {
  id: string
  type: Type
  label: string
  help?: string
  group?: string
  visible_if?: Record<string, Primitive | Primitive[]>
}

export type Option = { value: string | number; label: string; image?: string }

export type Run = { text: string; bold?: boolean; italic?: boolean; link?: string }
export type RichText = ({ type: 'paragraph'; children: Run[] } | { type: 'list'; ordered?: boolean; items: Run[][] })[]

export type Setting =
  | (Base<'text' | 'textarea'> & { default?: string; placeholder?: string })
  | (Base<'richtext'> & { default?: RichText; placeholder?: string })
  | (Base<'number'> & { default?: number; min?: number; max?: number; step?: number; css?: string })
  | (Base<'boolean'> & { default?: boolean })
  | (Base<'select'> & { options: Option[]; default?: string | number; display?: 'dropdown' | 'buttons' | 'images'; css?: string })
  | (Base<'color'> & { default?: string; css?: string })
  | (Base<'url'> & { default?: string })
  | Base<'image' | 'category' | 'product' | 'datetime'>
  | (Base<'collection'> & { products?: number })
  | (Base<'products' | 'banners' | 'reviews'> & { max?: number })
  | (Base<'list'> & { fields: Setting[]; max?: number; default?: Values[] })

export const GROUPS = ['header', 'footer'] as const
export type GroupKind = (typeof GROUPS)[number]
export type Place = PageKind | GroupKind

export type SectionSchema = {
  name: string
  icon?: string
  pages: PageKind[]
  groups?: GroupKind[]
  limit?: number
  static?: boolean
  manual?: string
  settings: Setting[]
}

export const isGroup = (place: string): place is GroupKind => (GROUPS as readonly string[]).includes(place)
export const allows = (schema: SectionSchema, place: Place) => (isGroup(place) ? (schema.groups ?? []).includes(place) : schema.pages.includes(place))

export type Values = Record<string, unknown>
export type SectionInstance = { id: string; type: string; settings?: Values; hidden?: boolean }
export type Template = { sections: SectionInstance[] }
export type Preset = { name: string; settings: Values }

export type Theme = {
  manifest: Manifest
  settings: Setting[]
  sections: Record<string, SectionSchema>
  templates: Record<Exclude<PageKind, 'search' | 'landing'>, Template> & { search?: Template; landing?: Template }
  groups?: Partial<Record<GroupKind, Template>>
  presets?: Record<string, Preset>
}

export const templateKind = (theme: Theme, page: PageKind): PageKind =>
  page === 'search' && !theme.templates.search ? 'listing' : page === 'landing' && !theme.templates.landing ? 'product' : page

export type Config = { settings?: Values; pages?: Partial<Record<PageKind, Template>>; groups?: Partial<Record<GroupKind, Template>> }

export type LandingSettings = {
  title?: string
  description?: string
  image?: { url: string; alt?: string } | null
  indexable?: boolean
  header?: boolean
  footer?: boolean
}

export type Landing = { settings?: LandingSettings; sections: SectionInstance[] }
