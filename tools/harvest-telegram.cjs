// Сбор ссылок на файлы из публичных веб-версий Telegram-каналов (https://t.me/s/<канал>), без входа в Telegram.
//   node tools/harvest-telegram.cjs <out.json> <канал|страница-с-ссылками> ...
// Аргументы: имена каналов, ссылки t.me/<канал> или страницы (drive2 и т.п.), на которых ищутся ссылки на каналы.
// Закрытые чаты (t.me/+…, joinchat) не открываются. Пауза между запросами, не более 12 страниц истории на канал.
const fs = require("node:fs");
const yd = require("../desktop/yadisk.cjs");

const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130 Safari/537.36";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const CLOUD = /https?:\/\/(?:disk\.yandex\.(?:ru|com|kz|by)\/(?:d|i)\/[\w-]+|yadi\.sk\/(?:d|i)\/[\w-]+|drive\.google\.com\/(?:file\/d\/[\w-]+|drive\/folders\/[\w-]+)|mega\.nz\/(?:file|folder)\/[\w#!-]+|cloud\.mail\.ru\/public\/[\w/-]+)/g;
const TG = /https?:\/\/t\.me\/(?:s\/)?([A-Za-z][\w]{3,31})(?=[/"'?\s<]|$)/g;
const SKIP = new Set(["share", "joinchat", "addstickers", "proxy", "iv", "s", "c", "addlist", "boost"]);
const MAKES = ["BYD", "Changan", "Chery", "Dongfeng", "DongFeng", "Exeed", "FAW", "Foton", "GAC", "Geely", "Great Wall", "Haval", "Hongqi", "JAC", "Jetour", "Kaiyi", "Li Auto", "Lixiang", "Lifan", "Omoda", "Tank", "Zeekr", "Jaecoo", "Wey", "Voyah", "Lynk", "Tenet", "Livan", "Bestune", "Hyptec", "Aion", "Denza", "Belgee", "Monjaro", "Coolray", "Atlas", "Tugella", "Tiggo", "Jolion", "Dargo", "Dashing", "Song", "Qin", "Seal"];
const MODEL_MAKE = { Monjaro: "Geely", Coolray: "Geely", Atlas: "Geely", Tugella: "Geely", Tiggo: "Chery", Jolion: "Haval", Dargo: "Haval", Dashing: "Jetour", Song: "BYD", Qin: "BYD", Seal: "BYD", Lixiang: "Li" };

function carFromText(text) {
  for (const m of MAKES) {
    const re = new RegExp(`(^|[^A-Za-z])${m}(?=[^A-Za-z]|$)\\s*([A-Za-z0-9][\\w\\- ]{0,20})?`, "i");
    const hit = text.match(re);
    if (hit) {
      const make = MODEL_MAKE[m] || (m === "Dongfeng" ? "DongFeng" : m === "Li Auto" ? "Li" : m);
      const model = MODEL_MAKE[m] ? m : (hit[2] || "").trim().split(/\s{2,}|[.,;:]/)[0] || null;
      return { make, model };
    }
  }
  return { make: null, model: null };
}

async function get(url) {
  const r = await fetch(url, { headers: { "User-Agent": UA, "Accept-Language": "ru-RU,ru;q=0.9" } });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.text();
}

(async () => {
  const [outFile, ...args] = process.argv.slice(2);
  const out = fs.existsSync(outFile) ? JSON.parse(fs.readFileSync(outFile, "utf8")) : { pages: {}, links: {}, channels: {} };
  out.channels = out.channels || {};
  const channels = new Set();
  for (const a of args) {
    if (/^https?:\/\/t\.me\//.test(a) || /^[A-Za-z]\w{3,31}$/.test(a)) {
      const name = a.replace(/^https?:\/\/t\.me\/(s\/)?/, "").split(/[/?]/)[0];
      if (!SKIP.has(name.toLowerCase())) channels.add(name);
      continue;
    }
    try {
      await sleep(1200);
      const html = await get(a);
      for (const m of html.matchAll(TG)) if (!SKIP.has(m[1].toLowerCase())) channels.add(m[1]);
    } catch (e) {
      console.log("страница недоступна:", a, e.message);
    }
  }
  console.log("каналов:", channels.size, [...channels].join(", "));
  for (const ch of channels) {
    if (out.channels[ch]?.done) continue;
    let before = "";
    let pages = 0;
    let found = 0;
    let title = "";
    while (pages < 12) {
      await sleep(1500);
      let html;
      try {
        html = await get(`https://t.me/s/${ch}${before ? `?before=${before}` : ""}`);
      } catch (e) {
        out.channels[ch] = { error: e.message };
        break;
      }
      pages++;
      title = title || ((html.match(/<meta property="og:title" content="([^"]*)"/) || [])[1] || ch);
      if (!/tgme_widget_message_wrap/.test(html)) {
        out.channels[ch] = { title, note: "нет публичной ленты (чат или закрытый канал)" };
        break;
      }
      const msgs = [...html.matchAll(/data-post="([^"]+)"[\s\S]*?(?=data-post="|$)/g)];
      let minId = Infinity;
      for (const m of msgs) {
        const post = m[1];
        const id = Number(post.split("/")[1]);
        if (id < minId) minId = id;
        const body = m[0];
        const text = body.replace(/<br\s*\/?>/g, " ").replace(/<[^>]+>/g, " ").replace(/&quot;/g, '"').replace(/&amp;/g, "&").replace(/\s+/g, " ").slice(0, 600);
        const clouds = [...new Set((body.match(CLOUD) || []).map((x) => x.replace(/[).,]+$/, "")))];
        if (!clouds.length) continue;
        const car = carFromText(`${text} ${title}`);
        const pageUrl = `https://t.me/${post}`;
        out.pages[pageUrl] = { title: `${title}: ${text.slice(0, 140)}`, ...car, clouds };
        for (const c of clouds) {
          if (!out.links[c]) {
            out.links[c] = { pages: [pageUrl], car, title: `${title}: ${text.slice(0, 140)}` };
            found++;
          }
        }
      }
      if (!Number.isFinite(minId) || minId <= 1) break;
      before = String(minId);
    }
    out.channels[ch] = { ...(out.channels[ch] || {}), title, pages, found, done: true };
    console.log(`канал ${ch} (${title}): страниц ${pages}, новых ссылок ${found}`);
    fs.writeFileSync(outFile, JSON.stringify(out, null, 1));
  }
  for (const [link, info] of Object.entries(out.links)) {
    if (info.files || info.error || !/disk\.yandex|yadi\.sk/.test(link)) continue;
    await sleep(500);
    try {
      const j = await yd.meta(link);
      if (j.type === "file") info.files = [{ name: j.name, path: null, size: j.size, sha256: j.sha256 || null, md5: j.md5 || null }];
      else {
        info.files = [];
        for (const it of j._embedded?.items || []) {
          if (it.type === "file") info.files.push({ name: it.name, path: it.path, size: it.size, sha256: it.sha256 || null, md5: it.md5 || null });
          else {
            await sleep(400);
            try {
              const sub = await yd.meta(link, it.path);
              for (const s of sub._embedded?.items || []) if (s.type === "file") info.files.push({ name: s.name, path: s.path, size: s.size, sha256: s.sha256 || null, md5: s.md5 || null });
            } catch {
              // вложенная папка недоступна
            }
          }
        }
      }
      console.log(`YD ${link} → ${info.files.length} файлов`);
    } catch (e) {
      info.error = e.message;
    }
    fs.writeFileSync(outFile, JSON.stringify(out, null, 1));
  }
})();
