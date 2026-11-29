// Каталог по полкам для одной машины: прошивки, кодирование, интерфейс, русификация, приложения, обновление магнитолы.
// У каждого пункта записано, для чего он, что изменится в машине, куда ставится, как устанавливать и для каких ещё машин подходит.
import { RECOMMENDED_APPS } from "./adb";
import { ALL_CARS, carYears, carsOfMake, matchScannedCar, type Car } from "./cars";
import { resolveModelYear } from "./vin";
import { configNotes, type CarConfig } from "./carConfig";
import { deriveStatus, type FileStatus } from "./fileStatus";
import { codingFitsEcu } from "./coding";
import { ecuMatchesPackage } from "./install";
import { compareVersions } from "./package";
import type { ScannedEcu, VehicleScan } from "./scanner";
import { type CodingPackage } from "./coding";
import { packagesForCar, type LoadedPackageLike } from "./firmware";
import { codingPlan, firmwarePlan, russificationPlan, appsPlan } from "./guides";
import { THEMES, interfaceFilesFor, profileFor, themeFits, type ThemeId } from "./interfaces";
import { installMethodFor } from "./installMethods";

export type ShelfId = "firmware" | "coding" | "interface" | "language" | "apps" | "headunit";

export const SHELVES: { id: ShelfId; title: string; icon: string; hint: string }[] = [
  { id: "firmware", title: "Прошивки блоков", icon: "🔧", hint: "Программа внутри блоков двигателя, коробки, панели" },
  { id: "coding", title: "Кодирование", icon: "⚙️", hint: "Настройки блоков: включить или выключить функции" },
  { id: "interface", title: "Интерфейс и экраны", icon: "🖥️", hint: "Как выглядят приборная панель, центральный экран, подсветка" },
  { id: "language", title: "Русификация", icon: "🇷🇺", hint: "Русский язык в магнитоле: меню, надписи, голос" },
  { id: "apps", title: "Приложения", icon: "📱", hint: "Навигатор, музыка, видео на магнитолу" },
  { id: "headunit", title: "Обновление магнитолы", icon: "💾", hint: "Официальные обновления системы по воздуху и с флешки" },
];

export type ShelfItem = {
  id: string;
  shelf: ShelfId;
  /** Название именно для этой машины. */
  title: string;
  /** Для чего это. */
  forWhat: string;
  /** От чего это помогает: какую проблему решает. */
  solves?: string;
  /** Что изменится в машине и как это будет выглядеть. */
  inCar: string[];
  /** Куда ставится. */
  target: string;
  /** Как устанавливать, по шагам. */
  how: string[];
  /** ready: есть файл-пакет; demo: демо-пакет; mockup: макет без файла; guide: инструкция; app: приложение. */
  status: "ready" | "demo" | "mockup" | "guide" | "app";
  statusText: string;
  /** Для каких ещё машин подходит. */
  fitsAlso: string[];
  warnings?: string[];
  themeId?: ThemeId;
  /** Статус файла (цвет и слово), если пункт это файл. */
  fileStatus?: FileStatus;
  /** Ключ вашей отметки статуса (проверен, изменённый, не подтверждён). */
  markKey?: string;
  packageId?: string;
  codingId?: string;
  libraryAppId?: string;
  url?: string;
  sources?: { title: string; url: string }[];
};

export type AppLibraryEntry = { id: string; title: string; purpose: string; size: string; downloaded: boolean; /** Приложение, принятое вами после проверки (не из встроенного списка). */ local?: boolean };
export type ShelfContext = {
  packages: LoadedPackageLike[];
  codingPackages: CodingPackage[];
  appLibrary: AppLibraryEntry[];
  /** Конфигурация этой машины (комплектация, двигатель, коробка, магнитола, регион). */
  config?: CarConfig;
  /** Ваши отметки статусов файлов. */
  fileMarks?: Record<string, FileStatus>;
  /** Блоки подключённой машины: по ним проверяется, подходят ли пакеты. */
  ecus?: ScannedEcu[] | null;
};

export type EcuFileMatch = { kind: "firmware" | "coding"; title: string; state: "install" | "update" | "current" | "wrong-software"; note: string };

const softwareOf = (e: ScannedEcu) => [e.ident.softwareNumber, e.ident.supplierSoftwareNumber, e.ident.softwareVersion].filter(Boolean).join(", ") || "не прочитан";

/** Какие пакеты подходят к конкретному блоку по прочитанным номерам ПО (и какие для этого блока есть, но не подходят). */
export function matchEcuFiles(ecu: ScannedEcu, packages: LoadedPackageLike[], codingPackages: CodingPackage[], installed?: { ecuTxId: string; packageId: string; version: string }[]): EcuFileMatch[] {
  const out: EcuFileMatch[] = [];
  const latest = new Map<string, LoadedPackageLike["pkg"]>();
  for (const { pkg } of packages) {
    const cur = latest.get(pkg.id);
    if (!cur || compareVersions(pkg.version, cur.version) > 0) latest.set(pkg.id, pkg);
  }
  for (const pkg of latest.values()) {
    if (pkg.target.txId && pkg.target.txId.toUpperCase() !== ecu.txId.toUpperCase()) continue;
    const rec = installed?.filter((r) => r.ecuTxId === ecu.txId && r.packageId === pkg.id).sort((a, b) => compareVersions(b.version, a.version))[0];
    if (rec && compareVersions(rec.version, pkg.version) >= 0) out.push({ kind: "firmware", title: pkg.title, state: "current", note: `Уже установлена версия ${rec.version}` });
    else if (ecuMatchesPackage(ecu, pkg)) out.push({ kind: "firmware", title: pkg.title, state: rec ? "update" : "install", note: rec ? `Есть обновление: стоит ${rec.version}, в пакете ${pkg.version}` : `ПО блока (${softwareOf(ecu)}) совпадает с пакетом` });
    else out.push({ kind: "firmware", title: pkg.title, state: "wrong-software", note: `Не подходит по ПО: в блоке ${softwareOf(ecu)}, пакет рассчитан на ${pkg.target.softwareNumbers.join(", ")}` });
  }
  for (const c of codingPackages) {
    if (c.target.txId.toUpperCase() !== ecu.txId.toUpperCase()) continue;
    out.push(codingFitsEcu(c, ecu) ? { kind: "coding", title: c.title, state: "install", note: "Версия ПО блока совпадает: настройки можно менять" } : { kind: "coding", title: c.title, state: "wrong-software", note: `Не подходит по ПО: в блоке ${softwareOf(ecu)}` });
  }
  return out;
}

/** Марка и модель, у которых несколько поколений с одним названием (Tahoe, 208): к названию добавляются годы, чтобы файлы не путались. */
const AMBIGUOUS = (() => {
  const count = new Map<string, number>();
  for (const c of ALL_CARS) count.set(`${c.make} ${c.model}`, (count.get(`${c.make} ${c.model}`) ?? 0) + 1);
  return new Set([...count].filter(([, n]) => n > 1).map(([k]) => k));
})();
export const carLabel = (c: Car) => (AMBIGUOUS.has(`${c.make} ${c.model}`) ? `${c.make} ${c.model} (${carYears(c)})` : `${c.make} ${c.model}`);
export const carLabelYears = (c: Car) => `${c.make} ${c.model} (${carYears(c)})`;

const norm = (s: string) => s.toLowerCase().replace(/ё/g, "е").replace(/[^a-zа-я0-9]+/g, " ").trim();

/** Список других машин, сжатый: «Golf Mk6 (2008–2012), Passat B7 …, ещё 5». */
export function compactCars(cars: Car[], current: Car, limit = 6): string[] {
  const others = cars.filter((c) => c.id !== current.id);
  const shown = others.slice(0, limit).map(carLabelYears);
  return others.length > limit ? [...shown, `…и ещё ${others.length - limit}`] : shown;
}

const codingMatchesCar = (c: CodingPackage, car: Car) =>
  !!c.target.vehicles?.some((v) => {
    const yearsOk = (v.from === undefined || (car.to ?? 9999) >= v.from) && (v.to === undefined || car.from <= v.to);
    return norm(v.make) === norm(car.make) && (!v.model || norm(car.model).includes(norm(v.model))) && yearsOk;
  });

/** Все пункты каталога для машины, разложенные по полкам. */
export function buildShelves(car: Car, ctx: ShelfContext): Record<ShelfId, ShelfItem[]> {
  const trim = ctx.config?.trim ?? "top";
  const label = carLabel(car);
  const out: Record<ShelfId, ShelfItem[]> = { firmware: [], coding: [], interface: [], language: [], apps: [], headunit: [] };

  // ── Прошивки блоков (и интерфейсные пакеты как готовые файлы) ──
  const forCar = packagesForCar(car, ctx.packages);
  for (const p of forCar.filter((x) => x.category !== "interface")) {
    const alsoCars = ALL_CARS.filter((c) => packagesForCar(c, ctx.packages).some((x) => x.id === p.id));
    const ecu = ctx.ecus?.find((e) => !p.target.txId || e.txId.toUpperCase() === p.target.txId.toUpperCase());
    const ecuStatus = ctx.ecus && ctx.ecus.length ? (ecu ? (ecuMatchesPackage(ecu, p) ? `Подходит вашему блоку: ПО ${softwareOf(ecu)}` : `Не подходит вашему блоку: в нём ПО ${softwareOf(ecu)}`) : "У подключённой машины нет такого блока") : undefined;
    out.firmware.push({
      id: `fw:${p.id}`,
      shelf: "firmware",
      title: `${label}: ${p.title}`,
      forWhat: p.description || "Обновление программы блока управления.",
      inCar: [`Меняется программа блока по адресу ${p.target.txId}`, p.roadLegal ? "Допустимо для дорог общего пользования" : "Только для закрытой территории", p.demo ? "Демо-пакет: данные ненастоящие, ставится только на виртуальный блок" : "Версия пакета: " + p.version],
      target: `Блок управления по адресу ${p.target.txId}; подходят версии ПО: ${p.target.softwareNumbers.join(", ")}`,
      how: firmwarePlan(car.make).steps,
      status: p.demo ? "demo" : "ready",
      statusText: ecuStatus ?? (p.demo ? "Демо-пакет" : `Готов к установке, v${p.version}`),
      fitsAlso: compactCars(alsoCars, car),
      packageId: p.id,
      markKey: `pkg:${p.id}`,
      fileStatus: p.demo ? "unverified" : deriveStatus({ trust: "local", manual: ctx.fileMarks?.[`pkg:${p.id}`], fitLevel: ctx.ecus && ctx.ecus.length ? (ecu ? (ecuMatchesPackage(ecu, p) ? "ok" : "bad") : "bad") : "unknown" }).status,
      warnings: ["Перед записью оригинал блока сохраняется на диск, но неподходящий пакет всё равно может испортить блок: проверяйте версию ПО."],
    });
  }

  // ── Кодирование ──
  for (const c of ctx.codingPackages.filter((x) => codingMatchesCar(x, car))) {
    const alsoCars = ALL_CARS.filter((x) => codingMatchesCar(c, x));
    out.coding.push({
      id: `cd:${c.id}`,
      shelf: "coding",
      title: `${label}: ${c.title}`,
      forWhat: c.description,
      inCar: c.options.map((o) => `${o.title}: ${o.description}`),
      target: `Блок по адресу ${c.target.txId}, настройки DID 0x${c.target.did.toString(16).toUpperCase().padStart(4, "0")} (${c.target.length} байт)`,
      how: codingPlan(car.make).steps,
      status: c.demo ? "demo" : "ready",
      statusText: c.demo ? "Демо-пакет" : "Готов к применению",
      fitsAlso: compactCars(alsoCars, car),
      codingId: c.id,
    });
  }

  // ── Интерфейс и экраны ──
  const readyByTheme: Record<string, string> = {};
  for (const p of forCar) if (p.interface?.theme) readyByTheme[p.interface.theme] = p.id;
  for (const f of interfaceFilesFor(car, trim, readyByTheme).filter((x) => x.fits)) {
    const sameMake = carsOfMake(car.make).filter((c) => themeFits(THEMES.find((t) => t.id === f.theme.id)!, profileFor(c, trim)).ok);
    out.interface.push({
      id: `if:${f.theme.id}`,
      shelf: "interface",
      title: `${label}: ${f.theme.name}`,
      forWhat: f.theme.summary,
      inCar: f.theme.changes,
      target: `${f.theme.ecu}${f.theme.risk ? `. ${f.theme.risk}` : ""}`,
      how:
        f.status === "ready"
          ? ["Подключите адаптер на чипе STN и дождитесь «Подключение удалось».", `Откройте «Блоки автомобиля» и у блока «${f.theme.ecu}» нажмите «Установить в автомобиль».`, "Оригинальный интерфейс блока сохранится на диск, вернуть его можно в «Мои автомобили»."]
          : ["Файла для этой модели пока нет: это макет, он показывает, как будет выглядеть интерфейс.", "Когда у вас появится настоящий файл, добавьте его в «Библиотека пакетов» или соберите пакет в конструкторе.", "После этого пункт станет «Готов к установке»."],
      status: f.status === "ready" ? "ready" : "mockup",
      statusText: f.status === "ready" ? "Файл готов" : "Макет: файла пока нет",
      fitsAlso: compactCars(sameMake, car, 5),
      themeId: f.theme.id,
      packageId: f.packageId,
    });
  }

  // ── Русификация ──
  const ru = russificationPlan(car.make);
  const allMake = [`Все модели ${car.make}`];
  out.language.push(
    { id: "lang:settings", shelf: "language", title: `${label}: язык в настройках магнитолы`, forWhat: "Проверить, есть ли русский язык в списке, и выбрать его.", inCar: ["Меню и надписи на экране магнитолы становятся русскими", "Голосовой помощник и клавиатура могут остаться на другом языке"], target: "Магнитола, «Настройки → Язык»", how: [ru.steps[0]], status: "guide", statusText: "Инструкция", fitsAlso: allMake },
    { id: "lang:update", shelf: "language", title: `${label}: русский язык через обновление системы`, forWhat: "Если русского языка в списке нет, он часто появляется в официальном обновлении системы для вашего рынка.", inCar: ["Появляется русский язык и русские надписи", "Могут измениться и другие функции системы: читайте описание обновления"], target: `Магнитола. ${ru.method.headline}`, how: [ru.steps[1], ru.steps[2]], status: "guide", statusText: "Инструкция", fitsAlso: allMake, sources: ru.method.sources, warnings: ru.method.limits },
    { id: "lang:adb", shelf: "language", title: `${label}: выбор языка по Wi‑Fi или USB (ADB)`, forWhat: "Если на магнитоле открыта отладка, приложение само откроет выбор языка на её экране.", inCar: ["Открывается экран выбора языка на магнитоле, дальше вы выбираете русский"], target: "Магнитола Android с включённой отладкой", how: [ru.steps[3]], status: "guide", statusText: "Инструкция", fitsAlso: ["Магнитолы Android с открытой отладкой"] },
    { id: "lang:nav", shelf: "language", title: `${label}: навигация и голос на русском`, forWhat: "Навигатор говорит по-русски независимо от языка системы.", inCar: ["Карты, пробки и голосовые подсказки на русском"], target: "Магнитола Android (приложения Яндекс Навигатор, 2ГИС)", how: [ru.steps[4]], status: "guide", statusText: "Инструкция", fitsAlso: allMake },
  );

  // ── Приложения ──
  const ap = appsPlan(car.make);
  for (const a of ctx.appLibrary) {
    out.apps.push({ id: `app:${a.id}`, shelf: "apps", title: `${label}: ${a.title}`, forWhat: a.purpose, inCar: ["Приложение появляется на магнитоле, прошивка машины не меняется"], target: "Магнитола Android (если установка приложений разрешена)", how: ap.steps, status: "app", statusText: a.local ? "Принято после проверки, лежит в папке приложений" : a.downloaded ? "Скачано, лежит в библиотеке" : `Можно скачать (${a.size})`, fitsAlso: ["Все машины с магнитолой на Android"], libraryAppId: a.local ? undefined : a.id, markKey: a.local ? `app:${a.id}` : undefined, fileStatus: a.local ? deriveStatus({ trust: "local", manual: ctx.fileMarks?.[`app:${a.id}`] }).status : deriveStatus({ trust: "official" }).status, warnings: ap.notes });
  }
  for (const r of RECOMMENDED_APPS.filter((x) => !ctx.appLibrary.some((a) => a.title.toLowerCase().includes(x.name.toLowerCase())))) {
    out.apps.push({ id: `app:${r.name}`, shelf: "apps", title: `${label}: ${r.name}`, forWhat: r.purpose, inCar: ["Приложение появляется на магнитоле, прошивка машины не меняется"], target: "Магнитола Android (если установка приложений разрешена)", how: ap.steps, status: "app", statusText: "Скачивается у разработчика или в магазине", fitsAlso: ["Все машины с магнитолой на Android"], url: r.url, warnings: ap.notes });
  }

  // ── Обновление магнитолы ──
  const hm = installMethodFor(car.make);
  out.headunit.push(
    { id: "hu:official", shelf: "headunit", title: `${label}: ${hm.headline}`, forWhat: "Официальное обновление системы магнитолы от производителя.", inCar: ["Обновляется система магнитолы: исправления, новые функции, иногда языки и карты"], target: "Магнитола (штатное обновление)", how: hm.steps, status: "guide", statusText: "Инструкция", fitsAlso: allMake, sources: hm.sources, warnings: hm.limits },
    { id: "hu:usb", shelf: "headunit", title: `${label}: обновление с USB-флешки`, forWhat: "Для штатных магнитол: файл обновления берётся у производителя или дилера и ставится с флешки.", inCar: ["Магнитола сама предлагает установить файл с флешки"], target: "Магнитола, USB-порт", how: ["В «Приложения и русификация» выберите файл обновления и флешку (FAT32 или exFAT).", "Приложение скопирует файл и проверит его по SHA-256, ничего с флешки не удаляя.", "Безопасно извлеките флешку, вставьте в магнитолу и запустите обновление из её настроек."], status: "guide", statusText: "Инструкция", fitsAlso: allMake },
  );

  const SOLVES: Record<ShelfId, string> = {
    firmware: "Ошибки и ограничения программы блока: устаревшая версия ПО или известные проблемы.",
    coding: "Функции, которые выключены на заводе или для вашего рынка.",
    interface: "Устаревший или неудобный вид приборной панели и экранов.",
    language: "Меню магнитолы на английском или китайском.",
    apps: "На магнитоле нет русского навигатора, музыки и видео.",
    headunit: "Ошибки системы магнитолы и отсутствие новых функций.",
  };
  for (const shelfId of Object.keys(out) as ShelfId[]) for (const it of out[shelfId]) { it.solves ??= SOLVES[shelfId]; const notes = configNotes(shelfId, ctx.config); if (notes.length) it.warnings = [...(it.warnings ?? []), ...notes]; }
  return out;
}

export const shelfCounts = (s: Record<ShelfId, ShelfItem[]>) => SHELVES.map((x) => ({ id: x.id, title: x.title, n: s[x.id].length }));

/** Блоки подключённой машины, если она совпала с выбранной страницей; иначе null. */
export function connectedEcusFor(car: Car, scan: VehicleScan | null | undefined): ScannedEcu[] | null {
  if (!scan) return null;
  const make = scan.vinOnline?.make ?? scan.vinInfo?.make ?? "";
  if (!make) return null;
  const m = matchScannedCar(make, scan.vinOnline?.model, resolveModelYear(scan.vinInfo, scan.vinOnline));
  return m.some((c) => c.id === car.id) ? scan.ecus : null;
}
