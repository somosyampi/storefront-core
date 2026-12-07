import { KIT, KIT_PREFIX } from './kit.ts'
import { MODEL_VERSION } from './model.ts'
import { DIRECTIVES, FEATURES, GROUPS, IMAGE_HOSTS, PAGES, SEGMENTS, allows, isGroup, type Directive, type PageKind, type Place, type SectionSchema, type Setting, type Template, type Theme } from './theme.ts'

export type Problem = { file: string; path: string; message: string }
export type ThemeFiles = { manifest: unknown; settings: unknown; sections: Record<string, unknown>; templates: Record<string, unknown>; groups?: Record<string, unknown>; presets?: Record<string, unknown>; public?: Record<string, number> }

type Report = (path: string, message: string) => void
type Mode = 'theme' | 'store' | 'assembly'
type Scope = { css?: Set<string>; list?: boolean }

export const MAX_IDS = 24
export const MAX_ITEMS = 50
export const MAX_RUNS = 100
export const MAX_SECTIONS = 50
const MAX_OPTIONS = 100
export const LENGTH: Record<string, number> = { text: 5_000, textarea: 5_000, richtext: 20_000, url: 2_000, alt: 300 }
export const LINK = /^(\/(?![/\\])|https:\/\/[^\s/\\?#@:])\S*(?![\s\S])/
export const COLOR = /^#([0-9a-fA-F]{3,4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})(?![\s\S])/
export const SECTION_ID = /^[a-z0-9][a-z0-9-]{0,63}(?![\s\S])/
const DAY = String.raw`\d{4}-(?:(?:0[13578]|1[02])-(?:0[1-9]|[12]\d|3[01])|(?:0[469]|11)-(?:0[1-9]|[12]\d|30)|02-(?:0[1-9]|1\d|2[0-8]))|(?:\d\d(?:0[48]|[2468][048]|[13579][26])|(?:[02468][048]|[13579][26])00)-02-29`
export const DATETIME = new RegExp(String.raw`^(?:${DAY})T(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d{1,3})?)?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)(?![\s\S])`)
const PLAIN = 'texto puro e não vazio: o schema não aceita < nem >'
const STORE_ONLY = 'o tema não conhece os dados da loja: este campo fica para o lojista'

const COMMON = ['id', 'type', 'label', 'help', 'group', 'visible_if']
const KEYS: Record<Setting['type'], string[]> = {
  text: ['default', 'placeholder'],
  textarea: ['default', 'placeholder'],
  richtext: ['default', 'placeholder'],
  number: ['default', 'min', 'max', 'step', 'css'],
  boolean: ['default'],
  select: ['options', 'default', 'display', 'css'],
  color: ['default', 'css'],
  url: ['default'],
  datetime: [],
  image: [],
  category: [],
  product: [],
  collection: ['products'],
  products: ['max'],
  banners: ['max'],
  reviews: ['max'],
  list: ['fields', 'max', 'default'],
}
const STORE_DATA = new Set(['image', 'category', 'product', 'collection', 'products', 'banners', 'reviews'])

export const isObject = (value: unknown): value is Record<string, any> => typeof value === 'object' && value !== null && !Array.isArray(value)
const isPlain = (value: unknown) => typeof value === 'string' && value.trim() !== '' && !/[<>]/.test(value)
export const isFinite = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value)
const isCount = (value: unknown, max: number): value is number => Number.isInteger(value) && (value as number) >= 1 && (value as number) <= max
export const upTo = (value: unknown, max: number) => (isCount(value, max) ? value : max)
const isId = (value: unknown) => Number.isSafeInteger(value) && (value as number) > 0
const unknownKeys = (value: Record<string, unknown>, allowed: string[]) => Object.keys(value).filter((key) => !allowed.includes(key))
const join = (path: string, key: string) => (path ? `${path}.${key}` : key)
const chars = (text: string) => (text.length > 2 * LENGTH.richtext ? Infinity : [...text].length)
const fits = (text: string, max: number) => text.length <= max || chars(text) <= max
const isLink = (value: unknown): value is string => typeof value === 'string' && fits(value, LENGTH.url) && LINK.test(value)

const BLOCK = 'esperava { "type": "paragraph", "children": [...] } ou { "type": "list", "items": [[...]] }'

function richTextProblem(value: unknown): string | null {
  if (!Array.isArray(value) || value.length > MAX_ITEMS) return `esperava até ${MAX_ITEMS} blocos: ${BLOCK}`
  let length = 0
  const runs = (list: unknown) => {
    if (!Array.isArray(list) || list.length > MAX_RUNS) return `esperava até ${MAX_RUNS} trechos de texto`
    for (const run of list) {
      if (!isObject(run) || typeof run.text !== 'string' || unknownKeys(run, ['text', 'bold', 'italic', 'link']).length > 0) return 'cada trecho é { "text": ..., "bold"?, "italic"?, "link"? }'
      if (![run.bold, run.italic].every((mark) => mark === undefined || typeof mark === 'boolean')) return 'bold e italic são verdadeiro ou falso'
      if (run.link !== undefined && !isLink(run.link)) return 'o link do trecho começa com / ou https://'
      length += chars(run.text)
    }
    return null
  }
  for (const block of value) {
    const problem = !isObject(block)
      ? BLOCK
      : block.type === 'paragraph' && unknownKeys(block, ['type', 'children']).length === 0
        ? runs(block.children)
        : block.type === 'list' && unknownKeys(block, ['type', 'ordered', 'items']).length === 0 && [undefined, true, false].includes(block.ordered) && Array.isArray(block.items) && block.items.length <= MAX_ITEMS
          ? (block.items.map(runs).find(Boolean) ?? null)
          : BLOCK
    if (problem) return problem
  }
  return length > LENGTH.richtext ? `esperava um texto de até ${LENGTH.richtext} caracteres` : null
}

function isImage(value: unknown, mode: Mode) {
  if (!isObject(value) || typeof value.url !== 'string') return false
  if (mode !== 'assembly' && unknownKeys(value, ['url', 'alt']).length > 0) return false
  if (value.alt !== undefined && (typeof value.alt !== 'string' || !fits(value.alt, LENGTH.alt))) return false
  try {
    const url = new URL(value.url)
    return url.href === value.url && !value.url.includes('#') && url.protocol === 'https:' && IMAGE_HOSTS.includes(url.hostname)
  } catch {
    return false
  }
}

function invalid(setting: Setting, value: unknown, mode: Mode = 'store'): string | null {
  if (STORE_DATA.has(setting.type) && (value === null || mode === 'theme')) return value === null ? null : STORE_ONLY
  switch (setting.type) {
    case 'text':
    case 'textarea': {
      const max = LENGTH[setting.type]
      return typeof value === 'string' && fits(value, max) ? null : `esperava um texto de até ${max} caracteres`
    }
    case 'url':
      return isLink(value) ? null : `esperava um caminho que começa com / ou um endereço https://, de até ${LENGTH.url} caracteres`
    case 'richtext':
      return richTextProblem(value)
    case 'number': {
      const min = isFinite(setting.min) ? setting.min : -Infinity
      const max = isFinite(setting.max) ? setting.max : Infinity
      if (!isFinite(value) || value < min || value > max) return 'esperava um número dentro dos limites do campo'
      const step = isFinite(setting.step) && setting.step > 0 ? setting.step : null
      const steps = step === null ? 0 : (value - (Number.isFinite(min) ? min : 0)) / step
      return Math.abs(steps - Math.round(steps)) < 1e-9 ? null : `esperava um valor em passos de ${step}`
    }
    case 'boolean':
      return typeof value === 'boolean' ? null : 'esperava verdadeiro ou falso'
    case 'select':
      return Array.isArray(setting.options) && setting.options.some((option) => option?.value === value) ? null : 'esperava o valor de uma das opções'
    case 'color':
      return typeof value === 'string' && COLOR.test(value) ? null : 'esperava uma cor hexadecimal, como #171614'
    case 'datetime':
      return value === null || (typeof value === 'string' && DATETIME.test(value)) ? null : 'esperava data e hora com fuso, como 2026-12-24T23:59:00-03:00'
    case 'image':
      return isImage(value, mode) ? null : `esperava uma imagem de ${IMAGE_HOSTS.join(' ou ')}`
    case 'category':
    case 'product':
    case 'collection':
      return isId(value) ? null : 'esperava o id de um item da loja'
    case 'products':
    case 'banners':
    case 'reviews': {
      const max = upTo(setting.max, MAX_IDS)
      return Array.isArray(value) && value.length <= max && value.every(isId) && new Set(value).size === value.length ? null : `esperava até ${max} ids, sem repetir`
    }
    case 'list': {
      const max = upTo(setting.max, MAX_ITEMS)
      if (!Array.isArray(value) || value.length > max || !value.every(isObject)) return `esperava uma lista de até ${max} itens`
      const fields = (Array.isArray(setting.fields) ? setting.fields : []).filter((field) => isObject(field) && typeof field.id === 'string')
      for (const [index, item] of value.entries()) {
        const extra = mode === 'assembly' ? [] : unknownKeys(item, fields.map((field) => field.id))
        if (extra.length) return `item ${index}: campo que o schema não declara: ${extra[0]}`
        for (const field of fields)
          if (field.type !== 'list' && Object.hasOwn(item, field.id)) {
            const problem = invalid(field, item[field.id], mode)
            if (problem) return `item ${index}, ${field.id}: ${problem}`
          }
      }
      return null
    }
    default:
      return 'tipo desconhecido'
  }
}

export const valueProblem = (setting: Setting, value: unknown) => invalid(setting, value, 'assembly')

function checkKind(setting: Setting, report: Report, at: string, scope: Scope) {
  let ok = true
  const fail: Report = (key, message) => {
    ok = false
    report(`${at}.${key}`, message)
  }
  if ('css' in setting) {
    if (!scope.css) fail('css', 'css só vale nas configurações globais')
    else if (typeof setting.css !== 'string' || !/^--[a-z][a-z0-9-]*$/.test(setting.css)) fail('css', 'esperava uma variável CSS, como --paper')
    else if (scope.css.has(setting.css)) fail('css', `variável repetida: ${setting.css}`)
    else scope.css.add(setting.css)
  }
  switch (setting.type) {
    case 'select': {
      if (!Array.isArray(setting.options) || setting.options.length === 0) {
        fail('options', 'esperava ao menos uma opção')
        break
      }
      if (setting.options.length > MAX_OPTIONS) fail('options', `no máximo ${MAX_OPTIONS} opções`)
      if (setting.display !== undefined && !['dropdown', 'buttons', 'images'].includes(setting.display)) fail('display', 'use dropdown, buttons ou images')
      const values = new Set<unknown>()
      setting.options.forEach((option, index) => {
        const where = `options[${index}]`
        if (!isObject(option) || !['string', 'number'].includes(typeof option.value)) return fail(where, 'esperava { "value": ..., "label": ... }')
        if (values.has(option.value)) fail(`${where}.value`, `valor repetido: ${option.value}`)
        values.add(option.value)
        if (!isPlain(option.label)) fail(`${where}.label`, PLAIN)
        const images = setting.display === 'images'
        if (images ? typeof option.image !== 'string' || !/^(\/[a-z0-9_-][a-z0-9_.-]*)+$/.test(option.image) : 'image' in option)
          fail(`${where}.image`, images ? 'esperava um arquivo de public/, como /icons/reto.svg' : 'image só vale com display "images"')
        for (const key of unknownKeys(option, ['value', 'label', 'image'])) fail(`${where}.${key}`, 'a opção não usa esta chave')
      })
      if ('css' in setting && setting.options.some((option) => isObject(option) && typeof option.value === 'string' && /[;{}<>\\]/.test(option.value)))
        fail('options', 'com css, os valores das opções não aceitam ; { } < > nem \\')
      break
    }
    case 'number':
      for (const key of ['min', 'max', 'step'] as const) if (key in setting && !isFinite(setting[key])) fail(key, 'esperava um número')
      if (isFinite(setting.min) && isFinite(setting.max) && setting.min > setting.max) fail('max', 'max menor que min')
      if (isFinite(setting.step) && setting.step <= 0) fail('step', 'esperava um número maior que zero')
      break
    case 'collection':
      if ('products' in setting && !isCount(setting.products, MAX_IDS)) fail('products', `de 1 a ${MAX_IDS} produtos`)
      break
    case 'products':
    case 'banners':
    case 'reviews':
      if ('max' in setting && !isCount(setting.max, MAX_IDS)) fail('max', `de 1 a ${MAX_IDS}`)
      break
    case 'list':
      if (scope.list) {
        fail('type', 'lista dentro de lista não vale')
        break
      }
      if ('max' in setting && !isCount(setting.max, MAX_ITEMS)) fail('max', `de 1 a ${MAX_ITEMS} itens`)
      if (!Array.isArray(setting.fields) || setting.fields.length === 0) fail('fields', 'esperava ao menos um campo')
      else
        checkSettings(setting.fields, (path, message) => {
          ok = false
          report(path, message)
        }, `${at}.fields`, { list: true })
      break
  }
  return ok
}

function checkSettings(settings: unknown, report: Report, path: string, scope: Scope = {}) {
  if (!Array.isArray(settings)) return report(path, 'esperava uma lista de campos')
  const ids = new Map<string, Setting>()
  settings.forEach((setting, index) => {
    const at = `${path}[${index}]`
    if (!isObject(setting)) return report(at, 'esperava um campo')
    if (typeof setting.id !== 'string' || !/^[a-z][a-z0-9_]{0,63}$/.test(setting.id)) report(`${at}.id`, 'até 64 letras minúsculas, números e _, começando por letra')
    else if (ids.has(setting.id)) report(`${at}.id`, `id repetido: ${setting.id}`)
    else ids.set(setting.id, setting as Setting)
    if (typeof setting.type !== 'string' || !Object.hasOwn(KEYS, setting.type))
      return report(`${at}.type`, typeof setting.type === 'string' ? `tipo desconhecido: ${setting.type}` : 'esperava o nome do tipo')
    const keys = KEYS[setting.type as Setting['type']]
    for (const key of unknownKeys(setting, [...COMMON, ...keys]))
      report(`${at}.${key}`, key === 'default' && STORE_DATA.has(setting.type) ? 'dado da loja não tem default' : `${setting.type} não usa esta chave`)
    for (const key of ['label', 'help', 'group', 'placeholder']) if ((key === 'label' || key in setting) && !isPlain(setting[key])) report(`${at}.${key}`, PLAIN)
    if (checkKind(setting as Setting, report, at, scope) && keys.includes('default') && 'default' in setting) {
      const problem = invalid(setting as Setting, setting.default, 'theme')
      if (problem) report(`${at}.default`, problem)
    }
  })
  settings.forEach((setting, index) => {
    if (!isObject(setting) || !('visible_if' in setting)) return
    const at = `${path}[${index}].visible_if`
    if (!isObject(setting.visible_if) || Object.keys(setting.visible_if).length === 0) return report(at, 'esperava { "campo": valor }')
    for (const [id, expected] of Object.entries(setting.visible_if)) {
      const target = ids.get(id)
      const values = Array.isArray(expected) ? expected : [expected]
      if (!target || target === setting || (target.type !== 'boolean' && target.type !== 'select')) report(`${at}.${id}`, 'só vale para outro campo booleano ou de opções desta lista')
      else if (values.length === 0 || values.some((value) => invalid(target, value))) report(`${at}.${id}`, `valor que ${id} não aceita`)
    }
  })
}

function checkValues(settings: Setting[], values: unknown, report: Report, path: string, mode: Mode) {
  if (values === undefined) return
  if (!isObject(values)) return report(path, 'esperava um objeto de valores')
  for (const [id, value] of Object.entries(values)) {
    const setting = settings.find((candidate) => isObject(candidate) && candidate.id === id)
    const problem = setting ? invalid(setting, value, mode) : 'campo que o schema não declara'
    if (problem) report(join(path, id), problem)
  }
}

function checkSections(sections: Record<string, SectionSchema>, place: Place, value: unknown, report: Report, mode: Mode, template?: Template) {
  if (!isObject(value) || !Array.isArray(value.sections)) return report('sections', 'esperava { "sections": [...] }')
  for (const key of unknownKeys(value, ['sections'])) report(key, 'o modelo não usa esta chave')
  const list: unknown[] = value.sections
  if (list.length > MAX_SECTIONS) report('sections', `no máximo ${MAX_SECTIONS} seções por página`)
  const ids = new Set<string>()
  const counts = new Map<string, number>()
  list.forEach((instance, index) => {
    const at = `sections[${index}]`
    if (!isObject(instance)) return report(at, 'esperava uma seção')
    if (typeof instance.id !== 'string' || !SECTION_ID.test(instance.id)) report(`${at}.id`, 'até 64 letras minúsculas, números e -')
    else if (ids.has(instance.id)) report(`${at}.id`, `id repetido: ${instance.id}`)
    else ids.add(instance.id)
    for (const key of unknownKeys(instance, ['id', 'type', 'settings', 'hidden'])) report(`${at}.${key}`, 'a seção não usa esta chave')
    const schema = typeof instance.type === 'string' && Object.hasOwn(sections, instance.type) ? sections[instance.type] : undefined
    if (!schema) return report(`${at}.type`, typeof instance.type === 'string' ? `o tema não tem a seção ${instance.type}` : 'esperava o tipo da seção')
    if (!allows(schema, place)) report(`${at}.type`, `${instance.type} não vale em ${place}`)
    const count = (counts.get(instance.type) ?? 0) + 1
    counts.set(instance.type, count)
    if (schema.limit !== undefined && count > schema.limit) report(`${at}.type`, `${instance.type} vai no máximo ${schema.limit} vez(es) por página`)
    if (typeof (instance.hidden ?? false) !== 'boolean') report(`${at}.hidden`, 'esperava verdadeiro ou falso')
    else if (schema.static && instance.hidden) report(`${at}.hidden`, 'seção fixa não se esconde')
    checkValues(schema.settings, instance.settings, report, `${at}.settings`, mode)
  })
  if (mode === 'store' && template) {
    const fixed = (instances: unknown[]) =>
      instances.flatMap((instance, index) =>
        isObject(instance) && typeof instance.id === 'string' && typeof instance.type === 'string' && Object.hasOwn(sections, instance.type) && sections[instance.type].static
          ? [{ key: `${instance.type}:${instance.id}`, id: instance.id, index }]
          : [],
      )
    const expected = fixed(template.sections)
    const actual = fixed(list)
    for (const { key, id } of expected) if (!actual.some((item) => item.key === key)) report('sections', `falta a seção fixa ${id}`)
    for (const { key, id, index } of actual) if (!expected.some((item) => item.key === key)) report(`sections[${index}]`, `a seção fixa ${id} não está no modelo`)
    const order = (items: { key: string }[], other: { key: string }[]) => items.flatMap(({ key }) => (other.some((item) => item.key === key) ? [key] : [])).join()
    if (order(actual, expected) !== order(expected, actual)) report('sections', 'as seções fixas ficam na ordem do modelo')
  }
}

const isDemo = (value: unknown) => typeof value === 'string' && value.length <= 200 && /^https:\/\/([a-z0-9-]+\.)+[a-z]{2,}([/?#][^\s\\@]*)?$/.test(value)

function checkCatalog(catalog: unknown, files: Record<string, number>, report: Report) {
  if (!isObject(catalog)) return report('catalog', 'esperava { "demo": ..., "images": [...] }')
  for (const key of unknownKeys(catalog, ['description', 'highlights', 'changes', 'images', 'demo', 'segments', 'features'])) report(`catalog.${key}`, 'o catálogo não usa esta chave')
  if (!isDemo(catalog.demo)) report('catalog.demo', 'esperava o endereço https da loja de demonstração, de até 200 caracteres, sem porta, usuário nem IP, como https://minha-loja.com.br')
  const text = (path: string, value: unknown, max: number) => {
    if (!isPlain(value)) report(path, PLAIN)
    else if (!fits(value as string, max)) report(path, `esperava um texto de até ${max} caracteres`)
  }
  if ('description' in catalog) text('catalog.description', catalog.description, 300)
  if ('highlights' in catalog) {
    if (!Array.isArray(catalog.highlights) || catalog.highlights.length > 8) report('catalog.highlights', 'esperava uma lista de até 8 textos')
    else catalog.highlights.forEach((highlight, index) => text(`catalog.highlights[${index}]`, highlight, 80))
  }
  if ('changes' in catalog) {
    if (!Array.isArray(catalog.changes) || catalog.changes.length > 10) report('catalog.changes', 'esperava uma lista de até 10 textos com o que mudou nesta versão')
    else catalog.changes.forEach((change, index) => text(`catalog.changes[${index}]`, change, 160))
  }
  const slugs = (key: 'segments' | 'features', known: Record<string, string>, what: string) => {
    if (!(key in catalog)) return
    const list = catalog[key]
    if (!Array.isArray(list)) return report(`catalog.${key}`, `esperava uma lista de ${what}`)
    list.forEach((slug, index) => {
      if (typeof slug !== 'string' || !Object.hasOwn(known, slug)) report(`catalog.${key}[${index}]`, `esperava um dos ${what} da tabela do README do storefront-core`)
      else if (list.indexOf(slug) !== index) report(`catalog.${key}[${index}]`, 'repetido')
    })
  }
  slugs('segments', SEGMENTS, 'segmentos')
  slugs('features', FEATURES, 'recursos')
  if (!Array.isArray(catalog.images) || !isCount(catalog.images.length, 8)) return report('catalog.images', 'esperava de 1 a 8 imagens')
  catalog.images.forEach((image, index) => {
    const at = `catalog.images[${index}]`
    if (!isObject(image)) return report(at, 'esperava { "src": ..., "alt": ... }')
    for (const key of unknownKeys(image, ['src', 'alt'])) report(`${at}.${key}`, 'a imagem não usa esta chave')
    text(`${at}.alt`, image.alt, 120)
    const { src } = image
    if (typeof src !== 'string' || src.startsWith('/') || src.includes('..') || src.includes('\\') || !/\.(webp|png|jpe?g|avif)$/.test(src))
      report(`${at}.src`, 'esperava um caminho de public/, como catalogo/inicio.webp: sem / no começo, .. nem \\, e com extensão webp, png, jpg, jpeg ou avif')
    else if (!Object.hasOwn(files, src)) report(`${at}.src`, `falta o arquivo public/${src}`)
    else if (files[src] > 1024 * 1024) report(`${at}.src`, 'esperava uma imagem de até 1 MB')
  })
}

function checkManifest(manifest: unknown, files: Record<string, number>, report: Report) {
  if (!isObject(manifest)) return report('', 'esperava um objeto')
  for (const key of unknownKeys(manifest, ['name', 'version', 'model', 'hosts', 'catalog'])) report(key, 'o manifesto não usa esta chave')
  if (!isPlain(manifest.name)) report('name', PLAIN)
  if (typeof manifest.version !== 'string' || !/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(manifest.version)) report('version', 'esperava uma versão como 1.4.0')
  if (manifest.model !== MODEL_VERSION) report('model', `a plataforma monta o modelo ${MODEL_VERSION}`)
  if ('catalog' in manifest) checkCatalog(manifest.catalog, files, report)
  if (!('hosts' in manifest)) return
  if (!isObject(manifest.hosts)) return report('hosts', 'esperava { "frame": [...] }')
  for (const [directive, origins] of Object.entries(manifest.hosts)) {
    if (!DIRECTIVES.includes(directive as Directive)) report(`hosts.${directive}`, `use ${DIRECTIVES.join(', ')}`)
    else if (!Array.isArray(origins) || !origins.every((origin) => typeof origin === 'string' && /^https:\/\/([a-z0-9-]+\.)+[a-z]{2,}(:\d{1,5})?$/.test(origin)))
      report(`hosts.${directive}`, 'esperava origens https, como https://www.youtube-nocookie.com')
  }
}

export function validateTheme(theme: ThemeFiles): Problem[] {
  const problems: Problem[] = []
  const reporter = (file: string): Report => (path, message) => void problems.push({ file, path, message })

  checkManifest(theme.manifest, theme.public ?? {}, reporter('theme.json'))
  for (const path of Object.keys(theme.public ?? {})) {
    const name = path.slice(path.lastIndexOf('/') + 1)
    if (name === '_headers' || name === '_redirects') problems.push({ file: `public/${path}`, path: '', message: `o ${name} não entra no tema: os cabeçalhos e os redirecionamentos são da plataforma` })
  }
  checkSettings(theme.settings, reporter('config/settings_schema.json'), '', { css: new Set() })
  const settings = (Array.isArray(theme.settings) ? theme.settings : []).filter(isObject) as Setting[]
  const templates = isObject(theme.templates) ? theme.templates : {}

  const sections: Record<string, SectionSchema> = {}
  for (const [type, schema] of Object.entries(isObject(theme.sections) ? theme.sections : {})) {
    const report = reporter(`sections/${type}/schema.json`)
    if (!/^[a-z][a-z0-9-]{0,63}$/.test(type)) report('', 'a pasta dá nome ao tipo: até 64 letras minúsculas, números e -')
    if (type.startsWith(KIT_PREFIX)) {
      report('', `${KIT_PREFIX} é o prefixo das seções do kit de conversão, que vêm do núcleo`)
      continue
    }
    if (!isObject(schema)) {
      report('', 'esperava um objeto')
      continue
    }
    for (const key of unknownKeys(schema, ['name', 'icon', 'pages', 'groups', 'limit', 'static', 'manual', 'settings'])) report(key, 'a seção não usa esta chave')
    if (!isPlain(schema.name)) report('name', PLAIN)
    if ('icon' in schema && (typeof schema.icon !== 'string' || !/^[a-z0-9-]+$/.test(schema.icon))) report('icon', 'esperava o nome de um ícone, como grid')
    if ('manual' in schema && (!isPlain(schema.manual) || !fits(schema.manual, 300))) report('manual', 'esperava um aviso de até 300 caracteres em texto puro')
    const pages = Array.isArray(schema.pages) && schema.pages.every((page) => PAGES.includes(page))
    const groups = !('groups' in schema) || (Array.isArray(schema.groups) && schema.groups.every((group) => isGroup(group)))
    if (!pages) report('pages', `esperava páginas entre ${PAGES.join(', ')}`)
    if (!groups) report('groups', `esperava grupos entre ${GROUPS.join(', ')}`)
    const placed = pages && groups && (schema.pages as unknown[]).length + ((schema.groups as unknown[] | undefined)?.length ?? 0) > 0
    if (pages && groups && !placed) report('pages', 'a seção precisa valer em alguma página ou grupo')
    if ('limit' in schema && !isCount(schema.limit, MAX_SECTIONS)) report('limit', `de 1 a ${MAX_SECTIONS}`)
    if ('static' in schema && typeof schema.static !== 'boolean') report('static', 'esperava verdadeiro ou falso')
    else if (schema.static === true && pages && (schema.pages as unknown[]).includes('landing'))
      report('static', 'a landing page não leva seção fixa: ela precisa caber em qualquer tema')
    checkSettings(schema.settings, report, 'settings')
    if (placed && Array.isArray(schema.settings))
      sections[type] = {
        ...schema,
        limit: isCount(schema.limit, MAX_SECTIONS) ? schema.limit : undefined,
        static: schema.static === true,
        settings: schema.settings.filter(isObject),
      } as SectionSchema
  }

  if (Object.hasOwn(templates, 'landing')) Object.assign(sections, KIT)

  for (const page of PAGES) if (page !== 'search' && page !== 'landing' && !Object.hasOwn(templates, page)) problems.push({ file: `templates/${page}.json`, path: '', message: 'falta o modelo desta página' })
  for (const [page, template] of Object.entries(templates)) {
    const report = reporter(`templates/${page}.json`)
    if (!PAGES.includes(page as PageKind)) report('', `página desconhecida: use ${PAGES.join(', ')}`)
    else checkSections(sections, page as PageKind, template, report, 'theme')
  }
  if (theme.groups !== undefined && !isObject(theme.groups)) problems.push({ file: 'groups', path: '', message: 'esperava um objeto com um modelo por grupo' })
  const groupTemplates = isObject(theme.groups) ? theme.groups : {}
  for (const [group, template] of Object.entries(groupTemplates)) {
    const report = reporter(`groups/${group}.json`)
    if (!isGroup(group)) report('', `grupo desconhecido: use ${GROUPS.join(', ')}`)
    else checkSections(sections, group, template, report, 'theme')
  }
  for (const [type, schema] of Object.entries(sections))
    for (const [file, template] of [
      ...(schema.static ? schema.pages : []).map((page) => [`templates/${page}.json`, templates[page]]),
      ...(schema.static ? (schema.groups ?? []) : []).map((group) => [`groups/${group}.json`, groupTemplates[group]]),
    ] as [string, unknown][])
      if (isObject(template) && Array.isArray(template.sections) && !template.sections.some((instance) => isObject(instance) && instance.type === type))
        problems.push({ file, path: 'sections', message: `falta a seção fixa ${type}` })

  for (const [name, preset] of Object.entries(isObject(theme.presets) ? theme.presets : {})) {
    const report = reporter(`config/presets/${name}.json`)
    if (!/^[a-z0-9-]{1,64}$/.test(name)) report('', 'o nome do arquivo: até 64 letras minúsculas, números e -')
    if (!isObject(preset)) {
      report('', 'esperava { "name": ..., "settings": {...} }')
      continue
    }
    for (const key of unknownKeys(preset, ['name', 'settings'])) report(key, 'o preset não usa esta chave')
    if (!isPlain(preset.name)) report('name', PLAIN)
    if (!isObject(preset.settings)) report('settings', 'esperava os valores das configurações globais')
    else checkValues(settings, preset.settings, report, 'settings', 'theme')
  }
  return problems
}

export function validateConfig(theme: Theme, config: unknown): Problem[] {
  const problems: Problem[] = []
  const reporter = (file: string): Report => (path, message) => void problems.push({ file, path, message })
  if (!isObject(config)) return [{ file: 'settings.json', path: '', message: 'esperava { "settings": {...}, "pages": {...} }' }]
  for (const key of unknownKeys(config, ['settings', 'pages', 'groups'])) problems.push({ file: key, path: '', message: 'a configuração da loja não usa esta chave' })
  checkValues(theme.settings, config.settings, reporter('settings.json'), '', 'store')
  if (config.pages !== undefined && !isObject(config.pages)) problems.push({ file: 'pages', path: '', message: 'esperava um objeto com uma entrada por página' })
  for (const [page, value] of Object.entries(isObject(config.pages) ? config.pages : {})) {
    const report = reporter(`pages/${page}.json`)
    if (!PAGES.includes(page as PageKind)) report('', `página desconhecida: use ${PAGES.join(', ')}`)
    else if (!theme.templates[page as PageKind])
      report('', page === 'landing' ? 'o tema não desenha landing page: falta o templates/landing.json' : 'o tema não tem modelo de busca: a busca segue a configuração da vitrine')
    else checkSections(theme.sections, page as PageKind, value, report, 'store', theme.templates[page as PageKind] as Template)
  }
  if (config.groups !== undefined && !isObject(config.groups)) problems.push({ file: 'groups', path: '', message: 'esperava um objeto com uma entrada por grupo' })
  for (const [group, value] of Object.entries(isObject(config.groups) ? config.groups : {})) {
    const report = reporter(`groups/${group}.json`)
    if (!isGroup(group)) report('', `grupo desconhecido: use ${GROUPS.join(', ')}`)
    else if (!theme.groups?.[group]) report('', `o tema não tem o grupo ${group}`)
    else checkSections(theme.sections, group, value, report, 'store', theme.groups[group])
  }
  return problems
}
