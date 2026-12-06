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
npm install @yampi/storefront-core@github:somosyampi/storefront-core#vX.Y.Z
```

O pacote é TypeScript sem build: importe-o por um bundler (esbuild, wrangler), porque o Node não
tira os tipos dentro de `node_modules`.

## Módulos

Cada arquivo de `src/` é um caminho do pacote, como `@yampi/storefront-core/routes`:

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
- `src/index.tsx`, o Worker, e `src/client.tsx`, o navegador, que registra as ilhas;
- `src/island.tsx`, que embrulha as ilhas no Worker, e `src/shims/`, os `next/*` do store-components;
- `public/`, só com pastas e arquivos, sem links, que vai para os assets e guarda as imagens do
  `catalog` do `theme.json`, de até 1 MB.

Ele confere o contrato com o `validateTheme` e gera o `worker.js`, os `assets/`, o `contract.json`,
o `schema.json` e o `manifest.json`, igual no desenvolvimento e na plataforma. Com os tetos da plataforma,
o `schema.json` vai até 1 MiB e cada select, até 100 opções. O tema só importa os
próprios arquivos, o `react`, o `react-dom`, o `@yampi/store-components` e o núcleo, que vêm de onde
o núcleo está instalado. O `package.json`, o `tsconfig.json` e o `jsconfig.json` do tema não valem no
build: ele acha os arquivos do tema pelo caminho, com ou sem a extensão, ou pelo `index` da pasta.

Com `--asset-base`, os endereços dos arquivos do tema saem nessa base, e não em `/_yampi/tema/`.

## Desenvolvimento

```bash
npm install && npm test && npm run typecheck   # com Node 22.18 ou mais novo
```

O [AGENTS.md](AGENTS.md) diz como trabalhar no repositório. Relacionado:
[store-components](https://github.com/somosyampi/store-components) (os componentes).
