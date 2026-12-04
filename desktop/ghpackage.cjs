// Загрузка многотомных пакетов из публичных репозиториев GitHub (тома .7z.001, .7z.002 …).
// Ничего не запускается: тома скачиваются как данные, склеиваются/распаковываются 7-Zip в изолированную папку,
// итоговый архив проверяется анализатором, SHA-256 сравнивается с опубликованным в репозитории манифестом.
"use strict";
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { spawn } = require("node:child_process");

const UA = "AutoFlash-firmware-discovery";
const encPath = (p) => p.split("/").map(encodeURIComponent).join("/");

async function ghJson(url, token) {
  const res = await fetch(url, { headers: { "User-Agent": UA, Accept: "application/vnd.github+json", ...(token ? { Authorization: `Bearer ${token}` } : {}) } });
  if (!res.ok) throw new Error(`GitHub ${res.status}`);
  return res.json();
}

/** Дерево репозитория (одним запросом): [{path,size}] только файлы. */
async function repoTree(repo, branch = "main", token) {
  const j = await ghJson(`https://api.github.com/repos/${repo}/git/trees/${branch}?recursive=1`, token);
  if (j.truncated) throw new Error("дерево репозитория усечено");
  return j.tree.filter((t) => t.type === "blob").map((t) => ({ path: t.path, size: t.size }));
}

/** Тома пакета: файлы с именем `<base>.7z.NNN` (или `<base>.NNN`) подряд. */
function partsOf(tree, basePath) {
  const rx = new RegExp(`^${basePath.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?:\\.7z)?\\.(\\d{3})$`);
  return tree
    .map((t) => ({ ...t, n: (t.path.match(rx) || [])[1] }))
    .filter((t) => t.n)
    .sort((a, b) => Number(a.n) - Number(b.n))
    .map(({ path: p, size }) => ({ path: p, size }));
}

function find7z() {
  for (const p of ["C:\\Program Files\\7-Zip\\7z.exe", "C:\\Program Files (x86)\\7-Zip\\7z.exe", path.join(process.env.LOCALAPPDATA || "", "Programs", "7-Zip", "7z.exe")]) if (p && fs.existsSync(p)) return p;
  return null;
}

function run(cmd, args) {
  return new Promise((resolve) => {
    const c = spawn(cmd, args, { windowsHide: true });
    let out = "";
    c.stdout.on("data", (d) => (out += d));
    c.stderr.on("data", (d) => (out += d));
    c.on("close", (code) => resolve({ code, out }));
    c.on("error", (e) => resolve({ code: -1, out: String(e) }));
  });
}

/** Скачать один том с докачкой. Возвращает число скачанных сейчас байт. */
async function downloadPart(repo, branch, part, dest, onBytes, signal) {
  const have = fs.existsSync(dest) ? fs.statSync(dest).size : 0;
  if (have === part.size) return 0;
  if (have > part.size) fs.rmSync(dest, { force: true });
  const start = have > 0 && have < part.size ? have : 0;
  const url = `https://raw.githubusercontent.com/${repo}/${branch}/${encPath(part.path)}`;
  const res = await fetch(url, { headers: { "User-Agent": UA, ...(start ? { Range: `bytes=${start}-` } : {}) }, signal });
  if (!(res.status === 200 || res.status === 206) || !res.body) throw new Error(`том ${path.basename(part.path)}: сервер ответил ${res.status}`);
  const append = start > 0 && res.status === 206;
  const ws = fs.createWriteStream(dest, { flags: append ? "a" : "w" });
  let got = 0;
  for await (const chunk of res.body) {
    got += chunk.length;
    if (!ws.write(chunk)) await new Promise((r) => ws.once("drain", r));
    onBytes?.(chunk.length);
  }
  await new Promise((r) => ws.end(r));
  const size = fs.statSync(dest).size;
  if (size !== part.size) throw new Error(`том ${path.basename(part.path)}: размер ${size}, ожидалось ${part.size}`);
  return got;
}

/** Манифесты репозиториев BYDcar сохранены в UTF-16LE: определяем кодировку по BOM. */
function decodeText(buf) {
  const b = Buffer.from(buf);
  if (b[0] === 0xff && b[1] === 0xfe) return b.subarray(2).toString("utf16le");
  if (b[0] === 0xfe && b[1] === 0xff) return Buffer.from(b.subarray(2)).swap16().toString("utf16le");
  return b.toString("utf8");
}
async function fetchText(url) {
  const r = await fetch(url, { headers: { "User-Agent": UA } });
  return r.ok ? decodeText(await r.arrayBuffer()) : "";
}

/** Опубликованные SHA-256: строки вида «SHA256   HASH   путь» (форматы filehash-*.txt репозиториев BYDcar). */
function parseManifest(text) {
  const out = [];
  for (const line of String(text).replace(/^\uFEFF/, "").split(/\r?\n/)) {
    const m = line.match(/^\s*SHA256\s+([0-9A-Fa-f]{64})\s+(.+?)\s*$/);
    if (m) out.push({ sha256: m[1].toLowerCase(), path: m[2] });
  }
  return out;
}
const hashesFor = (manifest, fileName) => [...new Set(manifest.filter((m) => m.path.split(/[\\/]/).pop().toLowerCase() === fileName.toLowerCase()).map((m) => m.sha256))];

/**
 * Полный цикл для одного пакета.
 * opts: { repo, branch, basePath, destDir, manifestTexts:[], token, onProgress(e), signal }
 * Результат: { ok, stage, parts, partsBytes, zipPath, zipSize, sha256, published:[…], hashMatched, listing, error }
 */
async function fetchPackage(opts) {
  const { repo, branch = "main", basePath, destDir, manifestTexts = [], token, onProgress, signal } = opts;
  const res = { ok: false, stage: "list", repo, basePath, parts: 0, partsBytes: 0, startedAt: Date.now() };
  try {
    const tree = opts.tree || (await repoTree(repo, branch, token));
    const parts = partsOf(tree, basePath);
    const single = tree.find((t) => t.path === basePath);
    if (!parts.length && !single) throw new Error("в репозитории нет файла или томов с таким именем");
    const list = parts.length ? parts : [{ path: basePath, size: single.size }];
    res.parts = list.length;
    res.partsBytes = list.reduce((a, p) => a + p.size, 0);
    fs.mkdirSync(destDir, { recursive: true });
    const partsDir = path.join(destDir, "_parts");
    fs.mkdirSync(partsDir, { recursive: true });
    const fileName0 = path.basename(basePath);
    const zipFinal = path.join(destDir, fileName0);
    const reuse = fs.existsSync(zipFinal) && fs.statSync(zipFinal).size > 0;
    res.stage = "download";
    let done = 0;
    // несколько томов одновременно (по одному потоку GitHub отдаёт медленно)
    const queue = [...list];
    if (reuse) queue.length = 0;
    const workers = Array.from({ length: Math.min(opts.concurrency || 4, list.length) }, async () => {
      for (let p = queue.shift(); p; p = queue.shift()) {
        let last = 0;
        await downloadPart(repo, branch, p, path.join(partsDir, path.basename(p.path)), (n) => { done += n; last += n; onProgress?.({ stage: "download", done, total: res.partsBytes }); }, signal);
      }
    });
    await Promise.all(workers);
    res.stage = "extract";
    const fileName = path.basename(basePath);
    const zipPath = path.join(destDir, fileName);
    if (parts.length && !reuse) {
      const sevenZ = find7z();
      if (!sevenZ) throw new Error("для сборки томов нужен 7-Zip (не найден)");
      const first = path.join(partsDir, path.basename(list[0].path));
      const listing = await run(sevenZ, ["l", "-slt", first]);
      res.volumeListing = listing.out.split(/\r?\n/).filter((l) => /^(Path|Size|Type|Physical Size) = /.test(l)).slice(0, 12);
      if (listing.code !== 0) throw new Error("7-Zip не смог прочитать тома: " + listing.out.slice(-200));
      // Безопасность: во внешнем архиве ожидается ровно один файл с именем итогового ZIP
      const paths = listing.out.split(/\r?\n/).filter((l) => l.startsWith("Path = ")).map((l) => l.slice(7)).slice(1);
      if (paths.some((p) => /(^|[\\/])\.\.([\\/]|$)/.test(p) || /^[a-z]:/i.test(p) || p.startsWith("/"))) throw new Error("во внешнем архиве небезопасные пути");
      const tmpX = path.join(destDir, "_x");
      fs.rmSync(tmpX, { recursive: true, force: true });
      const ex = await run(sevenZ, ["x", first, `-o${tmpX}`, "-y"]);
      if (ex.code !== 0) throw new Error("распаковка томов не удалась: " + ex.out.slice(-300));
      const got = path.join(tmpX, fileName);
      if (!fs.existsSync(got)) throw new Error("во внешнем архиве нет ожидаемого файла " + fileName + " (есть: " + fs.readdirSync(tmpX).join(", ") + ")");
      fs.renameSync(got, zipPath);
      fs.rmSync(tmpX, { recursive: true, force: true });
    }
    if (!fs.existsSync(zipPath)) {
      const cand = fs.readdirSync(destDir).filter((f) => f !== "_parts");
      throw new Error("после сборки нет файла " + fileName + " (есть: " + cand.join(", ") + ")");
    }
    res.zipPath = zipPath;
    res.zipSize = fs.statSync(zipPath).size;
    res.stage = "hash";
    const h = crypto.createHash("sha256");
    await new Promise((resolve, reject) => fs.createReadStream(zipPath).on("data", (c) => h.update(c)).on("end", resolve).on("error", reject));
    res.sha256 = h.digest("hex");
    res.published = [];
    for (const t of manifestTexts) res.published.push(...hashesFor(parseManifest(t), fileName));
    res.published = [...new Set(res.published)];
    res.hashMatched = res.published.includes(res.sha256);
    res.hashMismatch = res.published.length > 0 && !res.hashMatched;
    res.ok = true;
    res.stage = "done";
    return res;
  } catch (e) {
    res.error = e instanceof Error ? e.message : String(e);
    return res;
  }
}

module.exports = { run, decodeText, fetchText, repoTree, partsOf, find7z, parseManifest, hashesFor, fetchPackage };
