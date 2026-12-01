// Пакетная загрузка и проверка прошивок BYD из публичных репозиториев BYDcar.
//   node tools/fetch-byd.cjs <папка-вывода>   (пакеты берутся из PACKAGES ниже)
// Файлы только скачиваются и анализируются; ничего не запускается.
const fs = require("node:fs");
const path = require("node:path");
const gp = require("../desktop/ghpackage.cjs");
const { analyzeDeep } = require("../desktop/analyzer.cjs");

const PACKAGES = [
  { repo: "BYDcar/BYDPackagesByChip2", base: "Di3/13.x芯片组/3.0UI/Di3.0_13.1.7.2211200.1_0.zip" },
  { repo: "BYDcar/BYDPackagesByChip2", base: "Di3/13.x芯片组/4.0UI/Di3.0_13.1.22.2212160.1_0.zip" },
  { repo: "BYDcar/BYDPackagesByChip3", base: "Di5/23.x芯片组/Di5.0_23.1.2.2209151.1.23.2.2.2209151.2.zip" },
  { repo: "BYDcar/BYDPackagesByChip3", base: "Di5/23.x芯片组/Di5.0_23.1.2.2209156.1.23.2.2.2209152.2.zip" },
  { repo: "BYDcar/BYDGlobalFactoryImages1", base: "ATTO3/Di3.0_13.1.32.2212081.1_0.zip" },
];

const text = gp.fetchText;

(async () => {
  const outDir = process.argv[2];
  const only = process.argv[3];
  fs.mkdirSync(outDir, { recursive: true });
  const manifests = [];
  for (const r of ["BYDPackagesByChip1", "BYDPackagesByChip2", "BYDPackagesByChip3"]) {
    for (const f of ["filehash-bychip.txt", "filehash-bymodel.txt"]) manifests.push(await text(`https://raw.githubusercontent.com/BYDcar/${r}/main/${f}`));
  }
  const trees = {};
  const results = [];
  for (const pk of PACKAGES) {
    const name = path.basename(pk.base);
    if (only && !name.includes(only)) continue;
    const dest = path.join(outDir, name.replace(/\.zip$/, ""));
    trees[pk.repo] = trees[pk.repo] || (await gp.repoTree(pk.repo, "main"));
    let last = 0;
    console.log("▶", name);
    const r = await gp.fetchPackage({ repo: pk.repo, branch: "main", basePath: pk.base, destDir: dest, manifestTexts: manifests, tree: trees[pk.repo], onProgress: (e) => { if (Date.now() - last > 20000) { last = Date.now(); console.log(`  ${Math.round((e.done / e.total) * 100)}% (${Math.round(e.done / 1e6)} МБ)`); } } });
    if (r.ok) {
      const deep = await analyzeDeep(r.zipPath, name);
      r.analysis = deep;
      if (deep.archive?.valid === true && !deep.archive.problems?.length && fs.existsSync(path.join(dest, "_parts"))) fs.rmSync(path.join(dest, "_parts"), { recursive: true, force: true });
    }
    fs.writeFileSync(path.join(dest + ".report.json"), JSON.stringify(r, null, 2));
    console.log(r.ok ? `  ✔ ${Math.round(r.zipSize / 1e6)} МБ sha256=${r.sha256} опубликован=${r.published.join(",") || "нет"} совпал=${r.hashMatched}` : `  ✘ ${r.error}`);
    results.push(r);
  }
  fs.writeFileSync(path.join(outDir, "summary.json"), JSON.stringify(results.map((r) => ({ base: r.basePath, ok: r.ok, error: r.error, size: r.zipSize, sha256: r.sha256, published: r.published, hashMatched: r.hashMatched })), null, 2));
})();
