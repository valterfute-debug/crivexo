export const normalize = (value) =>
  String(value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
export const stamp = (s) => Date.parse(/(?:Z|[+-]\d\d:\d\d)$/.test(s) ? s : s + "-03:00");
export const brazilDay = (ms) =>
  new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Sao_Paulo" }).format(ms);
export const amount = (b) =>
  !b.indicadorOrcamentoSigiloso && +b.valorTotalEstimado > 0 ? +b.valorTotalEstimado : null;
export function eligible(b, { city, sector, max }, now) {
  return (
    b.situacaoCompraId == 1 &&
    stamp(b.dataAberturaProposta) <= now &&
    stamp(b.dataEncerramentoProposta) > now &&
    String(b.unidadeOrgao?.codigoIbge) === String(city) &&
    (!sector || sector === b.orgaoEntidade?.esferaId) &&
    (!max || !amount(b) || amount(b) <= max)
  );
}
export function match(name, term) {
  const stem = (w) =>
    w.length > 4
      ? w
          .replace(/^papeis$/, "papel")
          .replace(/oes$/, "ao")
          .replace(/ais$/, "al")
          .replace(/eis$/, "el")
          .replace(/s$/, "")
      : w;
  let words = normalize(name).split(" ").map(stem);
  return normalize(term)
    .split(" ")
    .filter((w) => w && !["da", "de", "do", "e", "para"].includes(w))
    .every((w) => words.includes(stem(w)));
}
export async function read(path, signal) {
  for (const host of ["www.pncp.gov.br", "pncp.gov.br"]) {
    try {
      const r = await fetch("https://" + host + "/api/" + path, {
        credentials: "omit",
        signal: AbortSignal.any([signal, AbortSignal.timeout(50000)]),
      });
      if (r.status === 204) return null;
      if (r.ok) return await r.json();
      if (r.status === 429) break;
    } catch (e) {
      if (signal.aborted) throw e;
    }
  }
  throw Error("Consulta indisponível");
}
export function listPath(city, mode, page, end) {
  return (
    "consulta/v1/contratacoes/proposta?dataFinal=" +
    end.replaceAll("-", "") +
    "&codigoMunicipioIbge=" +
    city +
    "&codigoModalidadeContratacao=" +
    mode +
    "&pagina=" +
    page +
    "&tamanhoPagina=50"
  );
}
export function itemPath(b, page) {
  return (
    "pncp/v1/orgaos/" +
    b.orgaoEntidade.cnpj +
    "/compras/" +
    b.anoCompra +
    "/" +
    b.sequencialCompra +
    "/itens?pagina=" +
    page +
    "&tamanhoPagina=50"
  );
}
