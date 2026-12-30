import { jwtVerify, createRemoteJWKSet } from "./jose.js";
const keys = createRemoteJWKSet(new URL("https://www.googleapis.com/oauth2/v3/certs"));
const respond = (x, status = 200, cookie) =>
  new Response(JSON.stringify(x), {
    status,
    headers: {
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
      ...(cookie ? { "Set-Cookie": cookie } : {}),
    },
  });
const cookie = (s, t) => "__Host-crivexo=" + s + "; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=" + t;
const hash = async (s) =>
  Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s))), (v) =>
    v.toString(16).padStart(2, "0"),
  ).join("");
export default {
  async fetch(req, env) {
    const url = new URL(req.url),
      path = url.pathname,
      db = env.DB,
      client = env.GOOGLE_CLIENT_ID || "",
      expiry = 604800,
      now = Date.now();
    if (!path.startsWith("/api/"))
      return env.ASSETS.fetch(path === "/" ? new Request(new URL("/index.html", url), req) : req);
    if (
      req.method !== "POST" ||
      req.headers.get("Origin") !== url.origin ||
      req.headers.get("content-type") !== "application/json"
    )
      return respond({}, 403);
    try {
      let raw = await req.text();
      if (new TextEncoder().encode(raw).length > 1450000)
        return respond({ error: "Limite de 1,4 MB por empresa. Reduza o catálogo ou as análises." }, 413);
      let input = JSON.parse(raw),
        sid = await hash(
          (req.headers.get("cookie") || "").match(/(?:^|; )__Host-crivexo=([^;]+)/)?.[1] || "",
        );
      const query = (sql, ...params) => db.prepare(sql).bind(...params);
      let session = await query("SELECT owner FROM sessions WHERE id=? AND expires>?", sid, now).first(),
        owner = session?.owner?.startsWith("g:") ? session.owner : null;
      if (path === "/api/status")
        return respond({ client, active: !!owner, test: owner?.startsWith("pilot:") });
      if (path === "/api/logout") {
        await query("DELETE FROM sessions WHERE id=?", sid).run();
        return respond({}, 200, cookie("", 0));
      }
      if (path === "/api/pilot") return respond({}, 403);
      if (path === "/api/google") {
        if (!client) return respond({}, 403);
        try {
          let { payload } = await jwtVerify(input.token, keys, {
            issuer: ["https://accounts.google.com", "accounts.google.com"],
            audience: client,
            algorithms: ["RS256"],
            requiredClaims: ["exp", "sub"],
          });
          if (!payload.email_verified || !payload.sub) return respond({}, 401);
          owner = "g:" + payload.sub;
        } catch {
          return respond({ error: "Login recusado pelo Google." }, 401);
        }

        let token = crypto.randomUUID() + crypto.randomUUID();
        await db.batch([
          query("DELETE FROM sessions WHERE expires<=? OR id=?", now, sid),
          query("INSERT INTO sessions VALUES (?,?,?)", await hash(token), owner, now + expiry * 1000),
        ]);
        return respond({}, 200, cookie(token, expiry));
      }
      if (!owner) return respond({ error: "Sessão encerrada. Entre novamente." }, 401);
      if (path === "/api/list")
        return respond({
          items: (await query("SELECT id,name FROM companies WHERE owner=? ORDER BY name", owner).all())
            .results,
        });
      if (path === "/api/create") {
        let name = String(input.name || "").trim(),
          id = crypto.randomUUID();
        if (!name || name.length > 70)
          return respond({ error: "Informe um nome com até 70 caracteres." }, 400);
        let r = await query(
          "INSERT OR IGNORE INTO companies(id,owner,name) VALUES (?,?,?)",
          id,
          owner,
          name,
        ).run();
        return r.meta.changes
          ? respond({ id, name })
          : respond({ error: "Já existe uma empresa com esse nome." }, 409);
      }
      if (path === "/api/read") {
        let r = await query(
          "SELECT data,revision FROM companies WHERE id=? AND owner=?",
          input.id,
          owner,
        ).first();
        return r ? respond({ data: JSON.parse(r.data), revision: r.revision }) : respond({}, 404);
      }
      if (path === "/api/save") {
        let result = await query(
          "UPDATE companies SET data=?, revision=revision+1 WHERE id=? AND owner=? AND revision=?",
          JSON.stringify(input.data),
          input.id,
          owner,
          input.revision,
        ).run();
        return result.meta.changes
          ? respond({ revision: input.revision + 1 })
          : respond({ error: "Versão diferente. Reabra a empresa antes de salvar." }, 409);
      }
      return respond({}, 404);
    } catch {
      return respond({ error: "Não foi possível acessar o banco. Tente novamente." }, 500);
    }
  },
};
