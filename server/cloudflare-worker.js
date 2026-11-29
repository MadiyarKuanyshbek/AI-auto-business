// Сервер синхронизации AutoFlash на бесплатном тарифе Cloudflare Workers + KV.
// Хранит один файл (снимок заметок и настроек) и отдаёт его только по вашему ключу.
// Инструкция: server/README.md
//
// Переменные окружения Worker:
//   SYNC_TOKEN : длинный секретный ключ (придумайте сами, 32+ знака)
// Привязка KV:
//   SYNC_KV    : хранилище KV (имя привязки именно такое)

const MAX_BYTES = 5 * 1024 * 1024;

function json(status, body) {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });
}

export default {
  async fetch(request, env) {
    const auth = request.headers.get("Authorization") || "";
    if (!env.SYNC_TOKEN || auth !== `Bearer ${env.SYNC_TOKEN}`) return json(401, { error: "unauthorized" });
    const url = new URL(request.url);
    if (url.pathname !== "/sync") return json(404, { error: "not found" });

    if (request.method === "GET") {
      const data = await env.SYNC_KV.get("snapshot");
      return data ? new Response(data, { headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } }) : json(404, { error: "empty" });
    }
    if (request.method === "PUT") {
      const text = await request.text();
      if (text.length > MAX_BYTES) return json(413, { error: "too large" });
      let parsed;
      try {
        parsed = JSON.parse(text);
      } catch {
        return json(400, { error: "bad json" });
      }
      if (!parsed || parsed.format !== "autoflash-sync") return json(400, { error: "not autoflash" });
      await env.SYNC_KV.put("snapshot", text);
      return json(200, { ok: true });
    }
    return json(405, { error: "method" });
  },
};
