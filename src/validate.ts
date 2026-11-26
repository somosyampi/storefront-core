import { MODEL_VERSION } from './model.ts'
import { DIRECTIVES, IMAGE_HOSTS, PAGES, type Directive, type PageKind, type SectionSchema, type Setting, type Template, type Theme } from './theme.ts'

export type Problem = { file: string; path: string; message: string }
export type ThemeFiles = { manifest: unknown; settings: unknown; sections: Record<string, unknown>; templates: Record<string, unknown>; presets?: Record<string, unknown> }

type Report = (path: string, message: string) => void
type Mode = 'theme' | 'store'
type Scope = { css?: Set<string>; list?: boolean }

const MAX_IDS = 24
const MAX_ITEMS = 50
const LENGTH: Record<string, number> = { text: 5_000, textarea: 5_000, richtext: 20_000, url: 2_000 }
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

const isObject = (value: unknown): value is Record<string, any> => typeof value === 'object' && value !== null && !Array.isArray(value)
const isPlain = (value: unknown) => typeof value === 'string' && value.trim() !== '' && !/[<>]/.test(value)
const isCount = (value: unknown, max: number) => Number.isInteger(value) && (value as number) >= 1 && (value as number) <= max
const isId = (value: unknown) => Number.isInteger(value) && (value as number) > 0
const unknownKeys = (value: Record<string, unknown>, allowed: string[]) => Object.keys(value).filter((key) => !allowed.includes(key))
const join = (path: string, key: string) => (path ? `${path}.${key}` : key)

function isImage(value: unknown) {
  if (!isObject(value) || (value.alt !== undefined && typeof value.alt !== 'string')) return false
  try {
    const url = new URL(value.url)
    return url.protocol === 'https:' && IMAGE_HOSTS.includes(url.hostname)
  } catch {
    return false
  }
}

function invalid(setting: Setting, value: unknown, mode: Mode = 'store'): string | null {
  switch (setting.type) {
    case 'text':
    case 'textarea':
    case 'richtext':
    case 'url': {
      const max = LENGTH[setting.type]
      if (typeof value !== 'string' || value.length > max) return `esperava um texto de até ${max} caracteres`
      return setting.type !== 'url' || /^(\/(?!\/)|https:\/\/)\S*$/.test(value) ? null : 'esperava um caminho que começa com / ou um endereço https://'
    }
    case 'number':
      return typeof value === 'number' && Number.isFinite(value) && value >= (setting.min ?? -Infinity) && value <= (setting.max ?? Infinity)
        ? null
        : 'esperava um número dentro dos limites do campo'
    case 'boolean':
      return typeof value === 'boolean' ? null : 'esperava verdadeiro ou falso'
    case 'select':
      return Array.isArray(setting.options) && setting.options.some((option) => option?.value === value) ? null : 'esperava o valor de uma das opções'
    case 'color':
      return typeof value === 'string' && /^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(value) ? null : 'esperava uma cor hexadecimal, como #171614'
    case 'image':
      return value === null || isImage(value) ? null : `esperava uma imagem de ${IMAGE_HOSTS.join(' ou ')}`
    case 'category':
    case 'product':
    case 'collection':
      return value === null || isId(value) ? null : 'esperava o id de um item da loja'
    case 'products':
    case 'banners':
    case 'reviews': {
      const max = setting.max ?? MAX_IDS
      return Array.isArray(value) && value.length <= max && value.every(isId) && new Set(value).size === value.length ? null : `esperava até ${max} ids, sem repetir`
    }
    case 'list': {
      const max = setting.max ?? MAX_ITEMS
      if (!Array.isArray(value) || value.length > max || !value.every(isObject)) return `esperava uma lista de até ${max} itens`
      for (const [index, item] of value.entries())
        for (const field of Array.isArray(setting.fields) ? setting.fields : [])
          if (isObject(field) && Object.hasOwn(item, field.id)) {
            const problem = mode === 'theme' && STORE_DATA.has(field.type) ? (item[field.id] === null ? null : STORE_ONLY) : invalid(field, item[field.id], mode)
            if (problem) return `item ${index}, ${field.id}: ${problem}`
          }
      return null
    }
    default:
      return 'tipo desconhecido'
  }
}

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
      if (setting.display !== undefined && !['dropdown', 'buttons', 'images'].includes(setting.display)) fail('display', 'use dropdown, buttons ou images')
      const values = new Set<unknown>()
      setting.options.forEach((option, index) => {
        const where = `options[${index}]`
        if (!isObject(option) || !['string', 'number'].includes(typeof option.value)) return fail(where, 'esperava { "value": ..., "label": ... }')
        if (values.has(option.value)) fail(`${where}.value`, `valor repetido: ${option.value}`)
        values.add(option.value)
        if (!isPlain(option.label)) fail(`${where}.label`, PLAIN)
        const images = setting.display === 'images'
        if (images ? typeof option.image !== 'string' || !/^\/[a-z0-9/_.-]+$/.test(option.image) : 'image' in option)
          fail(`${where}.image`, images ? 'esperava um arquivo de public/, como /icons/reto.svg' : 'image só vale com display "images"')
        for (const key of unknownKeys(option, ['value', 'label', 'image'])) fail(`${where}.${key}`, 'a opção não usa esta chave')
      })
      // O valor vira `--variavel: valor` no <head>: um ; ou uma chave sairiam da variável.
      if ('css' in setting && setting.options.some((option) => isObject(option) && /[;{}<>\\]/.test(String(option.value))))
        fail('options', 'com css, os valores das opções não aceitam ; { } < > nem \\')
      break
    }
    case 'number':
      for (const key of ['min', 'max', 'step'] as const) if (key in setting && !Number.isFinite(setting[key])) fail(key, 'esperava um número')
      if ((setting.min ?? -Infinity) > (setting.max ?? Infinity)) fail('max', 'max menor que min')
      if (setting.step !== undefined && !(setting.step > 0)) fail('step', 'esperava um número maior que zero')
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
      if (scope.list) fail('type', 'lista dentro de lista não vale')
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
    if (typeof setting.id !== 'string' || !/^[a-z][a-z0-9_]*$/.test(setting.id)) report(`${at}.id`, 'use letras minúsculas, números e _, começando por letra')
    else if (ids.has(setting.id)) report(`${at}.id`, `id repetido: ${setting.id}`)
    if (!Object.hasOwn(KEYS, setting.type)) return report(`${at}.type`, `tipo desconhecido: ${setting.type}`)
    const keys = KEYS[setting.type as Setting['type']]
    for (const key of unknownKeys(setting, [...COMMON, ...keys]))
      report(`${at}.${key}`, key === 'default' && STORE_DATA.has(setting.type) ? 'dado da loja não tem default' : `${setting.type} não usa esta chave`)
    for (const key of ['label', 'help', 'group', 'placeholder']) if ((key === 'label' || key in setting) && !isPlain(setting[key])) report(`${at}.${key}`, PLAIN)
    if (checkKind(setting as Setting, report, at, scope) && keys.includes('default') && 'default' in setting) {
      const problem = invalid(setting as Setting, setting.default, 'theme')
      if (problem) report(`${at}.default`, problem)
    }
    if (typeof setting.id === 'string') ids.set(setting.id, setting as Setting)
  })
  settings.forEach((setting, index) => {
    if (!isObject(setting) || !('visible_if' in setting)) return
    const at = `${path}[${index}].visible_if`
    if (!isObject(setting.visible_if) || Object.keys(setting.visible_if).length === 0) return report(at, 'esperava { "campo": valor }')
    for (const [id, expected] of Object.entries(setting.visible_if)) {
      const target = ids.get(id)
      if (!target || target === setting || (target.type !== 'boolean' && target.type !== 'select')) report(`${at}.${id}`, 'só vale para outro campo booleano ou de opções desta lista')
      else if ((Array.isArray(expected) ? expected : [expected]).some((value) => invalid(target, value))) report(`${at}.${id}`, `valor que ${id} não aceita`)
    }
  })
}

function checkValues(settings: Setting[], values: unknown, report: Report, path: string, mode: Mode) {
  if (values === undefined) return
  if (!isObject(values)) return report(path, 'esperava um objeto de valores')
  for (const [id, value] of Object.entries(values)) {
    const setting = settings.find((candidate) => isObject(candidate) && candidate.id === id)
    if (!setting) {
      if (mode === 'theme') report(join(path, id), 'campo que o schema não declara')
    } else if (mode === 'theme' && STORE_DATA.has(setting.type)) {
      if (value !== null) report(join(path, id), STORE_ONLY)
    } else {
      const problem = invalid(setting, value, mode)
      if (problem) report(join(path, id), problem)
    }
  }
}

function checkSections(sections: Record<string, SectionSchema>, page: PageKind, value: unknown, report: Report, mode: Mode, template?: Template) {
  if (!isObject(value) || !Array.isArray(value.sections)) return report('sections', 'esperava { "sections": [...] }')
  const list: unknown[] = value.sections
  const ids = new Set<string>()
  const counts = new Map<string, number>()
  list.forEach((instance, index) => {
    const at = `sections[${index}]`
    if (!isObject(instance)) return report(at, 'esperava uma seção')
    if (typeof instance.id !== 'string' || !/^[a-z0-9][a-z0-9-]*$/.test(instance.id)) report(`${at}.id`, 'use letras minúsculas, números e -')
    else if (ids.has(instance.id)) report(`${at}.id`, `id repetido: ${instance.id}`)
    else ids.add(instance.id)
    for (const key of unknownKeys(instance, ['id', 'type', 'settings', 'hidden'])) report(`${at}.${key}`, 'a seção não usa esta chave')
    const schema = typeof instance.type === 'string' && Object.hasOwn(sections, instance.type) ? sections[instance.type] : undefined
    if (!schema) return report(`${at}.type`, `o tema não tem a seção ${instance.type}`)
    if (!schema.pages.includes(page)) report(`${at}.type`, `${instance.type} não vale em ${page}`)
    const count = (counts.get(instance.type) ?? 0) + 1
    counts.set(instance.type, count)
    if (schema.limit !== undefined && count > schema.limit) report(`${at}.type`, `${instance.type} vai no máximo ${schema.limit} vez(es) por página`)
    if ('hidden' in instance && (schema.static || typeof instance.hidden !== 'boolean')) report(`${at}.hidden`, schema.static ? 'seção fixa não se esconde' : 'esperava verdadeiro ou falso')
    const fixed = template?.sections[index]
    if (mode === 'store' && schema.static && (fixed?.id !== instance.id || fixed?.type !== instance.type)) report(at, `${instance.type} é fixa: fica onde o tema a pôs`)
    checkValues(schema.settings, instance.settings, report, `${at}.settings`, mode)
  })
  if (mode === 'store')
    for (const fixed of template?.sections ?? [])
      if (Object.hasOwn(sections, fixed.type) && sections[fixed.type].static && !list.some((instance) => isObject(instance) && instance.id === fixed.id && instance.type === fixed.type))
        report('sections', `falta a seção fixa ${fixed.id}`)
}

function checkManifest(manifest: unknown, report: Report) {
  if (!isObject(manifest)) return report('', 'esperava um objeto')
  for (const key of unknownKeys(manifest, ['name', 'version', 'model', 'hosts'])) report(key, 'o manifesto não usa esta chave')
  if (!isPlain(manifest.name)) report('name', PLAIN)
  if (typeof manifest.version !== 'string' || !/^\d+\.\d+\.\d+$/.test(manifest.version)) report('version', 'esperava uma versão como 1.4.0')
  if (manifest.model !== MODEL_VERSION) report('model', `a plataforma monta o modelo ${MODEL_VERSION}`)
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

  checkManifest(theme.manifest, reporter('theme.json'))
  checkSettings(theme.settings, reporter('config/settings_schema.json'), '', { css: new Set() })
  const settings = (Array.isArray(theme.settings) ? theme.settings : []).filter(isObject) as Setting[]

  const sections: Record<string, SectionSchema> = {}
  for (const [type, schema] of Object.entries(theme.sections)) {
    const report = reporter(`sections/${type}/schema.json`)
    if (!/^[a-z][a-z0-9-]*$/.test(type)) report('', 'a pasta dá nome ao tipo: letras minúsculas, números e -')
    if (!isObject(schema)) {
      report('', 'esperava um objeto')
      continue
    }
    for (const key of unknownKeys(schema, ['name', 'icon', 'pages', 'limit', 'static', 'settings'])) report(key, 'a seção não usa esta chave')
    if (!isPlain(schema.name)) report('name', PLAIN)
    if ('icon' in schema && (typeof schema.icon !== 'string' || !/^[a-z0-9-]+$/.test(schema.icon))) report('icon', 'esperava o nome de um ícone, como grid')
    const pages = Array.isArray(schema.pages) && schema.pages.length > 0 && schema.pages.every((page) => PAGES.includes(page))
    if (!pages) report('pages', `esperava páginas entre ${PAGES.join(', ')}`)
    if ('limit' in schema && !isCount(schema.limit, MAX_ITEMS)) report('limit', `de 1 a ${MAX_ITEMS}`)
    if ('static' in schema && typeof schema.static !== 'boolean') report('static', 'esperava verdadeiro ou falso')
    checkSettings(schema.settings, report, 'settings')
    if (pages && Array.isArray(schema.settings)) sections[type] = { ...schema, settings: schema.settings.filter(isObject) } as SectionSchema
  }

  for (const page of PAGES) if (!(page in theme.templates)) problems.push({ file: `templates/${page}.json`, path: '', message: 'falta o modelo desta página' })
  for (const [page, template] of Object.entries(theme.templates)) {
    const report = reporter(`templates/${page}.json`)
    if (!PAGES.includes(page as PageKind)) report('', `página desconhecida: use ${PAGES.join(', ')}`)
    else checkSections(sections, page as PageKind, template, report, 'theme')
  }
  for (const [type, schema] of Object.entries(sections))
    for (const page of schema.static ? schema.pages : []) {
      const template = theme.templates[page]
      if (isObject(template) && Array.isArray(template.sections) && !template.sections.some((instance) => isObject(instance) && instance.type === type))
        problems.push({ file: `templates/${page}.json`, path: 'sections', message: `falta a seção fixa ${type}` })
    }

  for (const [name, preset] of Object.entries(theme.presets ?? {})) {
    const report = reporter(`config/presets/${name}.json`)
    if (!/^[a-z0-9-]+$/.test(name)) report('', 'o nome do arquivo: letras minúsculas, números e -')
    if (!isObject(preset)) {
      report('', 'esperava { "name": ..., "settings": {...} }')
      continue
    }
    for (const key of unknownKeys(preset, ['name', 'settings'])) report(key, 'o preset não usa esta chave')
    if (!isPlain(preset.name)) report('name', PLAIN)
    checkValues(settings, preset.settings, report, 'settings', 'theme')
  }
  return problems
}

export function validateConfig(theme: Theme, config: unknown): Problem[] {
  const problems: Problem[] = []
  const reporter = (file: string): Report => (path, message) => void problems.push({ file, path, message })
  if (!isObject(config)) return [{ file: 'settings.json', path: '', message: 'esperava { "settings": {...}, "pages": {...} }' }]
  checkValues(theme.settings, config.settings, reporter('settings.json'), '', 'store')
  if (config.pages === undefined) return problems
  if (!isObject(config.pages)) return [...problems, { file: 'pages', path: '', message: 'esperava um objeto com uma entrada por página' }]
  for (const [page, value] of Object.entries(config.pages)) {
    const report = reporter(`pages/${page}.json`)
    if (!PAGES.includes(page as PageKind)) report('', `página desconhecida: use ${PAGES.join(', ')}`)
    else checkSections(theme.sections, page as PageKind, value, report, 'store', theme.templates[page as PageKind])
  }
  return problems
}
