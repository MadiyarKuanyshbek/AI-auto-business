// Проверка архивов RAR/7z (и любых других, которые понимает 7-Zip) без распаковки на диск:
// «7z t» проверяет целостность (данные распаковываются только в память), «7z l -slt» даёт оглавление.
// Ничего из архива не запускается и не записывается.
"use strict";
const gp = require("./ghpackage.cjs");

const UNSAFE = (p) => /(^|[\\/])\.\.([\\/]|$)/.test(p) || /^[a-z]:/i.test(p) || p.startsWith("/") || p.startsWith("\\");

async function verify(file, opts = {}) {
  const sevenZ = gp.find7z();
  if (!sevenZ) return { checked: false, reason: "7-Zip не найден" };
  const list = await gp.run(sevenZ, ["l", "-slt", "-p-", file]);
  const lines = list.out.split(/\r?\n/);
  const entries = [];
  let cur = null;
  for (const l of lines) {
    if (l.startsWith("Path = ")) {
      cur = { path: l.slice(7) };
      entries.push(cur);
    } else if (cur && l.startsWith("Size = ")) cur.size = Number(l.slice(7)) || 0;
    else if (cur && l.startsWith("Folder = ")) cur.folder = l.slice(9) === "+";
    else if (cur && l.startsWith("Encrypted = ")) cur.encrypted = l.slice(12) === "+";
  }
  const files = entries.slice(1); // первая запись — сам архив
  const encrypted = files.some((e) => e.encrypted) || /Wrong password|Can not open encrypted/i.test(list.out);
  const problems = [];
  if (list.code !== 0 && !files.length) problems.push("архив не читается");
  if (files.some((e) => UNSAFE(e.path))) problems.push("опасные пути (выход за пределы папки)");
  const total = files.reduce((a, e) => a + (e.size || 0), 0);
  let tested = null;
  if (!encrypted && opts.test !== false) {
    const t = await gp.run(sevenZ, ["t", "-p-", file]);
    tested = t.code === 0 && /Everything is Ok/i.test(t.out);
    if (!tested) problems.push("проверка целостности не пройдена: " + (t.out.match(/(ERROR|Error)[^\r\n]*/) || ["ошибка"])[0].slice(0, 160));
  }
  return {
    checked: true,
    valid: !problems.length && (tested === true || encrypted === false),
    tested,
    encrypted,
    entries: files.filter((e) => !e.folder).length,
    totalUncompressed: total,
    listing: files.slice(0, 400).map((e) => e.path),
    problems,
  };
}

module.exports = { verify };
