// Публичные ссылки Яндекс Диска (disk.yandex.ru/d/…): метаданные и загрузка через открытый API без входа в аккаунт.
// API сам публикует SHA-256 и MD5 файла: это независимое значение для сверки с собственным расчётом.
"use strict";
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");

const API = "https://cloud-api.yandex.net/v1/disk/public/resources";
const UA = "AutoFlash-firmware-discovery";

async function meta(publicUrl, subPath) {
  const q = new URLSearchParams({ public_key: publicUrl, limit: "100", ...(subPath ? { path: subPath } : {}) });
  const r = await fetch(`${API}?${q}`, { headers: { "User-Agent": UA } });
  if (!r.ok) throw new Error(`Яндекс Диск ответил ${r.status}`);
  return r.json();
}

/** Список файлов публичной ссылки: [{name, path, size, sha256, md5, mime}] (папки раскрываются на один уровень). */
async function listFiles(publicUrl) {
  const j = await meta(publicUrl);
  if (j.type === "file") return [{ name: j.name, path: null, size: j.size, sha256: j.sha256 || null, md5: j.md5 || null, mime: j.mime_type || null, modified: j.modified || null }];
  return (j._embedded?.items || []).filter((i) => i.type === "file").map((i) => ({ name: i.name, path: i.path, size: i.size, sha256: i.sha256 || null, md5: i.md5 || null, mime: i.mime_type || null, modified: i.modified || null }));
}

async function href(publicUrl, filePath) {
  const q = new URLSearchParams({ public_key: publicUrl, ...(filePath ? { path: filePath } : {}) });
  const r = await fetch(`${API}/download?${q}`, { headers: { "User-Agent": UA } });
  if (!r.ok) throw new Error(`ссылка на скачивание не выдана (${r.status})`);
  const j = await r.json();
  if (!j.href) throw new Error("ссылка на скачивание не выдана");
  return j.href;
}

/** Прямой файл по https с докачкой (официальные серверы производителей). */
async function downloadDirect(url, file, destDir, onProgress, signal) {
  fs.mkdirSync(destDir, { recursive: true });
  const dest = path.join(destDir, file.name);
  let have = fs.existsSync(dest) ? fs.statSync(dest).size : 0;
  if (file.size && have > file.size) {
    fs.rmSync(dest, { force: true });
    have = 0;
  }
  if (!file.size || have < file.size) {
    const res = await fetch(url, { headers: { "User-Agent": UA, ...(have ? { Range: `bytes=${have}-` } : {}) }, redirect: "follow", signal });
    if (!(res.status === 200 || res.status === 206) || !res.body) throw new Error(`сервер ответил ${res.status}`);
    if (String(res.headers.get("content-type") || "").includes("text/html")) throw new Error("вместо файла отдаётся веб-страница");
    const append = have > 0 && res.status === 206;
    if (!append) have = 0;
    const total = file.size || have + Number(res.headers.get("content-length") || 0);
    const ws = fs.createWriteStream(dest, { flags: append ? "a" : "w" });
    let done = have;
    for await (const chunk of res.body) {
      done += chunk.length;
      if (!ws.write(chunk)) await new Promise((r) => ws.once("drain", r));
      onProgress?.({ done, total });
    }
    await new Promise((r) => ws.end(r));
  }
  const size = fs.statSync(dest).size;
  if (file.size && size !== file.size) throw new Error(`размер ${size}, ожидалось ${file.size}`);
  const sha = crypto.createHash("sha256");
  const md5 = crypto.createHash("md5");
  await new Promise((resolve, reject) => fs.createReadStream(dest).on("data", (c) => (sha.update(c), md5.update(c))).on("end", resolve).on("error", reject));
  return { path: dest, size, sha256: sha.digest("hex"), md5: md5.digest("hex") };
}

/** Скачать файл с докачкой. Возвращает {path,size,sha256,md5}. Сверка с опубликованными значениями — на вызывающем. */
async function downloadFile(publicUrl, file, destDir, onProgress, signal) {
  fs.mkdirSync(destDir, { recursive: true });
  const dest = path.join(destDir, file.name);
  let have = fs.existsSync(dest) ? fs.statSync(dest).size : 0;
  if (have > file.size) {
    fs.rmSync(dest, { force: true });
    have = 0;
  }
  if (have < file.size) {
    const url = await href(publicUrl, file.path);
    const res = await fetch(url, { headers: { "User-Agent": UA, ...(have ? { Range: `bytes=${have}-` } : {}) }, signal });
    if (!(res.status === 200 || res.status === 206) || !res.body) throw new Error(`сервер ответил ${res.status}`);
    const append = have > 0 && res.status === 206;
    if (!append) have = 0;
    const ws = fs.createWriteStream(dest, { flags: append ? "a" : "w" });
    let done = have;
    for await (const chunk of res.body) {
      done += chunk.length;
      if (!ws.write(chunk)) await new Promise((r) => ws.once("drain", r));
      onProgress?.({ done, total: file.size });
    }
    await new Promise((r) => ws.end(r));
  }
  const size = fs.statSync(dest).size;
  if (size !== file.size) throw new Error(`размер ${size}, ожидалось ${file.size}`);
  const sha = crypto.createHash("sha256");
  const md5 = crypto.createHash("md5");
  await new Promise((resolve, reject) => fs.createReadStream(dest).on("data", (c) => (sha.update(c), md5.update(c))).on("end", resolve).on("error", reject));
  return { path: dest, size, sha256: sha.digest("hex"), md5: md5.digest("hex") };
}

module.exports = { meta, listFiles, downloadFile, downloadDirect };
