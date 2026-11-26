import { MODEL_VERSION } from './model.ts'
import type { Theme } from './theme.ts'

export const eleganzio = (): Theme => ({
  manifest: { name: 'Eleganzio', version: '1.0.0', model: MODEL_VERSION, hosts: { frame: ['https://www.youtube-nocookie.com'] } },
  settings: [
    { id: 'paper', type: 'color', label: 'Fundo', group: 'Cores', default: '#fff', css: '--paper' },
    { id: 'ink', type: 'color', label: 'Texto', group: 'Cores', default: '#171614', css: '--ink' },
    { id: 'notice', type: 'text', label: 'Aviso no topo', group: 'Cabeçalho', placeholder: 'Frete grátis acima de R$ 299' },
    { id: 'notice_only_home', type: 'boolean', label: 'Aviso só na home', group: 'Cabeçalho', default: false },
  ],
  sections: {
    hero: { name: 'Banner principal', icon: 'image', pages: ['home'], limit: 1, settings: [{ id: 'banners', type: 'banners', label: 'Banners', max: 6 }] },
    shelf: {
      name: 'Vitrine de coleção',
      icon: 'grid',
      pages: ['home'],
      limit: 4,
      settings: [
        { id: 'title', type: 'text', label: 'Título', group: 'Conteúdo', default: 'Novidades' },
        { id: 'collection', type: 'collection', label: 'Coleção', group: 'Conteúdo', products: 8 },
        {
          id: 'layout',
          type: 'select',
          label: 'Estilo',
          group: 'Aparência',
          default: 'carousel',
          display: 'buttons',
          options: [
            { value: 'carousel', label: 'Carrossel' },
            { value: 'grid', label: 'Grade' },
          ],
        },
        { id: 'columns', type: 'number', label: 'Colunas no desktop', group: 'Aparência', default: 4, min: 2, max: 6, visible_if: { layout: 'grid' } },
      ],
    },
    perks: {
      name: 'Vantagens',
      icon: 'star',
      pages: ['home', 'product'],
      settings: [
        {
          id: 'items',
          type: 'list',
          label: 'Itens',
          max: 4,
          fields: [
            {
              id: 'icon',
              type: 'select',
              label: 'Ícone',
              options: [
                { value: 'truck', label: 'Caminhão' },
                { value: 'card', label: 'Cartão' },
              ],
            },
            { id: 'text', type: 'text', label: 'Texto' },
          ],
          default: [{ icon: 'truck', text: 'Frete grátis acima de R$ 299' }],
        },
      ],
    },
    story: {
      name: 'História',
      icon: 'text',
      pages: ['home'],
      settings: [
        { id: 'image', type: 'image', label: 'Foto' },
        { id: 'text', type: 'richtext', label: 'Texto', default: [{ type: 'paragraph', children: [{ text: 'Feita à mão, ' }, { text: 'peça por peça', bold: true }, { text: '.' }] }] },
        { id: 'link', type: 'url', label: 'Link', default: '/sobre' },
      ],
    },
    'product-main': { name: 'Produto', pages: ['product'], static: true, settings: [{ id: 'zoom', type: 'boolean', label: 'Zoom na foto', default: true }] },
    'listing-main': { name: 'Vitrine', pages: ['listing'], static: true, settings: [] },
    'page-content': { name: 'Conteúdo', pages: ['page'], static: true, settings: [] },
  },
  templates: {
    home: {
      sections: [
        { id: 'hero', type: 'hero' },
        { id: 'shelf', type: 'shelf', settings: { title: 'Mais vendidos' } },
        { id: 'perks', type: 'perks' },
        { id: 'story', type: 'story' },
      ],
    },
    product: {
      sections: [
        { id: 'main', type: 'product-main' },
        { id: 'perks', type: 'perks' },
      ],
    },
    listing: { sections: [{ id: 'main', type: 'listing-main' }] },
    page: { sections: [{ id: 'main', type: 'page-content' }] },
  },
  presets: { escuro: { name: 'Escuro', settings: { paper: '#14120f', ink: '#f3efe8' } } },
})

export const store = (): any => ({
  settings: { paper: '#14120f', notice: 'Frete grátis <3', removed_in_new_version: 1 },
  pages: {
    home: {
      sections: [
        { id: 'hero', type: 'hero', settings: { banners: [10, 11] } },
        { id: 'k3j9x', type: 'shelf', settings: { title: 'Bolsas', collection: 42, layout: 'grid', columns: 3 }, hidden: false },
        { id: 'perks', type: 'perks', settings: { items: [{ icon: 'card', text: 'Até 6x sem juros' }] } },
        { id: 'story', type: 'story', settings: { image: { url: 'https://images.yampi.me/assets/stores/eleganzio/couro.jpg', alt: 'Couro' }, link: '/bolsas' } },
      ],
    },
    product: {
      sections: [
        { id: 'main', type: 'product-main', settings: { zoom: false } },
        { id: 'perks', type: 'perks', hidden: true },
      ],
    },
  },
})
