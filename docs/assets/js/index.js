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
