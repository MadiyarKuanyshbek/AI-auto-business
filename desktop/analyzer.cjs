// Безопасный анализ скачанных файлов: формат по содержимому, SHA-256, оглавление архива БЕЗ распаковки на диск,
// защита от ZIP Slip и архивных бомб, метаданные из текстовых файлов внутри. Ничего не запускается.

const fs = require("node:fs");
const crypto = require("node:crypto");
const zlib = require("node:zlib");

const MAX_ENTRIES = 200000;
const MAX_TOTAL_UNCOMPRESSED = 64 * 1024 ** 3; // 64 ГБ распакованного: образы прошивок бывают большими
const MAX_RATIO = 2000; // отношение распакованного к сжатому; выше считаем подозрительным
const MAX_READ_ENTRY = 256 * 1024; // читаем из архива только небольшие служебные файлы

function readAt(fd, pos, len) {
  const buf = Buffer.alloc(len);
  const n = fs.readSync(fd, buf, 0, len, pos);
  return n === len ? buf : buf.subarray(0, n);
}

/** Формат по содержимому, а не по расширению. */
function sniffFormat(file) {
  const size = fs.statSync(file).size;
  const fd = fs.openSync(file, "r");
  try {
    const head = readAt(fd, 0, Math.min(4096, size));
    const at = (pos, len) => (size >= pos + len ? readAt(fd, pos, len) : Buffer.alloc(0));
    const starts = (b) => head.length >= b.length && head.subarray(0, b.length).equals(Buffer.from(b));
    if (starts([0x50, 0x4b, 0x03, 0x04]) || starts([0x50, 0x4b, 0x05, 0x06])) return { format: "zip", label: "ZIP-архив" };
    if (starts([0x37, 0x7a, 0xbc, 0xaf, 0x27, 0x1c])) return { format: "7z", label: "7-Zip архив" };
    if (starts([0x52, 0x61, 0x72, 0x21])) return { format: "rar", label: "RAR архив" };
    if (starts([0x1f, 0x8b])) return { format: "gzip", label: "GZIP" };
    if (starts([0xfd, 0x37, 0x7a, 0x58, 0x5a, 0x00])) return { format: "xz", label: "XZ" };
    if (starts([0x42, 0x5a, 0x68])) return { format: "bzip2", label: "BZIP2" };
    if (starts([0x4d, 0x5a])) return { format: "pe", label: "Исполняемый файл Windows" };
    if (starts([0x7f, 0x45, 0x4c, 0x46])) return { format: "elf", label: "Исполняемый файл ELF" };
    if (starts([0x25, 0x50, 0x44, 0x46])) return { format: "pdf", label: "PDF" };
    if (starts([0x3a, 0xff, 0x26, 0xed])) return { format: "android-sparse", label: "Android sparse image" };
    if (head.subarray(0, 8).toString("latin1") === "ANDROID!") return { format: "android-boot", label: "Android boot image" };
    if (head.subarray(0, 4).toString("latin1") === "hsqs") return { format: "squashfs", label: "SquashFS" };
    if (at(257, 5).toString("latin1") === "ustar") return { format: "tar", label: "TAR" };
    if (at(32769, 5).toString("latin1") === "CD001") return { format: "iso", label: "ISO 9660" };
    if (at(1080, 2).equals(Buffer.from([0x53, 0xef]))) return { format: "ext4", label: "Образ ext2/3/4" };
    if (at(512, 8).toString("latin1") === "EFI PART") return { format: "gpt", label: "Образ диска (GPT)" };
    const text = head.toString("utf8");
    const trimmed = text.replace(/^﻿/, "").trimStart().toLowerCase();
    if (trimmed.startsWith("<!doctype html") || trimmed.startsWith("<html")) return { format: "html", label: "Веб-страница" };
    if (trimmed.startsWith("{") || trimmed.startsWith("[")) return { format: "json", label: "JSON" };
    if (head.length && !head.includes(0)) return { format: "text", label: "Текст" };
    return { format: "bin", label: "Двоичные данные (формат не опознан)" };
  } finally {
    fs.closeSync(fd);
  }
}

function sha256File(file) {
  return new Promise((resolve, reject) => {
    const h = crypto.createHash("sha256");
    fs.createReadStream(file)
      .on("data", (c) => h.update(c))
      .on("end", () => resolve(h.digest("hex")))
      .on("error", reject);
  });
}

/** Оглавление ZIP по центральному каталогу (в том числе zip64). Содержимое не читается. */
function readZip(file) {
  const size = fs.statSync(file).size;
  const fd = fs.openSync(file, "r");
  try {
    const tailLen = Math.min(size, 66 * 1024);
    const tail = readAt(fd, size - tailLen, tailLen);
    const eocd = tail.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
    if (eocd < 0) return { ok: false, error: "нет оглавления в конце файла (архив оборван или не ZIP)", entries: [] };
    let total = tail.readUInt16LE(eocd + 10);
    let cdSize = tail.readUInt32LE(eocd + 12);
    let cdOffset = tail.readUInt32LE(eocd + 16);
    if (total === 0xffff || cdSize === 0xffffffff || cdOffset === 0xffffffff) {
      const loc = tail.lastIndexOf(Buffer.from([0x50, 0x4b, 0x06, 0x07]), eocd);
      if (loc < 0) return { ok: false, error: "zip64: нет указателя на оглавление", entries: [] };
      const eocd64Pos = Number(tail.readBigUInt64LE(loc + 8));
      const e64 = readAt(fd, eocd64Pos, 56);
      if (e64.length < 56 || e64.readUInt32LE(0) !== 0x06064b50) return { ok: false, error: "zip64: оглавление повреждено", entries: [] };
      total = Number(e64.readBigUInt64LE(32));
      cdSize = Number(e64.readBigUInt64LE(40));
      cdOffset = Number(e64.readBigUInt64LE(48));
    }
    if (cdOffset + cdSize > size) return { ok: false, error: "оглавление указывает за пределы файла (архив скачан не до конца)", entries: [] };
    if (total > MAX_ENTRIES) return { ok: false, error: `слишком много записей (${total})`, entries: [], tooMany: true };
    const cd = readAt(fd, cdOffset, cdSize);
    const entries = [];
    let p = 0;
    while (p + 46 <= cd.length && entries.length < total) {
      if (cd.readUInt32LE(p) !== 0x02014b50) return { ok: false, error: "оглавление повреждено", entries };
      const flags = cd.readUInt16LE(p + 8);
      const method = cd.readUInt16LE(p + 10);
      const crc = cd.readUInt32LE(p + 16);
      let comp = cd.readUInt32LE(p + 20);
      let uncomp = cd.readUInt32LE(p + 24);
      const nameLen = cd.readUInt16LE(p + 28);
      const extraLen = cd.readUInt16LE(p + 30);
      const commentLen = cd.readUInt16LE(p + 32);
      let offset = cd.readUInt32LE(p + 42);
      const name = cd.subarray(p + 46, p + 46 + nameLen).toString(flags & 0x800 ? "utf8" : "latin1");
      if (comp === 0xffffffff || uncomp === 0xffffffff || offset === 0xffffffff) {
        let q = p + 46 + nameLen;
        const end = q + extraLen;
        while (q + 4 <= end) {
          const id = cd.readUInt16LE(q);
          const len = cd.readUInt16LE(q + 2);
          if (id === 1) {
            let r = q + 4;
            if (uncomp === 0xffffffff) {
              uncomp = Number(cd.readBigUInt64LE(r));
              r += 8;
            }
            if (comp === 0xffffffff) {
              comp = Number(cd.readBigUInt64LE(r));
              r += 8;
            }
            if (offset === 0xffffffff) offset = Number(cd.readBigUInt64LE(r));
          }
          q += 4 + len;
        }
      }
      entries.push({ name, method, comp, uncomp, offset, crc, encrypted: !!(flags & 1) });
      p += 46 + nameLen + extraLen + commentLen;
    }
    return { ok: entries.length === total, error: entries.length === total ? null : "записей меньше, чем заявлено", entries, total };
  } finally {
    fs.closeSync(fd);
  }
}

/** Проверки безопасности по оглавлению. */
function zipSafety(entries, compressedSize) {
  const zipSlip = [];
  let total = 0;
  for (const e of entries) {
    total += e.uncomp;
    const n = e.name.replace(/\\/g, "/");
    if (n.startsWith("/") || /^[a-zA-Z]:/.test(n) || n.split("/").includes("..")) zipSlip.push(e.name);
  }
  const ratio = compressedSize > 0 ? total / compressedSize : 0;
  const bomb = total > MAX_TOTAL_UNCOMPRESSED || (ratio > MAX_RATIO && total > 1024 ** 3);
  const encrypted = entries.filter((e) => e.encrypted).length;
  return { zipSlip, bomb, totalUncompressed: total, ratio: Math.round(ratio * 10) / 10, encrypted };
}

/** Читает небольшую запись архива в память (без записи на диск). */
function readZipEntry(file, entry) {
  if (entry.encrypted || entry.uncomp > MAX_READ_ENTRY) return null;
  const fd = fs.openSync(file, "r");
  try {
    const lh = readAt(fd, entry.offset, 30);
    if (lh.length < 30 || lh.readUInt32LE(0) !== 0x04034b50) return null;
    const dataStart = entry.offset + 30 + lh.readUInt16LE(26) + lh.readUInt16LE(28);
    const raw = readAt(fd, dataStart, entry.comp);
    if (entry.method === 0) return raw;
    if (entry.method === 8) return zlib.inflateRawSync(raw, { maxOutputLength: MAX_READ_ENTRY });
    return null;
  } catch {
    return null;
  } finally {
    fs.closeSync(fd);
  }
}

/** Оглавление TAR без распаковки (первые записи). */
function listTar(file, limit = 300) {
  const size = fs.statSync(file).size;
  const fd = fs.openSync(file, "r");
  try {
    const names = [];
    let pos = 0;
    while (pos + 512 <= size && names.length < limit) {
      const h = readAt(fd, pos, 512);
      if (h.every((b) => b === 0)) break;
      const name = h.subarray(0, 100).toString("utf8").replace(/\0.*$/, "");
      const sz = parseInt(h.subarray(124, 136).toString("latin1").replace(/\0.*$/, "").trim() || "0", 8);
      if (!name || Number.isNaN(sz)) return { ok: false, names };
      names.push(name);
      pos += 512 + Math.ceil(sz / 512) * 512;
    }
    return { ok: true, names };
  } finally {
    fs.closeSync(fd);
  }
}

const KEYS = {
  "ro.build.version.release": "androidVersion",
  "ro.build.display.id": "buildId",
  "ro.build.version.incremental": "incremental",
  "ro.product.model": "productModel",
  "ro.product.name": "productName",
  "ro.product.manufacturer": "manufacturer",
  "ro.product.brand": "brand",
  "ro.board.platform": "chipset",
  "ro.hardware": "hardware",
  "ro.build.date": "buildDate",
};

/** Метаданные из текстовых служебных файлов внутри архива (build.prop, метаданные OTA). */
function parseTexts(texts) {
  const meta = {};
  for (const t of texts) {
    for (const line of t.text.split(/\r?\n/)) {
      const m = /^([\w.\-]+)\s*[=:]\s*(.+)$/.exec(line.trim());
      if (!m) continue;
      const key = KEYS[m[1]];
      if (key && !meta[key]) meta[key] = m[2].trim().slice(0, 120);
      if (/^(post-build|pre-device|ota-type|post-timestamp|post-sdk-level|pre-build|post-inswver|post-outswver|post-security-patch-level|post-build-incremental)$/.test(m[1]) && !meta[`ota_${m[1]}`]) meta[`ota_${m[1]}`] = m[2].trim().slice(0, 160);
    }
  }
  // Итоговые поля из метаданных A/B OTA (внутренний номер сборки производителя важнее версии из имени файла)
  if (meta["ota_post-outswver"]) meta.softwareVersion = meta["ota_post-outswver"];
  if (meta["ota_post-inswver"]) meta.internalBuild = meta["ota_post-inswver"];
  if (!meta.chipset && meta["ota_pre-device"]) meta.chipset = meta["ota_pre-device"];
  if (meta["ota_post-timestamp"] && /^[0-9]{9,11}$/.test(meta["ota_post-timestamp"])) meta.buildDate = new Date(Number(meta["ota_post-timestamp"]) * 1000).toISOString().slice(0, 10);
  return meta;
}

/** Версия и дата по имени файла (подсказка, а не доказательство). */
function guessFromName(name) {
  const out = {};
  const v = /(?:^|[^\d.])v?(\d{1,3}(?:\.\d{1,4}){1,3})(?![\d])/i.exec(name);
  if (v) out.versionFromName = v[1];
  const d = /(20\d{2})[-_.]?(\d{2})[-_.]?(\d{2})/.exec(name);
  if (d && +d[2] >= 1 && +d[2] <= 12 && +d[3] >= 1 && +d[3] <= 31) out.dateFromName = `${d[1]}-${d[2]}-${d[3]}`;
  return out;
}

const SIGNATURE_NAMES = /^META-INF\/(?:[^/]+\.(?:RSA|DSA|EC)|com\/android\/otacert|CERT\.RSA)$/i;
const TEXT_NAMES = /(^|\/)(build\.prop|default\.prop|version(?:\.txt|\.ini)?|readme(?:\.txt)?)$|^META-INF\/com\/android\/metadata$|^metadata$/i;

/**
 * Полный анализ файла. Возвращает отчёт и набор флагов проверки (отдельно друг от друга).
 * Совместимость с автомобилем здесь НЕ определяется: архив открылся, значит только «архив цел».
 */
async function analyzeDeep(file, name) {
  const stat = fs.statSync(file);
  const sniff = sniffFormat(file);
  const sha256 = await sha256File(file);
  const report = {
    fileName: name,
    size: stat.size,
    sha256,
    format: sniff.format,
    formatLabel: sniff.label,
    extension: (String(name).split(".").pop() || "").toLowerCase(),
    archive: { checked: false, valid: null, entries: 0, listing: [], problems: [] },
    metadata: guessFromName(name),
    signature: { status: "not-applicable", note: "для этого формата подпись не проверяется" },
    warnings: [],
    flags: [],
    executableFound: false,
  };
  const warn = (t) => report.warnings.push(t);
  const ext = report.extension;
  const expected = { zip: ["zip", "apk", "ota", "pkg", "mcg", "img", "bin", "jar"], apk: ["apk"], pdf: ["pdf"], "7z": ["7z"], rar: ["rar"], gzip: ["gz", "tgz"], tar: ["tar"], iso: ["iso"] }[sniff.format];
  if (expected && ext && !expected.includes(ext)) warn(`Расширение .${ext} не совпадает с содержимым (${sniff.label})`);
  if (sniff.format === "html") warn("Это веб-страница, а не файл прошивки");
  if (sniff.format === "pe" || sniff.format === "elf") {
    report.executableFound = true;
    warn("Исполняемый файл: AutoFlash такие файлы не принимает и не запускает");
  }

  if (sniff.format === "zip") {
    report.archive.checked = true;
    const z = readZip(file);
    report.archive.valid = z.ok;
    report.archive.entries = z.entries.length;
    if (!z.ok) report.archive.problems.push(z.error || "оглавление повреждено");
    const safety = zipSafety(z.entries, stat.size);
    report.archive.totalUncompressed = safety.totalUncompressed;
    report.archive.ratio = safety.ratio;
    report.archive.listing = z.entries.slice(0, 300).map((e) => e.name);
    if (safety.zipSlip.length) report.archive.problems.push(`ZIP Slip: ${safety.zipSlip.length} записей с опасными путями (например ${safety.zipSlip[0]})`);
    if (safety.bomb) report.archive.problems.push(`Подозрение на архивную бомбу: распаковано ${Math.round(safety.totalUncompressed / 1024 ** 3)} ГБ, степень сжатия ${safety.ratio}`);
    if (safety.encrypted) warn(`Зашифрованных записей: ${safety.encrypted}, их содержимое не читается`);
    report.archive.zipSlip = safety.zipSlip.length > 0;
    report.archive.bomb = safety.bomb;
    if (z.entries.some((e) => /\.(exe|dll|bat|cmd|ps1|vbs|msi|scr)$/i.test(e.name))) {
      report.executableFound = true;
      warn("Внутри есть исполняемые файлы Windows: они не запускаются и не распаковываются");
    }
    if (z.entries.some((e) => e.name === "AndroidManifest.xml")) report.format = "apk";
    if (z.entries.some((e) => SIGNATURE_NAMES.test(e.name))) report.signature = { status: "signature-files-present", note: "в архиве есть файлы подписи (META-INF); криптографически подпись не проверялась" };
    else if (report.format === "apk" || z.entries.some((e) => e.name.startsWith("META-INF/com/android/"))) report.signature = { status: "no-signature-files", note: "файлов подписи в архиве не найдено" };
    if (z.ok && !report.archive.problems.length) {
      const texts = [];
      for (const e of z.entries) {
        if (texts.length >= 6) break;
        if (TEXT_NAMES.test(e.name)) {
          const buf = readZipEntry(file, e);
          if (buf && !buf.includes(0)) texts.push({ name: e.name, text: buf.toString("utf8") });
        }
      }
      Object.assign(report.metadata, parseTexts(texts));
      report.metadata.metadataFiles = texts.map((t) => t.name);
    }
  } else if (sniff.format === "tar") {
    report.archive.checked = true;
    const t = listTar(file);
    report.archive.valid = t.ok;
    report.archive.entries = t.names.length;
    report.archive.listing = t.names;
    if (!t.ok) report.archive.problems.push("заголовки TAR повреждены");
    if (t.names.some((n) => n.startsWith("/") || n.split("/").includes(".."))) {
      report.archive.zipSlip = true;
      report.archive.problems.push("пути с .. или абсолютные пути в TAR");
    }
  } else if (["7z", "rar", "gzip", "xz", "bzip2"].includes(sniff.format)) {
    report.archive.checked = true;
    report.archive.valid = null;
    warn("Формат опознан по подписи; содержимое этого типа архива AutoFlash не просматривает, целостность не проверена");
  } else if (["android-sparse", "android-boot", "squashfs", "ext4", "gpt", "iso"].includes(sniff.format)) {
    warn(`Образ типа «${sniff.label}»: опознан по заголовку, содержимое не разбиралось`);
  }

  // Отдельные флаги: каждый говорит только о своём.
  report.flags.push("HASH_VERIFIED");
  if (report.archive.checked && report.archive.valid === true && !report.archive.problems.length) report.flags.push("ARCHIVE_VALID");
  if (report.archive.checked && (report.archive.valid === false || report.archive.problems.length)) report.flags.push("CORRUPTED_OR_UNSAFE");
  const m = report.metadata;
  if (m.buildId || m.productModel || m["ota_post-build"] || m.chipset || m.androidVersion) report.flags.push("METADATA_VERIFIED");
  report.flags.push("COMPATIBILITY_UNKNOWN");
  return report;
}

module.exports = { sniffFormat, sha256File, readZip, zipSafety, readZipEntry, listTar, parseTexts, guessFromName, analyzeDeep, MAX_RATIO };
