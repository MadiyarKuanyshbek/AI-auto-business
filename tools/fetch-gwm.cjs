// Загрузка и проверка бесплатных/заводских прошивок из коллекции GWM Club (публичные ссылки Яндекс Диска).
//   node tools/fetch-gwm.cjs <папка-вывода> [часть-имени]
// Платные сторонние прошивки (policy: "paid") не скачиваются. Ничего не запускается.
const fs = require("node:fs");
const path = require("node:path");
const yd = require("../desktop/yadisk.cjs");
const { analyzeDeep } = require("../desktop/analyzer.cjs");

(async () => {
  const out = process.argv[2];
  const only = process.argv[3];
  const col = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "desktop", "collections", "gwm.json"), "utf8"));
  for (const p of col.packages) {
    if (p.policy !== "free" || (only && !p.name.includes(only))) continue;
    console.log("▶", p.brand, p.name);
    try {
      const files = await yd.listFiles(p.url);
      const f = files.find((x) => x.name === p.name);
      if (!f) throw new Error("файл не найден по ссылке");
      const dest = path.join(out, p.brand, p.name.replace(/\.[^.]+$/, ""));
      let last = 0;
      let r;
      for (let attempt = 1; ; attempt++) {
        try {
          r = await yd.downloadFile(p.url, f, dest, (e) => { if (Date.now() - last > 30000) { last = Date.now(); console.log(`  ${Math.round((e.done / e.total) * 100)}% (${Math.round(e.done / 1e6)} МБ)`); } });
          break;
        } catch (e) {
          if (attempt >= 8) throw e;
          console.log(`  обрыв (${e.message}), докачка, попытка ${attempt + 1}`);
          await new Promise((res) => setTimeout(res, 5000 * attempt));
        }
      }
      const deep = await analyzeDeep(r.path, p.name);
      const rep = { brand: p.brand, model: p.model, title: p.title, url: p.url, name: p.name, size: r.size, sha256: r.sha256, md5: r.md5, publishedSha256: f.sha256, publishedMd5: f.md5, sha256Matched: !!f.sha256 && f.sha256.toLowerCase() === r.sha256, md5Matched: !!f.md5 && f.md5.toLowerCase() === r.md5, analysis: deep };
      fs.writeFileSync(dest + ".report.json", JSON.stringify(rep, null, 2));
      console.log(`  ✔ ${Math.round(r.size / 1e6)} МБ sha256=${r.sha256} совпал=${rep.sha256Matched} md5совпал=${rep.md5Matched} формат=${deep.format} архив=${deep.archive?.valid}`);
    } catch (e) {
      console.log("  ✘", e.message);
    }
  }
})();
