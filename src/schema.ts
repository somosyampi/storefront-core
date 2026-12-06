import { GROUPS, IMAGE_HOSTS, PAGES, allows, type Place, type SectionSchema, type Setting, type Template, type Theme } from './theme.ts'
import { COLOR, DATETIME, LENGTH, LINK, MAX_IDS, MAX_ITEMS, MAX_RUNS, MAX_SECTIONS, SECTION_ID, isFinite, upTo } from './validate.ts'

type Schema = Record<string, unknown>

const ID = { type: 'integer', minimum: 1, maximum: Number.MAX_SAFE_INTEGER }
const HOSTS = IMAGE_HOSTS.map((host) => host.replaceAll('.', '\\.')).join('|')
const IMAGE = String.raw`^https://(?:${HOSTS})(?![^?]*/(?:\.|%2[eE]){1,2}(?:[/?]|(?![\s\S])))/[A-Za-z0-9._~!$&'()*+,;=:@%/-]*(?:\?[A-Za-z0-9._~!$&()*+,;=:@%/?-]*)?(?![\s\S])`

const DEFS = {
  run: {
    type: 'object',
    required: ['text'],
    additionalProperties: false,
    properties: { text: { type: 'string', maxLength: LENGTH.richtext }, bold: { type: 'boolean' }, italic: { type: 'boolean' }, link: { type: 'string', maxLength: LENGTH.url, pattern: LINK.source } },
  },
  runs: { type: 'array', maxItems: MAX_RUNS, items: { $ref: '#/$defs/run' } },
  richtext: {
    type: 'array',
    maxItems: MAX_ITEMS,
    items: {
      oneOf: [
        { type: 'object', required: ['type', 'children'], additionalProperties: false, properties: { type: { const: 'paragraph' }, children: { $ref: '#/$defs/runs' } } },
        {
          type: 'object',
          required: ['type', 'items'],
          additionalProperties: false,
          properties: { type: { const: 'list' }, ordered: { type: 'boolean' }, items: { type: 'array', maxItems: MAX_ITEMS, items: { $ref: '#/$defs/runs' } } },
        },
      ],
    },
  },
}

function value(setting: Setting): Schema {
  switch (setting.type) {
    case 'text':
    case 'textarea':
      return { type: 'string', maxLength: LENGTH[setting.type] }
    case 'url':
      return { type: 'string', maxLength: LENGTH.url, pattern: LINK.source }
    case 'richtext':
      return { $ref: '#/$defs/richtext' }
    case 'number': {
      const { min, max, step } = setting
      return {
        type: 'number',
        ...(isFinite(min) && { minimum: min }),
        ...(isFinite(max) && { maximum: max }),
        // O multipleOf parte do zero e erra com decimais.
        ...(Number.isInteger(step) && (step as number) > 0 && Number.isInteger((isFinite(min) ? min : 0) / (step as number)) && { multipleOf: step }),
      }
    }
    case 'boolean':
      return { type: 'boolean' }
    case 'select':
      return { enum: setting.options.map((option) => option.value) }
    case 'color':
      return { type: 'string', pattern: COLOR.source }
    case 'datetime':
      return { type: ['string', 'null'], maxLength: 40, pattern: DATETIME.source }
    case 'image':
      return { type: ['object', 'null'], required: ['url'], additionalProperties: false, properties: { url: { type: 'string', pattern: IMAGE }, alt: { type: 'string', maxLength: LENGTH.alt } } }
    case 'category':
    case 'product':
    case 'collection':
      return { ...ID, type: ['integer', 'null'] }
    case 'products':
    case 'banners':
    case 'reviews':
      return { type: ['array', 'null'], maxItems: upTo(setting.max, MAX_IDS), uniqueItems: true, items: ID }
    case 'list':
      return { type: 'array', maxItems: upTo(setting.max, MAX_ITEMS), items: { type: 'object', additionalProperties: false, properties: values(setting.fields.filter((field) => field.type !== 'list')) } }
  }
}

const values = (settings: Setting[]) => Object.fromEntries(settings.map((setting) => [setting.id, value(setting)]))

function instance(type: string, schema: SectionSchema, ids: string[] | null): Schema {
  return {
    type: 'object',
    required: ['id', 'type'],
    additionalProperties: false,
    properties: {
      id: ids ? { enum: ids } : { type: 'string', pattern: SECTION_ID.source },
      type: { const: type },
      settings: { type: 'object', additionalProperties: false, properties: values(schema.settings) },
      hidden: schema.static ? { enum: [false, null] } : { type: ['boolean', 'null'] },
    },
  }
}

function place(theme: Theme, where: Place, template: Template): Schema {
  const types = Object.entries(theme.sections).filter(([, schema]) => allows(schema, where))
  const fixed = template.sections.filter((section) => theme.sections[section.type]?.static)
  const has = (properties: Schema) => ({ type: 'object', required: Object.keys(properties), properties })
  const rules = [
    ...types.flatMap(([type, schema]) => (schema.limit ? [{ contains: has({ type: { const: type } }), minContains: 0, maxContains: schema.limit }] : [])),
    ...fixed.map(({ id, type }) => ({ contains: has({ id: { const: id }, type: { const: type } }), minContains: 1, maxContains: 1 })),
  ]

  return {
    type: 'object',
    required: ['sections'],
    additionalProperties: false,
    properties: {
      sections: {
        type: 'array',
        maxItems: MAX_SECTIONS,
        items: types.length > 0 ? { anyOf: types.map(([type, schema]) => instance(type, schema, schema.static ? fixed.flatMap((section) => (section.type === type ? [section.id] : [])) : null)) } : false,
        ...(rules.length > 0 && { allOf: rules }),
      },
    },
  }
}

export function configSchema(theme: Theme): Schema {
  return {
    $schema: 'https://json-schema.org/draft/2020-12/schema',
    type: 'object',
    additionalProperties: false,
    properties: {
      settings: { type: 'object', additionalProperties: false, properties: values(theme.settings) },
      pages: {
        type: 'object',
        additionalProperties: false,
        properties: Object.fromEntries(PAGES.flatMap((kind) => (theme.templates[kind] ? [[kind, place(theme, kind, theme.templates[kind] as Template)]] : []))),
      },
      groups: {
        type: 'object',
        additionalProperties: false,
        properties: Object.fromEntries(GROUPS.flatMap((group) => (theme.groups?.[group] ? [[group, place(theme, group, theme.groups[group] as Template)]] : []))),
      },
    },
    $defs: DEFS,
  }
}
