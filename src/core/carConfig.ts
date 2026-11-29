// Конфигурация автомобиля: то, что не видно по названию модели, но важно для выбора файлов
// (комплектация, двигатель, коробка, магнитола, регион). Сохраняется для каждой машины каталога.
import type { TrimLevel } from "./interfaces";

export type HeadUnit = "android" | "factory" | "unknown";

export type CarConfig = {
  trim?: TrimLevel;
  /** Двигатель текстом: «1.5 Turbo», «2.0 дизель». */
  engine?: string;
  gearbox?: "mt" | "at" | "dct" | "cvt";
  drive?: "fwd" | "rwd" | "awd";
  head?: HeadUnit;
  region?: "ru" | "cn" | "other";
};

export const GEARBOX_LABEL: Record<NonNullable<CarConfig["gearbox"]>, string> = { mt: "Механика", at: "Автомат", dct: "Робот (DCT)", cvt: "Вариатор" };
export const DRIVE_LABEL: Record<NonNullable<CarConfig["drive"]>, string> = { fwd: "Передний", rwd: "Задний", awd: "Полный" };
export const HEAD_LABEL: Record<HeadUnit, string> = { android: "Магнитола на Android", factory: "Штатная (закрытая система)", unknown: "Не знаю" };
export const REGION_LABEL: Record<NonNullable<CarConfig["region"]>, string> = { ru: "Россия / СНГ", cn: "Китайский рынок", other: "Другой" };
export const TRIM_TEXT: Record<TrimLevel, string> = { base: "Базовая", mid: "Средняя", top: "Топ" };

/** Проверяет и очищает то, что лежит в хранилище. */
export function sanitizeConfig(raw: unknown): CarConfig {
  const r = (raw ?? {}) as Record<string, unknown>;
  const pick = <T extends string>(v: unknown, allowed: readonly T[]): T | undefined => (typeof v === "string" && (allowed as readonly string[]).includes(v) ? (v as T) : undefined);
  const cfg: CarConfig = {
    trim: pick(r.trim, ["base", "mid", "top"] as const),
    gearbox: pick(r.gearbox, ["mt", "at", "dct", "cvt"] as const),
    drive: pick(r.drive, ["fwd", "rwd", "awd"] as const),
    head: pick(r.head, ["android", "factory", "unknown"] as const),
    region: pick(r.region, ["ru", "cn", "other"] as const),
    engine: typeof r.engine === "string" && r.engine.trim() ? r.engine.trim().slice(0, 40) : undefined,
  };
  return Object.fromEntries(Object.entries(cfg).filter(([, v]) => v !== undefined)) as CarConfig;
}

export const isEmptyConfig = (c: CarConfig | undefined) => !c || Object.keys(c).length === 0;

/** Короткое описание конфигурации одной строкой. */
export function configSummary(c: CarConfig | undefined): string {
  if (isEmptyConfig(c)) return "Конфигурация не указана";
  return [c!.trim ? `Комплектация: ${TRIM_TEXT[c!.trim]}` : null, c!.engine ? `Двигатель: ${c!.engine}` : null, c!.gearbox ? GEARBOX_LABEL[c!.gearbox] : null, c!.drive ? `${DRIVE_LABEL[c!.drive]} привод` : null, c!.head ? HEAD_LABEL[c!.head] : null, c!.region ? REGION_LABEL[c!.region] : null].filter(Boolean).join(" · ");
}

/** Что конфигурация меняет для пункта конкретной полки: замечания и поправки. */
export function configNotes(shelf: string, c: CarConfig | undefined): string[] {
  if (isEmptyConfig(c)) return [];
  const out: string[] = [];
  if ((shelf === "apps" || shelf === "language") && c!.head === "factory") out.push("Вы указали штатную закрытую магнитолу: приложения туда обычно не ставятся, русский язык меняется только официальным обновлением системы.");
  if ((shelf === "apps" || shelf === "language") && c!.head === "android") out.push("Вы указали магнитолу на Android: приложения и язык можно менять по Wi‑Fi или USB (отладка ADB).");
  if ((shelf === "apps" || shelf === "language" || shelf === "headunit") && (!c!.head || c!.head === "unknown")) out.push("Тип магнитолы не указан: укажите его в конфигурации, чтобы приложение подсказало, какой способ подойдёт.");
  if (shelf === "language" && c!.region === "cn") out.push("Китайский рынок: русского языка в системе может не быть вовсе, часто нужна прошивка для другого региона.");
  if (shelf === "headunit" && c!.region === "cn") out.push("Версия для китайского рынка: обновления для других регионов могут не подходить.");
  if ((shelf === "firmware" || shelf === "coding") && c!.gearbox) out.push(`Коробка: ${GEARBOX_LABEL[c!.gearbox]}. Для прошивки коробки нужен именно этот тип: сверяйте с описанием пакета.`);
  if (shelf === "firmware" && c!.engine) out.push(`Двигатель: ${c!.engine}. Пакет должен быть составлен именно для него: приложение сверит номер ПО блока при подключении.`);
  if (shelf === "interface" && c!.trim) out.push(`Показан вид для комплектации «${TRIM_TEXT[c!.trim]}».`);
  return out;
}

/** Подсказка конфигурации по данным VIN из интернета (двигатель, коробка, привод). Только то, что известно. */
export function suggestFromVin(online: { displacementL?: number; fuel?: string; turbo?: string; transmission?: string; drive?: string } | null | undefined): CarConfig {
  if (!online) return {};
  const cfg: CarConfig = {};
  const engine = [online.displacementL ? `${online.displacementL}` : null, online.turbo && /yes/i.test(online.turbo) ? "Turbo" : null, online.fuel && /diesel/i.test(online.fuel) ? "дизель" : null].filter(Boolean).join(" ");
  if (engine) cfg.engine = engine;
  const t = online.transmission ?? "";
  if (/cvt|continuously/i.test(t)) cfg.gearbox = "cvt";
  else if (/dual|dct|dsg/i.test(t)) cfg.gearbox = "dct";
  else if (/manual/i.test(t)) cfg.gearbox = "mt";
  else if (/automatic/i.test(t)) cfg.gearbox = "at";
  const d = online.drive ?? "";
  if (/awd|4wd|all/i.test(d)) cfg.drive = "awd";
  else if (/fwd|front/i.test(d)) cfg.drive = "fwd";
  else if (/rwd|rear/i.test(d)) cfg.drive = "rwd";
  return cfg;
}
