# storefront-core

O núcleo das lojas da Yampi e o kit para desenvolver temas. A plataforma roda o núcleo na
borda: ele resolve a rota, lê os dados da loja e monta o modelo da página; o tema recebe esse
modelo e só desenha. O [README](README.md) diz como usar o pacote; este arquivo, como trabalhar
nele.

## Onde fica cada coisa

- `src/model.ts`: o contrato entre a plataforma e o tema, com o modelo de cada página.
- `src/routes.ts`: as rotas da loja, com os testes em `routes.test.ts`.
- `src/redirects.ts`: as páginas que consultam os redirecionamentos do lojista e a chave e a tag
  de cada caminho, as mesmas para quem lê e para quem grava.
- `src/theme.ts`: o contrato do tema: manifesto, campos, seções, modelos de página, presets e a
  configuração de cada loja.
- `src/validate.ts`: as regras desse contrato, as mesmas no CLI, na CI do tema e na plataforma.
- `src/assemble.ts`: a montagem das seções de uma página: os valores da loja sobre os padrões do
  tema, e os dados da loja lidos de uma vez por tipo.
- `src/pixels.ts`: os pixels do lojista, o GTM e o GA4 da Yampi, o Ana e as meta tags do Konduto,
  em funções puras: o que cada serviço recebe em cada página, na adição e na remoção de um item e
  na ida ao checkout.
- `src/browser.ts`: o script da plataforma no navegador, com a sessão, as UTMs nas chamadas ao
  carrinho do checkout, a observação das adições, das remoções e da ida ao checkout e os serviços
  de fora, que só entram depois que a página carrega.
- `src/schema.ts`: o JSON Schema, gerado do tema, que a plataforma usa para conferir a
  configuração de uma loja. O `ajv` só entra nos testes, para provar que o schema aceita e recusa
  o mesmo que o validador.
- `src/build.ts` e `bin/storefront-core-build.js`: o build do tema, no Node: o Worker, as ilhas, o
  contrato, o schema e o manifesto.
- `src/sections.ts`: as props de uma seção e o registro das seções, que o build troca pelo de
  `sections/*/index.tsx` do tema.
- `src/listing.ts`: a troca da listagem sem recarregar a página, no navegador.
- `src/kit.ts`: as seções do kit de conversão da landing page, que o núcleo põe no contrato do tema
  com `templates/landing.json`.
- `src/fixtures.test.ts`: o tema e a loja de exemplo dos testes.
- `@useyampi/store-components`: os tipos dos dados da Yampi que o contrato usa.

## Regras

1. **O repositório é público, e também os PRs, as issues e os comentários.** Nada de credencial,
   conta, zona, endereço interno, link para repositório privado ou detalhe de como os sistemas da
   Yampi funcionam por dentro: isso fica com a plataforma. Falha de segurança vai pelo reporte
   privado do GitHub (Security > Report a vulnerability), nunca por issue ou PR.
2. **O modelo da página só leva dado público.** O mesmo HTML serve a qualquer visitante e vai
   para o cache. Cliente, sacola e sessão chegam no navegador, pelos scripts da plataforma.
3. **O contrato tem versão.** `MODEL_VERSION` só sobe numa mudança que quebra temas
   publicados: tirar ou renomear um campo, ou mudar o tipo dele. Campo novo e opcional não sobe
   a versão.
4. **Do store-components, só os tipos de `lib/`.** Importar um componente traria React e Next
   para o núcleo. Um tipo que só existe num componente é redefinido aqui, com a mesma forma.
5. **Nenhuma dependência sem necessidade.**
6. **As URLs das lojas não mudam.** Uma rota trocada quebra links salvos e o que os buscadores
   já indexaram.
7. **O contrato do tema é JSON.** A plataforma lê o tema sem executar o código dele, e o schema
   só aceita texto puro. O texto rico também é JSON, nunca HTML: o tema o desenha com React, que
   escapa o texto.
8. **A loja vem do domínio do pedido, nunca da configuração.** Tema e configuração só trazem
   ids. O loader que a plataforma passa a `assemble` já é da loja do pedido e só devolve o que é
   dela, e o núcleo só aproveita o que pediu e voltou.
9. **A montagem não derruba a página.** Valor que o tema não aceita volta ao padrão; seção, id ou
   dado que não vale sai da página.
10. **O `configSchema` acompanha o validador.** A plataforma confere com ele a configuração que o
    editor grava: regra nova no validador entra também no schema. Ficam fora dele, e a plataforma
    as confere à parte: id de seção repetido, a ordem das seções fixas, o tamanho total do texto
    rico e o passo de um número quando é decimal ou não parte de um múltiplo do mínimo. O endereço
    de imagem é uma aproximação, por expressão regular, do que o validador aceita.
11. **O `yampi_cart_token` e o `yampi_session` são os mesmos no carrinho do store-components.** A
    sessão do Ana é o token do carrinho e, antes dele, o id em `yampi_session`, que o carrinho
    adota ao nascer só se tiver a forma do token dele: 40 dígitos hexadecimais.

## Código, comentários e commits

- Identificadores e commits em inglês; comentários e textos em português.
- Comente o porquê que não é óbvio, não o que o nome já diz.
- Atalho deliberado leva `ponytail:`, com o limite dele e o caminho para ampliar.
- O mínimo que resolve: sem abstração para um uso só.
- Um assunto por commit. A primeira linha é curta e no imperativo ("Add…", "Trim…"); o corpo
  diz o que mudou e por quê.

## Pull requests

- Ninguém faz commit direto na `main`, que é protegida: toda mudança entra por um branch e um
  pull request, e o merge fica com quem revisa.
- A descrição é objetiva e cabe em uma tela: o que muda, um item por linha; por quê, só quando
  o motivo não está no próprio item; o que quem usa precisa trocar; e como foi conferido.

## Antes de dar por pronto

- `npm run typecheck` e `npm test`.
