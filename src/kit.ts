import type { SectionSchema } from './theme.ts'

export const KIT_PREFIX = 'kit-'

const GUARANTEE_ICONS = [
  { value: 'truck', label: 'Entrega' },
  { value: 'return', label: 'Troca e devolução' },
  { value: 'lock', label: 'Compra segura' },
  { value: 'shield', label: 'Garantia' },
  { value: 'card', label: 'Cartão' },
  { value: 'pix', label: 'Pix' },
  { value: 'chat', label: 'Atendimento' },
  { value: 'gift', label: 'Presente' },
  { value: 'star', label: 'Qualidade' },
  { value: 'check', label: 'Confirmado' },
]

export const KIT: Readonly<Record<string, SectionSchema>> = {
  'kit-offer': {
    name: 'Compra',
    icon: 'shirt',
    pages: ['landing'],
    limit: 1,
    settings: [
      { id: 'title', type: 'text', label: 'Título', group: 'Conteúdo', help: 'Vazio, vale o nome do produto.' },
      { id: 'button', type: 'text', label: 'Texto do botão', group: 'Conteúdo', default: 'Comprar agora' },
      {
        id: 'after_add',
        type: 'select',
        label: 'O botão',
        group: 'Compra',
        default: 'checkout',
        display: 'buttons',
        options: [
          { value: 'checkout', label: 'Leva ao checkout' },
          { value: 'cart', label: 'Abre o carrinho' },
        ],
      },
      { id: 'low_stock', type: 'number', label: 'Aviso de estoque baixo', group: 'Compra', help: 'Com até quantas unidades o produto avisa que está acabando; 0 desliga.', min: 0, max: 50, step: 1, default: 10 },
      { id: 'show_installments', type: 'boolean', label: 'Parcelas', group: 'Informações', default: true },
      { id: 'show_rating', type: 'boolean', label: 'Nota das avaliações', group: 'Informações', default: true },
      { id: 'show_cashback', type: 'boolean', label: 'Cashback', group: 'Ofertas', default: true },
      {
        id: 'cashback_format',
        type: 'select',
        label: 'Cashback em',
        group: 'Ofertas',
        default: 'auto',
        options: [
          { value: 'auto', label: 'Automático' },
          { value: 'percent', label: 'Percentual' },
          { value: 'value', label: 'Reais' },
        ],
        visible_if: { show_cashback: true },
      },
      { id: 'show_tiers', type: 'boolean', label: 'Desconto por quantidade', group: 'Ofertas', default: true },
      { id: 'show_spend', type: 'boolean', label: 'Desconto pelo valor da compra', group: 'Ofertas', default: true },
      { id: 'show_kits', type: 'boolean', label: 'Kits do produto', group: 'Ofertas', default: true },
    ],
  },
  'kit-countdown': {
    name: 'Contagem regressiva',
    icon: 'clock',
    pages: ['landing'],
    manual: 'Este prazo é definido por você, e não pela loja. Use um prazo verdadeiro: prazo falso pode ser propaganda enganosa (Código de Defesa do Consumidor, art. 37).',
    settings: [
      {
        id: 'mode',
        type: 'select',
        label: 'Termina',
        default: 'daily',
        display: 'buttons',
        options: [
          { value: 'daily', label: 'Todo dia às 23:59' },
          { value: 'date', label: 'Numa data' },
        ],
      },
      { id: 'ends_at', type: 'datetime', label: 'Data e hora do fim', visible_if: { mode: 'date' } },
      { id: 'title', type: 'text', label: 'Título', default: 'A oferta termina em' },
      {
        id: 'ended',
        type: 'select',
        label: 'Depois do fim',
        default: 'hide',
        display: 'buttons',
        options: [
          { value: 'hide', label: 'Some da página' },
          { value: 'text', label: 'Mostra um aviso' },
        ],
        visible_if: { mode: 'date' },
      },
      { id: 'ended_text', type: 'text', label: 'Aviso', default: 'Oferta encerrada', visible_if: { mode: 'date', ended: 'text' } },
    ],
  },
  'kit-visitors': {
    name: 'Pessoas na loja',
    icon: 'eye',
    pages: ['landing'],
    limit: 1,
    manual: 'Este número é definido por você: a loja não conta as visitas. Use um número verdadeiro: informação falsa pode ser propaganda enganosa (Código de Defesa do Consumidor, art. 37).',
    settings: [
      { id: 'min', type: 'number', label: 'De', group: 'Pessoas', min: 1, max: 999, step: 1, default: 12 },
      { id: 'max', type: 'number', label: 'Até', group: 'Pessoas', help: 'O número varia entre os dois. Para um número fixo, repita o mesmo.', min: 1, max: 999, step: 1, default: 28 },
      { id: 'text', type: 'text', label: 'Texto', group: 'Pessoas', help: '{quantidade} dá lugar ao número.', default: '{quantidade} pessoas na loja agora' },
    ],
  },
  'kit-combos': {
    name: 'Compre junto',
    icon: 'shirts-plus',
    pages: ['landing'],
    limit: 1,
    settings: [{ id: 'title', type: 'text', label: 'Título', default: 'Compre junto e economize' }],
  },
  'kit-reviews': {
    name: 'Avaliações',
    icon: 'stars',
    pages: ['landing'],
    limit: 1,
    settings: [
      { id: 'title', type: 'text', label: 'Título', default: 'Avaliações' },
      { id: 'visible', type: 'number', label: 'Avaliações à mostra', help: 'As outras ficam no "ver mais"; 0 mostra todas.', min: 0, max: 24, step: 1, default: 6 },
    ],
  },
  'kit-guarantees': {
    name: 'Garantias',
    icon: 'medal',
    pages: ['landing'],
    settings: [
      { id: 'title', type: 'text', label: 'Título' },
      {
        id: 'items',
        type: 'list',
        label: 'Itens',
        max: 6,
        fields: [
          { id: 'icon', type: 'select', label: 'Ícone', options: GUARANTEE_ICONS },
          { id: 'title', type: 'text', label: 'Título' },
          { id: 'text', type: 'textarea', label: 'Texto' },
        ],
        default: [{ icon: 'lock', title: 'Compra segura', text: 'Seus dados protegidos do começo ao fim.' }],
      },
    ],
  },
  'kit-faq': {
    name: 'Perguntas frequentes',
    icon: 'comment',
    pages: ['landing'],
    settings: [
      { id: 'title', type: 'text', label: 'Título', default: 'Perguntas frequentes' },
      {
        id: 'items',
        type: 'list',
        label: 'Perguntas',
        max: 20,
        fields: [
          { id: 'question', type: 'text', label: 'Pergunta' },
          { id: 'answer', type: 'richtext', label: 'Resposta' },
        ],
      },
    ],
  },
  'kit-story': {
    name: 'Imagem e texto',
    icon: 'text-banners',
    pages: ['landing'],
    settings: [
      { id: 'image', type: 'image', label: 'Imagem' },
      {
        id: 'image_position',
        type: 'select',
        label: 'Imagem à',
        default: 'left',
        display: 'buttons',
        options: [
          { value: 'left', label: 'Esquerda' },
          { value: 'right', label: 'Direita' },
        ],
      },
      { id: 'title', type: 'text', label: 'Título' },
      { id: 'text', type: 'richtext', label: 'Texto' },
      { id: 'button', type: 'text', label: 'Botão', help: 'Leva ao bloco de compra. Vazio, sem botão.' },
    ],
  },
}

export const withKit = <Files extends { sections: Record<string, unknown>; templates: Record<string, unknown> }>(theme: Files): Files =>
  Object.hasOwn(theme.templates, 'landing') ? { ...theme, sections: { ...theme.sections, ...KIT } } : theme
