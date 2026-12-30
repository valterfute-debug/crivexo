const $ = (id) => document.getElementById(id),
  val = (id) => $(id).value.trim(),
  esc = (s) => String(s).replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;"),
  money = (n) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" }),
  norm = (s) =>
    String(s)
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/(\d),(\d)/g, "$1.$2")
      .replace(/1920\s*x\s*1080|full\s*hd|\bfhd\b/g, "fullhd")
      .replace(/[^a-z0-9.]+/g, " ")
      .trim(),
  num = (x) =>
    Number(
      String(x)
        .replace(/R\$|\s/gi, "")
        .replace(/\.(?=\d{3}(?:\D|$))/g, "")
        .replace(",", "."),
    );
let rows = [],
  chunks = [],
  selected = null,
  sample = false,
  example = false;
const heads = ["Fornecedor", "Produto ou serviço", "Descrição", "Preço", "Capacidade"],
  exampleRows = [];
$("manual").innerHTML = heads.map((x, i) => "<label>" + x + "<input id=m" + i + "></label>").join("");
$("costs").innerHTML = [
  "Deduções (%)",
  "Frete por unidade (R$)",
  "Outros por unidade (R$)",
  "Custo fixo total (R$)",
  "Margem alvo (%)",
]
  .map((x, i) => "<label>" + x + "<input required min=0 type=number step=.01 id=c" + i + "></label>")
  .join("");
function costs(a) {
  a.forEach((v, i) => ($("c" + i).value = v));
}
function resetAll() {
  clearRadar();
  example = sample = false;
  rows = [];
  chunks = [];
  costs([0, 0, 0, 0, 8]);
  $("parts").innerHTML = "<option>Preenchimento manual</option>";
  for (let id of ["name", "q", "v", "terms", "raw", "m0", "m1", "m2", "m3", "m4"]) $(id).value = "";
  $("note").textContent = $("error").textContent = "";
  render();
}

function extract() {
  example = false;
  let t = val("raw");
  chunks = t.split(/(?=\bitem\s*(?:n[º°.]?\s*)?\d+\b)/i).filter((x) => x.trim());
  if (!chunks.length) chunks = [""];
  $("parts").innerHTML = chunks
    .map((s, i) => '<option value="' + i + '">' + esc(s.slice(0, 115)) + "</option>")
    .join("");
  choose();
}
function choose() {
  let s = chunks[+$("parts").value] || "",
    q =
      s.match(/(?:quantidade|qtd[e]?|quant)\.?\s*(?:total|estimada)?\s*[:=-]?\s*([\d.]+)/i) ||
      s.match(/([\d.]+)\s*(?:unidades|unid\b)/i),
    v = s.match(/(?:unit[áa]rio|por unidade)\s*(?:estimado|máximo)?\s*[:=-]?\s*(?:R\$\s*)?([\d.,]+)/i);
  $("name").value = s.split("\n")[0].slice(0, 100);
  $("q").value = q ? num(q[1]) : "";
  $("v").value = v ? num(v[1]) : "";
  $("terms").value = [
    ...new Set(
      s
        .slice(0, 1800)
        .match(
          /\b(?:monitor|notebook|teclado|mouse|impressora|desktop|ssd|ips|hdmi|displayport|full hd|wifi|ddr[45]|\d+ meses|\d+ ?gb)\b/gi,
        ) || [],
    ),
  ].join(", ");
  $("note").textContent = s
    ? "Confira as sugestões no trecho selecionado. Campos ausentes exigem preenchimento manual."
    : "Sem texto legível. Cole o trecho ou preencha manualmente.";
  render();
}
function parseCSV(s) {
  let d = [";", ",", "\t"].sort(
      (a, b) => s.split("\n")[0].split(b).length - s.split("\n")[0].split(a).length,
    )[0],
    a = [],
    r = [],
    x = "",
    quote = false;
  for (let i = 0; i <= s.length; i++) {
    let c = s[i] ?? "\n";
    if (c === '"') {
      if (quote && s[i + 1] === '"') {
        x += c;
        i++;
      } else quote = !quote;
    } else if (!quote && (c === d || c === "\n")) {
      r.push(x.trim());
      x = "";
      if (c === "\n") {
        a.push(r);
        r = [];
      }
    } else x += c;
  }
  return a;
}
function validate(r) {
  let [f, p, s, c, e] = r.map((x) => String(x ?? "").trim());
  if (
    !f ||
    !p ||
    !(num(c) > 0) ||
    !isFinite(num(c)) ||
    (e && (!Number.isSafeInteger(num(e)) || num(e) < 0))
  )
    throw Error("Confira fornecedor, produto, preço e estoque.");
  return [f, p, s, num(c), e ? num(e) : null];
}
function insert(a) {
  if (sample) {
    rows = [];
    if (example) {
      example = false;
      for (let el of ["raw", "q", "v", "terms", "name"]) $(el).value = "";
      chunks = [];
      $("parts").innerHTML = "";
    }
  }
  sample = false;
  rows.push(...a);
  selected = null;
  render();
  navigate(0);
  if (company) saveCloud();
  scan();
}
function add() {
  try {
    insert([validate(heads.map((_, i) => val("m" + i)))]);
    heads.forEach((_, i) => ($("m" + i).value = ""));
  } catch (e) {
    $("error").textContent = e.message;
  }
}
function download() {
  let a = document.createElement("a");
  a.href = URL.createObjectURL(
    new Blob(
      [
        "\ufeff" +
          [heads, ...exampleRows]
            .map((r) => r.map((x) => (typeof x === "number" ? String(x).replace(".", ",") : x)).join(";"))
            .join("\r\n"),
      ],
      { type: "text/csv" },
    ),
  );
  a.download = "Crivexo_modelo.csv";
  a.click();
}

$("doc").onchange = async function () {
  let docOwner = company;
  let f = this.files[0];
  if (!f) return;
  this.value = "";
  $("error").textContent = "Lendo edital…";
  try {
    let t = "";
    if (/pdf$/i.test(f.name)) {
      let pdf = await import("../vendor/pdf.mjs");
      pdf.GlobalWorkerOptions.workerSrc = new URL("./assets/vendor/pdf.worker.mjs", document.baseURI).href;
      let doc = await pdf.getDocument({ data: await f.arrayBuffer(), isEvalSupported: false }).promise;
      for (let i = 1; i <= doc.numPages; i++) {
        let page = await doc.getPage(i);
        t +=
          (await page.getTextContent()).items.map((x) => x.str + (x.hasEOL ? "\n" : " ")).join("") + "\n";
      }
      await doc.destroy();
    } else t = await f.text();
    if (company !== docOwner || saving) return;
    $("raw").value = t;
    extract();
    $("paste").open = true;
  } catch (e) {
    console.log(e.message);
    $("error").textContent = "Falha ao abrir. A análise anterior foi mantida. Cole o texto do edital.";
  }
};
$("cat").onchange = async function () {
  let importOwner = company;
  let files = [...this.files];
  this.value = "";
  if (!files.length) return;
  let all = [];
  $("error").textContent = "Lendo catálogo…";
  try {
    for (let f of files) {
      let a = [];
      if (/xlsx$/i.test(f.name)) {
        if (!window.ExcelJS)
          await new Promise((ok, no) => {
            let s = document.createElement("script");
            s.src = "./assets/vendor/excel.js";
            s.onload = ok;
            s.onerror = no;
            document.head.append(s);
          });
        let w = new ExcelJS.Workbook();
        await w.xlsx.load(await f.arrayBuffer());
        w.worksheets[0].eachRow((r) =>
          a.push(Array.from({ length: r.cellCount }, (_, i) => r.getCell(i + 1).text)),
        );
      } else {
        let t = await f.text();
        if (t.includes("�")) t = new TextDecoder("windows-1252").decode(await f.arrayBuffer());
        a = parseCSV(t);
      }
      let h = (a.shift() || []).map(norm),
        idx = [
          ["fornecedor", "distribuidor", "empresa"],
          ["produto", "servico", "produto ou servico", "item", "modelo", "nome", "sku"],
          ["descricao", "especificacoes", "ficha tecnica"],
          ["preco", "valor", "custo", "preco unitario", "preco r", "custo unitario"],
          ["estoque", "capacidade", "saldo", "quantidade", "qtd"],
        ].map((opts) => h.findIndex((x) => opts.includes(x)));
      if (idx[1] < 0 || idx[3] < 0) throw Error("Use cabeçalhos Produto e Preço conforme o modelo CSV.");
      a.forEach((r, i) => {
        if (!r.some((x) => String(x).trim())) return;
        let v = idx.map((j) => r[j] ?? "");
        if (idx[0] < 0) v[0] = f.name;
        try {
          all.push(validate(v));
        } catch (e) {
          throw Error(f.name + " • linha " + (i + 2) + " — " + e.message);
        }
      });
    }
    if (!all.length) throw Error("Planilha vazia.");
    if (importOwner !== company || saving)
      return flash("Importação cancelada. Confira a empresa selecionada.");
    insert(all);
  } catch (e) {
    $("error").textContent = "Importação cancelada. " + (e.message || "Confira o formato.");
  }
};
function render() {
  queueMicrotask(draw);
  $("error").textContent = "";
  $("mode").textContent =
    (example ? "Senado • cenário adaptado e custos simulados" : "Análise por item") +
    (sample ? " • ofertas fictícias" : " • dados locais");
  $("info").textContent = rows.length + " ofertas carregadas" + (sample ? " • dados fictícios" : "");
  for (let x of ["table", "metrics", "detail", "decision"]) $(x).innerHTML = "";
  let [q, v, d, f, k, h, m] = ["q", "v", "c0", "c1", "c2", "c3", "c4"].map((id) => $(id).valueAsNumber);
  if (
    ![...document.querySelectorAll("input[type=number]")].every((x) => x.checkValidity()) ||
    d + m >= 100
  ) {
    $("decision").textContent =
      "Informe quantidade, lance e custos válidos. Deduções e meta devem somar menos de 100%.";
    return;
  }
  let b = v * (1 - d / 100) - k - f - h / q,
    limit = b - (v * m) / 100,
    req = val("terms")
      .split(/[,;]+/)
      .map((s) => s.trim())
      .filter((s) => norm(s)),
    floor = (n) => money(Math.floor(n * 100 + 1e-7) / 100);
  let a = rows
    .map((r) => {
      let [supplier, p, s, c, e] = r,
        t = " " + norm(p + " " + s) + " ",
        miss = req.filter((x) => !t.includes(" " + norm(x) + " ")),
        profit = (b - c) * q,
        margin = (profit / (q * v)) * 100,
        why = [
          !req.length ? "Defina requisitos" : "",
          miss.length ? "Falta evidência de " + miss.join(", ") : "",
          e === null
            ? "Estoque pendente"
            : e < q
              ? (q - e === 1 ? "Falta " : "Faltam ") + (q - e) + " un."
              : "",
          profit < -1e-7 ? "Prejuízo" : c > limit + 1e-8 ? "Abaixo da meta" : "",
        ].filter(Boolean);
      return { r, profit, margin, why };
    })
    .sort((x, y) => x.why.length - y.why.length || y.profit - x.profit);
  let ok = a.filter((x) => !x.why.length),
    pick = a.find((x) => x.r === selected) || a[0];
  $("metrics").innerHTML = [
    ["Receita projetada", money(q * v)],
    ["Compra máxima por unidade", limit < 0 ? "Meta inviável" : floor(limit)],
    ["Equilíbrio por unidade", floor(b)],
    ["Para validar", ok.length + " de " + a.length],
  ]
    .map(([l, n]) => "<div><small>" + l + "</small><b>" + n + "</b></div>")
    .join("");
  $("decision").textContent = !a.length
    ? "Importe uma planilha ou inclua uma oferta."
    : ok.length
      ? "Priorize a conferência de " +
        ok[0].r[1] +
        " • " +
        ok[0].r[0] +
        ". Confirme a ficha técnica e peça reserva do estoque."
      : "Nenhuma oferta passou por todos os filtros. Confira os motivos abaixo.";
  $("table").innerHTML = a
    .map(
      ({ r, profit, margin, why }, i) =>
        '<tr class="' +
        (pick.r === r ? "active" : "") +
        '"><td><button data-i="' +
        i +
        '">' +
        esc(r[1]) +
        "</button><br>" +
        esc(r[0]) +
        "<td>" +
        money(r[3]) +
        "<td>" +
        (r[4] ?? "—") +
        "<td>" +
        margin.toFixed(2).replace(".", ",") +
        "%<td>" +
        money(profit) +
        '<td><em class="' +
        (why.length ? "bad" : "") +
        '">' +
        esc(why.join(" • ") || "Validar ficha") +
        "</em></tr>",
    )
    .join("");
  $("table").onclick = (e) => {
    if (e.target.dataset.i != null) {
      selected = a[e.target.dataset.i].r;
      render();
    }
  };
  if (pick) {
    let [supplier, p, s, c] = pick.r;
    $("detail").innerHTML =
      "<b>" +
      esc(p) +
      " · " +
      esc(supplier) +
      "</b>" +
      esc(s) +
      "<p>Receita " +
      money(q * v) +
      " − mercadoria " +
      money(c * q) +
      " − deduções " +
      money((v * q * d) / 100) +
      " − frete e outros " +
      money((f + k) * q) +
      " − fixo " +
      money(h) +
      ' = <strong style="font-size:16px">' +
      money(pick.profit) +
      "</strong></p>Lance mínimo por unidade para a meta <em>" +
      money(Math.ceil(((c + k + f + h / q) / (1 - (d + m) / 100)) * 100 - 1e-7) / 100) +
      "</em>";
  }
}
document.querySelectorAll("input[type=number],#terms").forEach(
  (x) =>
    (x.oninput = () => {
      selected = null;
      render();
    }),
);
const archive = [];
let bids = [],
  run = 0,
  controller,
  stats = "",
  past = false,
  nextPage = 1,
  signature = "",
  results = [],
  show = 25,
  override = new Map();
const brdate = (t) => new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Sao_Paulo" }).format(t),
  stamp = (s) => Date.parse(s && /Z|[+-]\d\d:\d\d$/.test(s) ? s : s + "-03:00"),
  fmt = (s) =>
    new Date(stamp(s)).toLocaleString("pt-BR", {
      timeZone: "America/Sao_Paulo",
      dateStyle: "short",
      timeStyle: "short",
    });
$("end").value = brdate(Date.now() + 2 * 86400000);
for (let u of "AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO".split(" "))
  $("uf").add(new Option(u, u));
const ignore = new Set(
  "para com dos das por uma sem tipo unidade unidades novo nova marca modelo cor preto branco material materiais produto produtos servico servicos fornecimento contratacao empresa especializada aquisicao compra registro preco precos eventual equipamento equipamentos conforme uso geral quantidade capacidade incluindo diversos descricao atendendo sobre outros outras pelo pela esta esse itens item sendo medidas cada pacote caixa lote ".split(
    " ",
  ),
);
const alias = {
  monitores: "monitor",
  computadores: "computador",
  ventiladores: "ventilador",
  condicionadores: "condicionador",
  limpezas: "limpeza",
  higienizacao: "limpeza",
  manutencoes: "manutencao",
  reparos: "manutencao",
  conserto: "manutencao",
  instalacoes: "instalacao",
  aluguel: "locacao",
  alugueis: "locacao",
  locacoes: "locacao",
  refeicoes: "refeicao",
  marmitex: "marmita",
  portateis: "portatil",
  faciais: "facial",
  pinturas: "pintura",
  celulares: "celular",
  imoveis: "imovel",
};
const words = (s) =>
  norm(s)
    .replace(/\b(?:computador(?:es)? portat(?:il|eis)|laptops?)\b/g, "notebook")
    .replace(/\b(?:ar condicionado[s]?|condicionador(?:es)? de ar)\b/g, "climatizadorac")
    .replace(/\btelefon(?:e|es) celular(?:es)?\b/g, "celular")
    .replace(/\bsmartphones?\b/g, "celular")
    .replace(/\b(?:mao de obra|prestacao de servicos?)\b/g, " ")
    .replace(/\b(\d+)\s*(kg|ml|mm|cm|gb|mg|litros?|volts?)\b/g, "$1$2")
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length > 2 && !ignore.has(w) && !/^\d+$/.test(w))
    .map((w) => alias[w] || w.replace(/([aoeiu])s$/, "$1"));
const ops = new Set([
  "instalacao",
  "locacao",
  "manutencao",
  "limpeza",
  "pintura",
  "consultoria",
  "vigilancia",
  "transporte",
  "treinamento",
  "reforma",
  "construcao",
  "jardinagem",
  "lavagem",
  "calibracao",
  "coleta",
  "dedetizacao",
]);
const weak = new Set(
  "industrial profissional escritorio digital multifuncional eletrico hospitalar preventivo preventiva corretiva corretivo escolar integral predial atendimento tecnico tecnica descartavel manual colorido original comum simples sistema alta pequeno grande especificacao automatico automatica personalizado personalizada completo domestico protecao alimentos".split(
    " ",
  ),
);
function indexCatalog() {
  let m = new Map();
  for (let r of rows)
    for (let k of new Set(words(r[1] + " " + r[2]))) {
      if (!m.has(k)) m.set(k, []);
      m.get(k).push(r);
    }
  return m;
}
function compareItem(n, a, text, kind) {
  let name = words(n),
    all = new Set(words(n + " " + a)),
    target = words(text),
    hits = [...new Set(target.filter((x) => all.has(x)))],
    strong = hits.filter((x) => !weak.has(x) && !/^\d/.test(x)),
    head = name.find((x) => !weak.has(x) && !/^\d/.test(x)),
    service = name.find((x) => ops.has(x)),
    want = target.slice(0, 7).find((x) => ops.has(x)),
    warnings = [];
  let accessories = [
    "toner",
    "cartucho",
    "suporte",
    "capa",
    "cabo",
    "refil",
    "adaptador",
    "filtro",
    "carregador",
    "bateria",
    "peca",
    "resistencia",
    "reparo",
    "tinta",
    "lamina",
    "fonte",
    "correia",
  ];
  if (accessories.includes(target[0]) && !name.includes(target[0])) return null;
  if (accessories.includes(head) && !target.includes(head)) return null;
  if (!strong.length || (!strong.some((x) => name.includes(x)) && strong.length < 2)) return null;
  if (kind === "M" && service && !(service === "limpeza" && head !== service)) return null;
  if (kind === "S" && want && !name.includes(want) && !all.has(want)) return null;
  if (service && want && service !== want && !name.includes(want)) return null;
  if (
    service &&
    name.some((x) => !ops.has(x) && !weak.has(x)) &&
    !strong.some((x) => !ops.has(x) && name.includes(x))
  )
    return null;
  if (head && !strong.includes(head) && !service && strong.length < 2) return null;
  if (kind === "S" && !service) warnings.push("Confirmar escopo do serviço");
  if (service && kind !== "S" && !want) return null;
  if (!strong.includes(head) || strong.length === 1) warnings.push("Conferir descrição completa");
  let sizes = (s) =>
    norm(s)
      .match(/\b\d+(?:\.\d+)?\s*(?:kg|mg|ml|mm|cm|gb|litros?|volts?|v|g|l)\b/g)
      ?.map((x) =>
        x
          .replace(/\s/g, "")
          .replace(/litros?$/, "l")
          .replace(/volts?$/, "v"),
      ) || [];
  let have = sizes(n + " " + a),
    need = sizes(text).filter((x) => !have.includes(x));
  if (need.length)
    warnings.push("Verificar medida ou capacidade " + [...new Set(need)].slice(0, 4).join(", "));
  return { hits, warnings };
}

function openBid(b) {
  return (
    +b.situacaoCompraId === 1 &&
    stamp(b.dataAberturaProposta) <= Date.now() &&
    stamp(b.dataEncerramentoProposta) > Date.now()
  );
}
function stopScan() {
  run++;
  controller?.abort();
  $("status").textContent = "Busca interrompida. " + stats;
}
function clearRadar() {
  results = [];
  stopScan();
  bids = [];
  stats = "";
  past = false;
  override.clear();
  $("more").hidden = true;
  $("status").textContent = "";
  paint();
}

async function api(path, signal) {
  for (let base of ["https://www.pncp.gov.br/api/", "https://pncp.gov.br/api/"]) {
    try {
      let r = await fetch(base + path, {
        signal: AbortSignal.any([signal, AbortSignal.timeout(22000)]),
        credentials: "omit",
      });
      if (r.status === 204) return [];
      if (r.ok) return await r.json();
      if (r.status === 429) break;
    } catch (e) {
      if (signal.aborted) throw e;
    }
  }
  throw Error("PNCP indisponível ou consulta recusada. Tente novamente ou reduza o período.");
}
async function scan(more = false) {
  $("runBtn").classList.add("busy");
  $("runBtn").setAttribute("aria-busy", "true");
  let active = (scan.seq = (scan.seq || 0) + 1);
  $("stop").hidden = false;
  try {
    await execute(more);
  } finally {
    if (active === scan.seq) {
      $("stop").hidden = true;
      $("runBtn").classList.remove("busy");
      $("runBtn").removeAttribute("aria-busy");
    }
  }
}
async function execute(more = false) {
  if (!rows.length) {
    $("status").textContent = "Adicione produtos ou serviços em Catálogo para começar.";
    return;
  }
  let sig = ["end", "mod", "uf", "depth", "extra"].map(val).join("|");
  if (!more || sig !== signature) {
    clearRadar();
    signature = sig;
    nextPage = 1;
  }
  if (!val("end") || val("end") < brdate(Date.now())) {
    $("status").textContent = "Escolha uma data de hoje em diante.";
    return;
  }
  controller?.abort();
  let id = ++run;
  controller = new AbortController();
  let signal = controller.signal,
    idx = indexCatalog(),
    fails = 0,
    seen = 0,
    opened = 0,
    checked = 0,
    limit = nextPage + Number(val("pages")),
    total = Infinity,
    cut = 0;
  $("more").hidden = true;
  show = 25;
  function progress(label) {
    stats =
      seen +
      " registros nesta busca · " +
      opened +
      " abertos · " +
      checked +
      " compras detalhadas · " +
      fails +
      " falhas · " +
      cut +
      " no limite de itens.";
    $("status").textContent = label + " " + stats;
  }
  try {
    for (; nextPage < limit && nextPage <= total; nextPage++) {
      progress("Consultando página " + nextPage + "…");
      let data = await api(
        "consulta/v1/contratacoes/proposta?dataFinal=" +
          val("end").replaceAll("-", "") +
          (val("mod") ? "&codigoModalidadeContratacao=" + val("mod") : "") +
          (val("uf") ? "&uf=" + val("uf") : "") +
          "&pagina=" +
          nextPage +
          "&tamanhoPagina=50",
        signal,
      );
      if (id !== run) return;
      if (Array.isArray(data) && !data.length) {
        total = 0;
        break;
      }
      if (!Array.isArray(data.data)) throw Error("Resposta inesperada do PNCP.");
      total = data.totalPaginas || 0;
      seen += data.data.length;
      let list = data.data.filter(
        (b) => openBid(b) && brdate(stamp(b.dataEncerramentoProposta)) <= val("end"),
      );
      opened += list.length;
      let queue = list.filter((b) => {
        let t = b.objetoCompra || "";
        return (
          val("depth") === "all" ||
          words(t).some((w) => idx.has(w)) ||
          val("extra")
            .split(",")
            .some((x) => norm(x) && norm(t).includes(norm(x)))
        );
      });
      async function worker() {
        while (queue.length && id === run) {
          let b = queue.shift(),
            cn = b.orgaoEntidade.cnpj,
            items = [];
          try {
            for (let p = 1; p <= 10; p++) {
              let arr = await api(
                "pncp/v1/orgaos/" +
                  cn +
                  "/compras/" +
                  b.anoCompra +
                  "/" +
                  b.sequencialCompra +
                  "/itens?pagina=" +
                  p +
                  "&tamanhoPagina=50",
                signal,
              );
              if (id !== run) return;
              if (!Array.isArray(arr)) throw Error();
              items.push(...arr);
              if (arr.length < 50) break;
              if (p === 10) cut++;
            }
            checked++;
          } catch (e) {
            if (id !== run) return;
            fails++;
          }
          if (items.length && !bids.some((x) => x.b.numeroControlePNCP === b.numeroControlePNCP))
            bids.push({ b, items });
          progress("Página " + nextPage + " de " + total + "…");
        }
      }
      await Promise.all([worker(), worker()]);
      if (id !== run) return;
      paint();
    }
    $("more").hidden = nextPage > total;
    progress(
      (fails || cut || nextPage <= total ? "Cobertura parcial. " : "Consulta concluída. ") +
        new Date().toLocaleTimeString("pt-BR") +
        " ·",
    );
  } catch (e) {
    if (id === run) progress(e.message + " Cobertura parcial.");
  }
}
function paint() {
  results = [];
  queueMicrotask(draw);
  $("hits").innerHTML = "";
  $("summary").textContent = "";
  if (!bids.length) {
    if (stats)
      $("summary").textContent =
        "Sem itens disponíveis nas páginas consultadas. Confira os filtros e as falhas.";
    return;
  }
  let [d, f, k, h, m, z] = ["c0", "c1", "c2", "c3", "c4", "disc"].map((x) => $(x).valueAsNumber);
  if (![d, f, k, h, m, z].every((x) => x >= 0) || d + m >= 100 || z >= 100) {
    $("summary").textContent = "Revise custos, meta e desconto.";
    return;
  }
  let idx = indexCatalog();
  results = [];
  for (let { b, items } of bids) {
    if (!past && !openBid(b)) continue;
    for (let i of items) {
      if (+i.situacaoCompraItem !== 1 || i.temResultado || !(i.quantidade > 0)) continue;
      let text = i.descricao + " " + (i.informacaoComplementar || ""),
        w = [...new Set(words(text))],
        matches = new Set(w.flatMap((x) => idx.get(x) || [])),
        q = +i.quantidade,
        key = b.numeroControlePNCP + "#" + i.numeroItem,
        ref = i.orcamentoSigiloso || !(i.valorUnitarioEstimado > 0) ? null : +i.valorUnitarioEstimado,
        v = override.get(key) || (ref ? Math.floor(ref * (100 - z) + 1e-7) / 100 : null),
        opts = [];
      for (let r of matches) {
        let [s, n, a, c, e] = r,
          prod = norm(n + " " + a),
          check = compareItem(n, a, text, i.materialOuServico);
        if (!check) continue;
        let common = check.hits,
          reasons = check.warnings;
        if (i.materialOuServico === "S" && e == null) reasons.push("Validar capacidade de atendimento");
        else if (e == null || e < q)
          reasons.push(e == null ? "Sem saldo informado" : "Estoque insuficiente");
        if (!/^(un|und|unid|unidade|unidades|pc|peca|u)$/i.test(norm(i.unidadeMedida)))
          reasons.push("Conferir unidade");
        let needs = [
          ...new Set(
            norm(text).match(
              /\b(?:ips|hdmi|fullhd|displayport|laser|jato|ethernet|wifi|ssd|ddr[45]|4k|\d+gb)\b/g,
            ) || [],
          ),
        ].filter((x) => !prod.includes(x));
        if (needs.length) reasons.push("Verificar " + needs.join(", "));
        if (/laser/.test(norm(text)) && /jato/.test(norm(text)))
          reasons.push("Descrição cita laser e jato");
        let profit = v ? (v * (1 - d / 100) - c - f - k) * q - h : null,
          margin = v ? (profit / (v * q)) * 100 : null,
          min = Math.ceil(((c + f + k + h / q) / (1 - (d + m) / 100)) * 100 - 1e-7) / 100;
        if (!v) reasons.push("Sem lance");
        else if (v < min) reasons.push(profit < 0 ? "Prejuízo" : "Abaixo da meta");
        opts.push({ r, profit, margin, min, reasons, common });
      }
      if (opts.length) {
        opts.sort((a, b) => a.reasons.length - b.reasons.length || a.min - b.min);
        results.push({ b, i, q, key, ref, v, opts, ...opts[0] });
      }
    }
  }
  results.sort(
    (a, b) =>
      Number(!!a.reasons.length) - Number(!!b.reasons.length) ||
      (b.profit ?? -Infinity) - (a.profit ?? -Infinity),
  );
  $("summary").textContent =
    (sample ? "CUSTOS FICTÍCIOS · " : "") +
    new Set(results.map((x) => x.b.numeroControlePNCP)).size +
    " editais com correspondência · " +
    results.length +
    " itens · " +
    results.filter((x) => !x.reasons.length).length +
    " para validar. " +
    (results.length
      ? "Lucro por item, sem somar alternativas."
      : "Amplie os filtros ou consulte todos os materiais.");
}
function manualBid(j) {
  let el = $("l" + j);
  if (!el.reportValidity()) return;
  let key = results[j].key;
  if (el.value) override.set(key, el.valueAsNumber);
  else override.delete(key);
  paint();
}
for (let i of ["disc", "c0", "c1", "c2", "c3", "c4"]) $(i).addEventListener("input", paint);
for (let i of ["uf", "mod", "depth", "end", "extra", "pages"]) $(i).onchange = () => {};
setInterval(() => {
  if (!past && results.some((x) => !openBid(x.b))) paint();
}, 60000);

const paths = {
  radar: "M21 12a9 9 0 1 1-9-9 M17 12a5 5 0 1 1-5-5 M12 12 21 3",
  save: "M6 3h12v18l-6-4-6 4z",
  box: "M3 7l9-5 9 5v10l-9 5-9-5z M3 7l9 5 9-5 M12 12v10 M8 5l9 5",
  doc: "M5 2h9l5 5v15H5z M14 2v6h5 M9 12h6 M9 16h5",
  tune: "M3 7h4m4 0h10M3 17h10m4 0h4M7 5h4v4H7zM13 15h4v4h-4z",
  search: "M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0 M15 15l6 6",
  up: "M12 16V3m-5 5 5-5 5 5M4 15v6h16v-6",
  print: "M6 8V3h12v5M6 17H2V8h20v9h-4M6 13h12v8H6z",
  monitor: "M2 4h20v13H2z M12 17v4M8 21h8",
  notebook: "M4 5h16v13H4zM2 20h20",
  mouse: "M5 10a7 7 0 0 1 14 0v5a7 7 0 0 1-14 0z M12 7v4",
  menu: "M3 6h18M3 12h18M3 18h18",
  go: "M6 18 18 6M7 6h11v11",
  clock: "M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 7v5l3 2",
};
const icon = (n) =>
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8"><path d="' +
  paths[n] +
  '"/></svg>';
const names = [
    "Oportunidades",
    "Favoritas",
    "Catálogo",
    "Analisar edital",
    "Custos e margem",
    "Painel",
    "Propostas",
    "Calendário",
    "Simulador",
  ],
  icons = ["radar", "save", "box", "doc", "tune", "panel", "doc", "calendar", "chart"];
let page = 0,
  chosen = "",
  panel = 0,
  saved = {},
  listNow = [],
  maxList = 40;

function navigate(n) {
  stage = "";
  page = n;
  $("side").classList.remove("open");
  $("layout").classList.remove("focus");
  $("crumb").textContent = names[n];
  $("title").textContent = names[n];
  $("subtitle").textContent = [
    "Busque editais abertos no Portal Nacional de Contratações Públicas (PNCP).",
    "Confira o prazo no PNCP antes de enviar sua proposta.",
    "Consulte seus preços de compra e a quantidade disponível.",
    "Selecione um item do edital e confira quais fornecedores atendem ao pedido.",
    "Informe quanto você gasta por venda e a margem que quer manter.",
    "Propostas, resultados e prazos da sua empresa.",
    "Consulte o que foi enviado e atualize os resultados.",
    "Prazos de propostas abertas e oportunidades salvas.",
    "Compare preços antes de assumir um compromisso.",
  ][n];
  document.querySelectorAll("[data-page]").forEach((el) => (el.hidden = !el.dataset.page.includes(n)));
  document
    .querySelectorAll("#side button[data-n]")
    .forEach((el) => el.classList.toggle("on", +el.dataset.n === n));
  $("filters").hidden = true;
  $("search").value = "";
  chosen = "";
  panel = 0;
  draw();
  dashboard();
  if (!matchMedia("(prefers-reduced-motion: reduce)").matches)
    $("heading").animate(
      [
        { transform: "translateY(5px)", opacity: 0.55 },
        { transform: "translateY(0)", opacity: 1 },
      ],
      { duration: 200 },
    );
  scrollTo(0, 0);
}
function draw() {
  $("source").textContent = (sample ? "Catálogo fictício" : "Catálogo") + " · " + rows.length + " ofertas";
  $("inventory").innerHTML = rows.length
    ? "<table><thead><tr><th>Produto<th>Fornecedor<th>Compra<th>Estoque<th></tr></thead><tbody>" +
      rows
        .map(
          (r, j) =>
            "<tr><td>" +
            esc(r[1]) +
            "<br><small>" +
            esc(r[2]) +
            "</small><td>" +
            esc(r[0]) +
            "<td>" +
            money(r[3]) +
            "<td>" +
            (r[4] ?? "—") +
            '<td><button class=tryCost onclick="loadOffer(' +
            j +
            ')">Simular</button> <button onclick="dropRow(' +
            j +
            ')">Excluir</button></tr>',
        )
        .join("") +
      "</tbody></table>"
    : "Seu catálogo está vazio. Importe uma planilha ou cadastre o primeiro item.";
  if (page > 1) return;
  $("flow").innerHTML = page
    ? [...["Todas"], ...stages]
        .map(
          (n, i) =>
            '<button class="' +
            ((stage || "Todas") === n ? "active" : "") +
            '" onclick="filterStage(' +
            (i - 1) +
            ')">' +
            n +
            " · " +
            Object.values(saved).filter((x) => !i || (x.flow?.n || 0) === i - 1).length +
            "</button>",
        )
        .join("") + '<button onclick="downloadSaved()">Exportar CSV ↓</button>'
    : "";
  listNow = (
    page === 1 ? Object.values(saved).filter((x) => !stage || stages[x.flow?.n || 0] === stage) : results
  ).filter((x) =>
    norm(
      [x.i.descricao, x.b.orgaoEntidade.razaoSocial, x.b.unidadeOrgao.municipioNome, ...x.r].join(" "),
    ).includes(norm(val("search"))),
  );
  if (val("sort") === "time")
    listNow.sort((a, b) => stamp(a.b.dataEncerramentoProposta) - stamp(b.b.dataEncerramentoProposta));
  if (val("sort") === "profit") listNow.sort((a, b) => (b.profit ?? -Infinity) - (a.profit ?? -Infinity));
  $("count").textContent =
    listNow.length +
    (listNow.length === 1 ? " item" : " itens") +
    (page
      ? listNow.length === 1
        ? " salvo"
        : " salvos"
      : past
        ? " · Amostra arquivada"
        : " · Busca PNCP");
  let pick = listNow.find((x) => x.key === chosen) || listNow[0];
  chosen = pick?.key || "";
  $("list").innerHTML =
    listNow
      .slice(0, maxList)
      .map((x, j) => {
        let { b, i, r, v, profit, key } = x;
        return (
          '<div class="offer ' +
          (key === chosen ? "current" : "") +
          "\" tabindex=0 role=button onkeydown=\"if(event.key==='Enter')selectItem(" +
          j +
          ')" onclick="selectItem(' +
          j +
          ')"><div class=row><div class=flex style="flex:1;min-width:0"><div class=tile>' +
          icon(kind(i)) +
          '</div><div style="min-width:0"><b style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">' +
          titleOf(i) +
          "</b><small>" +
          esc(b.unidadeOrgao.municipioNome + " · " + b.unidadeOrgao.ufSigla) +
          '</small></div></div><button class="mark ' +
          (saved[key] ? "saved" : "") +
          '" aria-label="Salvar ou remover" onclick="event.stopPropagation();toggleSave(' +
          j +
          ')">' +
          icon("save") +
          '</button></div><div class="row foot">' +
          tag(x) +
          '<b style="color:' +
          (profit > 0 ? "#087755" : "#647089") +
          '">' +
          (v ? money(profit) : "Sem preço") +
          "</b></div></div>"
        );
      })
      .join("") +
    (maxList < listNow.length ? '<button onclick="maxList+=40;draw()">Mostrar mais</button>' : "");
  $("viewer").innerHTML = pick
    ? view(pick) + workflow(pick)
    : "Selecione um item da lista para ver custos e margem.";
  $("viewer").hidden = !pick;
  $("layout").style.gridTemplateColumns = pick ? "" : "1fr";
  if (!pick) {
    $("layout").classList.remove("focus");
    $("list").innerHTML =
      "<section>" +
      (page
        ? "Marque a bandeira em um edital para salvá-lo aqui."
        : rows.length
          ? stats
            ? "Nenhum item encontrado. Experimente ampliar os filtros."
            : "Escolha Buscar no PNCP para consultar os editais."
          : 'Para procurar editais, cadastre o que você vende.<br><br><button class=primary onclick="navigate(2)">Abrir catálogo</button>') +
      "</section>";
  }
}
function kind(i) {
  let t = norm(i.descricao);
  return t.startsWith("impressora")
    ? "print"
    : ["monitor", "notebook", "mouse"].find((x) => t.startsWith(x)) || "box";
}
function titleOf(i) {
  return esc(i.descricao.slice(0, 88));
}
function tag(x) {
  return (
    '<span class="tag ' +
    (!x.v ? "" : x.reasons.length ? "warn" : "green") +
    '">' +
    (!x.v ? "Cotar lance" : x.reasons.length ? "Revisar" : "Priorizar") +
    "</span>"
  );
}
function selectItem(j) {
  chosen = listNow[j].key;
  panel = 0;
  $("layout").classList.add("focus");
  draw();
  if (innerWidth < 761) $("layout").scrollIntoView();
}
function toggleSave(j) {
  let x = listNow[j];
  if (saved[x.key] && !confirm("Remover a análise salva e suas notas?")) return;
  if (saved[x.key]) delete saved[x.key];
  else
    saved[x.key] = {
      ...x,
      opts: x.opts.slice(0, 15),
      fixed: [0, 1, 2, 3].map((i) => +val("c" + i)),
      arch: past,
      fake: sample,
    };
  draw();
  if (company) saveCloud();
}
function dropRow(j) {
  rows.splice(j, 1);
  render();
  paint();
  draw();
}
function view(x) {
  let { b, i, r, q, v, profit, margin, min, ref, reasons, opts } = x,
    [d, f, k, h] = x.fixed || [0, 1, 2, 3].map((i) => +val("c" + i)),
    rev = v * q,
    parts = [
      ["Mercadoria", r[3] * q, "#125446"],
      ["Deduções", (rev * d) / 100, "#d79064"],
      ["Frete e demais custos", (f + k) * q + h, "#b0bcb4"],
      ["Lucro estimado", profit, "#41906e"],
    ],
    url =
      "https://pncp.gov.br/app/editais/" +
      b.orgaoEntidade.cnpj +
      "/" +
      b.anoCompra +
      "/" +
      b.sequencialCompra;
  let line = (l, t) => '<div class="row line"><span>' + l + "</span>" + t + "</div>";
  let chart = v
    ? "<small>Lucro estimado no item" +
      (x.fake || (!page && sample) ? " · custo fictício" : "") +
      "</small><div class=flex><div id=price>" +
      money(profit) +
      '</div><span class="tag ' +
      (profit > 0 ? "green" : "warn") +
      '">' +
      margin.toFixed(2).replace(".", ",") +
      "%</span></div>" +
      line("Receita simulada", money(rev)) +
      "<div id=bar>" +
      parts
        .map((p) => '<div style="background:' + p[2] + ";flex:" + Math.max(0, p[1]) + '"></div>')
        .join("") +
      "</div>" +
      parts
        .map((p) => line('<i class=dot style="background:' + p[2] + '"></i>' + p[0], money(p[1])))
        .join("")
    : "<p>Sem preço público. Informe um lance para simular o resultado.</p>";
  return (
    "<button class=mobile onclick=\"$('layout').classList.remove('focus')\">← Voltar à lista</button><div class=row>" +
    tag(x) +
    '<a href="' +
    esc(url) +
    '" target=_blank rel=noopener>Abrir no PNCP ' +
    icon("go") +
    "</a></div><h2>" +
    titleOf(i) +
    "</h2><p>" +
    esc(b.orgaoEntidade.razaoSocial) +
    " · " +
    esc(b.unidadeOrgao.ufSigla) +
    "</p><small>" +
    icon("clock") +
    " " +
    fmt(b.dataEncerramentoProposta) +
    " &nbsp; · &nbsp; " +
    q +
    " " +
    esc(i.unidadeMedida) +
    " &nbsp; · &nbsp; Item " +
    esc(i.numeroItem) +
    (page ? " · Cópia salva" + (x.arch ? " · Arquivo" : "") : "") +
    "</small><div id=tabs>" +
    ["Viabilidade", "Especificações", "Fornecedores"]
      .map(
        (a, j) =>
          '<button class="' +
          (panel === j ? "active" : "") +
          '" onclick="panel=' +
          j +
          ';draw()">' +
          a +
          "</button>",
      )
      .join("") +
    "</div>" +
    [
      chart +
        (!page && ref
          ? "<div id=fast>" +
            [5, 10, 15].map((p) => '<button onclick="scenario(' + p + ')">−' + p + "%</button>").join("") +
            "</div><div class=tip>Desconto sobre a referência</div>"
          : "") +
        '<hr style="border:0;border-top:1px solid var(--line)">' +
        line("Referência unitária", ref ? money(ref) : "Indisponível") +
        line("Lance simulado por unidade", v ? money(v) : "—") +
        line("Lance mínimo para a meta", money(min)) +
        (reasons.length
          ? "<div class=notice><b>Antes de participar</b>" + esc(reasons.join(" · ")) + "</div>"
          : "<p>Confirme a ficha, o lote e o saldo com o fornecedor.</p>") +
        (page
          ? ""
          : '<div class=flex><input id="l' +
            results.indexOf(x) +
            '" type=number min=.01 step=.01 placeholder="Novo lance em R$" aria-label="Lance unitário"><button onclick="manualBid(' +
            results.indexOf(x) +
            ')">Recalcular</button></div><small>Deixe vazio para restaurar a referência.</small>'),
      "<b>Item " +
        esc(i.numeroItem) +
        "</b><p>" +
        esc(i.descricao + " " + (i.informacaoComplementar || "")) +
        "</p><b>Objeto</b><p>" +
        esc(b.objetoCompra) +
        "</p>" +
        esc(b.numeroControlePNCP),
      opts
        .slice(0, 15)
        .map(
          (o) =>
            "<section><b>" +
            esc(o.r[1]) +
            "</b>" +
            esc(o.r[0]) +
            " · " +
            esc(o.r[2]) +
            line("Preço", money(o.r[3])) +
            line("Estoque", o.r[4] ?? "—") +
            line("Resultado", v ? money(o.profit) : "—") +
            esc(o.reasons.join(" · ")) +
            "</section>",
        )
        .join(""),
    ][panel]
  );
}

paths.chart = "M3 3v18h18M6 16l5-6 4 3 6-9";
paths.panel = "M3 3h7v8H3zM14 3h7v5h-7zM3 15h7v6H3zM14 12h7v9h-7z";
paths.calendar = "M3 5h18v16H3zM3 10h18M8 3v4M16 3v4";
$("links").innerHTML = [5, 6, 7, 0, 1, 2, 3, 8, 4]
  .map(
    (j) =>
      (j === 0 ? "<small>LICITAÇÕES</small>" : j === 2 ? "<small>GESTÃO</small>" : "") +
      '<button data-n="' +
      j +
      '" onclick="navigate(' +
      j +
      ')">' +
      icon(icons[j]) +
      names[j] +
      "</button>",
  )
  .join("");
$("searchbox").insertAdjacentHTML("afterbegin", icon("search"));
$("runBtn").insertAdjacentHTML("afterbegin", icon("radar"));
$("filterBtn").insertAdjacentHTML("afterbegin", icon("tune"));
async function apiCloud(route, data = {}) {
  let r = await fetch("/api/" + route, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
  });
  let o = await r.json();
  if (!r.ok) throw Error(o.error || "Acesso indisponível.");
  return o;
}
const stages = ["Em análise", "Cotação", "Participar", "Descartar"];
let stage = "",
  timer;
function flash(t) {
  $("flash").textContent = t;
  clearTimeout(timer);
  timer = setTimeout(() => ($("flash").textContent = ""), 3400);
}
function current() {
  return listNow.find((x) => x.key === chosen);
}
function filterStage(n) {
  stage = stages[n] || "";
  draw();
}
function workflow(x) {
  let old = saved[x.key],
    f = old?.flow || {},
    checks = [
      "Ficha técnica conferida",
      "Capacidade e entrega confirmadas",
      "Habilitação e lote revisados",
    ];
  let status = (page ? x.arch : past)
    ? "Amostra arquivada"
    : !openBid(x.b)
      ? "Prazo encerrado"
      : "Prazo informado pelo PNCP";
  return (
    "<div id=tracking><small>" +
    status +
    " · " +
    (x.b.srp ? "Registro de preços, volume sem garantia" : "Confira o edital antes de ofertar") +
    "</small><details " +
    (page ? "open" : "") +
    "><summary>Decisão e acompanhamento</summary><label>Etapa<select id=stage>" +
    stages.map((n, i) => "<option " + (i === f.n ? "selected" : "") + ">" + n + "</option>").join("") +
    "</select></label>" +
    checks
      .map(
        (l, i) =>
          "<label><input type=checkbox id=t" +
          i +
          " " +
          (f.checks?.[i] ? "checked" : "") +
          "> " +
          l +
          "</label>",
      )
      .join("") +
    '<label>Notas<textarea id=memo maxlength=1600 placeholder="Anote o que falta confirmar antes de enviar a proposta.">' +
    esc(f.memo || "") +
    '</textarea></label></details><div class=row><button class=primary onclick="track()">' +
    (old ? "Atualizar análise" : "Salvar análise") +
    '</button><button onclick="linked()">Criar proposta</button><button onclick="print()">Imprimir / PDF</button></div></div>'
  );
}
function track() {
  let x = current(),
    flow = {
      n: $("stage").selectedIndex,
      checks: [0, 1, 2].map((i) => $("t" + i).checked),
      memo: val("memo"),
    };
  saved[x.key] = page
    ? { ...x, flow }
    : {
        ...x,
        flow,
        opts: x.opts.slice(0, 15),
        fixed: [0, 1, 2, 3].map((i) => +val("c" + i)),
        arch: past,
        fake: sample,
      };
  if (company) saveCloud();
  else flash("Análise salva nesta demonstração até recarregar.");
  draw();
}
function scenario(pct) {
  let x = current(),
    j = results.indexOf(x);
  $("l" + j).value = (Math.floor(x.ref * (100 - pct) + 1e-7) / 100).toFixed(2);
  manualBid(j);
}
function downloadSaved() {
  let arr = [
    [
      "Órgão",
      "Controle PNCP",
      "Item",
      "Descrição",
      "Prazo",
      "Fornecedor",
      "Quantidade",
      "Lance",
      "Lucro",
      "Etapa",
      "Notas",
      "Origem",
    ],
    ...listNow.map((x) => [
      x.b.orgaoEntidade.razaoSocial,
      x.b.numeroControlePNCP,
      x.i.numeroItem,
      x.i.descricao,
      x.b.dataEncerramentoProposta,
      x.r[0],
      x.q,
      x.v,
      x.profit == null ? "" : x.profit.toFixed(2).replace(".", ","),
      stages[x.flow?.n || 0],
      x.flow?.memo || "",
      x.arch ? "Arquivo" : "Consulta PNCP",
    ]),
  ];
  let a = document.createElement("a");
  a.download = "Crivexo_analises.csv";
  a.href = URL.createObjectURL(
    new Blob(
      [
        "\ufeff" +
          arr
            .map((row) =>
              row
                .map(
                  (x) =>
                    '"' +
                    String(x ?? "")
                      .replace(/^([\s]*[=+@-])/, "'$1")
                      .replaceAll('"', '""') +
                    '"',
                )
                .join(";"),
            )
            .join("\r\n"),
      ],
      { type: "text/csv" },
    ),
  );
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

const states = ["Rascunho", "Enviada", "Ganha", "Perdida", "Cancelada"],
  todayBR = () => brdate(Date.now()),
  pretty = (d) => d.slice(0, 10).split("-").reverse().join("/") + " " + d.slice(11, 16),
  cents = (x) => Math.round(x * 100);
let ledger = [],
  editing = "",
  originKey = "",
  month = todayBR().slice(0, 7),
  focusDay = "",
  preview =
    document.documentElement.dataset.cloud !== "on" || new URLSearchParams(location.search).has("demo");
function metric(records) {
  let decided = records.filter((x) => [2, 3].includes(x.state)),
    won = decided.filter((x) => x.state === 2),
    closed = won.filter((x) => x.closed),
    pending = records.filter((x) => x.state === 1 && x.cost != null && x.bid != null),
    groups = {};
  for (let x of closed) {
    let m = x.date.slice(0, 7);
    groups[m] = (groups[m] || 0) + cents(x.paid) - cents(x.spent);
  }
  let sum = 0,
    series = Object.keys(groups)
      .sort()
      .map((m) => [m, (sum += groups[m]) / 100]);
  return {
    total: records.filter((x) => [1, 2, 3].includes(x.state)).length,
    rate: decided.length ? (100 * won.length) / decided.length : null,
    won: won.length,
    lost: decided.length - won.length,
    profit: sum / 100,
    n: closed.length,
    proj: pending.reduce((v, x) => v + cents(x.bid) - cents(x.cost), 0) / 100,
    pending: pending.length,
    series,
  };
}
function clearManager() {
  pins = [];
  listPins();
  $("restore").click();
  jumpItems = [];
  $("matches").innerHTML = "";
  $("query").value = "";
  agendaCache = [];
  listNow = [];
  selected = null;
  ledger = [];
  month = todayBR().slice(0, 7);
  focusDay = "";
  $("lookup").value = "";
  $("outcome").value = "";
  $("editor").close();
  $("proposalForm").reset();
  $("audit").textContent = "";
  stage = "";
}
function graph(series) {
  if (!series.length)
    return "<div class=empty>Registre o valor recebido e os custos de uma venda para ver o lucro por mês.</div>";
  let a = series.slice(-12),
    lo = Math.min(0, ...a.map((x) => x[1])),
    hi = Math.max(0, ...a.map((x) => x[1])),
    y = (v) => 118 - ((v - lo) * 100) / (hi - lo || 1),
    p = a.map(([m, v], i) => [a.length === 1 ? 220 : 18 + (404 * i) / (a.length - 1), y(v)]);
  return (
    '<svg viewBox="0 0 440 150" role=img aria-label="Evolução do lucro"><path d="M0 ' +
    y(0) +
    'H440" stroke="#c4c5da"/><polyline points="' +
    p.join(" ") +
    '" fill="none" stroke="#165b49" stroke-width="3"/>' +
    p
      .map(
        ([x, y], j) =>
          '<circle cx="' +
          x +
          '" cy="' +
          y +
          '" r="5" fill="#165b49"><title>' +
          a[j][0] +
          " · " +
          money(a[j][1]) +
          "</title></circle>",
      )
      .join("") +
    "</svg><small>" +
    a[0][0] +
    " a " +
    a.at(-1)[0] +
    "</small><details><summary>Saldo acumulado por mês</summary>" +
    series.map(([m, v]) => '<div class="row line">' + m + "<span>" + money(v) + "</span></div>").join("") +
    "</details>"
  );
}
function events() {
  let arr = ledger.filter((x) => x.state < 2).map((x) => ({ title: x.title, due: x.due, id: x.id }));
  for (let [key, x] of Object.entries(saved)) {
    if (!x.arch && !ledger.some((p) => p.key === key) && x.flow?.n !== 3) {
      let d = x.b.dataEncerramentoProposta;
      arr.push({
        title: x.i.descricao.slice(0, 85),
        due:
          brdate(stamp(d)) +
          "T" +
          new Date(stamp(d)).toLocaleTimeString("pt-BR", {
            timeZone: "America/Sao_Paulo",
            hour: "2-digit",
            minute: "2-digit",
          }),
        key,
      });
    }
  }
  return arr.sort((a, b) => a.due.localeCompare(b.due));
}
function eventRows(a) {
  return (
    a
      .map(
        (e) =>
          "<div class=record><div><b>" +
          esc(e.title) +
          "</b><small>" +
          esc(pretty(e.due)) +
          " · " +
          (e.id ? "Proposta" : "Oportunidade salva") +
          '</small></div><button onclick="eventOpen(' +
          agendaCache.indexOf(e) +
          ')">Abrir</button></div>',
      )
      .join("") || "<div class=empty>Nenhum prazo neste período.</div>"
  );
}
let agendaCache = [];
function eventOpen(j) {
  let e = agendaCache[j];
  if (e.id) proposal(e.id);
  else {
    navigate(1);
    let n = listNow.findIndex((x) => x.key === e.key);
    if (n >= 0) selectItem(n);
  }
}
function dashboard() {
  if (page < 5) return;
  $("welcome").innerHTML =
    page === 5 && !ledger.length
      ? "<div class=entry><div><h2>" +
        (rows.length ? "Seu catálogo está pronto." : "Por onde começar?") +
        "</h2><p>" +
        (rows.length
          ? "Busque editais para os itens que você cadastrou."
          : "Importe seus produtos ou serviços para buscar editais. Se já enviou uma proposta, registre o valor e a data para acompanhar o resultado.") +
        '</p></div><div class=flex><button class=primary onclick="navigate(' +
        (rows.length ? "0" : "2") +
        ')">' +
        (rows.length ? "Buscar editais" : "Importar catálogo") +
        '</button><button onclick="navigate(3)">Ler um edital</button></div></div>'
      : "";
  let a = metric(ledger);
  $("kpis").innerHTML = [
    ["Propostas enviadas", a.total, "Em disputa ou concluídas"],
    [
      "Taxa de vitória",
      a.rate == null ? "—" : a.rate.toFixed(1).replace(".", ",") + "%",
      a.won +
        (a.won === 1 ? " ganha · " : " ganhas · ") +
        a.lost +
        (a.lost === 1 ? " perdida" : " perdidas"),
    ],
    ["Lucro previsto", money(a.proj), a.pending ? a.pending + " em disputa" : "Sem propostas em disputa"],
    [
      "Lucro realizado",
      money(a.profit),
      a.n ? a.n + (a.n === 1 ? " fechamento" : " fechamentos") : "Sem vendas concluídas",
    ],
  ]
    .map(
      ([l, v, d]) => "<section><small>" + l + "</small><b>" + v + "</b><small>" + d + "</small></section>",
    )
    .join("");
  $("curve").innerHTML = graph(a.series);
  agendaCache = events();
  $("upcoming").innerHTML = eventRows(agendaCache.filter((e) => stamp(e.due) >= Date.now()).slice(0, 4));
  $("recent").innerHTML = recordRows([...ledger].reverse().slice(0, 5));
  historyList();
  calendar();
  document
    .querySelectorAll("#manage>.row .flex button")
    .forEach((el, j) => el.classList.toggle("active", page === j + 5));
}
function shiftMonth(n) {
  month = n
    ? new Date(Date.UTC(+month.slice(0, 4), +month.slice(5) - 1 + n, 1)).toISOString().slice(0, 7)
    : todayBR().slice(0, 7);
  focusDay = "";
  calendar();
}
function calendar() {
  let first = new Date(month + "-01T12:00Z"),
    len = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  $("period").textContent = first.toLocaleDateString("pt-BR", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
  $("days").innerHTML =
    ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"].map((d) => "<small>" + d + "</small>").join("") +
    "<span></span>".repeat(first.getUTCDay()) +
    Array.from({ length: len }, (_, j) => {
      let d = month + "-" + String(j + 1).padStart(2, "0"),
        n = agendaCache.filter((e) => e.due.startsWith(d)).length;
      return (
        '<button onclick="pickDay(this.value)" value="' +
        d +
        '" class="' +
        (d === focusDay ? "current " : "") +
        (d === todayBR() ? "today" : "") +
        '">' +
        (j + 1) +
        (n ? "<i>" + n + "</i>" : "") +
        "</button>"
      );
    }).join("");
  $("agendaName").textContent = focusDay
    ? "Prazos de " + pretty(focusDay) + " · clique no dia para limpar"
    : "Agenda do mês";
  $("agenda").innerHTML = eventRows(agendaCache.filter((e) => e.due.startsWith(focusDay || month)));
}
function pickDay(d) {
  focusDay = d === focusDay ? "" : d;
  calendar();
}
function recordRows(a) {
  return (
    a
      .map(
        (x) =>
          "<div class=record><div><b>" +
          esc(x.title) +
          "</b><small>" +
          esc(x.org) +
          " · " +
          esc(pretty(x.due)) +
          '</small></div><span class="tag ' +
          (x.state === 2 ? "green" : "") +
          '">' +
          states[x.state] +
          "</span><div>" +
          (x.bid == null ? "—" : money(x.bid)) +
          '</div><button onclick="proposalAt(' +
          ledger.indexOf(x) +
          ')">Detalhes</button></div>',
      )
      .join("") ||
    "<div class=empty>" +
      (ledger.length ? "Nenhuma proposta para os filtros escolhidos." : "Nenhuma proposta registrada.") +
      "</div>"
  );
}
function proposalAt(j) {
  proposal(ledger[j].id);
}
function filtered() {
  return ledger
    .filter(
      (x) =>
        (!val("outcome") || x.state === +val("outcome")) &&
        norm(x.title + " " + x.org + " " + x.ref).includes(norm(val("lookup"))),
    )
    .reverse();
}
function historyList() {
  $("records").innerHTML = recordRows(filtered());
}
function linked() {
  let x = current(),
    known = ledger.find((a) => a.key === x.key);
  if (known) return proposal(known.id);
  proposal("", {
    title: x.i.descricao.slice(0, 230),
    org: x.b.orgaoEntidade.razaoSocial,
    ref: x.b.numeroControlePNCP + " · " + x.i.numeroItem,
    due: brdate(stamp(x.b.dataEncerramentoProposta)) + "T" + fmt(x.b.dataEncerramentoProposta).slice(-5),
    bid: x.v ? +(x.v * x.q).toFixed(2) : "",
    cost: x.v ? +(x.v * x.q - x.profit).toFixed(2) : "",
    key: x.key,
    notes: saved[x.key]?.flow?.memo || "",
  });
}
function proposal(id = "", preset = {}) {
  let x = ledger.find((x) => x.id === id) || preset;
  editing = id;
  originKey = x.key || "";
  $("editTitle").textContent = id ? "Editar proposta" : "Nova proposta";
  for (let k of ["title", "org", "ref", "due", "bid", "cost", "state", "paid", "spent", "date", "notes"])
    $("p" + k[0].toUpperCase() + k.slice(1)).value =
      x[k] ?? (k === "state" ? 0 : k === "date" ? todayBR() : "");
  $("pDone").checked = !!x.closed;
  $("pDate").max = todayBR();
  $("issue").textContent = "";
  $("audit").innerHTML = x.log?.length
    ? "<details><summary>Histórico de alterações</summary>" +
      x.log
        .slice()
        .reverse()
        .map((l) => "<p>" + esc(l) + "</p>")
        .join("") +
      "</details>"
    : "";
  changeState();
  $("editor").showModal();
}
function changeState() {
  let won = val("pState") === "2",
    done = won && $("pDone").checked;
  $("actual").hidden = !won;
  $("settle").hidden = !done;
  $("pBid").required = [1, 2, 3].includes(+val("pState"));
  for (let k of ["pPaid", "pSpent", "pDate"]) {
    $(k).disabled = !done;
    $(k).required = done;
  }
  $("forecast").textContent =
    val("pBid") && val("pCost")
      ? "Lucro estimado de " + money(+val("pBid") - +val("pCost"))
      : "Inclua todos os impostos, fretes e despesas no custo previsto.";
}
$("pState").innerHTML = states.map((n, i) => '<option value="' + i + '">' + n + "</option>").join("");
$("outcome").innerHTML = '<option value="">Todas as situações</option>' + $("pState").innerHTML;
$("pBid").oninput = $("pCost").oninput = changeState;
$("proposalForm").onsubmit = async (ev) => {
  ev.preventDefault();
  let state = +val("pState"),
    closed = state === 2 && $("pDone").checked,
    old = ledger.find((x) => x.id === editing),
    n = (id) => (val(id) ? +val(id) : null);
  let p = {
    id: editing || crypto.randomUUID(),
    title: val("pTitle"),
    org: val("pOrg"),
    ref: val("pRef"),
    due: val("pDue"),
    state,
    bid: n("pBid"),
    cost: n("pCost"),
    closed,
    paid: closed ? n("pPaid") : null,
    spent: closed ? n("pSpent") : null,
    date: closed ? val("pDate") : "",
    key: originKey,
    notes: val("pNotes"),
  };
  if (!p.title || !p.org || saving || (!company && !preview)) {
    $("issue").textContent = "Confira os campos e aguarde o fim da gravação.";
    return;
  }
  if (old?.closed && !closed && !confirm("Remover este fechamento do lucro realizado?")) return;
  p.log = [
    ...(old?.log || []),
    new Date().toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" }) +
      " · " +
      states[state] +
      " · " +
      (p.bid === null ? "Sem valor" : money(p.bid)) +
      (closed ? " · Realizado " + money(p.paid - p.spent) : ""),
  ];
  let before = ledger;
  ledger = ledger.filter((x) => x.id !== editing).concat(p);
  $("submitProposal").disabled = true;
  let ok = preview || (await saveCloud());
  $("submitProposal").disabled = false;
  if (!ok) {
    ledger = before;
    $("issue").textContent = $("sync").textContent || "Falha ao salvar.";
    return;
  }
  $("editor").close();
  focusDay = "";
  if (page === 7) month = p.due.slice(0, 7);
  navigate(page >= 5 ? page : 5);
  flash(preview ? "Salva nesta aba até recarregar." : "Proposta registrada.");
};
function exportHistory() {
  let a = [
    [
      "Proposta",
      "Órgão",
      "Referência",
      "Prazo Brasília",
      "Situação",
      "Valor",
      "Custo previsto",
      "Recebido",
      "Custo efetivo",
      "Fechamento",
      "Lucro realizado",
      "Notas",
    ],
    ...filtered().map((x) => [
      x.title,
      x.org,
      x.ref,
      x.due,
      states[x.state],
      x.bid,
      x.cost,
      x.paid,
      x.spent,
      x.date,
      x.closed ? (cents(x.paid) - cents(x.spent)) / 100 : "",
      x.notes,
    ]),
  ];
  let link = document.createElement("a");
  link.download = "Propostas_Crivexo.csv";
  link.href = URL.createObjectURL(
    new Blob([
      "\ufeff" +
        a
          .map((row) =>
            row
              .map((x) =>
                typeof x === "number"
                  ? String(x).replace(".", ",")
                  : '"' +
                    String(x ?? "")
                      .replace(/^([\s]*[=+@-])/, "'$1")
                      .replaceAll('"', '""') +
                    '"',
              )
              .join(";"),
          )
          .join("\r\n"),
    ]),
  );
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 3000);
}

const lab = (id) => document.getElementById(id),
  cashLab = (v) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" }),
  txtLab = (id, v) => (lab(id).textContent = v),
  readLab = (id) => lab(id).valueAsNumber;
function quoteLab(c, q, t, g, b) {
  let eq = c / (1 - t / 100),
    minimum = Math.ceil((c / (1 - (t + g) / 100)) * 100 - 1e-7) / 100,
    margin = 100 - t - (100 * c) / b,
    net = Math.round((b * (1 - t / 100) - c) * q * 100) / 100;
  return { eq, minimum, margin, net };
}
let lastQuote = null;
function setBounds(eq, minimum, b) {
  let r = lab("lance");
  r.min = Math.max(0.01, Math.floor(Math.min(eq * 0.8, b * 0.96) * 100) / 100);
  r.max = Math.min(99999999999, Math.ceil(Math.max(minimum * 1.2, eq * 1.46, b * 1.08) * 100) / 100);
  return r;
}
function labUpdate(rescale = true) {
  let ids = ["unitCost", "labQty", "labTax", "labGoal", "exact"],
    [c, q, t, g, b] = ids.map(readLab),
    r = lab("lance"),
    bad = ids.some((i) => !lab(i).checkValidity()) || g + t >= 100;
  txtLab("labAlert", bad ? "Revise os valores. Deduções e margem precisam somar menos de 100%." : "");
  lab("simular").classList.toggle("invalid", bad);
  r.disabled = bad;
  lab("goalBid").disabled = bad;
  if (bad) {
    lastQuote = null;
    return;
  }
  let { eq, minimum, margin, net } = quoteLab(c, q, t, g, b);
  if (rescale) setBounds(eq, minimum, b);
  r.value = b;
  let lo = +r.min,
    hi = +r.max,
    X = (n) => (460 * (n - lo)) / (hi - lo),
    x = X(b),
    e = X(eq),
    y = (n) => 146 - (134 * n) / 460,
    zero = y(e),
    color = net < 0 ? "#ffae8c" : "#98f3c9";
  lastQuote = { c, q, t, g, b, minimum, margin, net };
  r.style.setProperty("--pct", x / 4.6 + "%");
  lab("simular").style.setProperty("--signal", color);
  txtLab("lowPrice", cashLab(lo));
  txtLab("highPrice", cashLab(hi));
  txtLab(
    "caption",
    (net < 0 ? "Prejuízo" : "Lucro") +
      " estimado · " +
      q.toLocaleString("pt-BR") +
      (q === 1 ? " unidade" : " unidades"),
  );
  txtLab("profit", cashLab(net));
  txtLab("rate", margin.toFixed(2).replace(".", ",") + "%");
  txtLab("goalName", "para " + String(g).replace(".", ",") + "%");
  txtLab("goalBid", cashLab(minimum));
  txtLab("labStatus", b >= minimum ? "Meta atingida" : net < 0 ? "Abaixo do custo" : "Abaixo da meta");
  txtLab("breakPoint", "Equilíbrio " + cashLab(Math.ceil(eq * 100 - 1e-7) / 100));
  lab("breakPoint").style.top = Math.max(2, Math.min(84, zero / 1.58 - 17)) + "%";
  r.setAttribute("aria-valuetext", cashLab(b) + " por unidade, resultado " + cashLab(net));
  for (let [id, d] of Object.entries({
    greenArea: "M" + e + " " + zero + "L460 12V" + zero + "Z",
    redArea: "M0 146L" + e + " " + zero + "H0Z",
    horizon: "M0 " + zero + "H460",
    downstroke: "M0 146L" + e + " " + zero,
    upstroke: "M" + e + " " + zero + "L460 12",
    cross: "M" + x + " " + y(x) + "V158",
  }))
    lab(id).setAttribute("d", d);
  for (let id of ["point", "pointGlow"]) {
    lab(id).setAttribute("cx", x);
    lab(id).setAttribute("cy", y(x));
  }
}
lab("tweak").onclick = () => {
  let f = lab("labFields");
  f.hidden = !f.hidden;
  lab("tweak").setAttribute("aria-expanded", String(!f.hidden));
};
lab("lance").oninput = () => {
  lab("exact").value = lab("lance").value;
  labUpdate(false);
};
lab("goalBid").addEventListener("click", (ev) => {
  ev.preventDefault();
  if (!lastQuote) return;
  const amount = lastQuote.minimum;
  lab("exact").valueAsNumber = amount;
  labUpdate(true);
  lab("exact").focus({ preventScroll: true });
});
for (let id of ["unitCost", "labQty", "labTax", "labGoal", "exact"]) lab(id).oninput = () => labUpdate();
lab("restore").onclick = () => {
  for (let id of ["unitCost", "labQty", "labTax", "labGoal", "exact"]) lab(id).value = lab(id).defaultValue;
  labUpdate();
};
function placeLab(ev) {
  let box = lab("scope").getBoundingClientRect(),
    t = Math.min(1, Math.max(0, (ev.clientX - box.left) / box.width)),
    r = lab("lance");
  if (r.disabled) return;
  r.value = +r.min + t * (r.max - r.min);
  r.oninput();
}
lab("scope").onpointerdown = (e) => {
  e.currentTarget.setPointerCapture(e.pointerId);
  placeLab(e);
};
lab("scope").onpointermove = (e) => {
  if (e.currentTarget.hasPointerCapture(e.pointerId)) placeLab(e);
};
labUpdate();
let pins = [],
  jumpItems = [],
  cursor = 0;
function setLab(x) {
  for (let [key, n] of Object.entries({
    unitCost: x.c,
    labQty: x.q,
    labTax: x.t,
    labGoal: x.g,
    exact: x.b,
  }))
    $(key).value = n;
  labUpdate();
}
function loadOffer(i) {
  let r = rows[i];
  navigate(8);
  setLab({ c: r[3], q: 1, t: +val("c0"), g: +val("c4"), b: Math.ceil(r[3] * 125) / 100 });
  $("labFields").hidden = false;
  $("tweak").setAttribute("aria-expanded", "true");
  flash("Custo de " + r[1] + " carregado. Confira frete e extras.");
}
function pinBid() {
  if (!lastQuote) return flash("Revise os valores antes de guardar.");
  if (pins.some((x) => ["b", "q", "c", "t", "g"].every((k) => x[k] === lastQuote[k])))
    return flash("Este lance já está na comparação.");
  if (pins.length >= 4) return flash("Remova uma opção antes de guardar outra.");
  pins.push({ ...lastQuote });
  listPins();
}
function listPins() {
  $("options").innerHTML =
    pins
      .map(
        (x, j) =>
          "<div class=choice><div class=row><b>" +
          money(x.b) +
          '</b><span class="tag ' +
          (x.b >= x.minimum ? "green" : "warn") +
          '">' +
          x.margin.toFixed(2).replace(".", ",") +
          "%</span></div><small>" +
          x.q +
          " × " +
          money(x.c) +
          " de custo · " +
          x.t +
          '% de deduções</small><div class="row line"><span>Lucro total</span>' +
          money(x.net) +
          '</div><div class=row><button onclick="setLab(pins[' +
          j +
          '])">Reabrir</button><button onclick="proposal(0,{bid:' +
          +(x.b * x.q).toFixed(2) +
          ",cost:" +
          +(x.b * x.q - x.net).toFixed(2) +
          '})">Criar proposta</button><button aria-label="Remover opção ' +
          (j + 1) +
          '" onclick="pins.splice(' +
          j +
          ',1);listPins()">×</button></div></div>',
      )
      .join("") +
    (pins.length
      ? "<small>Comparação temporária. Crie uma proposta para registrar os valores.</small>"
      : "<div class=empty>O primeiro lance que você guardar aparecerá aqui.</div>");
}
function jumpOpen() {
  if (document.querySelector("dialog[open]")) return;
  $("jump").showModal();
  $("query").value = "";
  jumpSearch();
  $("query").focus();
}
function jumpSearch() {
  let term = norm(val("query"));
  cursor = 0;
  jumpItems = [
    ...names.map((title, i) => ({ title, section: "Tela", go: () => navigate(i) })),
    { title: "Nova proposta", section: "Ação", go: () => proposal() },
    ...ledger.map((p) => ({
      title: p.title + " · " + p.org,
      section: "Proposta",
      go: () => proposal(p.id),
    })),
    ...rows.map((r, i) => ({
      title: r[1] + " · " + r[0],
      section: "Simular custo",
      go: () => loadOffer(i),
    })),
  ]
    .filter((x) => norm(x.title + " " + x.section).includes(term))
    .slice(0, 22);
  $("matches").innerHTML =
    jumpItems
      .map(
        (x, i) =>
          '<button onclick="jumpGo(' +
          i +
          ')"><span>' +
          esc(x.title) +
          "</span><small>" +
          x.section +
          "</small></button>",
      )
      .join("") || "<p>Nenhum resultado.</p>";
  highlight();
}
function highlight() {
  Array.from($("matches").children).forEach((n, i) => {
    n.classList.toggle("highlight", i === cursor);
    if (i === cursor) n.scrollIntoView({ block: "nearest" });
  });
}
function jumpGo(i) {
  if (!jumpItems[i]) return;
  $("jump").close();
  $("side").classList.remove("open");
  jumpItems[i].go();
}
$("query").oninput = jumpSearch;
$("query").onkeydown = (e) => {
  let n = jumpItems.length;
  if (!n) return;
  if (e.key === "Enter") {
    e.preventDefault();
    jumpGo(cursor);
  } else if (["ArrowDown", "ArrowUp"].includes(e.key)) {
    e.preventDefault();
    cursor = (cursor + (e.key === "ArrowDown" ? 1 : n - 1)) % n;
    highlight();
  }
};
document.addEventListener("keydown", (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
    e.preventDefault();
    jumpOpen();
  }
  if (e.key === "Escape") $("side").classList.remove("open");
});
function exportDates() {
  let items = events().filter((x) => stamp(x.due) > Date.now());
  if (!items.length) return flash("Não há prazos futuros para exportar.");
  let utc = (t) => new Date(t).toISOString().replace(/[-:]/g, "").split(".")[0] + "Z",
    clean = (s) =>
      String(s)
        .replace(/[\r\n]/g, " ")
        .replace(/[\\;,]/g, (c) => "\\" + c);
  let lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Crivexo//Prazos//PT",
    ...items.flatMap((e) => [
      "BEGIN:VEVENT",
      "UID:" + encodeURIComponent((company || "local") + "-" + (e.id || e.key)) + "@crivexo",
      "DTSTAMP:" + utc(Date.now()),
      "DTSTART:" + utc(stamp(e.due)),
      "SUMMARY:Prazo - " + clean(e.title),
      "BEGIN:VALARM",
      "TRIGGER:-PT1H",
      "ACTION:DISPLAY",
      "DESCRIPTION:Prazo em uma hora",
      "END:VALARM",
      "END:VEVENT",
    ]),
    "END:VCALENDAR",
  ];
  let a = document.createElement("a");
  a.download = "Crivexo_prazos.ics";
  a.href = URL.createObjectURL(
    new Blob([lines.join("\r\n") + "\r\n"], { type: "text/calendar;charset=utf-8" }),
  );
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 3000);
  flash("Importe o arquivo na agenda. As datas não sincronizam automaticamente.");
}
listPins();

let company = "",
  revision = 0,
  saving = false;
const notice = (s) => ($("sync").textContent = s);
async function saveCloud() {
  if (!company) return;
  if (saving) {
    flash("Gravação em curso. Aguarde e salve novamente.");
    return;
  }
  saving = true;
  notice("Salvando…");
  try {
    let data = {
      ledger,
      rows,
      sample,
      saved,
      params: [0, 1, 2, 3, 4].map((i) => val("c" + i)),
      fields: ["name", "q", "v", "terms", "disc"].map(val),
    };
    let res = await apiCloud("save", { id: company, revision, data });
    revision = res.revision;
    flash("Dados da empresa salvos");
    notice("Salvo · " + new Date().toLocaleTimeString("pt-BR"));
    return true;
  } catch (e) {
    notice(e.message);
    return false;
  } finally {
    saving = false;
  }
}
async function openCompany(id) {
  if (!id || saving) {
    $("companies").value = company;
    return;
  }
  try {
    saving = true;
    let r = await apiCloud("read", { id }),
      o = r.data;
    $("extra").value = "";
    $("uf").value = "";
    $("disc").value = 10;
    clearManager();
    resetAll();
    $("end").value = brdate(Date.now() + 7 * 86400000);
    for (let j = 0; j < 5; j++) $("m" + j).value = "";
    $("list").scrollTop = 0;
    company = id;
    revision = r.revision;
    $("companies").value = id;
    ledger = o.ledger || [];
    rows = o.sample ? [] : o.rows || [];
    sample = false;
    saved = Object.fromEntries(Object.entries(o.saved || {}).filter(([k, x]) => !x.arch && !x.fake));
    costs(o.params || [0, 0, 0, 0, 8]);
    ["name", "q", "v", "terms", "disc"].forEach(
      (x, j) => ($(x).value = o.fields?.[j] ?? (j === 4 ? 10 : "")),
    );
    render();
    navigate(5);
    notice("Use Salvar após editar.");
    $("start").close();
    $("saveBtn").disabled = false;
  } catch (e) {
    $("companies").value = company;
    notice(e.message);
  } finally {
    saving = false;
  }
}
async function newCompany() {
  try {
    let c = await apiCloud("create", { name: val("orgName") });
    $("companies").add(new Option(c.name, c.id));
    $("orgName").value = "";
    await openCompany(c.id);
  } catch (e) {
    $("orgError").textContent = e.message;
  }
}
async function boot() {
  if (preview) {
    resetAll();
    let quick = new URLSearchParams(location.hash.slice(1));
    navigate(location.hash === "#simular" || quick.has("price") ? 8 : 5);
    if (quick.has("price")) {
      let value = Number(quick.get("price")),
        amount = Number(quick.get("qty"));
      $("labFields").hidden = false;
      $("tweak").setAttribute("aria-expanded", "true");
      $("unitCost").value = "";
      $("labQty").value = Number.isInteger(amount) && amount > 0 ? amount : 1;
      $("exact").value = value > 0 ? value : "";
      labUpdate();
      $("labAlert").textContent =
        "Informe seu custo por unidade e confira o lance, as deduções e a quantidade.";
    }
    $("cloud").innerHTML = "Teste sem cadastro. Os dados são apagados quando você recarrega a página.";
    return;
  }
  try {
    let s = await apiCloud("status");
    if (!s.active) {
      location.replace("./");
      return;
    }
    $("account").textContent = s.test ? "Teste de 7 dias · só neste navegador" : "Conta Google";
    navigate(5);
    let { items } = await apiCloud("list");
    for (let c of items) $("companies").add(new Option(c.name, c.id));
    if (items.length) await openCompany(items[0].id);
    else $("start").showModal();
  } catch (e) {
    notice(e.message);
  }
}
boot();
