// Ядро поискового движка Firmware Discovery: чистая логика без доступа к сети и диску (поэтому её можно тестировать).

const FILE_EXT = ["zip", "7z", "rar", "tar", "gz", "tgz", "xz", "img", "bin", "iso", "ota", "apk", "mcg", "pkg", "upd", "rom", "fw", "hex", "s19", "mot", "cab"];
const DOC_EXT = ["pdf", "doc", "docx", "txt", "md", "rtf"];
const BLOCKED_EXT = ["exe", "msi", "bat", "cmd", "ps1", "vbs", "js", "jse", "scr", "dll", "com", "lnk", "jar", "sh", "reg", "hta"];

/** Статусы результата (отдельные, не смешиваются). */
const STATUS = {
  DISCOVERED: "DISCOVERED",
  SOURCE_ONLY: "SOURCE_ONLY",
  DOWNLOAD_AVAILABLE: "DOWNLOAD_AVAILABLE",
  DOWNLOADED: "DOWNLOADED",
  HASH_VERIFIED: "HASH_VERIFIED",
  ARCHIVE_VALID: "ARCHIVE_VALID",
  METADATA_VERIFIED: "METADATA_VERIFIED",
  OFFICIAL_SOURCE: "OFFICIAL_SOURCE",
  COMPATIBILITY_UNKNOWN: "COMPATIBILITY_UNKNOWN",
  COMPATIBILITY_CONFIRMED: "COMPATIBILITY_CONFIRMED",
  UNVERIFIED: "UNVERIFIED",
  CORRUPTED: "CORRUPTED",
  DUPLICATE: "DUPLICATE",
  REJECTED: "REJECTED",
  DOCUMENTATION_ONLY: "DOCUMENTATION_ONLY",
  NO_PUBLIC_FILE_FOUND: "NO_PUBLIC_FILE_FOUND",
};

const STATUS_RU = {
  DISCOVERED: "Найдено упоминание файла",
  SOURCE_ONLY: "Найден только источник",
  DOWNLOAD_AVAILABLE: "Загрузка доступна",
  DOWNLOADED: "Файл скачан",
  HASH_VERIFIED: "Получен SHA-256",
  ARCHIVE_VALID: "Архив цел",
  METADATA_VERIFIED: "Метаданные извлечены",
  OFFICIAL_SOURCE: "Официальный источник",
  COMPATIBILITY_UNKNOWN: "Совместимость неизвестна",
  COMPATIBILITY_CONFIRMED: "Совместимость подтверждена документально",
  UNVERIFIED: "Недостаточно сведений",
  CORRUPTED: "Файл повреждён",
  DUPLICATE: "Дубликат",
  REJECTED: "Отклонён проверкой",
  DOCUMENTATION_ONLY: "Найдена только инструкция",
  NO_PUBLIC_FILE_FOUND: "Публичный файл пока не найден",
};

/** Порядок стадий проверки: итоговый статус записи берётся по самой дальней достигнутой стадии. */
const STAGE_ORDER = ["DISCOVERED", "DOWNLOAD_AVAILABLE", "DOWNLOADED", "HASH_VERIFIED", "ARCHIVE_VALID", "METADATA_VERIFIED"];

function extOf(url) {
  try {
    const p = decodeURIComponent(new URL(url).pathname);
    const last = p.split("/").pop() || "";
    return last.includes(".") ? last.split(".").pop().toLowerCase() : "";
  } catch {
    return "";
  }
}

/** Что за ссылка: файл, документ или страница. */
function kindOfUrl(url) {
  const ext = extOf(url);
  if (BLOCKED_EXT.includes(ext)) return "blocked";
  if (FILE_EXT.includes(ext)) return "file";
  if (DOC_EXT.includes(ext)) return "doc";
  return "page";
}

const hostMatches = (host, list) => list.some((d) => host === d || host.endsWith(`.${d}`));

function trustOf(url, trust) {
  let host = "";
  try {
    const u = new URL(url);
    if (u.protocol !== "https:") return { host: u.hostname, level: "unknown" };
    host = u.hostname.toLowerCase();
  } catch {
    return { host: "", level: "unknown" };
  }
  if (hostMatches(host, trust.official)) return { host, level: "official" };
  if (hostMatches(host, trust.stores)) return { host, level: "store" };
  if (hostMatches(host, trust.filehosts)) return { host, level: "filehost" };
  if (hostMatches(host, trust.community)) return { host, level: "community" };
  return { host, level: "unknown" };
}

const NOISE_QUERY = (s) => String(s).replace(/\s+/g, " ").trim();

/**
 * Поисковые стратегии для модели: разные формулировки и языки. Каждая имеет стабильный id.
 * info: { zh, platforms[] }, car: { make, model, aliases[] }.
 */
function strategiesFor(info, car, opts = {}) {
  const make = car.make;
  const model = car.model;
  const mm = `${make} ${model}`;
  const list = [];
  const add = (id, lang, provider, text) => list.push({ id, lang, provider, query: NOISE_QUERY(text) });
  // Английские запросы из ТЗ
  add("en:firmware", "en", "web", `${mm} firmware`);
  add("en:head-unit", "en", "web", `${mm} head unit firmware`);
  add("en:infotainment", "en", "web", `${mm} infotainment update`);
  add("en:multimedia", "en", "web", `${mm} multimedia software`);
  add("en:full", "en", "web", `${mm} full firmware`);
  add("en:factory", "en", "web", `${mm} factory firmware`);
  add("en:package", "en", "web", `${mm} update package`);
  add("en:ota", "en", "web", `${mm} OTA firmware`);
  add("en:image", "en", "web", `${mm} system image`);
  add("en:language", "en", "web", `${mm} language package`);
  add("en:navigation", "en", "web", `${mm} navigation update`);
  add("en:update-zip", "en", "web", `${mm} update.zip`);
  add("en:hw-sw", "en", "web", `${mm} head unit hardware version software version`);
  for (const p of info.platforms || []) add(`en:platform:${p}`, "en", "web", `${mm} ${p} firmware`);
  // Русские
  add("ru:firmware", "ru", "web", `${mm} прошивка магнитолы скачать`);
  add("ru:update", "ru", "web", `${mm} обновление мультимедиа файл`);
  add("ru:russify", "ru", "web", `${mm} русификация прошивка`);
  // Китайские: для китайских марок
  if (info.zh) {
    add("zh:firmware", "zh", "web", `${info.zh} ${model} 车机 固件 升级包 下载`);
    add("zh:usb", "zh", "web", `${info.zh} ${model} 车机系统 升级包 U盘升级`);
    add("zh:official", "zh", "web", `${info.zh} ${model} 官方 固件 OTA 升级包`);
    add("zh:navigation", "zh", "web", `${info.zh} ${model} 导航 地图 升级包`);
    add("zh:language", "zh", "web", `${info.zh} ${model} 语言包 俄语 车机`);
  }
  // Альтернативные названия модели
  for (const alias of (car.aliases || []).filter((a) => a && a.toLowerCase() !== model.toLowerCase()).slice(0, 2)) {
    add(`en:alias:${alias}`, "en", "web", `${make} ${alias} head unit firmware update`);
  }
  // GitHub: релизы с файлами
  add("gh:firmware", "en", "github", `${mm} firmware`);
  add("gh:head-unit", "en", "github", `${mm} head unit`);
  // Продуктивные домены: поиск по ним для других моделей
  for (const d of opts.productiveDomains || []) add(`site:${d}`, "en", "web", `site:${d} ${mm} firmware OR update OR прошивка`);
  return list;
}

/** Экспоненциальная задержка повторов: 1 мин, 2, 4 … не больше 6 часов. */
function backoffMs(attempts, base = 60_000, max = 6 * 3600_000) {
  return Math.min(base * 2 ** Math.max(0, attempts - 1), max);
}

/** Через сколько повторять исчерпанную модель: 7, 14, 30 дней. */
function recheckDelayMs(round) {
  return [7, 14, 30][Math.min(round, 2)] * 86400_000;
}

/** Нормализация адреса для дедупликации: без якоря и без UTM. */
function normalizeUrl(url) {
  try {
    const u = new URL(url);
    u.hash = "";
    for (const k of [...u.searchParams.keys()]) if (/^utm_|^ref$|^fbclid$/.test(k)) u.searchParams.delete(k);
    u.hostname = u.hostname.toLowerCase();
    return u.toString();
  } catch {
    return String(url);
  }
}

/** Относится ли результат поиска к машине: упоминание марки или модели. */
const AMBIGUOUS_MAKES = new Set(["geometry", "smart", "lotus", "ora", "wey", "tank", "li", "mg", "jac", "hycan", "neta", "livan", "polestar"]);
const escRe = (s) => s.replace(/[.*+?^${}()|[]\]/g, "\$&");
const wordIn = (text, w) => !!w && new RegExp("(^|[^a-z0-9а-я])" + escRe(w) + "($|[^a-z0-9а-я])").test(text);

/**
 * Относится ли результат поиска к этой машине. Короткие названия ищутся только целым словом
 * (иначе «Li» находится в любом тексте), для двусмысленных марок нужна ещё и модель.
 */
function isRelevant(hit, info, car) {
  const text = `${hit.title || ""} ${hit.url || ""} ${hit.snippet || ""}`.toLowerCase().replace(/[%_]/g, " ");
  const make = car.make.toLowerCase();
  const modelRaw = car.model.toLowerCase();
  const modelFlat = modelRaw.replace(/s+/g, "");
  const flat = text.replace(/s+/g, "");
  const strong = modelFlat.length >= 7 || (modelFlat.length >= 4 && /[a-z]/.test(modelFlat) && /[0-9]/.test(modelFlat));
  const makeHit = wordIn(text, make) || (!!info.zh && text.includes(info.zh));
  const aliasHit = (car.aliases || []).some((a) => a && a.length >= 4 && flat.includes(a.toLowerCase().replace(/s+/g, "")));
  const modelHit = wordIn(text, modelRaw) || (strong && flat.includes(modelFlat)) || aliasHit;
  if (AMBIGUOUS_MAKES.has(make) && !(info.zh && text.includes(info.zh))) return makeHit && modelHit;
  return makeHit || (modelHit && (strong || aliasHit));
}

/** Догадка о виде файла по названию (подсказка, не доказательство). */
function firmwareTypeGuess(text) {
  const t = String(text).toLowerCase();
  if (/map|карт|地图/.test(t)) return "Maps";
  if (/navi|навигац|导航/.test(t)) return "Navigation";
  if (/voice|голос|语音/.test(t)) return "Voice Package";
  if (/lang|язык|русиф|语言/.test(t)) return "Language Package";
  if (/\bmcu\b/.test(t)) return "MCU";
  if (/\bota\b/.test(t)) return "OTA Package";
  if (/\.apk\b|app(?:lication)?[ _-]?pack/.test(t)) return "Application Package";
  if (/head ?unit|ivi|infotainment|multimedia|мультимед|магнитол|车机|firmware|прошивк|固件/.test(t)) return "Head Unit / IVI OS";
  return "Unknown";
}

/**
 * Итоговый статус записи по самой дальней достигнутой стадии и отдельные флаги.
 * rec: { kind, probe: {available}, downloaded, duplicateOf, rejected, corrupted, flags[] , trust }
 */
function deriveStatus(rec) {
  if (rec.duplicateOf) return STATUS.DUPLICATE;
  if (rec.rejected) return STATUS.REJECTED;
  if (rec.corrupted) return STATUS.CORRUPTED;
  if (rec.kind === "doc") return STATUS.DOCUMENTATION_ONLY;
  if (rec.kind === "page") return STATUS.SOURCE_ONLY;
  const flags = new Set(rec.flags || []);
  if (rec.downloaded) {
    let best = STATUS.DOWNLOADED;
    for (const s of ["HASH_VERIFIED", "ARCHIVE_VALID", "METADATA_VERIFIED"]) if (flags.has(s)) best = s;
    return best;
  }
  if (rec.probe && rec.probe.available) return STATUS.DOWNLOAD_AVAILABLE;
  return STATUS.DISCOVERED;
}

/** Дополнительные флаги: что подтверждено отдельно от основного статуса. */
function extraFlags(rec) {
  const out = new Set(rec.flags || []);
  if (rec.trust === "official" || rec.trust === "store") out.add("OFFICIAL_SOURCE");
  if (rec.downloaded && !out.has("COMPATIBILITY_CONFIRMED")) out.add("COMPATIBILITY_UNKNOWN");
  return [...out];
}

/**
 * Строгие метки проверки (формулировки задания «Real Chinese firmware collection»).
 * Никогда не содержат слова VERIFIED: «проверено» значит только перечисленное ниже.
 */
function strictLabels(rec) {
  const src = rec.trust === "official" || rec.trust === "store" ? "OFFICIAL_SOURCE" : "COMMUNITY_SOURCE";
  if (rec.kind === "page") return ["SOURCE_ONLY", src];
  if (rec.kind === "doc") return ["DOCUMENTATION_ONLY", src];
  const out = [];
  if (!rec.downloaded) out.push(rec.directUrl ? "FILE_LINK_FOUND" : "DISCOVERED");
  else {
    out.push("BINARY_DOWNLOADED");
    if (rec.sha256) out.push("HASH_CALCULATED");
    if (rec.hashMatched) out.push("HASH_MATCHED");
    if (rec.archiveValidation === "valid") out.push("ARCHIVE_VALID");
    if ((rec.flags || []).includes("METADATA_VERIFIED") || rec.metadataExtracted) out.push("METADATA_EXTRACTED");
  }
  if (rec.excluded) out.push("EXCLUDED_NOT_FIRMWARE");
  if (rec.malware) out.push(rec.malware.verdict === "clean" ? "MALWARE_SCAN_CLEAN" : rec.malware.verdict === "malware" ? (rec.treatment?.cleanedPath ? "MALWARE_ISOLATED_CLEANED_COPY" : "MALWARE_ISOLATED") : rec.malware.verdict === "suspicious" ? "SUSPICIOUS_CONTENT" : "MALWARE_NOT_SCANNED");
  if (rec.corrupted) out.push("CORRUPTED");
  if (rec.duplicateOf) out.push("DUPLICATE");
  out.push(src);
  out.push(rec.compatibilityStatus === "INCOMPATIBLE" || rec.incompatible ? "INCOMPATIBLE" : rec.compatibilityStatus === "COMPATIBILITY_CONFIRMED" ? "COMPATIBILITY_CONFIRMED" : "COMPATIBILITY_UNKNOWN");
  return out;
}

/** Архив без программного содержимого: только картинки, видео, таблицы, документы. */
function isMediaOnly(listing) {
  const files = (listing || []).filter((p) => !/[\\/]$/.test(p));
  return files.length > 0 && files.every((p) => /\.(jpe?g|png|gif|webp|heic|bmp|tiff?|mp4|mov|avi|xlsx?|docx?|pptx?|pdf|txt|csv)$/i.test(p));
}

/** Архив, в котором только приложения APK (и служебные мелочи) — сборник приложений, не прошивка. */
function isAppsOnly(listing) {
  const files = (listing || []).filter((p) => !/[\\/]$/.test(p));
  const apks = files.filter((p) => /\.apk$/i.test(p));
  return apks.length > 0 && files.every((p) => /\.(apk|txt|md|jpe?g|png|url|ini)$/i.test(p));
}

const FLASH_TOOLS = /mtk ?client|mtk.?auth|mtk.?driver|usbdk|sp_?flash|flash_?tool|qpst|qfil|upgrade_?tool|rkdevtool|rockchip|android ?tool|odin3?|fastboot|platform-tools/i;
const NEEDED_TYPES = /Head Unit|MCU|Voice|Navigation|Maps|Language|DSP|Partition image/i;

/**
 * Нужен ли файл для работы с прошивками.
 * Оставляем: прошивки ГУ/MCU, голос, навигацию и карты, русификацию, образы разделов, резервные копии систем,
 * программы для прошивки блоков. Убираем: приложения, сборники приложений, анимации и картинки, пресс-архивы,
 * утилиты установки приложений и взлома.
 */
function firmwareNeed(rec) {
  const name = String(rec.fileName || "");
  const listing = rec.report?.archive?.listing || [];
  if (FLASH_TOOLS.test(name)) return { keep: true, category: "Программа для прошивки блоков" };
  // Телематика (T-Box, ЭРА-ГЛОНАСС) и другие критичные блоки: только документация, неофициальные пакеты не собираем
  if (/t-?box|tbox|телематик|era-?glonass|эра-?глонасс|\becall\b/i.test(name)) return { keep: false, category: "Телематика", reason: "блок телематики: неофициальные пакеты не собираются (только документация)" };
  // Общие программы для ПК, не относящиеся к прошивкам
  if (/putty|winscp|fix_routing|darwin_|\.dmg$|(^|[^a-z])vnc|teamviewer|anydesk/i.test(name)) return { keep: false, category: "Утилита", reason: "программа для ПК, не прошивка" };
  if (rec.kind === "doc" || rec.notFirmware) return { keep: false, category: "Не прошивка", reason: rec.notFirmware || "документ" };
  if (/\.apk$/i.test(name) || /приложени|^apps?[ ._-]/i.test(name) || rec.firmwareType === "Application Package") return { keep: false, category: "Приложение", reason: "приложение APK, не прошивка" };
  if (/hack|adbappcontrol|adb.?tool/i.test(name) || /Service tool/i.test(rec.firmwareType || "")) return { keep: false, category: "Утилита", reason: "утилита установки приложений/взлома, не прошивка" };
  if (listing.length && isMediaOnly(listing)) return { keep: false, category: "Картинки/документы", reason: "в архиве только изображения и документы (анимация, пресс-материалы)" };
  if (/(boot|shutdown)animation/i.test(name)) return { keep: false, category: "Анимация", reason: "анимация загрузки экрана, не прошивка" };
  if (/rus|modru|русиф|lang|locali/i.test(name) && !/.apk$/i.test(name)) return { keep: true, category: "Language Package" };
  if (listing.length && isAppsOnly(listing)) return { keep: false, category: "Сборник приложений", reason: "в архиве только приложения APK" };
  // «Прошивка ГУ» по имени, но внутри нет ни одного образа/пакета прошивки, а есть приложения и программы для ПК —
  // это набор для установки приложений/взлома, а не прошивка
  const FW_MARKERS = /(^|[\\/])(payload\.bin|update\.zip|updatefull\.zip|incallupgrade|chery_update|bydupdatepackage)|\.(img|img\.sparse|bin|xcd|upd|pkg|ota|mbn|elf|iso|sparse)$|_scatter\.txt$|(^|[\\/])(soc|mcu|dsp|vr|gps)\.zip$/i;
  // Резервная копия системы (папка system/ с build.prop, framework, priv-app) — это копия прошивки, её храним
  const SYSTEM_BACKUP = /(^|[\\/])(build\.prop|framework[\\/]|priv-app[\\/]|vendor[\\/]build\.prop)/i;
  if (/backup|бэкап|резервн|dump|дамп/i.test(name) || listing.some((p) => SYSTEM_BACKUP.test(p))) return { keep: true, category: "Резервная копия системы" };
  if (/Head Unit/i.test(rec.firmwareType || "") && listing.length && !listing.some((p) => FW_MARKERS.test(p)) && listing.some((p) => /\.(apk|exe|msi|bat)$/i.test(p))) {
    return { keep: false, category: "Набор приложений и утилит", reason: "внутри нет образов прошивки — только приложения и программы для ПК" };
  }
  if (NEEDED_TYPES.test(rec.firmwareType || "")) return { keep: true, category: rec.firmwareType };
  if (listing.some((p) => /(^|[\\/])(payload\.bin|update\.zip|system\.img|boot\.img|.*\.(img|bin|xcd|upd|pkg|ota))$/i.test(p))) return { keep: true, category: "Head Unit / IVI OS" };
  return { keep: !listing.length, category: rec.firmwareType || "Unknown", reason: listing.length ? "содержимое не похоже на прошивку" : undefined };
}

/**
 * Класс прошивки для гарантии: official — заводская/дилерская версия; modified — изменённая сторонними авторами;
 * unknown — происхождение не установлено. Для дилерских машин на гарантии разрешены только official.
 */
function warrantyClass(rec) {
  const text = `${rec.fileName || ""} ${rec.firmwareName || ""} ${rec.firmwareType || ""} ${rec.description || ""}`.toLowerCase();
  if (/модифицир|сторонн|premium|_max_|ultra|assist|lite|бесплатн|mod\b|modru|колодц|custom|кастом|hack/.test(text)) return "modified";
  if (rec.trust === "official" || /сток|stock|заводск|официальн|дилерск|\bsop\d|_full_|di[345]\.\d|gwm_os|chery_update|incallupgrade|v5\.[79]\b/.test(text)) return "official";
  return "unknown";
}

/**
 * Готовность прошивки к работе:
 *  ready    — «Готовая прошивка»: файл скачан, архив цел, контрольная сумма совпала (или опубликованной нет),
 *             антивирус чист (или собрана чистая копия), лаборатория разобрала содержимое;
 *  checking — «Проверяется»: скачан, но антивирус или лаборатория ещё не закончили;
 *  link     — «Только ссылка»: файл ещё не скачан;
 *  problem  — «Проблема»: повреждён, сумма не совпала, заражён без чистой копии.
 */
function readiness(rec) {
  if (rec.corrupted || rec.hashMismatch || (rec.malware?.verdict === "malware" && !rec.treatment?.cleanedPath) || rec.archiveValidation === "invalid") return { level: "problem", label: "Проблема", rank: 3 };
  if (!rec.downloaded) return { level: "link", label: rec.lastDownloadError ? "Не скачано (ошибка)" : "Только ссылка", rank: 2 };
  const scanned = rec.malware && rec.malware.verdict !== "not-scanned";
  const needsLab = /Head Unit|MCU/i.test(rec.firmwareType || "");
  const labbed = !needsLab || !!rec.lab;
  if (!scanned || !labbed) return { level: "checking", label: !scanned ? "Проверяется антивирусом" : "Разбирается лабораторией", rank: 1 };
  return { level: "ready", label: "Готовая прошивка", rank: 0 };
}

const PURPOSE_RU = [
  [/Head Unit.*модиф/i, "Изменённая прошивка магнитолы (система)"],
  [/Head Unit/i, "Прошивка магнитолы (система)"],
  [/MCU/i, "Прошивка контроллера магнитолы (MCU)"],
  [/Voice/i, "Голосовой помощник"],
  [/Navigation|Maps/i, "Навигация и карты"],
  [/Language/i, "Русификация и языки"],
  [/Partition image/i, "Образ раздела (загрузчик и т.п.)"],
  [/Flash tool/i, "Программа для прошивки блоков"],
];
function purposeRu(rec) {
  if (/backup|бэкап|резервн/i.test(rec.fileName || "")) return "Резервная копия системы";
  const n = firmwareNeed(rec);
  if (n.category === "Программа для прошивки блоков") return n.category;
  const hit = PURPOSE_RU.find(([re]) => re.test(rec.firmwareType || ""));
  return hit ? hit[1] : "Файл прошивки";
}

/** Метки для сортировки прошивок по результатам лаборатории (что в прошивке есть и что с ней можно делать). */
function labTags(s) {
  if (!s) return [];
  const f = s.features || {};
  const t = [];
  if (s.android) t.push(`Android ${s.android}`);
  if (f.carplay?.length) t.push("Есть CarPlay");
  if (f.androidAuto?.length) t.push("Есть Android Auto");
  if (f.hicar?.length) t.push("Есть HiCar");
  if (f.carlife?.length) t.push("Есть CarLife");
  if (f.carbit?.length) t.push("Есть CarbitLink/EasyConnection");
  if (!f.carplay?.length && !f.androidAuto?.length && s.apps) t.push("Нет CarPlay и Android Auto");
  if (f.installer?.length) t.push("Есть установщик приложений");
  if (f.gms?.length) t.push("Есть сервисы Google");
  if (f.browser?.length) t.push("Есть браузер/WebView");
  if (f.yandex?.length) t.push("Есть Яндекс");
  if (s.signing === "test-keys") t.push("Подпись test-keys (доработка возможна)");
  if (s.signing === "release-keys") t.push("Подпись release-keys (заводская)");
  if (s.hasVbmeta) t.push("Проверка загрузки (vbmeta)");
  if (s.russianResources) t.push("Есть русские ресурсы");
  return t;
}

/** Состояние модели: исчерпаны ли стратегии и найдены ли файлы. */
function modelState(plan, strategyIds, results) {
  const doneCount = strategyIds.filter((id) => plan.done[id]).length;
  const hasBinary = results.some((r) => r.carId === plan.carId && r.kind === "file");
  const exhausted = doneCount >= strategyIds.length;
  if (hasBinary) return { state: exhausted ? "searched" : "searching", status: null, doneCount };
  if (exhausted) return { state: "exhausted", status: STATUS.NO_PUBLIC_FILE_FOUND, doneCount };
  return { state: doneCount ? "searching" : "pending", status: null, doneCount };
}

/** Правило robots.txt: запрещён ли путь для всех роботов (простой разбор Disallow для User-agent: *). */
function robotsDisallows(text, pathname) {
  let applies = false;
  for (const raw of String(text).split(/\r?\n/)) {
    const line = raw.replace(/#.*/, "").trim();
    const m = /^([a-z-]+)\s*:\s*(.*)$/i.exec(line);
    if (!m) continue;
    const key = m[1].toLowerCase();
    if (key === "user-agent") {
      applies = m[2].trim() === "*";
      continue;
    }
    if (applies && key === "disallow" && m[2].trim()) {
      if (pathname.startsWith(m[2].trim())) return true;
    }
  }
  return false;
}

module.exports = { FILE_EXT, DOC_EXT, BLOCKED_EXT, STATUS, STATUS_RU, STAGE_ORDER, extOf, kindOfUrl, trustOf, strategiesFor, backoffMs, recheckDelayMs, normalizeUrl, isRelevant, firmwareTypeGuess, deriveStatus, extraFlags, strictLabels, isMediaOnly, isAppsOnly, firmwareNeed, labTags, warrantyClass, readiness, purposeRu, modelState, robotsDisallows };
