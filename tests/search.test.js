import test from "node:test";
import assert from "node:assert/strict";
import { eligible, match, listPath, amount } from "../docs/assets/js/pncp.js";
const now = Date.parse("2026-12-30T14:00:00Z");
const b = {
  situacaoCompraId: 1,
  unidadeOrgao: { codigoIbge: "3549904" },
  orgaoEntidade: { esferaId: "M" },
  dataAberturaProposta: "2026-12-10T09:00:00",
  dataEncerramentoProposta: "2026-12-30T11:01:00",
  valorTotalEstimado: 150000,
};
const location = { city: 3549904, sector: "M" };
test("Município e tamanho da compra são filtros independentes", () => {
  assert.ok(eligible(b, location, now));
  assert.ok(!eligible(b, { ...location, max: 10000 }, now));
  assert.ok(!eligible(b, { ...location, sector: "E" }, now));
  assert.ok(!eligible(b, { ...location, city: 3550308 }, now));
});
test("Sem orçamento público não significa preço zero", () => {
  let hidden = { ...b, indicadorOrcamentoSigiloso: true };
  assert.equal(amount(hidden), null);
  assert.ok(eligible(hidden, { ...location, max: 10 }, now));
});
test("Exclui prazo encerrado, abertura futura e revogação", () => {
  assert.ok(!eligible(b, location, now + 60000));
  assert.ok(!eligible({ ...b, situacaoCompraId: 2 }, location, now));
  assert.ok(!eligible({ ...b, dataAberturaProposta: "2027-01-02T09:00:00" }, location, now));
});
test("Busca por palavras, acentos e variações simples", () => {
  assert.ok(match("Aquisição de CAFÉ torrado", "cafe"));
  assert.ok(match("Papéis A4", "papel a4"));
  assert.ok(match("Serviços de pintura", "pintura"));
  assert.ok(!match("Papéis A3", "papel A4"));
  assert.ok(match("Limpeza", ""));
});
test("Pedidos enviados ao PNCP usam código IBGE e data sem separadores", () =>
  assert.match(listPath(3549904, 6, 1, "2027-01-06"), /dataFinal=20270106&codigoMunicipioIbge=3549904/));
