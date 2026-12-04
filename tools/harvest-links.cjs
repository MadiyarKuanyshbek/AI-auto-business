// Сбор публичных ссылок на файлы прошивок со страниц сообществ (drive2.ru, wiki клубов и т.п.).
//   node tools/harvest-links.cjs <seeds.txt> <out.json>
// seeds.txt: по одной ссылке на строку. Страницы читаются как обычный HTML (без входа, без обхода защиты),
// с паузой между запросами. Ссылки Яндекс Диска раскрываются через открытый API (имя, размер, SHA-256).
const fs = require("node:fs");
const yd = require("../desktop/yadisk.cjs");

const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130 Safari/537.36";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const CLOUD = /https?:\/\/(?:disk\.yandex\.(?:ru|com|kz|by)\/(?:d|i)\/[\w-]+|yadi\.sk\/(?:d|i)\/[\w-]+|drive\.google\.com\/(?:file\/d\/[\w-]+|drive\/folders\/[\w-]+)|mega\.nz\/(?:file|folder)\/[\w#!-]+|cloud\.mail\.ru\/public\/[\w/-]+)/g;
const POST = /https?:\/\/www\.drive2\.ru\/(?:l|b|o\/b)\/\d+\/?/g;
const FIRMWARE_WORDS = /прошив|firmware|обновлени|update|ГУ|мультимед|магнитол|русиф|MCU|OTA|车机|固件/i;
const FILE_EXT = /\.(zip|rar|7z|img|bin|tar|gz|tgz|lz4|upd|pkg|apk|iso|ota|mcu|hex|s19|dat|xz)$/i;

// Марка/модель из заголовка drive2: «… — Haval Jolion бензин, 1,5 л, 2025 года»
const MAKES = ["BYD", "Changan", "Chery", "DongFeng", "Dongfeng", "Exeed", "FAW", "Foton", "GAC", "Geely", "Great Wall", "Haval", "Hongqi", "JAC", "Jetour", "Kaiyi", "Li", "Lifan", "Omoda", "Tank", "Zeekr", "Jaecoo", "Wey", "Voyah", "Lynk & Co", "Tenet", "Livan", "Bestune", "Hyptec", "Aion", "Denza", "Ora", "BAIC", "Xpeng", "Nio", "Avatr", "Belgee", "Solaris", "Moskvich", "Evolute", "Rox"];
function carFromTitle(title) {
  const tail = String(title).split(" — ").slice(1).join(" — ") || String(title);
  for (const m of MAKES) {
    const i = tail.indexOf(m + " ");
    if (i >= 0) {
      const rest = tail.slice(i + m.length + 1).split(/ (?:бензин|дизель|электро|гибрид)|,| \d,\d л| на DRIVE2/)[0].trim();
      return { make: m === "Dongfeng" ? "DongFeng" : m, model: rest.slice(0, 40) || null };
    }
  }
  return { make: null, model: null };
}

async function getPage(url) {
  const r = await fetch(url, { headers: { "User-Agent": UA, "Accept-Language": "ru-RU,ru;q=0.9" }, redirect: "follow" });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.text();
}

async function expandYandex(url, depth = 0) {
  const out = [];
  const j = await yd.meta(url);
  if (j.type === "file") return [{ name: j.name, path: null, size: j.size, sha256: j.sha256 || null, md5: j.md5 || null }];
  for (const it of j._embedded?.items || []) {
    if (it.type === "file") out.push({ name: it.name, path: it.path, size: it.size, sha256: it.sha256 || null, md5: it.md5 || null });
    else if (depth < 2) {
      await sleep(400);
      try {
        const sub = await yd.meta(url, it.path);
        for (const s of sub._embedded?.items || []) if (s.type === "file") out.push({ name: s.name, path: s.path, size: s.size, sha256: s.sha256 || null, md5: s.md5 || null });
      } catch {
        // папка недоступна: пропускаем
      }
    }
  }
  return out;
}

(async () => {
  const [seedFile, outFile] = process.argv.slice(2);
  const seeds = fs.readFileSync(seedFile, "utf8").split(/\r?\n/).map((s) => s.trim()).filter((s) => /^https?:\/\//.test(s));
  const prev = fs.existsSync(outFile) ? JSON.parse(fs.readFileSync(outFile, "utf8")) : { pages: {}, links: {} };
  const queue = [...new Set(seeds)].map((u) => ({ u, depth: 0 }));
  const seen = new Set(Object.keys(prev.pages));
  let n = 0;
  while (queue.length && n < 400) {
    const { u, depth } = queue.shift();
    if (seen.has(u)) continue;
    seen.add(u);
    n++;
    await sleep(1500);
    let html;
    try {
      html = await getPage(u);
    } catch (e) {
      prev.pages[u] = { error: e.message };
      continue;
    }
    const title = ((html.match(/<title>([^<]*)/) || [])[1] || "").replace(/&quot;/g, '"').replace(/&#\d+;/g, "").trim();
    const car = carFromTitle(title);
    const text = html.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<[^>]+>/g, " ");
    const paidHint = /(\d[\d\s]{2,}\s?(₽|руб))|стоимост|прайс|купить прошивк/i.test(text);
    const clouds = [...new Set((html.match(CLOUD) || []).map((x) => x.replace(/[).,]+$/, "")))];
    prev.pages[u] = { title, ...car, clouds, paidHint, at: new Date().toISOString() };
    console.log(`[${n}] ${title.slice(0, 90)} | ссылок на файлы: ${clouds.length}`);
    for (const c of clouds) if (!prev.links[c]) prev.links[c] = { pages: [u], car, paidHint, title };
      else if (!prev.links[c].pages.includes(u)) prev.links[c].pages.push(u);
    if (depth < 1 && FIRMWARE_WORDS.test(title)) {
      // ссылки на другие посты: абсолютные и относительные (href="/l/123/"), только с «прошивочными» словами рядом
      const rel = [...html.matchAll(/href="(\/(?:l|b|o\/b)\/\d+\/?)"[^>]*>([^<]{0,160})</g)].filter((m) => FIRMWARE_WORDS.test(m[2])).map((m) => `https://www.drive2.ru${m[1]}`);
      for (const p of new Set([...(html.match(POST) || []).filter(() => false), ...rel])) {
        const norm = p.endsWith("/") ? p : p + "/";
        if (!seen.has(norm)) queue.push({ u: norm, depth: depth + 1 });
      }
    }
    fs.writeFileSync(outFile, JSON.stringify(prev, null, 1));
  }
  // Раскрытие ссылок Яндекс Диска
  for (const [link, info] of Object.entries(prev.links)) {
    if (info.files || !/disk\.yandex|yadi\.sk/.test(link)) continue;
    await sleep(600);
    try {
      info.files = await expandYandex(link);
      info.firmwareFiles = info.files.filter((f) => FILE_EXT.test(f.name) && f.size > 1_000_000).length;
    } catch (e) {
      info.error = e.message;
    }
    console.log(`YD ${link} → ${info.error || `${info.files.length} файлов, похожих на прошивки ${info.firmwareFiles}`}`);
    fs.writeFileSync(outFile, JSON.stringify(prev, null, 1));
  }
})();
