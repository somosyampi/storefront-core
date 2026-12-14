# storefront-core

O núcleo das lojas da Yampi e o kit para desenvolver temas. A plataforma monta o modelo de cada
página com ele, e o tema só desenha as seções.

Um tema é uma pasta com o contrato em JSON, o HTML de cada seção em React e os arquivos de
`public/`. O build deste pacote confere o tema e gera o Worker e os assets que a plataforma
publica.

## Instalação

Instale uma tag, nunca a `main` (as versões estão nas
[releases](https://github.com/somosyampi/storefront-core/releases)):

```bash
npm install @useyampi/storefront-core@github:somosyampi/storefront-core#vX.Y.Z
```

O pacote é TypeScript sem build: importe-o por um bundler (esbuild, wrangler), porque o Node não
tira os tipos dentro de `node_modules`.

## Módulos

Cada arquivo de `src/` é um caminho do pacote, como `@useyampi/storefront-core/routes`:

- `model`: o modelo de cada página, o contrato entre a plataforma e o tema;
- `routes` e `redirects`: as rotas da loja e as chaves dos redirecionamentos do lojista;
- `theme`, `validate` e `schema`: o contrato do tema, as regras dele (`validateTheme`,
  `validateConfig`) e o JSON Schema da configuração de uma loja (`configSchema`), que a plataforma usa;
- `assemble`: as seções de uma página, com os valores da loja e os dados que o `Loader` lê;
- `sections`: as props de uma seção (`SectionProps`) e o registro das seções do tema;
- `pixels` e `browser`: o script da plataforma no navegador (`start`): sessão, UTMs, pixels, Ana e Konduto.
  Um botão de checkout próprio do tema dispara `yampi:checkout` na `window` antes de sair, como a sacola
  do store-components: é por esse aviso que a ida ao checkout conta onde o navegador não tem a Navigation API;
- `build`: o build do tema, que o binário roda.

## Build de um tema

```bash
npx storefront-core-build <pasta do tema> <pasta de saída> [--asset-base <base>]
```

O build lê do tema:

- `theme.json`, `config/`, `templates/` e `groups/`: o contrato, em JSON;
- `sections/<nome>/`: o `schema.json` e, opcional, o `index.tsx` com o HTML da seção;
- `templates/landing.json`, opcional: com ele, o tema desenha a landing page, e cada seção do kit de
  conversão (`sections/kit-*/`) leva só o `index.tsx`, porque o schema dela vem do núcleo;
- `src/index.tsx`, o Worker, e `src/client.tsx`, o navegador, que registra as ilhas;
- `src/island.tsx`, que embrulha as ilhas no Worker, e `src/shims/`, os `next/*` do store-components;
- `public/`, só com pastas e arquivos, sem links, que vai para os assets e guarda as imagens do
  `catalog` do `theme.json`, de até 1 MB.

Ele confere o contrato com o `validateTheme` e gera o `worker.js`, os `assets/`, o `contract.json`,
o `schema.json` e o `manifest.json`, igual no desenvolvimento e na plataforma. Com os tetos da plataforma,
o `schema.json` vai até 1 MiB e cada select, até 100 opções. O tema só importa os
próprios arquivos, o `react`, o `react-dom`, o `@useyampi/store-components` e o núcleo, que vêm de onde
o núcleo está instalado. O `package.json`, o `tsconfig.json` e o `jsconfig.json` do tema não valem no
build: ele acha os arquivos do tema pelo caminho, com ou sem a extensão, ou pelo `index` da pasta.

Com `--asset-base`, os endereços dos arquivos do tema saem nessa base, e não em `/_yampi/tema/`.

### Segmentos e recursos no catálogo

No bloco `catalog` do `theme.json`, `segments` e `features` são listas opcionais de slugs, que o catálogo
de temas usa nos filtros por segmento e por recurso:

```json
"catalog": { "demo": "…", "images": […], "segments": ["moda", "beleza"], "features": ["mega-menu", "compra-rapida"] }
```

- Só valem os slugs das tabelas abaixo, sem repetir. O build recusa os outros, e o envio ao catálogo também.
- O tema declara todos os recursos que tem, inclusive os que quase todo tema tem, como a busca com
  sugestões: quem filtra por um recurso não vê o tema que não o declarou.
- As listas estão no código como `SEGMENTS` e `FEATURES`, em `src/theme.ts`.

| Slug | Segmento |
| --- | --- |
| `moda` | Moda e acessórios |
| `beleza` | Beleza e cosméticos |
| `bem-estar` | Saúde e bem-estar |
| `casa-e-decoracao` | Casa e decoração |
| `eletronicos` | Eletrônicos |
| `esporte` | Esporte e fitness |
| `alimentos-e-bebidas` | Alimentos e bebidas |
| `departamentos` | Loja de departamentos |

| Slug | Recurso |
| --- | --- |
| `mega-menu` | Mega menu |
| `contagem-regressiva` | Contagem regressiva na home |
| `compre-o-look` | Compre o look |
| `lookbook` | Lookbook e mosaico editorial |
| `amostras-de-cor` | Amostras de cor |
| `guia-de-tamanhos` | Guia de tamanhos |
| `comparativo` | Comparativo de produtos |
| `antes-e-depois` | Antes e depois |
| `vitrine-com-abas` | Vitrine com abas |
| `ranking` | Ranking de mais vendidos |
| `video-no-banner` | Vídeo no banner principal |
| `kits-e-assinatura` | Kits e assinatura |
| `rotina-em-passos` | Rotina em passos |
| `especificacoes-tecnicas` | Especificações técnicas |
| `tela-cheia` | Página em tela cheia |
| `cabecalho-fixo` | Cabeçalho fixo e transparente |
| `segunda-foto` | Segunda foto ao passar o mouse |
| `perguntas-frequentes` | Perguntas frequentes |
| `filtros-sem-recarregar` | Filtros sem recarregar a página |
| `busca-com-sugestoes` | Busca com sugestões |
| `compra-rapida` | Compra rápida |
| `formatos-de-carrinho` | Carrinho lateral, modal ou suspenso |
| `layouts-de-galeria` | Galeria do produto em 3 layouts |
| `barra-de-compra-fixa` | Barra de compra fixa |
| `video-do-produto` | Vídeo do produto |
| `cashback` | Cashback |
| `preco-por-quantidade` | Preço por quantidade |
| `compre-junto` | Compre junto e kits |
| `avaliacoes-e-perguntas` | Avaliações e perguntas |
| `estoque-baixo` | Aviso de estoque baixo |
| `calculo-de-frete` | Cálculo de frete |
| `depoimentos` | Depoimentos |
| `landing-pages` | Landing pages |
| `estilos-prontos` | Estilos prontos |

## Listagem sem recarregar

Nas listagens (categoria, coleção, promoção e busca), o script da plataforma troca filtros, ordenação e
paginação sem recarregar a página. Os links continuam links: sem JavaScript, ou se algo falhar, o
navegador abre o endereço inteiro.

- O tema marca com `data-yampi-listing` um só elemento, que envolve produtos, filtros, contagem, ordenação
  e paginação.
- Um clique num link dessa área para o mesmo caminho, com outra busca, traz a página nova. Também vale o
  envio de um formulário `GET` dela. O script troca só a área, o `<title>` e o histórico. Voltar e
  avançar trocam do mesmo jeito, e um clique novo cancela o pedido anterior.
- Ao filtrar e ordenar, a rolagem fica onde estava; a paginação leva ao começo da área. Um painel de
  filtros aberto (popover ou `<dialog>`) com `id` fica aberto o tempo todo: o elemento dele continua na
  página e só o conteúdo muda. Os grupos `<details>` ficam abertos ou fechados como o comprador deixou
  (pelo nome no `<summary>`), e o foco volta ao controle na mesma posição do grupo ou do bloco com `id`.
- Depois de 150 ms sem resposta, a área ganha `aria-busy="true"` e `data-yampi-loading`: o skeleton é só
  CSS sobre esse atributo, e a animação dele respeita `prefers-reduced-motion`.
- Depois da troca, a `window` recebe `yampi:listing`, com a área em `detail.area` (a mesma de antes,
  quando um painel aberto ficou nela). O `src/client.tsx`
  do tema monta as ilhas novas e desfaz as que saíram da página.
- Os pixels e o Ana recebem a lista da página nova, sem os eventos de início, que já saíram na
  primeira visita.

## Landing page

A landing page é a página de venda de um produto, em `/pages/{slug}`. Ela é da loja, e não do tema:
o documento dela (`Landing`, em `theme`) leva as seções e as configurações da página, e qualquer tema
com `templates/landing.json` a desenha.

- `templates/landing.json` é a composição com que uma landing page nova começa, sem seção fixa.
- Sem landing page com o slug pedido, a plataforma responde `/pages/{slug}` como a categoria `pages/{slug}`, como antes: o endereço de uma subcategoria de `pages` não muda.
- O kit de conversão (`kit`) reúne as seções que todo tema com landing page desenha, com o schema do
  núcleo: `kit-offer`, `kit-countdown`, `kit-visitors`, `kit-combos`, `kit-reviews`, `kit-guarantees`,
  `kit-faq` e `kit-story`. O tema escreve o `index.tsx` de cada uma, com os componentes do
  store-components, e o build recusa o tema que deixa alguma de fora.
- Uma seção do tema também vale na landing page quando leva `landing` em `pages`.
- `assembleLanding` monta a página com as seções da landing page, sem cabeçalho nem rodapé até ela
  pedir. Num tema sem `templates/landing.json`, monta a página do produto.
- `manual`, no schema de uma seção, é o aviso que o editor mostra com ela na página: o número dela é
  do lojista, e não um dado da loja.
- Nos pixels, a landing page é a página do produto dela, com o `landing_page_id` na Meta, no GA4 e no Ana (`view-landing`). A adição ao carrinho leva `metadata[source_platform]=landing_page`, `metadata[landing_page_id]` e o `landing_page_id` de cada item.
- O kit só cresce: campo novo entra com padrão, e tirar ou renomear um campo pede um tipo novo.

## Desenvolvimento

```bash
npm install && npm test && npm run typecheck   # com Node 22.18 ou mais novo
```

O [AGENTS.md](AGENTS.md) diz como trabalhar no repositório. Relacionado:
[store-components](https://github.com/somosyampi/store-components) (os componentes).
