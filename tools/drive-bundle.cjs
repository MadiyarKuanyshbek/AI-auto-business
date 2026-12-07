// Готовит папку «10 Для Google Drive»: только лёгкое и незаменимое (каталог, отчёты, паспорта пакетов, файлы по машинам, приложения).
// Большие пакеты прошивок (ГБ) не копируются: для каждого записаны источник и SHA-256, их можно скачать заново.
// Файлы кладутся жёсткими ссылками — на диске они не занимают дополнительного места.
//   node tools/drive-bundle.cjs
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");

const root = path.join(os.homedir(), "Documents", "AutoFlash");
const out = path.join(root, "10 Для Google Drive");
const LIMIT = 1.5 * 1024 ** 3; // отдельные файлы крупнее не копируем
const BUDGET = 12 * 1024 ** 3; // бесплатный Google Drive — 15 ГБ; оставляем запас

fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });
let total = 0;
let count = 0;
let skippedBig = 0;

function link(src, dst) {
  const size = fs.statSync(src).size;
  if (size > LIMIT || total + size > BUDGET) {
    skippedBig++;
    return;
  }
  fs.mkdirSync(path.dirname(dst), { recursive: true });
  try {
    fs.linkSync(src, dst);
  } catch {
    fs.copyFileSync(src, dst);
  }
  total += size;
  count++;
}
function walk(dir, dstDir, filter) {
  if (!fs.existsSync(dir)) return;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const s = path.join(dir, e.name);
    const d = path.join(dstDir, e.name);
    if (e.isDirectory()) walk(s, d, filter);
    else if (!filter || filter(s)) link(s, d);
  }
}

walk(path.join(root, "9 Выгрузки каталога прошивок"), path.join(out, "Каталог"));
walk(path.join(root, "1 Файлы по машинам"), path.join(out, "Файлы по машинам"));
walk(path.join(root, "2 Приложения для магнитолы"), path.join(out, "Приложения для магнитолы"));
// Отчёты проверки пакетов (небольшие json), без самих архивов
walk(path.join(root, "3 Проверка (карантин)"), path.join(out, "Отчёты проверки"), (f) => /\.report\.json$|summary\.json$/i.test(f) && !f.includes("_Изолированные"));

// Паспорта скачанных пакетов: источник и контрольная сумма
const st = JSON.parse(fs.readFileSync(path.join(process.env.APPDATA, "AutoFlash", "discovery.json"), "utf8"));
const q = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
const rows = [["марка", "модель", "файл", "размер_байт", "sha256", "версия", "платформа", "источник", "прямая_ссылка"]];
for (const r of Object.values(st.results)) {
  if (!r.downloaded) continue;
  rows.push([r.brand, r.model, r.firmwareName || r.fileName, r.fileSize, r.sha256, r.softwareVersion, r.platform, r.sourceUrl, r.directUrl].map(q));
}
fs.writeFileSync(path.join(out, "ПАКЕТЫ-источники-и-контрольные-суммы.csv"), "﻿" + rows.map((r) => r.join(";")).join("\r\n"), "utf8");
fs.writeFileSync(
  path.join(out, "ЧИТАЙ.txt"),
  "Эта папка для Google Drive (бесплатные 15 ГБ).\r\nЗдесь каталог, отчёты проверки, файлы по машинам и приложения. Большие пакеты прошивок (ГБ) не копируются:\r\nдля каждого в ПАКЕТЫ-источники-и-контрольные-суммы.csv записаны ссылка и SHA-256, по ним пакет скачивается заново и проверяется.\r\nФайлы — жёсткие ссылки на оригиналы: места на диске не занимают.\r\n",
  "utf8",
);
console.log(`файлов: ${count}, ${(total / 1048576).toFixed(0)} МБ, пропущено крупных/сверх бюджета: ${skippedBig}, паспортов пакетов: ${rows.length - 1}`);
