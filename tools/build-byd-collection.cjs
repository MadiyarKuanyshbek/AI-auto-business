// Строит desktop/collections/byd.json: каталог пакетов мультимедиа BYD из публичных репозиториев BYDcar.
// Источники истины: дерево файлов репозитория (реальное расположение и размеры томов) и опубликованные
// манифесты filehash-bymodel.txt / filehash-bychip.txt (SHA-256 готового ZIP и модель по путям).
const fs = require("node:fs");
const path = require("node:path");

const REPOS = ["BYDGlobalFactoryImages1", "BYDPackagesByChip1", "BYDPackagesByChip2", "BYDPackagesByChip3"];
const BS = String.fromCharCode(92);

// Перевод названий моделей в папках манифеста (общеизвестные названия BYD).
const NAMES = {
  海豚: "Dolphin", 海豹: "Seal", "护卫舰07": "Frigate 07", "驱逐舰05": "Destroyer 05", 海鸥: "Seagull", 秦: "Qin", 宋: "Song", 元: "Yuan", 唐: "Tang", 汉: "Han", 腾势: "Denza", 方程豹: "Fangchengbao", 仰望: "Yangwang",
  驱逐舰: "Destroyer", 护卫舰: "Frigate", 海洋系列: "Ocean series", 王朝系列: "Dynasty series", 秦PLUS: "Qin PLUS", 宋PLUS: "Song PLUS", 宋MAX: "Song MAX", 元PLUS: "Yuan PLUS", 唐DM: "Tang DM",
};
const tr = (s) => {
  let r = s;
  for (const [zh, en] of Object.entries(NAMES).sort((a, b) => b[0].length - a[0].length)) r = r.split(zh).join(en);
  return r;
};

async function get(url) {
  const r = await fetch(url, { headers: { "User-Agent": "AutoFlash-firmware-discovery" } });
  if (!r.ok) throw new Error(url + " " + r.status);
  return r;
}

function parseManifest(text) {
  const out = [];
  for (const line of text.replace(/^﻿/, "").split(/\r?\n/)) {
    const m = line.match(/^\s*SHA256\s+([0-9A-Fa-f]{64})\s+(.+?)\s*$/);
    if (m) out.push({ sha256: m[1].toLowerCase(), path: m[2] });
  }
  return out;
}

(async () => {
  const packages = new Map(); // ключ: repo|base
  const byName = new Map(); // имя файла -> [{sha, models}]
  for (const f of ["filehash-bymodel.txt", "filehash-bychip.txt"]) {
    for (const e of parseManifest(require("../desktop/ghpackage.cjs").decodeText(await (await get(`https://raw.githubusercontent.com/BYDcar/BYDPackagesByChip2/main/${f}`)).arrayBuffer()))) {
      const parts = e.path.split(BS);
      const name = parts[parts.length - 1];
      const list = byName.get(name.toLowerCase()) || [];
      list.push({ sha256: e.sha256, dir: parts.slice(1, -1), file: f });
      byName.set(name.toLowerCase(), list);
    }
  }
  for (const repo of REPOS) {
    const j = await (await get(`https://api.github.com/repos/BYDcar/${repo}/git/trees/main?recursive=1`)).json();
    if (j.truncated) throw new Error("дерево усечено: " + repo);
    for (const t of j.tree) {
      if (t.type !== "blob") continue;
      const m = t.path.match(/^(.*?)(?:\.7z)?\.(\d{3})$/);
      const base = m ? m[1] : t.path;
      const key = `${repo}|${base}`;
      const p = packages.get(key) || { repo, base, parts: 0, bytes: 0, volumes: !!m };
      p.parts++;
      p.bytes += t.size;
      packages.set(key, p);
    }
  }
  const out = [];
  for (const p of packages.values()) {
    const file = path.posix.basename(p.base);
    const ext = path.posix.extname(file).toLowerCase();
    if (![".zip", ".7z", ".rar"].includes(ext) && !p.volumes) continue; // README, схемы, картинки не пакеты
    const man = byName.get(file.toLowerCase()) || [];
    const hashes = [...new Set(man.map((x) => x.sha256))];
    const models = [...new Set(man.filter((x) => x.file === "filehash-bymodel.txt").map((x) => tr(x.dir.slice(1).join(" / "))))];
    const platform = (file.match(/^(di\d(?:\.\d)?)/i) || [])[1] || (p.base.split("/")[0] || "");
    const swVersion = (file.match(/_(\d+\.\d+\.\d+)\./) || [])[1] || null;
    out.push({
      brand: "BYD",
      repo: `BYDcar/${p.repo}`,
      branch: "main",
      base: p.base,
      fileName: file,
      parts: p.parts,
      bytes: p.bytes,
      multipart: p.volumes,
      platform: platform.replace(/^di/i, "Di"),
      softwareVersion: swVersion,
      publishedSha256: hashes,
      models,
      folder: p.base.split("/").slice(0, -1).join("/"),
      region: p.repo === "BYDGlobalFactoryImages1" ? "Global (ATTO 3)" : "China (mainland)",
    });
  }
  out.sort((a, b) => a.fileName.localeCompare(b.fileName));
  fs.mkdirSync("desktop/collections", { recursive: true });
  fs.writeFileSync("desktop/collections/byd.json", JSON.stringify({ id: "bydcar-github", type: "github", version: 1, source: "https://github.com/BYDcar", generatedAt: new Date().toISOString(), packages: out }, null, 1));
  console.log("пакетов", out.length, "с опубликованным SHA-256", out.filter((x) => x.publishedSha256.length).length, "многотомных", out.filter((x) => x.multipart).length);
})();
