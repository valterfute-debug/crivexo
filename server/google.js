async function call(route, body = {}) {
  let r = await fetch("/api/" + route, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!r.ok) throw Error("Não foi possível entrar. Confira a conta Google e tente novamente.");
  return r.json();
}
async function login() {
  const sign = document.querySelector("#sign"),
    s = await call("status");
  if (s.active) {
    sign.href = "./app.html";
    sign.textContent = "Minha conta";
    return;
  }
  if (!s.client) return;
  let g = document.createElement("script");
  g.src = "https://accounts.google.com/gsi/client";
  g.onload = () => {
    let area = document.createElement("div");
    sign.replaceWith(area);
    google.accounts.id.initialize({
      client_id: s.client,
      callback: async ({ credential }) => {
        try {
          await call("google", { token: credential });
          location.href = "./app.html";
        } catch (e) {
          alert(e.message);
        }
      },
    });
    google.accounts.id.renderButton(area, { theme: "outline", size: "medium", locale: "pt-BR" });
  };
  document.head.append(g);
}
login().catch(() => {});
