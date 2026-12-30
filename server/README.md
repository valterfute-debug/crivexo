# Servidor opcional

Este diretório contém o Worker, o esquema D1 e a integração com Google Identity Services. O GitHub Pages executa apenas a demonstração.

1. Na raiz do repositório, execute `node server/build.mjs` para gerar dist/ com o modo conectado.
2. Crie um banco D1 de teste chamado crivexo. Copie wrangler.example.json para wrangler.json nesta pasta e substitua database_id pelo identificador do banco.
3. Crie um cliente OAuth Web no Google, autorize a origem exata do Worker e informe o ID público em GOOGLE_CLIENT_ID. Mantenha credenciais privadas fora do repositório.
4. Com Wrangler autenticado, execute nesta pasta, usando o banco de teste vazio, `npx wrangler d1 execute crivexo --remote --file=schema.sql` e depois `npx wrangler deploy`.
5. Antes de cadastrar clientes, valide login, encerramento de sessão, persistência e isolamento entre duas contas de teste. Revise limites de uso e política de retenção.

Repita o build após alterar docs/. Não publique dist/ no Pages.
