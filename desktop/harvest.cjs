// Автоматический сбор публичных ссылок на файлы со страниц сообществ, которые нашёл фоновый поиск
// (drive2.ru, wiki клубов, публичные ленты Telegram t.me/s/…). Страницы читаются как обычный HTML, без входа,
// с паузами; закрытые чаты, CAPTCHA и платные разделы не обходятся. Ссылки Яндекс Диска раскрываются через открытый API.
"use strict";
const yd = require("./yadisk.cjs");

const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130 Safari/537.36";
const CLOUD = /https?:\/\/(?:disk\.yandex\.(?:ru|com|kz|by)\/(?:d|i)\/[\w-]+|yadi\.sk\/(?:d|i)\/[\w-]+)/g;
const FILE_EXT = /\.(zip|rar|7z|img|bin|tar|gz|tgz|lz4|upd|pkg|apk|iso|ota|mcu|hex|dat|xz)$/i;
const COMMUNITY_HOSTS = /(^|\.)drive2\.ru$|(^|\.)gwm-club\.ru$|^t\.me$|(^|\.)drom\.ru$|(^|\.)tiggoclub\.ru$|(^|\.)haval-club\.ru$/i;

const MAKES = ["BYD", "Changan", "Chery", "DongFeng", "Dongfeng", "Exeed", "FAW", "Foton", "GAC", "Geely", "Great Wall", "Haval", "Hongqi", "JAC", "Jetour", "Kaiyi", "Li", "Lifan", "Omoda", "Tank", "Zeekr", "Jaecoo", "Wey", "Voyah", "Lynk & Co", "Tenet", "Livan", "Bestune", "Hyptec", "Aion", "Denza", "Belgee"];

function carFromTitle(title) {
  const tail = String(title).split(" — ").slice(1).join(" — ") || String(title);
  for (const m of MAKES) {
    const i = tail.indexOf(`${m} `);
    if (i >= 0) {
      const rest = tail.slice(i + m.length + 1).split(/ (?:бензин|дизель|электро|гибрид)|,| \d,\d л| на DRIVE2/)[0].trim();
      return { make: m === "Dongfeng" ? "DongFeng" : m, model: rest.slice(0, 40) || null };
    }
  }
  return { make: null, model: null };
}

function typeOf(name) {
  const n = name.toLowerCase();
  if (/\.apk$/.test(n)) return "Application Package";
  if (/cerence|voice|голос|语音/.test(n) && !/withspeech/.test(n)) return "Voice Package";
  if (/turbodog|navi|(^|[^a-z])maps?([^a-z]|$)|карт|导航|地图/.test(n)) return "Navigation / Maps";
  if (/lang|русиф|_rus|语言/.test(n)) return "Language Package";
  if (/mcu/.test(n)) return "MCU";
  if (/hack|tool|adb|client/.test(n)) return "Service tool (не прошивка)";
  if (/update|full|ota|firmware|прошив|sop|_a10|r\d+\.\d+|chery_update|gwm_os|\.(zip|rar|7z|img|tar|gz)$/.test(n)) return "Head Unit / IVI OS";
  return "Unknown";
}
const policy = (name) => (/premium|_max_|ultra|assist|-mod-|crack|patched/i.test(name) ? "paid" : "free");

const isCommunityPage = (url) => {
  try {
    return COMMUNITY_HOSTS.test(new URL(url).hostname);
  } catch {
    return false;
  }
};

async function pageLinks(url, fetchImpl = fetch) {
  const r = await fetchImpl(url, { headers: { "User-Agent": UA, "Accept-Language": "ru-RU,ru;q=0.9" }, redirect: "follow" });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  const html = await r.text();
  const title = ((html.match(/<title>([^<]*)/) || [])[1] || "").replace(/&quot;/g, '"').trim();
  const links = [...new Set((html.match(CLOUD) || []).map((x) => x.replace(/[).,]+$/, "")))];
  return { title, links };
}

/** Файлы публичной ссылки (с одним уровнем вложенных папок). Только похожие на прошивки/пакеты, больше 1 МБ. */
async function yandexFiles(link) {
  const j = await yd.meta(link);
  const out = [];
  if (j.type === "file") out.push({ name: j.name, path: null, size: j.size, sha256: j.sha256 || null });
  else
    for (const it of j._embedded?.items || []) {
      if (it.type === "file") out.push({ name: it.name, path: it.path, size: it.size, sha256: it.sha256 || null });
      else {
        try {
          const sub = await yd.meta(link, it.path);
          for (const s of sub._embedded?.items || []) if (s.type === "file") out.push({ name: s.name, path: s.path, size: s.size, sha256: s.sha256 || null });
        } catch {
          // вложенная папка недоступна
        }
      }
    }
  return out.filter((f) => FILE_EXT.test(f.name) && f.size > 1_000_000);
}

module.exports = { isCommunityPage, pageLinks, yandexFiles, carFromTitle, typeOf, policy };
