export const PAGES = ['home', 'product', 'listing', 'search', 'page', 'landing'] as const
export type PageKind = (typeof PAGES)[number]

export const DIRECTIVES = ['connect', 'font', 'frame', 'img', 'media', 'script'] as const
export type Directive = (typeof DIRECTIVES)[number]

export const IMAGE_HOSTS: readonly string[] = ['images.yampi.me', 'king-assets.yampi.me']

// Os filtros do catálogo de temas: o envio ao catálogo recusa outros slugs.
export const SEGMENTS = {
  moda: 'Moda e acessórios',
  beleza: 'Beleza e cosméticos',
  'bem-estar': 'Saúde e bem-estar',
  'casa-e-decoracao': 'Casa e decoração',
  eletronicos: 'Eletrônicos',
  esporte: 'Esporte e fitness',
  'alimentos-e-bebidas': 'Alimentos e bebidas',
  departamentos: 'Loja de departamentos',
} as const
export type Segment = keyof typeof SEGMENTS

export const FEATURES = {
  'mega-menu': 'Mega menu',
  'contagem-regressiva': 'Contagem regressiva na home',
  'compre-o-look': 'Compre o look',
  lookbook: 'Lookbook e mosaico editorial',
  'amostras-de-cor': 'Amostras de cor',
  'guia-de-tamanhos': 'Guia de tamanhos',
  comparativo: 'Comparativo de produtos',
  'antes-e-depois': 'Antes e depois',
  'vitrine-com-abas': 'Vitrine com abas',
  ranking: 'Ranking de mais vendidos',
  'video-no-banner': 'Vídeo no banner principal',
  'kits-e-assinatura': 'Kits e assinatura',
  'rotina-em-passos': 'Rotina em passos',
  'especificacoes-tecnicas': 'Especificações técnicas',
  'tela-cheia': 'Página em tela cheia',
  'cabecalho-fixo': 'Cabeçalho fixo e transparente',
  'segunda-foto': 'Segunda foto ao passar o mouse',
  'perguntas-frequentes': 'Perguntas frequentes',
  'filtros-sem-recarregar': 'Filtros sem recarregar a página',
  'busca-com-sugestoes': 'Busca com sugestões',
  'compra-rapida': 'Compra rápida',
  'formatos-de-carrinho': 'Carrinho lateral, modal ou suspenso',
  'layouts-de-galeria': 'Galeria do produto em 3 layouts',
  'barra-de-compra-fixa': 'Barra de compra fixa',
  'video-do-produto': 'Vídeo do produto',
  cashback: 'Cashback',
  'preco-por-quantidade': 'Preço por quantidade',
  'compre-junto': 'Compre junto e kits',
  'avaliacoes-e-perguntas': 'Avaliações e perguntas',
  'estoque-baixo': 'Aviso de estoque baixo',
  'calculo-de-frete': 'Cálculo de frete',
  depoimentos: 'Depoimentos',
  'landing-pages': 'Landing pages',
  'estilos-prontos': 'Estilos prontos',
} as const
export type Feature = keyof typeof FEATURES

export type Manifest = {
  name: string
  version: string
  model: number
  hosts?: Partial<Record<Directive, string[]>>
  catalog?: {
    description?: string
    highlights?: string[]
    changes?: string[]
    images: { src: string; alt: string }[]
    demo: string
    segments?: Segment[]
    features?: Feature[]
  }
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
