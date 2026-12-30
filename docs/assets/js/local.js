import { normalize, stamp, brazilDay, amount, eligible, match, read, listPath, itemPath } from "./pncp.js";
const el = (s) => document.getElementById(s),
  money = (v) =>
    v ? Number(v).toLocaleString("pt-BR", { currency: "BRL", style: "currency" }) : "Sem valor público",
  safe = (s) =>
    String(s ?? "")
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;");
let towns = [],
  job;
async function init() {
  try {
    let r = await fetch("./assets/municipios.json");
    towns = (await r.json()).map(([city, id]) => [city, id, normalize(city)]);
  } catch {
    el("city").placeholder = "Não foi possível carregar as cidades";
    el("city").setCustomValidity("Abra pelo site do projeto e recarregue.");
  }
}
const ready = init();
function suggest() {
  let q = normalize(el("city").value);
  el("city").setCustomValidity("");
  el("municipios").replaceChildren(
    ...towns
      .filter((x) => x[2].includes(q))
      .sort((a, b) => Number(b[2].startsWith(q)) - Number(a[2].startsWith(q)))
      .slice(0, 18)
      .map((x) => new Option(x[0], x[0])),
  );
}
el("city").oninput = suggest;
for (let x of document.querySelectorAll(".examples button"))
  x.onclick = () => {
    el("term").value = x.textContent;
    el("city").focus();
  };
function drawCard(b, items, term) {
  let tag =
      { M: "Municipal", E: "Estadual", F: "Federal", D: "Distrital" }[b.orgaoEntidade.esferaId] ||
      "Outro órgão",
    url =
      "https://pncp.gov.br/app/editais/" +
      [b.orgaoEntidade.cnpj, b.anoCompra, b.sequencialCompra].map(encodeURIComponent).join("/");
  let rec = document.createElement("article");
  let detailed = items.filter((i) => match(i.descricao, term));
  rec.innerHTML =
    "<div class=flex><span class=type>" +
    tag +
    "</span><span>Até " +
    new Date(stamp(b.dataEncerramentoProposta)).toLocaleString("pt-BR", {
      timeZone: "America/Sao_Paulo",
      dateStyle: "short",
      timeStyle: "short",
    }) +
    "</span></div><h3>" +
    safe(b.orgaoEntidade.razaoSocial) +
    "</h3><p>" +
    safe(b.objetoCompra) +
    "</p><div class=flex><span>Total estimado do edital <strong>" +
    money(amount(b)) +
    '</strong></span><a href="' +
    safe(url) +
    '" target="_blank" rel="noopener">Ver no PNCP ↗</a></div>' +
    (detailed.length
      ? "<details><summary>Consultar itens (" +
        detailed.length +
        ")</summary>" +
        detailed
          .map((i) => {
            let ref = !i.orcamentoSigiloso && i.valorUnitarioEstimado > 0 ? +i.valorUnitarioEstimado : 0;
            return (
              "<div class=single><p>" +
              safe(i.descricao) +
              "</p><div class=flex><span>" +
              safe(i.quantidade) +
              " " +
              safe(i.unidadeMedida) +
              " · " +
              money(ref) +
              ' por unidade</span><a href="./app.html?demo#price=' +
              ref +
              "&qty=" +
              Number(i.quantidade) +
              '">Calcular lucro →</a></div></div>'
            );
          })
          .join("") +
        "</details>"
      : "<small>Confira as especificações e os preços por item no edital.</small>");
  el("found").append(rec);
}
el("cancelSearch").onclick = () => job?.abort();
el("localForm").onsubmit = async (e) => {
  e.preventDefault();
  await ready;
  let place = normalize(el("city").value),
    c = towns.filter((x) => x[2] === place || normalize(x[0].split(" - ")[0]) === place);
  if (!place || c.length !== 1) {
    suggest();
    el("city").setCustomValidity("Escolha a cidade com a sigla do estado na lista.");
    el("city").reportValidity();
    return;
  }
  job?.abort();
  job = new AbortController();
  const { signal } = job,
    criteria = { city: c[0][1], sector: el("sector").value, max: Number(el("cap").value) },
    term = el("term").value.trim(),
    until = brazilDay(Date.now() + 7 * 86400000),
    found = el("found");
  let checked = 0,
    fail = 0,
    partial = 0,
    hidden = 0,
    processed = new Set();
  el("localResults").hidden = false;
  found.replaceChildren();
  el("cancelSearch").hidden = false;
  const report = (message) => (el("report").textContent = c[0][0] + " · " + message);
  report(
    "Consultando pregões eletrônicos, dispensas e concorrências eletrônicas com prazo nos próximos 7 dias…",
  );
  el("localResults").scrollIntoView();
  async function mode(code) {
    for (let page = 1; page <= 3; page++) {
      try {
        let res = await read(listPath(criteria.city, code, page, until), signal);
        if (!res || !res.data?.length) return;
        for (let b of res.data) {
          if (signal.aborted) return;
          if (!eligible(b, criteria, Date.now()) || processed.has(b.numeroControlePNCP)) continue;
          processed.add(b.numeroControlePNCP);
          checked++;
          let items = [];
          if (checked <= 30) {
            for (let p = 1; p <= 3; p++) {
              try {
                let list = await read(itemPath(b, p), signal);
                if (!Array.isArray(list)) break;
                items.push(...list.filter((i) => i.situacaoCompraItem == 1 && !i.temResultado));
                if (list.length < 50) break;
                if (p === 3) partial++;
              } catch {
                if (signal.aborted) return;
                fail++;
                break;
              }
            }
          } else partial++;
          if (signal.aborted) return;
          if (match(b.objetoCompra, term) || items.some((i) => match(i.descricao, term))) {
            if (!amount(b)) hidden++;
            drawCard(b, items, term);
          }
          report(
            "Buscando… " + checked + " editais examinados e " + found.children.length + " encontrados.",
          );
        }
        if (page >= res.totalPaginas) return;
        if (page === 3) partial++;
      } catch {
        if (!signal.aborted) fail++;
        return;
      }
    }
  }
  await Promise.all([6, 8, 4].map(mode));
  if (job.signal !== signal) return;
  el("cancelSearch").hidden = true;
  let caution = signal.aborted ? "Busca interrompida. " : fail || partial ? "Consulta parcial. " : "";
  report(
    caution +
      (found.children.length
        ? found.children.length + " resultado(s). "
        : fail && !checked
          ? "O PNCP não respondeu a todas as consultas. Tente novamente. "
          : "Nenhum resultado neste recorte. Experimente outro termo ou deixe a atividade em branco. ") +
      checked +
      " editais examinados. " +
      (fail ? fail + " consulta(s) sem resposta. " : "") +
      (criteria.max && hidden ? "Os editais sem valor público foram mantidos. " : "") +
      "Prazos até " +
      until.split("-").reverse().join("/") +
      ".",
  );
};
