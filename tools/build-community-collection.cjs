// Строит desktop/collections/community.json из результата tools/harvest-links.cjs:
// файлы с публичных ссылок Яндекс Диска, найденных в постах владельцев (drive2.ru и др.).
//   node tools/build-community-collection.cjs <links.json> [<links2.json> …]
const fs = require("node:fs");

const FILE_EXT = /\.(zip|rar|7z|img|bin|tar|gz|tgz|lz4|upd|pkg|apk|iso|ota|mcu|hex|s19|dat|xz)$/i;
function typeOf(name) {
  const n = name.toLowerCase();
  if (/cerence|voice|speech|голос|语音/.test(n) && !/withspeech/.test(n)) return "Voice Package";
  if (/\.apk$/.test(n) || /^apk\./.test(n)) return "Application Package";
  if (/turbodog|navi|(^|[^a-z])maps?([^a-z]|$)|карт|导航|地图/.test(n)) return "Navigation / Maps";
  if (/lang|русиф|rus|语言/.test(n)) return "Language Package";
  if (/mcu/.test(n)) return "MCU";
  if (/hack|tool|adb/.test(n)) return "Service tool (не прошивка)";
  if (/lk\.bin|boot|recovery/.test(n)) return "Partition image (модифицированный раздел)";
  if (/update|full|ota|firmware|прошив|sop|_a10|r\d+\.\d+|\d{6}_r|chery_update|gwm_os/.test(n) || /\.(zip|rar|7z|img|tar|gz)$/.test(n)) return "Head Unit / IVI OS";
  return "Unknown";
}
function carOverride(title, make, model) {
  if (/EXEED RX/i.test(title)) return { make: "Exeed", model: "RX (дилерские РФ)" };
  return { make, model };
}

const merged = { pages: {}, links: {} };
for (const f of process.argv.slice(2)) {
  const j = JSON.parse(fs.readFileSync(f, "utf8"));
  Object.assign(merged.pages, j.pages);
  for (const [k, v] of Object.entries(j.links)) merged.links[k] = { ...(merged.links[k] || {}), ...v };
}
const packages = [];
for (const [url, info] of Object.entries(merged.links)) {
  if (!info.files) continue;
  const page = info.pages[0];
  const title = merged.pages[page]?.title || info.title || "";
  const car = carOverride(title, info.car?.make, info.car?.model);
  for (const f of info.files) {
    if (!FILE_EXT.test(f.name) || f.size < 1_000_000) continue;
    const type = typeOf(f.name);
    packages.push({
      brand: car.make || "Не определена", model: car.model || "не указана", title: `${f.name} (из поста: ${title.split(" | ")[0].slice(0, 120)})`, url, path: f.path, name: f.name, size: f.size,
      sha256: f.sha256, md5: f.md5, policy: /premium|_max_|ultra|assist|-mod-|crack|patched/i.test(f.name) ? "paid" : "free", region: "Россия (посты владельцев)", firmwareType: type,
      description: `Файл из публичной ссылки в посте ${page}. Источник — сообщество, не производитель. Опубликованный SHA-256 выдан API Яндекс Диска.`, sourcePage: page,
    });
  }
}
const out = { id: "community-yadisk", type: "yadisk", version: Date.now(), sourcePage: "drive2.ru и другие сообщества", generatedAt: new Date().toISOString(), packages };
fs.writeFileSync("desktop/collections/community.json", JSON.stringify(out, null, 1));
console.log("файлов", packages.length, "ГБ", (packages.reduce((a, p) => a + p.size, 0) / 1e9).toFixed(1));
for (const p of packages) console.log(`${p.policy.padEnd(4)} ${p.brand} ${p.model} | ${p.firmwareType} | ${p.name} | ${(p.size / 1e6).toFixed(0)} МБ`);
