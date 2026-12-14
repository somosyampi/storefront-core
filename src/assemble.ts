import type { Banner } from '@useyampi/store-components/lib/home'
import type { CardProduct } from '@useyampi/store-components/lib/types'
import type { CategoryValue, CollectionValue, ReviewValue, SectionModel } from './model.ts'
import { GROUPS, allows, templateKind, type Config, type GroupKind, type Landing, type PageKind, type Place, type SectionInstance, type Setting, type Template, type Theme, type Values } from './theme.ts'
import { SECTION_ID, isObject, valueProblem } from './validate.ts'

export type Loader = {
  categories(ids: number[]): Promise<CategoryValue[]>
  collections(ids: number[], products: number): Promise<CollectionValue[]>
  products(ids: number[]): Promise<CardProduct[]>
  banners(ids: number[]): Promise<Banner[]>
  reviews(ids: number[]): Promise<ReviewValue[]>
}

export type Assembled = { settings: Values; sections: SectionModel[]; groups: Record<GroupKind, SectionModel[]>; css: string }

type Kind = keyof Loader

const KINDS: Partial<Record<Setting['type'], Kind>> = { category: 'categories', collection: 'collections', product: 'products', products: 'products', banners: 'banners', reviews: 'reviews' }
const LISTS = new Set(['richtext', 'products', 'banners', 'reviews', 'list'])
const COLLECTION_PRODUCTS = 8

function read(settings: Setting[], values: unknown): Values {
  const source = isObject(values) ? values : {}
  return Object.fromEntries(
    settings.map((setting) => {
      const stored = Object.hasOwn(source, setting.id) ? source[setting.id] : undefined
      const given = Array.isArray(stored) && 'max' in setting && setting.max !== undefined ? stored.slice(0, setting.max) : stored
      const fallback = (setting as { default?: unknown }).default ?? (LISTS.has(setting.type) ? [] : null)
      const checked = setting.type === 'list' ? { ...setting, fields: [] } : setting
      const value = given !== undefined && given !== null && valueProblem(checked, given) === null ? given : fallback
      return [setting.id, setting.type === 'list' ? (value as Values[]).map((item) => read(setting.fields, item)) : value]
    }),
  )
}

function placed(theme: Theme, own: unknown, template: Template | undefined, place: Place) {
  const fits = (instance: unknown): instance is SectionInstance =>
    isObject(instance) &&
    typeof instance.id === 'string' &&
    SECTION_ID.test(instance.id) &&
    typeof instance.type === 'string' &&
    Object.hasOwn(theme.sections, instance.type) &&
    allows(theme.sections[instance.type], place)
  const fixed = (instance: SectionInstance) => theme.sections[instance.type].static === true
  const modeled = (template?.sections ?? []).filter(fits)
  const instances = isObject(own) && Array.isArray(own.sections) ? own.sections.filter(fits) : [...modeled]

  const at = (section: SectionInstance) => instances.findIndex((other) => other.type === section.type && (fixed(section) || other.id === section.id))
  modeled.forEach((section, index) => {
    if (!fixed(section) || at(section) >= 0) return
    const after = Math.max(-1, ...modeled.slice(0, index).map(at)) + 1
    const next = modeled.slice(index + 1).filter(fixed).map(at).filter((position) => position >= 0)
    instances.splice(Math.min(after, ...next), 0, section)
  })

  const ids = new Set<string>()
  return instances
    .filter((instance) => {
      if ((instance.hidden === true && !fixed(instance)) || ids.has(instance.id)) return false
      ids.add(instance.id)
      return true
    })
    .map(({ id, type, settings }) => ({ id, type, schema: theme.sections[type], values: read(theme.sections[type].settings, settings) }))
}

export async function assemble(theme: Theme, config: Config, page: PageKind, load: Loader): Promise<Assembled> {
  config = structuredClone(config)
  const kind = templateKind(theme, page)
  const globals = read(theme.settings, config.settings)
  const sections = placed(theme, config.pages?.[kind], theme.templates[kind], kind)
  const groups = Object.fromEntries(GROUPS.map((group) => [group, placed(theme, config.groups?.[group], theme.groups?.[group], group)])) as Record<GroupKind, typeof sections>

  const wanted: Record<Kind, Set<number>> = { categories: new Set(), collections: new Set(), products: new Set(), banners: new Set(), reviews: new Set() }
  let size = 0
  const collect = (settings: Setting[], values: Values) => {
    for (const setting of settings) {
      const value = values[setting.id]
      if (setting.type === 'list') for (const item of value as Values[]) collect(setting.fields, item)
      const kind = KINDS[setting.type]
      if (!kind || value === null) continue
      for (const id of Array.isArray(value) ? value : [value]) wanted[kind].add(id as number)
      if (setting.type === 'collection') size = Math.max(size, setting.products ?? COLLECTION_PRODUCTS)
    }
  }
  collect(theme.settings, globals)
  for (const section of [...sections, ...GROUPS.flatMap((group) => groups[group])]) collect(section.schema.settings, section.values)

  // ponytail: o tipo de dado cuja leitura falha some da página, calado, como o id que a loja não devolve; para registrar a
  // falha, um onError no Loader.
  const lookup = async <Item extends { id: number }>(kind: Kind, fetch: (ids: number[]) => Promise<Item[]>) => {
    try {
      return new Map((wanted[kind].size ? await fetch([...wanted[kind]]) : []).map((item) => [item.id, item]))
    } catch {
      return new Map<number, Item>()
    }
  }
  const [categories, collections, products, banners, reviews] = await Promise.all([
    lookup('categories', (ids) => load.categories(ids)),
    lookup('collections', (ids) => load.collections(ids, size)),
    lookup('products', (ids) => load.products(ids)),
    lookup('banners', (ids) => load.banners(ids)),
    lookup('reviews', (ids) => load.reviews(ids)),
  ])
  const found: Record<Kind, Map<number, unknown>> = { categories, collections, products, banners, reviews }

  const resolve = (settings: Setting[], values: Values): Values => Object.fromEntries(settings.map((setting) => [setting.id, value(setting, values[setting.id])]))
  const value = (setting: Setting, raw: unknown): unknown => {
    if (raw === null) return null
    switch (setting.type) {
      case 'image': {
        const { url, alt } = raw as { url: string; alt?: string }
        return { url, alt: alt ?? '' }
      }
      case 'category':
      case 'product':
        return found[KINDS[setting.type]!].get(raw as number) ?? null
      case 'collection': {
        const collection = collections.get(raw as number)
        return collection ? { ...collection, products: collection.products.slice(0, setting.products ?? COLLECTION_PRODUCTS) } : null
      }
      case 'products':
      case 'banners':
      case 'reviews':
        return (raw as number[]).flatMap((id) => found[KINDS[setting.type]!].get(id) ?? [])
      case 'list':
        return (raw as Values[]).map((item) => resolve(setting.fields, item))
      default:
        return raw
    }
  }

  const settings = resolve(theme.settings, globals)
  const tokens = theme.settings.flatMap((setting) => ('css' in setting && setting.css && settings[setting.id] !== null ? [`${setting.css}:${settings[setting.id]}`] : []))
  const model = ({ id, type, schema, values }: (typeof sections)[number]) => ({ id, type, settings: resolve(schema.settings, values) })
  return {
    settings,
    sections: sections.map(model),
    groups: Object.fromEntries(GROUPS.map((group) => [group, groups[group].map(model)])) as Record<GroupKind, SectionModel[]>,
    css: tokens.length ? `:root{${tokens.join(';')}}` : '',
  }
}

export async function assembleLanding(theme: Theme, config: Config, landing: Landing, load: Loader): Promise<Assembled & { page: 'landing' | 'product' }> {
  if (templateKind(theme, 'landing') !== 'landing') return { ...(await assemble(theme, config, 'product', load)), page: 'product' }
  const sections = Array.isArray(landing.sections) ? landing.sections : []
  // O grupo desligado sai do tema e da loja, para não pedir dados: tirado só da loja, as seções fixas dele voltariam.
  const shown = (groups?: Partial<Record<GroupKind, Template>> | null) => Object.fromEntries(GROUPS.flatMap((group) => (landing.settings?.[group] === true && groups?.[group] ? [[group, groups[group]]] : [])))
  const assembled = await assemble({ ...theme, groups: shown(theme.groups) }, { ...config, groups: shown(config.groups), pages: { ...config.pages, landing: { sections } } }, 'landing', load)
  return { ...assembled, page: 'landing' }
}
