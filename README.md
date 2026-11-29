# storefront-core

O núcleo das lojas da Yampi e o kit para desenvolver temas. A plataforma roda o núcleo na
borda: ele resolve a rota, lê os dados da loja nas APIs da Yampi e monta o modelo da página. O
tema recebe esse modelo e só desenha as seções.

Em construção. Por enquanto, o pacote tem o contrato do modelo de página, as rotas da loja, a
regra dos redirecionamentos, o contrato do tema, com o validador e o JSON Schema da configuração
de uma loja, a montagem das seções, o script da plataforma no navegador, com os pixels, o Ana e as
UTMs, e o build do tema.

## Uso

O pacote é instalado do GitHub, por tag:

```bash
npm install @yampi/storefront-core@github:somosyampi/storefront-core#vX.Y.Z
```

Ele é TypeScript sem build: importe-o por um bundler (esbuild, wrangler, Next com
`transpilePackages`). O Node não tira os tipos de arquivos dentro de `node_modules`.

```ts
import type { Model } from '@yampi/storefront-core/model'
import { resolve } from '@yampi/storefront-core/routes'

resolve('GET', '/bolsas/carteiras') // { kind: 'category', slug: 'bolsas/carteiras' }

import { validateConfig, validateTheme } from '@yampi/storefront-core/validate'

validateTheme({ manifest, settings, sections, templates, presets }) // [{ file, path, message }]
validateConfig(theme, { settings, pages }) // a configuração de uma loja, contra um tema que já passou

import { assemble } from '@yampi/storefront-core/assemble'

assemble(theme, config, 'home', loader) // Promise<{ settings, sections, css }>

import { configSchema } from '@yampi/storefront-core/schema'

configSchema(theme) // o JSON Schema (2020-12) da configuração de uma loja nesse tema

import { pixelPage, type PixelConfig } from '@yampi/storefront-core/pixels'

pixelPage(model) // o que os pixels sabem da página: produto, vitrine, busca ou outra

import { start } from '@yampi/storefront-core/browser'

start(config) // no navegador: a sessão, as UTMs no carrinho, as adições e os pixels

import { buildTheme } from '@yampi/storefront-core/build'

await buildTheme({ root: '.', out: 'dist' }) // no Node: { theme, version, core, compatibility_date, asset_base }
```

O build do tema é o mesmo no desenvolvimento e no orquestrador, pelo binário
`storefront-core-build <pasta do tema> <pasta de saída> [--asset-base <base>]`. Ele confere o tema
com o `validateTheme` e recria a pasta de saída com:

- `worker.js`: o Worker do tema, a partir de `src/index.tsx`;
- `assets/`: o `public/` do tema e, em `assets/js/`, o JavaScript das ilhas, a partir de
  `src/client.tsx`;
- `contract.json`, `schema.json` (o `configSchema` do contrato, o arquivo que a API usa) e
  `manifest.json`.

A pasta de saída tem de estar vazia ou ser a saída de outro build, com o `manifest.json` dele, e não
pode ser a pasta do tema nem ficar acima dela. O build monta tudo numa pasta temporária ao lado da
saída e só troca as duas no fim, por renomeação: um build que falha, inclusive na troca, deixa a
anterior como estava.

Os arquivos do tema ficam em `assets/`, e o HTML os pede pela base dos arquivos, `/_yampi/tema/` por
padrão. O orquestrador passa uma base por versão (`--asset-base /_yampi/tema/<worker>/`, ou
`assetBase`), para a prévia de um rascunho e a troca de versão acharem os arquivos da versão certa. O
build troca o `/_yampi/tema/` que o código e o CSS do tema escrevem por essa base, no Worker, no
JavaScript das ilhas e nos `.css` do `public/`, e a grava em `asset_base`, no `manifest.json`. O script das ilhas também sai
nela. A base começa e termina em `/`, e cada parte dela só tem letras, números, `_`, `-` e `.`, sem
parte vazia, `.` nem `..`.

O tema só importa os próprios arquivos e os pacotes do ambiente: `react`, `react-dom`,
`@yampi/store-components` e o núcleo. Eles vêm de onde o núcleo está instalado, nas versões que a
plataforma escolhe, e qualquer outro import faz o build falhar. Cada `next/*` que o store-components
importa sai de `src/shims/` do tema. As ilhas são os arquivos `'use client'` que o `src/client.tsx`
importa: no Worker, cada componente que eles exportam sai embrulhado pelo `island` de
`src/island.tsx`, e o que termina em `Provider`, pelo `provider`. Componente é o export com
inicial maiúscula que é função, `memo`, `forwardRef` ou `lazy`; o resto, como uma constante, sai
como está. A ilha exporta os componentes pelo nome, que é como o `src/client.tsx` os registra: um
`export default` num desses arquivos faz o build falhar.

O HTML de uma seção pode ficar na pasta dela, em `sections/<nome>/index.tsx`, ao lado do
`schema.json`, com o componente como exportação padrão. O build registra essas seções, e o tema as lê
de `@yampi/storefront-core/sections`: `sections` leva do tipo da seção ao componente, e
`SectionProps` é o tipo das props dele (`id`, `settings`, `store`, `model` e `preview`). Uma seção
sem `index.tsx` continua valendo, e o tema a desenha como antes.

O script da plataforma no navegador é do núcleo, não do tema. A plataforma o injeta em toda
página, menos na prévia, com a configuração da loja (`PixelConfig`) embutida como JSON com o `<`
escapado em sequência Unicode, porque ela leva nomes de produto e o termo buscado. Ele faz três
coisas:

- **UTMs:** guarda as da última campanha no `localStorage` (`yampi_utms`) e as manda nas
  chamadas ao carrinho do checkout. Elas valem por 30 dias desde a página que as trouxe, e uma
  campanha nova toma o lugar da anterior. O nome e o e-mail (`utm_name` e `utm_email`) valem só na página que os trouxe e não
  ficam guardados. Numa adição, manda também a recomendação (`recomm_id`) que levou ao produto.
- **Adições ao carrinho:** vê cada adição pelas chamadas ao checkout, e manda o AddToCart a todos
  os pixels. Funciona com o carrinho de qualquer tema que chame o checkout por `fetch`, com o
  corpo JSON como texto; `XMLHttpRequest`, `Request` com corpo, `FormData` e formulário passam sem
  as UTMs e sem a adição. Numa loja que não pula o carrinho, quem segue da sacola para o carrinho
  do checkout (`/cart`) gera lá outro AddToCart, com o carrinho todo, na Meta, no TikTok, no
  Pinterest, no Kwai e no Outbrain.
- **Pixels, Ana e Konduto:** depois que a página carrega, liga os pixels do lojista (Meta,
  Google Ads, GA4, GTM, TikTok, Pinterest, Kwai, Taboola e Outbrain), o GTM e o GA4 da Yampi, o
  Ana e o Konduto, o antifraude do Yampi Pay, com os eventos de cada página. Os ids da Yampi
  vêm da plataforma: o núcleo não guarda conta nenhuma.

O pixel da Meta com token manda os eventos pela rota pública da API
(`POST /{alias}/public/catalog/pixels/events`); o comum, pelo navegador. A sessão do Ana é o token
do carrinho. Antes do carrinho existir, ela é um id em `yampi_session`, que o carrinho adota ao
nascer.

O `loader` faz as leituras da loja do pedido, uma por tipo de dado. Na montagem, o valor que o
tema não aceita mais volta ao padrão, a lista acima do máximo do tema é cortada, a seção que o
tema não tem, ou com id inválido ou repetido, sai, e o id que a loja não devolve some da página,
como os dados de um tipo cuja leitura falhou. A seção fixa que uma versão nova do tema põe no
modelo entra também nas páginas que a loja já gravou.

As páginas são `home`, `product`, `listing`, `search` e `page`. O modelo da busca
(`templates/search.json`) é opcional: sem ele, a busca usa o modelo e a configuração da vitrine,
e `templateKind(theme, page)`, de `@yampi/storefront-core/theme`, diz qual modelo a página usa.

O topo e o rodapé podem ser grupos de seções (`groups/header.json` e `groups/footer.json`), que
valem para todas as páginas. Cada seção diz onde vale, em `pages` e em `groups`; a loja guarda os
seus grupos em `config.groups`, e `assemble` devolve `groups.header` e `groups.footer` junto das
seções da página. Um tema sem grupos segue desenhando o topo e o rodapé como quiser.

Na prévia do editor, o modelo vem com `preview: true`. O tema pode usar isso para mostrar exemplos
numa seção que ainda não tem conteúdo, como uma vitrine sem coleção. A loja publicada nunca recebe
esse sinal, e a prévia nunca entra no cache.

O `configSchema` é o que a API usa para conferir em PHP a configuração que o editor grava. Ele
cobre o formato e os limites de cada campo e de cada página e, como o validador, recusa a chave
que a configuração não usa e o campo que o tema não declara em qualquer nível: nas configurações
globais, nas páginas, nos grupos, nas seções, nos itens de lista e nas imagens. Quatro regras do
validador ficam de fora, e a API as confere à parte: id de seção repetido na página, a ordem das
seções fixas, o tamanho total do texto rico e o passo de um número quando é decimal ou não parte de
um múltiplo do mínimo. O endereço de imagem é uma aproximação, por expressão regular, do que o
validador aceita.

O repositório é privado por enquanto: instalar pede acesso a ele.
