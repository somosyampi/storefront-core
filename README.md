# storefront-core

O núcleo das lojas da Yampi e o kit para desenvolver temas. A plataforma roda o núcleo na
borda: ele resolve a rota, lê os dados da loja nas APIs da Yampi e monta o modelo da página. O
tema recebe esse modelo e só desenha as seções.

Em construção. Por enquanto, o pacote tem o contrato do modelo de página, as rotas da loja, a
regra dos redirecionamentos, o contrato do tema, com o validador e o JSON Schema da configuração
de uma loja, e a montagem das seções.

## Uso

O pacote é instalado do GitHub, por tag:

```bash
npm install @yampi/storefront-core@github:somosyampi/storefront-core#vX.Y.Z
```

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
```

O `loader` faz as leituras da loja do pedido, uma por tipo de dado. Na montagem, o valor que o
tema não aceita mais volta ao padrão, a seção que o tema não tem sai, e o id que a loja não
devolve some da página.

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
cobre o formato e os limites de cada campo e de cada página. Quatro regras do validador ficam de
fora, e a API as confere à parte: id de seção repetido na página, a ordem das seções fixas, o
tamanho total do texto rico e o passo de um número quando é decimal ou não parte de um múltiplo
do mínimo. O endereço de imagem é uma aproximação, por expressão regular, do que o validador
aceita.

O repositório é privado por enquanto: instalar pede acesso a ele.
