# Crivexo

Encontre compras públicas na sua região e estime quanto sobra depois dos custos de cada proposta.

[Consultar o PNCP](https://pncp.gov.br/) · [Código da demonstração](docs/) · [Servidor opcional](server/)

## Primeiro uso

1. Escolha a cidade do órgão comprador. Experimente “pintura” ou deixe a atividade em branco para explorar a cidade.
2. Se quiser, filtre por esfera e pelo valor total estimado da compra. Uma licitação municipal pode reunir vários lotes de alto valor.
3. Confira no edital o endereço de entrega, a unidade, as exigências e se é possível concorrer por item.
4. Simule um lance com seus custos, frete e impostos. O preço de referência pode ser diferente do preço vencedor.
5. Abra o painel para comparar lances, importar um catálogo, analisar um edital e acompanhar prazos e resultados.

A demonstração começa vazia e funciona sem conta. Os dados da sessão podem se perder ao recarregar. Use dados de teste. A Crivexo não envia propostas.

## Cobertura da busca municipal

A consulta usa códigos de municípios do IBGE e dados públicos do [PNCP](https://www.gov.br/pncp/pt-br). Considera pregões eletrônicos, dispensas e concorrências eletrônicas com propostas abertas e encerramento nos próximos sete dias, no horário de Brasília.

Para limitar as requisições, cada modalidade retorna até três páginas de 50 registros. A busca lê até 150 itens de cada um dos primeiros 30 editais elegíveis. Depois disso, compara apenas o objeto da compra. Preços ocultos, descrição incompleta ou indisponibilidade da API podem limitar a análise. Confirme o prazo e as condições na fonte oficial.

## Desenvolvimento

Use Node.js 22 ou superior e Python 3. A demonstração já inclui as bibliotecas de navegador.

```sh
npm test
npm start
```

Abra http://127.0.0.1:8000/ com acesso à internet para consultar o PNCP. Os testes em tests/ verificam filtros e cálculos sem depender da rede.

## Publicação

Para demonstrar o projeto no GitHub Pages, selecione **Settings → Pages → Deploy from a branch → main → /docs → Save**. Endereço previsto em https://valterfute-debug.github.io/crivexo/.

Somente docs/ é servido pelo Pages. As licenças das fontes e das bibliotecas ficam junto aos arquivos em docs/assets/fonts, docs/assets/vendor e server. O login e o armazenamento por conta dependem de um servidor separado.
