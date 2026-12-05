// Коллекции известных публичных пакетов (BYD: репозитории BYDcar на GitHub; GWM Club: публичные ссылки Яндекс Диска).
// Записи попадают в каталог как «ссылка на файл найдена» (FILE_LINK_FOUND). Файл становится BINARY_DOWNLOADED,
// только когда его содержимое реально получено; HASH_MATCHED, только когда собственный SHA-256 совпал с
// независимо опубликованным значением. Ничего не запускается.
"use strict";
const fs = require("node:fs");
const path = require("node:path");
const gp = require("./ghpackage.cjs");
const yd = require("./yadisk.cjs");
const a7z = require("./archive7z.cjs");
const malware = require("./malware.cjs");
const disinfect = require("./disinfect.cjs");

function create({ state, save, log, core, analyzeDeep, quarantineDir, trash, archiveDir, root = __dirname }) {
  const baseDir = () => (archiveDir && archiveDir()) || quarantineDir();
  // quarantineDir — папка «3 Проверка (карантин)»
  const dir = path.join(root, "collections");
  const files = fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => f.endsWith(".json")) : [];
  const collections = files.map((f) => JSON.parse(fs.readFileSync(path.join(dir, f), "utf8")));
  const active = new Map(); // key -> { progress }
  let manifestCache = null;

  const baseRec = (o) => ({
    key: o.key, carId: null, brand: o.brand, model: o.model, generation: null, year: null, market: o.market ?? null, region: o.region ?? null,
    platform: o.platform ?? null, infotainmentManufacturer: null, headUnitModel: null, chipset: null, hardwareVersion: null, softwareVersion: o.softwareVersion ?? null,
    firmwareType: o.firmwareType ?? "Head Unit / IVI OS", firmwareName: o.firmwareName, fileName: o.fileName, fileFormat: path.extname(o.fileName).replace(".", "").toLowerCase(), fileSize: o.bytes ?? null,
    directUrl: o.directUrl, sourceUrl: o.sourceUrl, sourceDomain: o.sourceDomain, trust: o.trust ?? "community", publicationDate: o.publicationDate ?? null, discoveredAt: Date.now(), downloadedAt: null,
    sha256: null, publishedSha256: o.publishedSha256 ?? [], hashSource: o.hashSource ?? null, hashMatched: false, signatureStatus: null, archiveValidation: null, compatibilityStatus: "COMPATIBILITY_UNKNOWN",
    description: o.description ?? "", languages: null, releaseNotes: null, kind: "file", probe: { available: true, checkedAt: Date.now(), via: o.via }, downloaded: false, flags: [],
    status: "DOWNLOAD_AVAILABLE", searchHistory: [{ at: Date.now(), provider: "collection", strategy: o.collection, query: o.sourceUrl }], report: null, collection: o.collection, package: o.package, downloadPolicy: o.downloadPolicy ?? "free",
  });

  /** Заносит записи коллекций в каталог (один раз на версию коллекции). */
  function seed() {
    state.collectionsSeeded = state.collectionsSeeded || {};
    let added = 0;
    for (const c of collections) {
      if (state.collectionsSeeded[c.id] === c.version) continue;
      for (const p of c.packages || []) {
        let o;
        if (c.type === "github") {
          const key = `pkg|gh|${p.repo}|${p.base}`;
          if (state.results[key]) continue;
          o = {
            key, brand: p.brand, model: (p.models && p.models.length ? p.models.join("; ") : "модели не указаны в манифесте"), platform: p.platform, region: p.region, softwareVersion: p.softwareVersion,
            fileName: p.fileName, bytes: p.bytes, firmwareName: `${p.platform} ${p.fileName}`, directUrl: `https://github.com/${p.repo}/tree/${p.branch}/${p.base.split("/").slice(0, -1).map(encodeURIComponent).join("/")}`,
            sourceUrl: `https://github.com/${p.repo}`, sourceDomain: "github.com", publishedSha256: p.publishedSha256, hashSource: p.publishedSha256.length ? `${p.repo}: filehash-bymodel.txt / filehash-bychip.txt` : null,
            description: `Многотомный архив (${p.parts} ${p.multipart ? "томов .7z" : "файл"}, ${(p.bytes / 1e9).toFixed(2)} ГБ) в репозитории ${p.repo}, путь ${p.base}`, collection: c.id, via: "github", market: p.region,
            package: { type: "github", repo: p.repo, branch: p.branch, base: p.base, parts: p.parts },
          };
        } else if (c.type === "yadisk") {
          const key = `pkg|yd|${p.url}|${p.name}`;
          if (state.results[key]) continue;
          o = {
            key, brand: p.brand, model: p.model, platform: p.platform ?? null, region: p.region, softwareVersion: p.softwareVersion ?? null, fileName: p.name, bytes: p.size ?? null,
            firmwareName: p.title, directUrl: p.url, sourceUrl: p.sourcePage || c.sourcePage, sourceDomain: "disk.yandex.ru", publishedSha256: p.sha256 ? [p.sha256] : [], hashSource: p.sha256 ? "API публичных ссылок Яндекс Диска (disk.yandex.ru)" : null,
            description: p.description, collection: c.id, via: "yadisk", downloadPolicy: p.policy, firmwareType: p.firmwareType,
            package: { type: "yadisk", url: p.url, path: p.path ?? null, name: p.name, size: p.size ?? null },
          };
        } else if (c.type === "manual") {
          // файлы на сайтах без прямой ссылки (СберДиск и т.п.): человек скачивает сам, программа проверяет
          const key = `pkg|manual|${p.url}`;
          if (state.results[key]) continue;
          o = {
            key, brand: p.brand, model: p.model, region: p.region, softwareVersion: p.softwareVersion ?? null, fileName: p.name, bytes: p.size ?? null, firmwareName: p.title,
            directUrl: p.url, sourceUrl: p.sourcePage, sourceDomain: new URL(p.url).hostname, publishedSha256: [], hashSource: null,
            description: p.description, collection: c.id, via: "manual", downloadPolicy: p.policy || "free", firmwareType: p.firmwareType,
            package: { type: "manual", url: p.url, name: p.name, size: p.size ?? null },
          };
        } else if (c.type === "http") {
          // прямые официальные файлы производителей (докачка по Range)
          const key = `pkg|http|${p.url}`;
          if (state.results[key]) continue;
          o = {
            key, brand: p.brand, model: p.model, region: p.region, softwareVersion: p.softwareVersion ?? null, fileName: p.name, bytes: p.size ?? null, firmwareName: p.title,
            directUrl: p.url, sourceUrl: p.sourcePage, sourceDomain: new URL(p.url).hostname, trust: "official", publishedSha256: p.sha256 ? [p.sha256] : [], hashSource: p.sha256 ? p.hashSource : null,
            description: p.description, collection: c.id, via: "http", downloadPolicy: p.policy || "free", firmwareType: p.firmwareType, publicationDate: p.lastModified || null,
            package: { type: "http", url: p.url, name: p.name, size: p.size ?? null },
          };
        } else continue;
        const rec = (state.results[o.key] = baseRec(o));
        rec.status = core.deriveStatus(rec);
        added++;
      }
      state.collectionsSeeded[c.id] = c.version;
    }
    if (added) {
      log("info", `Коллекции: добавлено записей ${added}`);
      save();
    }
    return added;
  }

  async function manifests() {
    if (manifestCache) return manifestCache;
    const texts = [];
    for (const r of ["BYDPackagesByChip1", "BYDPackagesByChip2", "BYDPackagesByChip3"]) for (const f of ["filehash-bychip.txt", "filehash-bymodel.txt"]) texts.push(await gp.fetchText(`https://raw.githubusercontent.com/BYDcar/${r}/main/${f}`));
    manifestCache = texts;
    return texts;
  }

  /** Скачивание и проверка пакета записи. Возвращает { ok, error?, labels }. */
  async function download(rec, opts = {}) {
    if (!rec.package) return { ok: false, error: "Запись не из коллекции" };
    if (rec.downloaded) return { ok: false, error: "Файл уже скачан" };
    if (rec.downloadPolicy === "paid") return { ok: false, error: "Платная прошивка: программа не скачивает файлы платного распространения" };
    if (active.has(rec.key)) return { ok: false, error: "Уже скачивается" };
    const prog = { stage: "start", done: 0, total: rec.fileSize || 0 };
    active.set(rec.key, prog);
    rec.lastDownloadError = null;
    const outBase = path.join(baseDir(), rec.brand === "BYD" ? "BYD" : rec.brand);
    try {
      let zipPath;
      let size;
      let sha256;
      let md5 = null;
      let published = rec.publishedSha256 || [];
      let volumes = null;
      if (rec.package.type === "github") {
        const dest = path.join(outBase, rec.fileName.replace(/\.zip$/i, ""));
        const r = await gp.fetchPackage({ repo: rec.package.repo, branch: rec.package.branch, basePath: rec.package.base, destDir: dest, manifestTexts: await manifests(), onProgress: (e) => Object.assign(prog, e) });
        if (!r.ok) throw new Error(r.error || "ошибка загрузки");
        zipPath = r.zipPath;
        size = r.zipSize;
        sha256 = r.sha256;
        published = r.published.length ? r.published : published;
        volumes = { count: r.parts, bytes: r.partsBytes };
      } else if (rec.package.type === "manual" || opts.localFile) {
        // Файл скачан человеком вручную со страницы источника (сайт не даёт прямой ссылки): берём его с диска
        if (!opts.localFile || !fs.existsSync(opts.localFile)) return { ok: false, error: "Скачайте файл на странице источника и добавьте его кнопкой «Добавить скачанный файл»" };
        const dest = path.join(outBase, rec.fileName.replace(/\.[^.]+$/, ""));
        fs.mkdirSync(dest, { recursive: true });
        zipPath = path.join(dest, rec.fileName);
        prog.stage = "copy";
        try {
          fs.renameSync(opts.localFile, zipPath);
        } catch {
          await fs.promises.copyFile(opts.localFile, zipPath);
        }
        size = fs.statSync(zipPath).size;
        const h = require("node:crypto").createHash("sha256");
        const h5 = require("node:crypto").createHash("md5");
        await new Promise((res, rej) => fs.createReadStream(zipPath).on("data", (c) => (h.update(c), h5.update(c))).on("end", res).on("error", rej));
        sha256 = h.digest("hex");
        md5 = h5.digest("hex");
        rec.importedFrom = path.basename(opts.localFile);
      } else if (rec.package.type === "http") {
        if (await precheckNotFirmware(rec, () => yd.remoteZipListing(rec.package.url, rec.package.size))) return { ok: false, error: "Не прошивка (проверено по оглавлению до скачивания)" };
        const dest = path.join(outBase, rec.fileName.replace(/\.[^.]+$/, ""));
        const r = await yd.downloadDirect(rec.package.url, { name: rec.package.name, size: rec.package.size }, dest, (e) => Object.assign(prog, { stage: "download" }, e));
        zipPath = r.path;
        size = r.size;
        sha256 = r.sha256;
        md5 = r.md5;
      } else {
        // файл может лежать во вложенной папке публичной ссылки: тогда берём его по пути
        let f = null;
        if (rec.package.path) {
          try {
            const j = await yd.meta(rec.package.url, rec.package.path);
            if (j.type === "file") f = { name: j.name, path: j.path, size: j.size, sha256: j.sha256 || null, md5: j.md5 || null };
          } catch {
            f = null;
          }
        }
        if (!f) f = (await yd.listFiles(rec.package.url)).find((x) => x.name === rec.package.name) || null;
        if (!f) throw new Error("файл не найден по публичной ссылке (возможно, удалён)");
        if (await precheckNotFirmware(rec, () => yd.yandexZipListing(rec.package.url, f))) return { ok: false, error: "Не прошивка (проверено по оглавлению до скачивания)" };
        published = [f.sha256].filter(Boolean);
        if (f.md5) rec.publishedMd5 = f.md5;
        const dest = path.join(outBase, rec.fileName.replace(/\.[^.]+$/, ""));
        const r = await yd.downloadFile(rec.package.url, f, dest, (e) => Object.assign(prog, { stage: "download" }, e));
        zipPath = r.path;
        size = r.size;
        sha256 = r.sha256;
        md5 = r.md5;
        if (f.md5) rec.md5Matched = f.md5.toLowerCase() === md5;
      }
      prog.stage = "analyze";
      const deep = await analyzeDeep(zipPath, rec.fileName);
      // RAR и 7z: целостность и оглавление через 7-Zip (без распаковки на диск)
      if (["rar", "7z"].includes(deep.format) && (deep.archive.valid !== true || !deep.archive.entries)) {
        prog.stage = "test";
        const v = await a7z.verify(zipPath);
        if (v.checked) {
          deep.archive = { checked: true, valid: v.valid, entries: v.entries, listing: v.listing, problems: v.problems, totalUncompressed: v.totalUncompressed, encrypted: v.encrypted, via: "7-Zip" };
          if (v.valid) deep.flags = [...new Set([...deep.flags, "ARCHIVE_VALID"])];
          else if (v.problems.length) deep.flags = [...new Set([...deep.flags, "CORRUPTED_OR_UNSAFE"])];
        }
      }
      rec.downloaded = true;
      rec.downloadedAt = Date.now();
      rec.storedPath = zipPath;
      rec.fileSize = size;
      rec.sha256 = sha256;
      rec.md5 = md5;
      rec.volumes = volumes;
      rec.publishedSha256 = published;
      rec.hashMatched = published.map((h) => h.toLowerCase()).includes(sha256);
      rec.hashMismatch = published.length > 0 && !rec.hashMatched;
      rec.fileFormat = deep.format;
      rec.report = deep;
      rec.flags = deep.flags.filter((f) => f !== "CORRUPTED_OR_UNSAFE");
      rec.signatureStatus = deep.signature.status;
      rec.archiveValidation = deep.archive.checked ? (deep.archive.valid === true && !deep.archive.problems.length ? "valid" : "invalid") : "not-applicable";
      rec.metadataExtracted = !!deep.archive.entries;
      const m = deep.metadata || {};
      rec.softwareVersion = m.softwareVersion || rec.softwareVersion || m.buildId || m.versionFromName || null;
      rec.internalBuild = m.internalBuild || null;
      if (m.buildDate && !rec.publicationDate) rec.publicationDate = m.buildDate;
      rec.headUnitModel = m.productModel || rec.headUnitModel;
      rec.chipset = m.chipset || rec.chipset;
      if (deep.flags.includes("CORRUPTED_OR_UNSAFE") || rec.hashMismatch) rec.corrupted = true;
      if (deep.executableFound === true && deep.format === "pe") rec.rejected = true;
      // Контрольная сумма не совпала с опубликованной (обрыв при докачке): один раз качаем заново с нуля
      if (rec.hashMismatch && rec.package.type === "yadisk" && !rec.refetched) {
        rec.refetched = true;
        rec.downloaded = false;
        rec.corrupted = false;
        try {
          fs.rmSync(zipPath, { force: true });
        } catch {
          // файл занят
        }
        log("warn", `${rec.fileName}: SHA-256 не совпал с опубликованным, файл удалён и будет скачан заново`);
        save();
        return { ok: false, error: "SHA-256 не совпал: файл удалён, будет скачан заново" };
      }
      prog.stage = "antivirus";
      await applyMalwareScan(rec);
      if (!rec.excluded) await excludeIfNotNeeded(rec);
      if (!rec.excluded) dedupe(rec);
      rec.status = core.deriveStatus(rec);
      log("info", `Пакет ${rec.fileName}: ${rec.hashMatched ? "SHA-256 совпал с опубликованным" : rec.hashMismatch ? "SHA-256 НЕ совпал с опубликованным" : "опубликованного SHA-256 нет"}; антивирус: ${rec.malware?.verdict}`);
      save();
      return { ok: true, status: rec.status, labels: core.strictLabels(rec) };
    } catch (err) {
      rec.lastDownloadError = err instanceof Error ? err.message : String(err);
      log("warn", `Пакет ${rec.fileName}: ${rec.lastDownloadError}`);
      save();
      return { ok: false, error: rec.lastDownloadError };
    } finally {
      active.delete(rec.key);
    }
  }

  const progressOf = (key) => active.get(key) || null;

  /** До скачивания: оглавление ZIP по сети. Если внутри не прошивка — запись помечается и файл не качается. */
  async function precheckNotFirmware(rec, getListing) {
    if (rec.precheck) return false;
    let listing = null;
    try {
      listing = await getListing();
    } catch {
      listing = null;
    }
    rec.precheck = { at: Date.now(), entries: listing ? listing.length : null };
    if (!listing) return false;
    rec.report = rec.report || { archive: { listing: listing.slice(0, 400), entries: listing.length, prelisted: true } };
    const need = core.firmwareNeed(rec);
    if (need.keep) return false;
    rec.excluded = { reason: `${need.reason || "не прошивка"} (по оглавлению до скачивания)`, category: need.category, at: Date.now() };
    log("info", `Не скачивается (не прошивка): ${rec.fileName} — ${rec.excluded.reason}`);
    save();
    return true;
  }

  /** Тот же файл (по SHA-256) уже есть: вторая копия удаляется, запись ссылается на первую. */
  function dedupe(rec) {
    if (!rec.sha256 || !rec.storedPath) return;
    const other = Object.values(state.results).find((r) => r !== rec && r.downloaded && r.sha256 === rec.sha256 && r.storedPath && r.storedPath !== rec.storedPath && fs.existsSync(r.storedPath));
    if (!other) return;
    try {
      fs.rmSync(rec.storedPath, { force: true });
      const dir = path.dirname(rec.storedPath);
      if (fs.existsSync(dir) && !fs.readdirSync(dir).length) fs.rmdirSync(dir);
    } catch {
      return;
    }
    rec.storedPath = other.storedPath;
    rec.duplicateOf = other.key;
    log("info", `Дубликат удалён: ${rec.fileName} — тот же файл, что ${other.fileName}`);
  }

  /** Добавить файлы с публичной ссылки Яндекс Диска, найденные автоматическим сбором. Возвращает новые ключи. */
  function addYadiskFiles(files, meta) {
    const keys = [];
    for (const p of files) {
      const key = `pkg|yd|${meta.url}|${p.name}`;
      if (state.results[key]) continue;
      const rec = (state.results[key] = baseRec({
        key, brand: meta.brand || "Не определена", model: meta.model || "не указана", region: "Россия (сообщество)", fileName: p.name, bytes: p.size ?? null,
        firmwareName: `${p.name} (из: ${String(meta.title || "").slice(0, 120)})`, directUrl: meta.url, sourceUrl: meta.sourcePage, sourceDomain: "disk.yandex.ru",
        publishedSha256: p.sha256 ? [p.sha256] : [], hashSource: p.sha256 ? "API публичных ссылок Яндекс Диска (disk.yandex.ru)" : null,
        description: `Найдено автоматически на ${meta.sourcePage}. Источник — сообщество.`, collection: "auto-harvest", via: "yadisk", downloadPolicy: meta.policy(p.name), firmwareType: meta.typeOf(p.name),
        package: { type: "yadisk", url: meta.url, path: p.path ?? null, name: p.name, size: p.size ?? null },
      }));
      rec.status = core.deriveStatus(rec);
      keys.push(key);
    }
    if (keys.length) save();
    return keys;
  }

  /** В Корзину Windows (можно восстановить), запасной вариант — удаление. */
  async function toTrash(p) {
    if (!p || !fs.existsSync(p)) return;
    try {
      if (trash) await trash(p);
      else fs.rmSync(p, { recursive: true, force: true });
    } catch {
      fs.rmSync(p, { recursive: true, force: true });
    }
    const dir = path.dirname(p);
    try {
      if (fs.existsSync(dir) && !fs.readdirSync(dir).length) fs.rmdirSync(dir);
    } catch {
      // папка занята
    }
  }

  /** Файл не нужен для работы с прошивками: убрать с диска (в Корзину), запись пометить и скрыть из каталога. */
  async function excludeIfNotNeeded(rec, forcedReason) {
    const need = core.firmwareNeed(rec);
    rec.need = need;
    if (need.keep && !forcedReason) return false;
    await toTrash(rec.storedPath);
    if (rec.isolatedPath) await toTrash(rec.isolatedPath);
    rec.excluded = { reason: forcedReason || need.reason || "не прошивка", category: need.category, at: Date.now(), path: rec.storedPath };
    rec.storedPath = null;
    log("info", `Убран (не нужен для прошивок): ${rec.fileName} — ${rec.excluded.reason}`);
    save();
    return true;
  }

  /** Антивирус и разбор содержимого. Заражённый файл удаляется с диска, запись остаётся с отметкой. */
  async function applyMalwareScan(rec) {
    if (!rec.storedPath || !fs.existsSync(rec.storedPath)) return null;
    const res = await malware.scan(rec.storedPath, rec.report?.archive?.listing || []);
    rec.malware = res;
    if (res.verdict === "malware" && !core.firmwareNeed(rec).keep) {
      // заражённый файл, который не является прошивкой: в Корзину
      await excludeIfNotNeeded(rec, `заражён (${res.threats.join(", ")}) и не является прошивкой`);
    } else if (res.verdict === "malware") {
      // Прошивка: не удаляем, изолируем оригинал, находим заражённые компоненты, собираем исправленную копию
      log("warn", `Найдена угроза в ${rec.fileName}: ${res.threats.join(", ")}. Изоляция и исправление…`);
      const stage = active.get(rec.key);
      const t = await disinfect.treat(rec.storedPath, {
        format: rec.fileFormat,
        isolationDir: path.join(baseDir(), "_Изолированные заражённые файлы"),
        onStage: (s) => stage && Object.assign(stage, { stage: `disinfect-${s}` }),
      });
      rec.treatment = { ...t, at: Date.now() };
      rec.isolatedPath = t.isolated;
      if (t.cleanedPath) {
        rec.storedPath = t.cleanedPath;
        rec.cleanedSha256 = t.cleanedSha256;
        log("info", `${rec.fileName}: исправленная копия без заражённых компонентов (${t.removedEntries.length} убрано), антивирус: ${t.cleanedVerdict}`);
      } else {
        rec.rejected = true;
        log("warn", `${rec.fileName}: исправленную копию собрать не удалось (${t.notes.join("; ")}), оригинал изолирован`);
      }
    }
    save();
    return res;
  }

  /** Проверка уже скачанных файлов, у которых ещё нет результата антивируса. */
  async function rescanMalware(rec) {
    if (!rec.downloaded || rec.malware?.verdict === "clean" || rec.malware?.verdict === "malware" || rec.malware?.verdict === "suspicious" || active.has(rec.key)) return null;
    active.set(rec.key, { stage: "antivirus", done: 0, total: rec.fileSize || 0 });
    try {
      const r = await applyMalwareScan(rec);
      rec.status = core.deriveStatus(rec);
      save();
      return r;
    } finally {
      active.delete(rec.key);
    }
  }

  /** Повторная проверка RAR/7z уже скачанного файла (например, после обновления программы). */
  async function reverifyArchive(rec) {
    if (!rec.downloaded || !rec.storedPath || !fs.existsSync(rec.storedPath) || active.has(rec.key)) return false;
    if (!["rar", "7z"].includes(rec.fileFormat) || rec.archiveValidation === "valid") return false;
    active.set(rec.key, { stage: "test", done: 0, total: rec.fileSize || 0 });
    try {
      const v = await a7z.verify(rec.storedPath);
      if (!v.checked) return false;
      rec.report = rec.report || {};
      rec.report.archive = { checked: true, valid: v.valid, entries: v.entries, listing: v.listing, problems: v.problems, totalUncompressed: v.totalUncompressed, encrypted: v.encrypted, via: "7-Zip" };
      rec.archiveValidation = v.valid ? "valid" : "invalid";
      rec.metadataExtracted = !!v.entries;
      const flags = new Set(rec.flags || []);
      if (v.valid) flags.add("ARCHIVE_VALID");
      rec.flags = [...flags];
      rec.corrupted = !v.valid && v.problems.length > 0 ? true : rec.hashMismatch || false;
      rec.status = core.deriveStatus(rec);
      log("info", `Проверка архива ${rec.fileName}: ${v.valid ? "цел" : v.problems.join("; ") || (v.encrypted ? "зашифрован" : "не проверен")}, записей ${v.entries}`);
      save();
      return true;
    } finally {
      active.delete(rec.key);
    }
  }
  /** Файл убран ошибочно (правило уточнили), а сам файл возвращён на место: снова в каталоге. */
  function restoreIfNeeded(rec) {
    if (!rec.excluded || !rec.downloaded || core.firmwareNeed(rec).keep !== true || /заражён/.test(rec.excluded.reason || "")) return false;
    const expected = rec.excluded.path || path.join(baseDir(), rec.brand === "BYD" ? "BYD" : rec.brand, rec.fileName.replace(/\.[^.]+$/, ""), rec.fileName);
    if (!fs.existsSync(expected)) return false;
    rec.storedPath = expected;
    rec.excluded = null;
    log("info", `Возвращён в каталог: ${rec.fileName}`);
    save();
    return true;
  }

  return { seed, download, progressOf, reverifyArchive, rescanMalware, addYadiskFiles, excludeIfNotNeeded, dedupe, restoreIfNeeded, collections };
}

module.exports = { create };
