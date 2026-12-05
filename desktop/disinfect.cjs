// Работа с заражёнными файлами: ничего не теряется.
// 1) Оригинал изолируется: упаковывается в 7z с паролем «infected» (общепринятая практика для образцов),
//    чтобы его нельзя было запустить и чтобы антивирус его не стёр; сырой файл удаляется только после успешной упаковки.
// 2) Архив распаковывается во временную папку, антивирус проверяет каждый файл: находятся заражённые компоненты.
// 3) Из чистых файлов собирается исправленная копия «<имя>.cleaned.zip», которая проверяется заново.
// Файлы не запускаются. Исправленная копия не содержит заражённых компонентов, поэтому её работоспособность
// в машине не гарантируется: это видно в отчёте (какие файлы убраны).
"use strict";
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const crypto = require("node:crypto");
const gp = require("./ghpackage.cjs");
const malware = require("./malware.cjs");

const PASSWORD = "infected";

function walk(dir) {
  const out = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...walk(p));
    else out.push(p);
  }
  return out;
}

async function sha256(file) {
  const h = crypto.createHash("sha256");
  await new Promise((res, rej) => fs.createReadStream(file).on("data", (c) => h.update(c)).on("end", res).on("error", rej));
  return h.digest("hex");
}

/** Изоляция оригинала в 7z с паролем. Возвращает путь к изолированному архиву или null. */
async function isolate(file, isolationDir) {
  const sevenZ = gp.find7z();
  if (!sevenZ || !fs.existsSync(file)) return null;
  fs.mkdirSync(isolationDir, { recursive: true });
  const target = path.join(isolationDir, `${path.basename(file)}.infected.7z`);
  const r = await gp.run(sevenZ, ["a", "-t7z", `-p${PASSWORD}`, "-mhe=on", "-mx=1", target, file]);
  if (r.code !== 0 || !fs.existsSync(target)) return null;
  return target;
}

/**
 * Полная обработка заражённого файла.
 * opts: { isolationDir, format, onStage }
 * Возвращает { isolated, infectedEntries[], removedEntries[], cleanedPath, cleanedSha256, cleanedVerdict, notes[] }
 */
async function treat(file, opts = {}) {
  const sevenZ = gp.find7z();
  const notes = [];
  const result = { isolated: null, infectedEntries: [], removedEntries: [], cleanedPath: null, cleanedSha256: null, cleanedVerdict: null, notes };
  if (!sevenZ) {
    notes.push("7-Zip не найден: изоляция и исправление невозможны, файл оставлен как есть");
    return result;
  }
  const isArchive = ["zip", "rar", "7z", "tar", "gzip"].includes(opts.format);
  let work = null;
  if (isArchive) {
    opts.onStage?.("extract");
    work = fs.mkdtempSync(path.join(os.tmpdir(), "af-treat-"));
    const ex = await gp.run(sevenZ, ["x", file, `-o${work}`, "-y", "-p-"]);
    if (ex.code !== 0 && ex.code !== 1) notes.push("распаковка прошла с ошибками");
  }
  // Изоляция оригинала (после распаковки, чтобы работать с копией содержимого)
  opts.onStage?.("isolate");
  result.isolated = await isolate(file, opts.isolationDir || path.join(path.dirname(file), "_изолировано"));
  if (result.isolated) {
    try {
      fs.rmSync(file, { force: true });
    } catch {
      notes.push("исходный файл занят и не удалён");
    }
  } else notes.push("изолировать оригинал не удалось");
  if (!work) {
    notes.push("файл не является архивом: исправленную копию собрать нельзя, оригинал изолирован");
    return result;
  }
  try {
    // Какие файлы внутри заражены: проверяем каждый извлечённый файл (антивирус мог уже убрать часть сам)
    opts.onStage?.("scan-entries");
    const extracted = walk(work);
    for (const f of extracted) {
      if (!fs.existsSync(f)) {
        result.infectedEntries.push(path.relative(work, f));
        continue;
      }
      const d = await malware.defender(f);
      if (d.status === "threat") result.infectedEntries.push(path.relative(work, f) + ` (${d.threats.join(", ")})`);
    }
    // Удаляем заражённые компоненты из рабочей копии
    for (const f of walk(work)) {
      const rel = path.relative(work, f);
      if (result.infectedEntries.some((e) => e.startsWith(rel))) {
        fs.rmSync(f, { force: true });
        result.removedEntries.push(rel);
      }
    }
    if (!result.infectedEntries.length) notes.push("заражённые компоненты по отдельности не найдены: вероятно, угроза в структуре самого архива; исправленная копия собрана заново из всех файлов");
    // Собираем исправленную копию
    opts.onStage?.("repack");
    const cleaned = path.join(path.dirname(file), `${path.basename(file).replace(/\.(zip|rar|7z|tar|gz)$/i, "")}.cleaned.zip`);
    fs.rmSync(cleaned, { force: true });
    const pk = await gp.run(sevenZ, ["a", "-tzip", "-mx=1", cleaned, path.join(work, "*")]);
    if (pk.code === 0 && fs.existsSync(cleaned)) {
      opts.onStage?.("rescan");
      const check = await malware.defender(cleaned);
      result.cleanedVerdict = check.status;
      if (check.status === "threat") {
        notes.push("исправленная копия всё ещё содержит угрозу: она тоже изолирована");
        await isolate(cleaned, path.dirname(result.isolated || cleaned));
        fs.rmSync(cleaned, { force: true });
      } else {
        result.cleanedPath = cleaned;
        result.cleanedSha256 = await sha256(cleaned);
      }
    } else notes.push("собрать исправленную копию не удалось");
  } finally {
    fs.rmSync(work, { recursive: true, force: true });
  }
  return result;
}

module.exports = { treat, isolate, PASSWORD };
