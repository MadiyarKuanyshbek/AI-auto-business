// Библиотека файлов по машинам: Документы\AutoFlash\1 Файлы по машинам\<Марка>\<Модель>\<Вид файла>\...
// В папке каждой машины лежит «О ЧЁМ ЭТИ ФАЙЛЫ.txt»: простыми словами, что за файл, откуда он и для чего.
// Официальные файлы (руководства и описания мультимедиа с сайтов производителей) скачиваются по каталогу official-catalog.json.

const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { Readable } = require("node:stream");
const { pipeline } = require("node:stream/promises");

/** Папки в «Документы\AutoFlash» по порядку: цифра в начале задаёт порядок в проводнике. */
const FOLDERS = {
  library: "1 Файлы по машинам",
  apps: "2 Приложения для магнитолы",
  quarantine: "3 Проверка (карантин)",
  fwBackups: "4 Копии прошивок блоков",
  backups: "5 Копии данных приложения",
  photos: "6 Мои фото экрана",
  reports: "7 Отчёты (PDF)",
  exports: "9 Выгрузки каталога прошивок",
  logs: "8 Журналы для поддержки",
};
/** Прежние имена папок: при запуске содержимое переносится в новые. */
const OLD_NAMES = { Apps: "apps", Quarantine: "quarantine", FirmwareBackups: "fwBackups", Backups: "backups", ScreenPhotos: "photos", Reports: "reports", Logs: "logs" };

const KINDS = {
  warranty: { folder: "Гарантийные книжки", purpose: "Официальная гарантийная книжка производителя: условия гарантии и обслуживания." },
  guide: { folder: "Инструкции по обновлению", purpose: "Официальная инструкция производителя, как обновить систему машины (например, с флешки). Сам файл обновления в инструкции не лежит: его выдаёт производитель или дилер." },
  manual: { folder: "Руководства по эксплуатации", purpose: "Официальная инструкция владельца: органы управления, обслуживание, работа магнитолы. Для прошивки блока не нужна, но по ней видно, какая система стоит в машине." },
  multimedia: { folder: "Мультимедиа и магнитола", purpose: "Официальное описание мультимедиа: меню, язык, подключение телефона, обновление системы. Читайте перед русификацией или установкой приложений." },
  voice: { folder: "Голосовое управление", purpose: "Официальный список голосовых команд машины." },
  firmware: { folder: "Прошивки", purpose: "Файл прошивки блока или магнитолы. Ставить только после проверки в «Центре проверки»." },
  coding: { folder: "Кодирование", purpose: "Пакет настроек (кодирование) блока машины." },
  russify: { folder: "Русификация", purpose: "Файлы для перевода меню и системы на русский." },
  apps: { folder: "Приложения", purpose: "Приложения для магнитолы (навигация, музыка, видео)." },
  other: { folder: "Прочее", purpose: "Файл, назначение которого пока не определено." },
};

const OFFICIAL_HOSTS = ["en.gacmotorsaudi.com", "changan-auto.kz", "www.changan.com.cn", "cdn.perxis.ru", "1.cdn.perxis.ru", "files.jaecoo.ru", "files.omoda.ru"];

/** Имя для файла и папки: без запрещённых символов; слишком длинное обрезается по границе слова с многоточием (а не на полуслове). */
function safeName(s, max = 80) {
  const clean = String(s || "").replace(/[<>:"/\\|?*\x00-\x1f]+/g, " ").replace(/\s+/g, " ").replace(/[. ]+$/, "").trim();
  if (clean.length <= max) return clean || "без названия";
  const cut = clean.slice(0, max - 1);
  const space = cut.lastIndexOf(" ");
  return `${(space > max * 0.5 ? cut.slice(0, space) : cut).replace(/[ ,;:(\-–]+$/, "")}…`;
}

function mb(n) {
  return n >= 1e6 ? `${(n / 1e6).toFixed(1)} МБ` : `${Math.max(1, Math.round(n / 1e3))} КБ`;
}

function create({ ipcMain, app, net, shell, SELFTEST, analyzeFile, getWin }) {
  const docsBase = () => path.join(SELFTEST ? path.join(SELFTEST, "documents") : app.getPath("documents"), "AutoFlash");
  const rootDir = () => {
    fs.mkdirSync(docsBase(), { recursive: true });
    return docsBase();
  };
  const dirFor = (key) => {
    const dir = path.join(rootDir(), FOLDERS[key]);
    fs.mkdirSync(dir, { recursive: true });
    return dir;
  };
  const libraryDir = () => dirFor("library");
  const carDir = (make, model) => {
    const dir = path.join(libraryDir(), safeName(make, 40), safeName(model, 60));
    fs.mkdirSync(dir, { recursive: true });
    return dir;
  };

  /** Старые папки (Apps, Quarantine…) переезжают под новые имена, пустые удаляются. Ничего не теряется. */
  function migrate() {
    const base = rootDir();
    const moved = [];
    for (const [oldName, key] of Object.entries(OLD_NAMES)) {
      const from = path.join(base, oldName);
      if (!fs.existsSync(from)) continue;
      const to = path.join(base, FOLDERS[key]);
      try {
        if (!fs.existsSync(to)) {
          fs.renameSync(from, to);
        } else {
          for (const n of fs.readdirSync(from)) {
            const dest = path.join(to, n);
            if (!fs.existsSync(dest)) fs.renameSync(path.join(from, n), dest);
          }
          if (fs.readdirSync(from).length === 0) fs.rmdirSync(from);
        }
        moved.push(oldName);
      } catch {
        // папка занята: перенесём при следующем запуске
      }
    }
    // Кэш картинок не пользовательский: переезжает из «Документов» в данные приложения.
    const cache = path.join(base, "MediaCache");
    if (fs.existsSync(cache)) {
      try {
        fs.rmSync(cache, { recursive: true, force: true });
      } catch {
        // удалим позже
      }
    }
    writeRootReadme();
    return moved;
  }

  function writeRootReadme() {
    const text = [
      "AutoFlash: что где лежит",
      "=========================",
      "",
      `${FOLDERS.library}`,
      "   Файлы по машинам: Марка → Модель → Вид файла. В каждой папке машины есть «О ЧЁМ ЭТИ ФАЙЛЫ.txt»:",
      "   что за файл, откуда он, для чего нужен.",
      `${FOLDERS.apps}`,
      "   Скачанные и принятые приложения (APK) для магнитолы.",
      `${FOLDERS.quarantine}`,
      "   Скачанные файлы, которые ещё не приняты. Сначала проверка, потом решение. Ничего отсюда само не устанавливается.",
      `${FOLDERS.fwBackups}`,
      "   Копии прошивок блоков машины, снятые перед записью. По ним можно вернуть прежнюю прошивку.",
      `${FOLDERS.backups}`,
      "   Ежедневные копии всех данных приложения (автомобили, пакеты, журнал).",
      `${FOLDERS.photos}`,
      "   Ваши фото экрана магнитолы «До» и «После».",
      `${FOLDERS.reports}`,
      "   PDF-отчёты о работах, которые вы сохраняли.",
      `${FOLDERS.logs}`,
      "   Журналы для поддержки (если приложение работает неправильно, их можно отправить разработчику).",
      "",
    ].join("\r\n");
    try {
      fs.writeFileSync(path.join(rootDir(), "Что где лежит.txt"), text, "utf8");
    } catch {
      // нет прав записи: приложение работает и без подсказки
    }
  }

  const indexFile = (dir) => path.join(dir, ".files.json");
  const readIndex = (dir) => {
    try {
      return JSON.parse(fs.readFileSync(indexFile(dir), "utf8"));
    } catch {
      return [];
    }
  };

  /** Пересобирает «О ЧЁМ ЭТИ ФАЙЛЫ.txt» из индекса папки машины. */
  function writeCarReadme(dir, make, model) {
    const items = readIndex(dir);
    const lines = [`${make} ${model}`, "=".repeat(String(`${make} ${model}`).length), "", "О чём эти файлы (простыми словами)", ""];
    const byKind = new Map();
    for (const it of items) byKind.set(it.kind, [...(byKind.get(it.kind) ?? []), it]);
    for (const [kind, list] of byKind) {
      const k = KINDS[kind] ?? KINDS.other;
      lines.push(`── ${k.folder} ──`, k.purpose, "");
      for (const it of list) {
        lines.push(`• ${it.title}`, `   Файл: ${k.folder}\\${it.file} (${mb(it.size)})`, `   Откуда: ${it.page || it.url}`, `   Скачано: ${new Date(it.at).toLocaleDateString("ru-RU")}, контрольная сумма SHA-256: ${it.sha256}`, `   Проверка: ${it.check}`, "");
      }
    }
    try {
      fs.writeFileSync(path.join(dir, "О ЧЁМ ЭТИ ФАЙЛЫ.txt"), lines.join("\r\n"), "utf8");
    } catch {
      // не критично
    }
  }

  /** Кладёт готовый файл в папку машины и записывает его в описание. Возвращает путь. */
  function addToLibrary({ make, model, kind, title, url, page, srcFile, name, sha256, size, check, move }) {
    const dir = carDir(make, model);
    const k = KINDS[kind] ?? KINDS.other;
    const kindDir = path.join(dir, k.folder);
    fs.mkdirSync(kindDir, { recursive: true });
    const ext = path.extname(name || "") || "";
    const base = safeName(path.basename(title || name, ext) || name, 90);
    let file = `${base}${ext}`;
    let n = 2;
    const index = readIndex(dir);
    const same = index.find((x) => x.sha256 === sha256 && x.kind === kind);
    if (same) {
      if (move) fs.rmSync(srcFile, { force: true });
      return { path: path.join(kindDir, same.file), duplicate: true };
    }
    while (fs.existsSync(path.join(kindDir, file))) file = `${base} (${n++})${ext}`;
    const dest = path.join(kindDir, file);
    if (move) {
      try {
        fs.renameSync(srcFile, dest);
      } catch {
        fs.copyFileSync(srcFile, dest);
        fs.rmSync(srcFile, { force: true });
      }
    } else {
      try {
        fs.linkSync(srcFile, dest);
      } catch {
        fs.copyFileSync(srcFile, dest);
      }
    }
    index.push({ file, kind, title: title || name, url, page, sha256, size, check, at: Date.now() });
    fs.writeFileSync(indexFile(dir), JSON.stringify(index, null, 1), "utf8");
    writeCarReadme(dir, make, model);
    return { path: dest, duplicate: false };
  }

  function loadCatalog() {
    try {
      return JSON.parse(fs.readFileSync(path.join(__dirname, "official-catalog.json"), "utf8"));
    } catch {
      return [];
    }
  }

  const progress = (p) => {
    try {
      getWin()?.webContents.send("library:progress", p);
    } catch {
      // окна нет
    }
  };

  let fetching = false;

  ipcMain.handle("library:catalog", (_e, { make } = {}) => {
    const cat = loadCatalog().filter((c) => !make || c.make === make);
    const have = new Set();
    for (const c of cat) {
      const dir = path.join(libraryDir(), safeName(c.make, 40), safeName(c.model, 60));
      if (readIndex(dir).some((x) => x.url === c.url)) have.add(c.url);
    }
    return { total: cat.length, have: have.size, bytes: cat.reduce((a, c) => a + (c.size || 0), 0), makes: [...new Set(cat.map((c) => c.make))] };
  });

  ipcMain.handle("library:fetch-official", async (_e, { make, maxMb } = {}) => {
    if (fetching) return { ok: false, error: "Скачивание уже идёт" };
    fetching = true;
    const limit = (Number(maxMb) > 0 ? Number(maxMb) : 60) * 1e6;
    const todo = loadCatalog().filter((c) => (!make || c.make === make) && (c.size || 0) <= limit);
    const result = { ok: true, total: todo.length, downloaded: 0, skipped: 0, failed: [], bytes: 0 };
    try {
      let i = 0;
      for (const c of todo) {
        i++;
        progress({ done: i - 1, total: todo.length, text: `${c.make} ${c.model}: ${c.title}` });
        const dir = carDir(c.make, c.model);
        if (readIndex(dir).some((x) => x.url === c.url)) {
          result.skipped++;
          continue;
        }
        let u;
        try {
          u = new URL(c.url);
        } catch {
          result.failed.push(c.title);
          continue;
        }
        if (u.protocol !== "https:" || !OFFICIAL_HOSTS.includes(u.hostname)) {
          result.failed.push(`${c.title} (адрес не из списка официальных)`);
          continue;
        }
        const tmp = path.join(dir, `.${Date.now().toString(36)}.part`);
        try {
          const res = await net.fetch(c.url, { redirect: "follow", signal: AbortSignal.timeout(10 * 60 * 1000) });
          if (!res.ok || !res.body) throw new Error(`сервер ответил ${res.status}`);
          const final = res.url ? new URL(res.url) : u;
          if (final.protocol !== "https:" || !OFFICIAL_HOSTS.includes(final.hostname)) throw new Error("перенаправление на чужой адрес");
          await pipeline(Readable.fromWeb(res.body), fs.createWriteStream(tmp));
          const a = await analyzeFile(tmp, `${c.title}.pdf`);
          if (a.type !== "pdf") throw new Error("это не PDF");
          if (a.blocked) throw new Error("файл не прошёл проверку");
          const check = a.defender === "clean" ? "антивирус Windows: чисто; официальный сайт производителя" : "официальный сайт производителя; антивирус Windows проверить не удалось";
          addToLibrary({ make: c.make, model: c.model, kind: c.kind, title: c.title, url: c.url, page: c.page, srcFile: tmp, name: `${c.title}.pdf`, sha256: a.sha256, size: a.size, check, move: true });
          result.downloaded++;
          result.bytes += a.size;
        } catch (err) {
          fs.rmSync(tmp, { force: true });
          result.failed.push(`${c.title}: ${err instanceof Error ? err.message : String(err)}`);
        }
      }
      progress({ done: todo.length, total: todo.length, text: "Готово" });
    } finally {
      fetching = false;
    }
    return result;
  });

  ipcMain.handle("library:list", () => {
    const out = [];
    try {
      for (const make of fs.readdirSync(libraryDir(), { withFileTypes: true }).filter((d) => d.isDirectory())) {
        const models = [];
        for (const model of fs.readdirSync(path.join(libraryDir(), make.name), { withFileTypes: true }).filter((d) => d.isDirectory())) {
          const dir = path.join(libraryDir(), make.name, model.name);
          const items = readIndex(dir);
          models.push({ model: model.name, files: items.length, bytes: items.reduce((a, x) => a + (x.size || 0), 0) });
        }
        out.push({ make: make.name, models });
      }
    } catch {
      // библиотека пуста
    }
    return out;
  });

  ipcMain.handle("library:open", (_e, { make, model } = {}) => {
    const dir = make ? (model ? carDir(make, model) : path.join(libraryDir(), safeName(make, 40))) : libraryDir();
    fs.mkdirSync(dir, { recursive: true });
    return shell.openPath(dir).then((r) => r === "");
  });

  return { FOLDERS, dirFor, rootDir, migrate, addToLibrary, carDir, KINDS };
}

module.exports = { create, FOLDERS, KINDS, safeName };
