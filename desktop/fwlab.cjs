// «Лаборатория прошивок»: разбор содержимого скачанной прошивки без запуска и без записи в машину.
// Что делается:
//  • оглавление пакета (и вложенных архивов одного уровня: update.zip, soc.zip…);
//  • A/B OTA payload.bin: список разделов и размеры (из заголовка, без распаковки);
//  • образы файловой системы ext2/3/4 (system.img, vendor.img…) читаются 7-Zip: build.prop, список
//    системных приложений (app, priv-app);
//  • вывод «паспорта»: версия Android, поставщик ГУ, платформа/процессор, тип подписи (test-keys/release-keys),
//    наличие CarPlay, Android Auto, CarLife, HiCar, CarbitLink, установщика приложений, магазина, браузера, Яндекса.
// Временные файлы удаляются сразу после разбора.
"use strict";
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const gp = require("./ghpackage.cjs");

const SYSTEM_IMG = /(^|[\\/])(system(_a|_la)?|vendor(_a|_la)?|product(_a)?)(\.ext4)?\.img(\.sparse)?$/i;
const NESTED = /(^|[\\/])(update|soc|system|os|hu_?os|full|ota)[\w.-]*\.(zip|7z|rar)$/i;
const PAYLOAD = /(^|[\\/])payload\.bin$/i;

const FEATURES = {
  carplay: /carplay|iap2|airplay|com\.apple|projection.*apple/i,
  androidAuto: /androidauto|android_auto|gearhead|headunit.?reloaded|\baap\b/i,
  carlife: /carlife/i,
  hicar: /hicar/i,
  carbit: /carbit|easyconn|easy_?connect|carlinkit|autokit|zlink/i,
  installer: /^packageinstaller$|packageinstaller/i,
  gms: /gmscore|phonesky|googleplay|gsf/i,
  browser: /browser|chrome|webview/i,
  yandex: /yandex/i,
  ota: /ota|update/i,
  engineer: /engineer|factory|debug/i,
};

function run(args) {
  const sevenZ = gp.find7z();
  if (!sevenZ) return Promise.resolve({ code: -1, out: "7-Zip не найден" });
  return gp.run(sevenZ, args);
}

async function list(file) {
  const r = await run(["l", "-slt", "-p-", file]);
  // До строки «----------» идут описания архива (для sparse-образа их два: Sparse → Ext), после — записи
  const lines = r.out.split(/\r?\n/);
  const sep = lines.findIndex((x) => /^-{8,}$/.test(x.trim()));
  const headerTypes = lines.slice(0, sep < 0 ? lines.length : sep).filter((x) => x.startsWith("Type = ")).map((x) => x.slice(7));
  const out = [];
  let cur = null;
  for (const l of sep < 0 ? [] : lines.slice(sep + 1)) {
    if (l.startsWith("Path = ")) {
      cur = { path: l.slice(7), size: 0, folder: false };
      out.push(cur);
    } else if (cur && l.startsWith("Size = ")) cur.size = Number(l.slice(7)) || 0;
    else if (cur && l.startsWith("Folder = ")) cur.folder = l.slice(9) === "+";
  }
  const type = headerTypes[headerTypes.length - 1] || null;
  return { type, chain: headerTypes, entries: out, ok: r.code === 0 || r.code === 1 };
}

async function extract(file, inner, dir) {
  fs.mkdirSync(dir, { recursive: true });
  await run(["e", "-y", "-p-", file, inner, `-o${dir}`]);
  const p = path.join(dir, path.basename(inner.replace(/\\/g, "/")));
  return fs.existsSync(p) ? p : null;
}

/** Разделы из заголовка A/B OTA payload.bin (формат CrAU, манифест protobuf). */
function payloadPartitions(file) {
  const fd = fs.openSync(file, "r");
  try {
    const head = Buffer.alloc(24);
    fs.readSync(fd, head, 0, 24, 0);
    if (head.subarray(0, 4).toString("latin1") !== "CrAU") return null;
    const version = Number(head.readBigUInt64BE(4));
    const manifestSize = Number(head.readBigUInt64BE(12));
    const off = version >= 2 ? 24 : 20;
    if (manifestSize > 64 * 1024 * 1024) return null;
    const m = Buffer.alloc(manifestSize);
    fs.readSync(fd, m, 0, manifestSize, off);
    // Минимальный разбор protobuf: поле 13 = PartitionUpdate { 1: partition_name, 7: new_partition_info { 1: size } }
    const parts = [];
    const readVarint = (b, i) => {
      let x = 0n;
      let s = 0n;
      for (;;) {
        const c = b[i++];
        x |= BigInt(c & 0x7f) << s;
        if (!(c & 0x80)) return [x, i];
        s += 7n;
      }
    };
    const fields = (b) => {
      const out = [];
      let i = 0;
      while (i < b.length) {
        let key;
        [key, i] = readVarint(b, i);
        const no = Number(key >> 3n);
        const wt = Number(key & 7n);
        if (wt === 0) {
          let v;
          [v, i] = readVarint(b, i);
          out.push({ no, v });
        } else if (wt === 2) {
          let len;
          [len, i] = readVarint(b, i);
          out.push({ no, b: b.subarray(i, i + Number(len)) });
          i += Number(len);
        } else if (wt === 1) i += 8;
        else if (wt === 5) i += 4;
        else break;
      }
      return out;
    };
    for (const f of fields(m)) {
      if (f.no !== 13 || !f.b) continue;
      const pf = fields(f.b);
      const name = pf.find((x) => x.no === 1)?.b?.toString("utf8");
      const info = pf.find((x) => x.no === 7)?.b;
      const size = info ? Number(fields(info).find((x) => x.no === 1)?.v || 0) : 0;
      if (name) parts.push({ name, size });
    }
    return { version, parts };
  } finally {
    fs.closeSync(fd);
  }
}

/**
 * Распаковка одного раздела из полного A/B OTA payload.bin в образ (без записи куда-либо, кроме временной папки).
 * Поддерживаются операции полного пакета: REPLACE, REPLACE_BZ, REPLACE_XZ, ZERO/DISCARD. Сжатые куски
 * распаковывает 7-Zip одним вызовом. Дельта-пакеты (SOURCE_*) не поддерживаются — для них нужен исходный образ.
 */
async function extractPartition(payloadFile, wanted, outFile, work) {
  const fd = fs.openSync(payloadFile, "r");
  try {
    const head = Buffer.alloc(24);
    fs.readSync(fd, head, 0, 24, 0);
    if (head.subarray(0, 4).toString("latin1") !== "CrAU") return { ok: false, error: "не payload.bin" };
    const version = Number(head.readBigUInt64BE(4));
    const manifestSize = Number(head.readBigUInt64BE(12));
    const sigSize = version >= 2 ? head.readUInt32BE(20) : 0;
    const off = version >= 2 ? 24 : 20;
    const m = Buffer.alloc(manifestSize);
    fs.readSync(fd, m, 0, manifestSize, off);
    const dataStart = off + manifestSize + sigSize;
    const readVarint = (b, i) => {
      let x = 0;
      let mul = 1;
      for (;;) {
        const c = b[i++];
        x += (c & 0x7f) * mul;
        if (!(c & 0x80)) return [x, i];
        mul *= 128;
      }
    };
    const fields = (b) => {
      const out = [];
      let i = 0;
      while (i < b.length) {
        let key;
        [key, i] = readVarint(b, i);
        const no = Math.floor(key / 8);
        const wt = key % 8;
        if (wt === 0) {
          let v;
          [v, i] = readVarint(b, i);
          out.push({ no, v });
        } else if (wt === 2) {
          let len;
          [len, i] = readVarint(b, i);
          out.push({ no, b: b.subarray(i, i + len) });
          i += len;
        } else if (wt === 1) i += 8;
        else if (wt === 5) i += 4;
        else break;
      }
      return out;
    };
    const top = fields(m);
    const blockSize = top.find((f) => f.no === 3)?.v || 4096;
    const part = top.filter((f) => f.no === 13 && f.b).map((f) => fields(f.b)).find((pf) => pf.find((x) => x.no === 1)?.b?.toString("utf8") === wanted);
    if (!part) return { ok: false, error: `раздела ${wanted} нет` };
    const ops = part.filter((x) => x.no === 8 && x.b).map((x) => {
      const of = fields(x.b);
      const ext = of.filter((y) => y.no === 6 && y.b).map((y) => {
        const ef = fields(y.b);
        return { start: ef.find((z) => z.no === 1)?.v || 0, num: ef.find((z) => z.no === 2)?.v || 0 };
      });
      return { type: of.find((y) => y.no === 1)?.v || 0, offset: of.find((y) => y.no === 2)?.v || 0, length: of.find((y) => y.no === 3)?.v || 0, ext };
    });
    if (ops.some((o) => ![0, 1, 6, 7, 8].includes(o.type))) return { ok: false, error: "дельта-пакет (нужен исходный образ)" };
    const chunks = path.join(work, "chunks");
    const raw = path.join(work, "raw");
    fs.mkdirSync(chunks, { recursive: true });
    fs.mkdirSync(raw, { recursive: true });
    // 1) сжатые куски — в файлы, затем один вызов 7-Zip
    ops.forEach((o, i) => {
      if (o.type !== 1 && o.type !== 8) return;
      const b = Buffer.alloc(o.length);
      fs.readSync(fd, b, 0, o.length, dataStart + o.offset);
      fs.writeFileSync(path.join(chunks, `${String(i).padStart(6, "0")}.${o.type === 8 ? "xz" : "bz2"}`), b);
    });
    if (ops.some((o) => o.type === 1 || o.type === 8)) await run(["e", "-y", path.join(chunks, "*"), `-o${raw}`]);
    // 2) сборка образа по экстентам
    const out = fs.openSync(outFile, "w");
    try {
      for (let i = 0; i < ops.length; i++) {
        const o = ops[i];
        let data = null;
        if (o.type === 0) {
          data = Buffer.alloc(o.length);
          fs.readSync(fd, data, 0, o.length, dataStart + o.offset);
        } else if (o.type === 1 || o.type === 8) {
          const f = path.join(raw, String(i).padStart(6, "0"));
          if (!fs.existsSync(f)) return { ok: false, error: `кусок ${i} не распакован` };
          data = fs.readFileSync(f);
          fs.rmSync(f, { force: true });
        }
        let pos = 0;
        for (const e of o.ext) {
          const len = e.num * blockSize;
          const piece = data ? data.subarray(pos, pos + len) : Buffer.alloc(len);
          fs.writeSync(out, piece, 0, piece.length, e.start * blockSize);
          pos += len;
        }
      }
    } finally {
      fs.closeSync(out);
      fs.rmSync(chunks, { recursive: true, force: true });
      fs.rmSync(raw, { recursive: true, force: true });
    }
    return { ok: true, ops: ops.length };
  } finally {
    fs.closeSync(fd);
  }
}

function parseProps(text) {
  const p = {};
  for (const line of String(text).split(/\r?\n/)) {
    const m = /^([\w.\-]+)=(.*)$/.exec(line.trim());
    if (m) p[m[1]] = m[2].trim();
  }
  return p;
}

/** Разбор одного образа ext4: build.prop и приложения. */
async function inspectImage(img, work) {
  let l = await list(img);
  // Android sparse-образ 7-Zip открывает насквозь (Sparse → Ext): в l.type уже тип файловой системы
  if (!l.type || !/ext/i.test(l.type)) return { type: l.type || "unknown", chain: l.chain };
  const paths = l.entries.map((e) => e.path.replace(/\\/g, "/"));
  const apps = [...new Set(paths.filter((p) => /^(system\/)?(app|priv-app)\/[^/]+$/.test(p)).map((p) => p.split("/").pop()))].sort();
  let props = {};
  for (const cand of ["system/build.prop", "build.prop", "etc/build.prop"]) {
    if (!paths.includes(cand)) continue;
    const got = await extract(img, cand.replace(/\//g, path.sep), path.join(work, "props"));
    if (got) {
      props = parseProps(fs.readFileSync(got, "utf8"));
      fs.rmSync(got, { force: true });
      break;
    }
  }
  const locales = paths.some((p) => /ru[-_]?RU|values-ru/i.test(p));
  return { type: "ext4", files: paths.length, apps, props, hasRussianResources: locales };
}

/**
 * Полный разбор. file — скачанный пакет (zip/rar/7z). Возвращает паспорт прошивки.
 * onStage(name) — для отображения прогресса.
 */
async function analyze(file, opts = {}) {
  const work = fs.mkdtempSync(path.join(opts.tmp || os.tmpdir(), "af-lab-"));
  const passport = { at: Date.now(), layers: [], images: [], payload: null, notes: [] };
  try {
    opts.onStage?.("list");
    let top = await list(file);
    passport.layers.push({ file: path.basename(file), type: top.type, entries: top.entries.length });
    if (!top.type || !top.entries.length) {
      // закрытый контейнер производителя: показываем заголовок (часто в нём код модели/блока)
      const fd = fs.openSync(file, "r");
      const head = Buffer.alloc(128);
      fs.readSync(fd, head, 0, 128, 0);
      fs.closeSync(fd);
      const ascii = head.toString("latin1").replace(/[^\x20-\x7e]+/g, " ").trim();
      passport.container = { magic: head.subarray(0, 4).toString("hex"), text: ascii.slice(0, 80) };
      passport.notes.push(`Закрытый формат пакета производителя (сигнатура ${passport.container.magic}${ascii ? `, в заголовке: «${ascii.slice(0, 40)}»` : ""}): содержимое не раскрывается, установка только штатным обновлением блока`);
    }
    let source = file;
    let entries = top.entries;
    // вложенный пакет (update.zip / soc.zip): распаковываем один уровень во временную папку
    // вложенный пакет: по имени (update.zip, soc.zip…) или просто самый большой архив внутри (> 100 МБ)
    const nested =
      entries.filter((e) => !e.folder && NESTED.test(e.path)).sort((a, b) => b.size - a.size)[0] ||
      entries.filter((e) => !e.folder && /\.(zip|7z|rar)$/i.test(e.path) && e.size > 100e6).sort((a, b) => b.size - a.size)[0];
    const looksLikeSystemFolder = entries.some((e) => /(^|[\\/])system[\\/](app|priv-app|framework)[\\/]/i.test(e.path));
    if (nested && !looksLikeSystemFolder && !entries.some((e) => SYSTEM_IMG.test(e.path) || PAYLOAD.test(e.path))) {
      opts.onStage?.("nested");
      const inner = await extract(file, nested.path, path.join(work, "nested"));
      if (inner) {
        const l2 = await list(inner);
        passport.layers.push({ file: nested.path, type: l2.type, entries: l2.entries.length });
        source = inner;
        entries = l2.entries;
      }
    }
    // A/B OTA
    const pay = entries.find((e) => PAYLOAD.test(e.path));
    if (pay) {
      opts.onStage?.("payload");
      const p = await extract(source, pay.path, path.join(work, "payload"));
      if (p) {
        passport.payload = payloadPartitions(p);
        for (const name of ["system", "product", "vendor"]) {
          if (!passport.payload?.parts?.some((x) => x.name === name)) continue;
          opts.onStage?.(`payload ${name}`);
          const img = path.join(work, `${name}.img`);
          const r = await extractPartition(p, name, img, work);
          if (r.ok) {
            const info = await inspectImage(img, work);
            passport.images.push({ name: `payload:${name}`, size: fs.statSync(img).size, ...info });
          } else passport.notes.push(`раздел ${name}: ${r.error}`);
          fs.rmSync(img, { force: true });
        }
        fs.rmSync(p, { force: true });
      }
    }
    // Текстовые описания версий (Changan: os_versions.txt, mcu_versions.txt; Exeed: manifest.txt)
    const texts = {};
    for (const e of entries.filter((x) => !x.folder && /(versions?|manifest|metadata)[^/\\]*\.txt$|(^|[\\/])metadata$/i.test(x.path) && x.size < 200000).slice(0, 6)) {
      const t = await extract(source, e.path, path.join(work, "txt"));
      if (t) {
        texts[e.path] = fs.readFileSync(t, "utf8").slice(0, 2000);
        fs.rmSync(t, { force: true });
      }
    }
    passport.texts = texts;
    // Резервная копия системы в виде папок (system/build.prop, system/app/…): читаем свойства и список приложений
    const propEntry = entries.find((e) => !e.folder && /(^|[\\/])build\.prop$/i.test(e.path) && e.size < 200000);
    const folderApps = [...new Set(entries.map((e) => e.path.replace(/\\/g, "/")).map((p) => (p.match(/(?:^|\/)system\/(?:app|priv-app)\/([^/]+)(?:\/|$)/) || [])[1]).filter(Boolean))].sort();
    if ((propEntry || folderApps.length) && !entries.some((x) => SYSTEM_IMG.test(x.path))) {
      const t = propEntry ? await extract(source, propEntry.path, path.join(work, "bprop")) : null;
      const props = t ? parseProps(fs.readFileSync(t, "utf8")) : {};
      passport.images.push({ name: "папка system (резервная копия)", type: "folder", files: entries.length, apps: folderApps, props });
    }
    // Образы ext4
    for (const e of entries.filter((x) => !x.folder && SYSTEM_IMG.test(x.path)).sort((a, b) => b.size - a.size).slice(0, 3)) {
      opts.onStage?.(`image ${path.basename(e.path)}`);
      const img = await extract(source, e.path, path.join(work, "img"));
      if (!img) continue;
      const info = await inspectImage(img, work);
      passport.images.push({ name: e.path, size: e.size, ...info });
      fs.rmSync(img, { force: true });
    }
    // Итог
    // свойства всех образов (system, vendor, product): в Android 10+ имена полей с префиксами раздела
    const props = Object.assign({}, ...passport.images.map((i) => i.props || {}).reverse());
    const pick = (...keys) => {
      for (const k of keys) if (props[k]) return props[k];
      return null;
    };
    const apps = passport.images.flatMap((i) => i.apps || []);
    const has = (re) => apps.filter((a) => re.test(a));
    passport.summary = {
      android: pick("ro.build.version.release", "ro.system.build.version.release", "ro.vendor.build.version.release", "ro.product.build.version.release"),
      supplier: pick("ro.product.manufacturer", "ro.product.system.manufacturer", "ro.product.vendor.manufacturer", "ro.product.brand", "ro.product.system.brand", "ro.product.vendor.brand"),
      model: pick("ro.product.model", "ro.product.system.model", "ro.product.vendor.model", "ro.product.name", "ro.product.system.name", "ro.product.vendor.device", "ro.product.device"),
      platform: pick("ro.board.platform", "ro.hardware", "ro.product.board", "ro.vendor.qti.soc_name", "ro.mediatek.platform", "ro.hardware.chipname"),
      buildId: pick("ro.build.display.id", "ro.system.build.id", "ro.build.id"),
      buildType: pick("ro.build.type", "ro.system.build.type"),
      signing: pick("ro.build.tags", "ro.system.build.tags", "ro.vendor.build.tags"),
      fingerprint: pick("ro.build.fingerprint", "ro.system.build.fingerprint", "ro.vendor.build.fingerprint"),
      adbSecure: props["ro.adb.secure"] ?? null,
      locale: pick("ro.product.locale", "persist.sys.locale", "ro.product.locale.language"),
      apps: apps.length,
      features: Object.fromEntries(Object.entries(FEATURES).map(([k, re]) => [k, has(re)])),
      russianResources: passport.images.some((i) => i.hasRussianResources),
      partitions: passport.payload?.parts?.map((p) => p.name) || null,
      hasVbmeta: entries.some((e) => /vbmeta/i.test(e.path)),
    };
    return passport;
  } finally {
    fs.rmSync(work, { recursive: true, force: true });
  }
}

module.exports = { analyze, payloadPartitions, extractPartition, parseProps, FEATURES };
