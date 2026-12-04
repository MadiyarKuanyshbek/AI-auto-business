// Экспорт каталога прошивок: CSV, JSON, XLSX (собирается без внешних библиотек) и отчёты проверки.
const { makeZip } = require("./zipwriter.cjs");
const { strictLabels } = require("./discovery-core.cjs");

/** Колонки каталога по ТЗ. */
const COLUMNS = [
  ["brand", "Brand"], ["model", "Model"], ["generation", "Generation"], ["year", "Year"], ["market", "Market"], ["region", "Region"],
  ["platform", "Vehicle Platform"], ["infotainmentManufacturer", "Infotainment Manufacturer"], ["headUnitModel", "Head Unit Model"], ["chipset", "Chipset"],
  ["hardwareVersion", "Hardware Version"], ["softwareVersion", "Software Version"], ["firmwareType", "Firmware Type"], ["firmwareName", "Firmware Name"],
  ["fileName", "File Name"], ["fileFormat", "File Format"], ["fileSize", "File Size"], ["directUrl", "Direct Download URL"], ["sourceUrl", "Original Source URL"],
  ["sourceType", "Source Type"], ["sourceDomain", "Source Domain"], ["publicationDate", "Publication Date"], ["discoveryDate", "Discovery Date"], ["downloadDate", "Download Date"], ["sha256", "SHA-256"], ["publishedSha256", "Published SHA-256"], ["hashSource", "Published SHA-256 Source"],
  ["signatureStatus", "Digital Signature Status"], ["archiveValidation", "Archive Validation"], ["compatibilityStatus", "Compatibility Status"], ["verificationStatus", "Verification Status"],
  ["description", "Description"], ["languages", "Supported Languages"], ["releaseNotes", "Release Notes"], ["searchHistory", "Search History"], ["verificationReport", "Verification Report"],
];

const iso = (t) => (t ? new Date(t).toISOString() : "");

/** Плоская строка записи для таблиц. */
function flatten(r) {
  const rep = r.report;
  return {
    brand: r.brand, model: r.model, generation: r.generation ?? "", year: r.year ?? "", market: r.market ?? "", region: r.region ?? "",
    platform: r.platform ?? "", infotainmentManufacturer: r.infotainmentManufacturer ?? "", headUnitModel: r.headUnitModel ?? "", chipset: r.chipset ?? "",
    hardwareVersion: r.hardwareVersion ?? "", softwareVersion: r.softwareVersion ?? "", firmwareType: r.firmwareType ?? "", firmwareName: r.firmwareName ?? "",
    fileName: r.fileName ?? "", fileFormat: r.fileFormat ?? "", fileSize: r.fileSize ?? "", directUrl: r.directUrl ?? "", sourceUrl: r.sourceUrl ?? "",
    sourceDomain: r.sourceDomain ?? "", publicationDate: r.publicationDate ?? "", discoveryDate: iso(r.discoveredAt), downloadDate: iso(r.downloadedAt), sha256: r.sha256 ?? "", publishedSha256: (r.publishedSha256 || []).join(";"), hashSource: r.hashSource ?? "",
    signatureStatus: r.signatureStatus ?? "", archiveValidation: r.archiveValidation ?? "", compatibilityStatus: strictLabels(r).find((x) => /COMPATIB/.test(x)) || "COMPATIBILITY_UNKNOWN",
    verificationStatus: strictLabels(r).filter((x) => !/COMPATIB|_SOURCE$/.test(x)).join("; "), sourceType: strictLabels(r).find((x) => /_SOURCE$/.test(x)) || "", description: r.description ?? "", languages: r.languages ?? "", releaseNotes: r.releaseNotes ?? "",
    searchHistory: (r.searchHistory || []).map((h) => `${iso(h.at)} ${h.provider} ${h.strategy}: ${h.query}`).join(" | "),
    verificationReport: rep ? `format=${rep.format}; entries=${rep.archive?.entries ?? 0}; problems=${(rep.archive?.problems || []).join(",")}; warnings=${(rep.warnings || []).join(",")}` : "",
  };
}

function csvCell(v) {
  const s = String(v ?? "");
  return /[",;\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function toCsv(records) {
  const rows = [COLUMNS.map((c) => c[1]).join(",")];
  for (const r of records) {
    const f = flatten(r);
    rows.push(COLUMNS.map((c) => csvCell(f[c[0]])).join(","));
  }
  return `﻿${rows.join("\r\n")}\r\n`;
}

function toJson(records) {
  return JSON.stringify({ exportedAt: new Date().toISOString(), count: records.length, records }, null, 2);
}

const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "");
const colName = (i) => {
  let n = i + 1;
  let s = "";
  while (n > 0) {
    const m = (n - 1) % 26;
    s = String.fromCharCode(65 + m) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
};

/** XLSX: один лист, строки как inline-строки; открывается в Excel и LibreOffice. */
function toXlsx(records, sheetName = "Firmware") {
  const header = COLUMNS.map((c) => c[1]);
  const rows = [header, ...records.map((r) => COLUMNS.map((c) => flatten(r)[c[0]]))];
  const sheetRows = rows
    .map((row, ri) => {
      const cells = row.map((v, ci) => {
        const ref = `${colName(ci)}${ri + 1}`;
        if (typeof v === "number" && Number.isFinite(v)) return `<c r="${ref}"><v>${v}</v></c>`;
        return `<c r="${ref}" t="inlineStr"><is><t xml:space="preserve">${esc(v)}</t></is></c>`;
      });
      return `<row r="${ri + 1}">${cells.join("")}</row>`;
    })
    .join("");
  const cols = header.map((h, i) => `<col min="${i + 1}" max="${i + 1}" width="${Math.min(60, Math.max(12, h.length + 4))}" customWidth="1"/>`).join("");
  const sheet = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${cols}</cols><sheetData>${sheetRows}</sheetData></worksheet>`;
  const files = [
    { name: "[Content_Types].xml", data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>`, deflate: true },
    { name: "_rels/.rels", data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`, deflate: true },
    { name: "xl/workbook.xml", data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="${esc(sheetName).slice(0, 31)}" sheetId="1" r:id="rId1"/></sheets></workbook>`, deflate: true },
    { name: "xl/_rels/workbook.xml.rels", data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>`, deflate: true },
    { name: "xl/worksheets/sheet1.xml", data: sheet, deflate: true },
  ];
  return makeZip(files);
}

/** Отчёт проверки одной записи в читаемом виде. */
function reportText(r) {
  const f = flatten(r);
  const lines = [`# Отчёт проверки: ${r.fileName || r.title || r.sourceUrl}`, ""];
  lines.push(`Статус: ${r.status}${r.flags?.length ? ` (${r.flags.join(", ")})` : ""}`, `Марка и модель: ${r.brand} ${r.model}`, `Источник: ${r.sourceUrl}`, `Прямая ссылка: ${r.directUrl || "нет"}`, `Домен: ${r.sourceDomain} (${r.trust || "unknown"})`, `Найдено: ${iso(r.discoveredAt)}`, "");
  if (r.report) {
    const rep = r.report;
    lines.push("## Анализ файла", `Формат по содержимому: ${rep.formatLabel}`, `Размер: ${rep.size} байт`, `SHA-256: ${rep.sha256}`, `Архив: ${rep.archive.checked ? (rep.archive.valid === true ? "цел" : rep.archive.valid === false ? "повреждён или небезопасен" : "формат опознан, содержимое не проверялось") : "не применимо"}`, `Записей в архиве: ${rep.archive.entries}`, `Подпись: ${rep.signature.status} (${rep.signature.note})`);
    if (rep.archive.problems.length) lines.push("Проблемы: " + rep.archive.problems.join("; "));
    if (rep.warnings.length) lines.push("Предупреждения: " + rep.warnings.join("; "));
    const m = rep.metadata || {};
    lines.push("", "## Метаданные", ...Object.entries(m).filter(([k]) => k !== "metadataFiles").map(([k, v]) => `${k}: ${v}`));
    lines.push("", "Совместимость с автомобилем не проверялась и не подтверждена: открывшийся архив не означает, что файл подходит машине.");
  } else lines.push("Файл не скачивался, анализ содержимого не выполнялся.");
  lines.push("", "## История поиска", f.searchHistory || "нет");
  return lines.join("\n");
}

module.exports = { COLUMNS, flatten, toCsv, toJson, toXlsx, reportText };
