# storefront-core

O núcleo das lojas da Yampi e o kit para desenvolver temas. A plataforma roda o núcleo na
borda: ele resolve a rota, lê os dados da loja nas APIs da Yampi e monta o modelo da página. O
tema recebe esse modelo e só desenha as seções.

Em construção. Por enquanto, o pacote tem o contrato do modelo de página, as rotas da loja, a
regra dos redirecionamentos e o contrato do tema, com o validador.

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

```

O repositório é privado por enquanto: instalar pede acesso a ele.
