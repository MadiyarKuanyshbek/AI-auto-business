// Локальная база знаний: автомобиль → магнитола → известные проблемы.
// У каждой записи есть источник, дата и уровень достоверности. Неизвестное не выдаётся за проверенное.
import { CHINESE_MAKES } from "./guides";
import { installMethodFor } from "./installMethods";
import type { Car } from "./cars";

export type Confidence = "confirmed" | "reported" | "unverified";
export type Severity = "info" | "warn" | "bad";

export const CONFIDENCE_META: Record<Confidence, { label: string; color: string; meaning: string }> = {
  confirmed: { label: "Подтверждено", color: "#22C55E", meaning: "Подтверждено производителем или проверено вами на машине." },
  reported: { label: "Со слов владельцев", color: "#EAB308", meaning: "Описано владельцами и мастерами, самим приложением не проверялось." },
  unverified: { label: "Не проверено", color: "#94A3B8", meaning: "Общие сведения из справочника приложения: проверяйте на своей версии." },
};

export type KnowledgeEntry = {
  id: string;
  title: string;
  text: string;
  severity: Severity;
  confidence: Confidence;
  /** Откуда сведения: «производитель», «форум», «моя проверка». */
  source: string;
  sourceUrl?: string;
  /** Дата записи ГГГГ-ММ-ДД. */
  date: string;
  /** Запись добавили вы (её можно изменить и удалить). */
  own?: boolean;
};

/** Запись, которую добавили вы. Удаление хранится как пометка, чтобы синхронизация могла передать его на другой компьютер. */
export type UserKnowledge = Omit<KnowledgeEntry, "own"> & { carId?: string; make?: string; updatedAt: number; deleted?: boolean };

export const SEEDS_DATE = "2026-11-29";

const CHINESE_ISSUES: Omit<KnowledgeEntry, "id" | "date" | "confidence" | "source">[] = [
  { title: "Камеры (задняя, 360°) после смены прошивки или языка", text: "Частая жалоба владельцев: после обновления системы или смены региона камера может не включаться или менять вид. Проверьте камеру до и после и сохраните оригинал.", severity: "warn" },
  { title: "Русский язык есть не во всех региональных версиях", text: "У китайских марок версия системы зависит от рынка: для Китая русского языка может не быть вовсе. Сначала узнайте регион версии.", severity: "info" },
  { title: "Установка приложений может закрыться после обновления", text: "Новые версии системы у части марок закрывают меню разработчика и установку из файла. Не обновляйте систему, если нужные приложения уже работают.", severity: "warn" },
];

/** Справочные записи по марке: что известно из справочника приложения (installMethods) и общие проблемы китайских марок. */
export function seedKnowledge(make: string): KnowledgeEntry[] {
  const m = installMethodFor(make);
  const out: KnowledgeEntry[] = [
    {
      id: `seed-method-${make}`,
      title: m.headline,
      text: [...m.steps.slice(0, 2), ...m.limits.slice(0, 1)].join(" "),
      severity: "info",
      confidence: m.confidence === "official" ? "reported" : "unverified",
      source: m.sources?.[0]?.title ?? "Справочник приложения (по обсуждениям владельцев)",
      sourceUrl: m.sources?.[0]?.url,
      date: SEEDS_DATE,
    },
  ];
  if ((CHINESE_MAKES as readonly string[]).some((x) => x.toLowerCase() === make.toLowerCase())) {
    CHINESE_ISSUES.forEach((i, n) => out.push({ ...i, id: `seed-cn-${n}`, confidence: "unverified", source: "Общие сведения по китайским маркам (обсуждения владельцев)", date: SEEDS_DATE }));
  }
  return out;
}

/** Все записи для машины: справочные и ваши (по машине или по марке). */
export function knowledgeFor(car: Car, user: UserKnowledge[]): KnowledgeEntry[] {
  const own = user
    .filter((u) => !u.deleted && (u.carId === car.id || (!u.carId && u.make && u.make.toLowerCase() === car.make.toLowerCase())))
    .map<KnowledgeEntry>(({ carId: _c, make: _m, updatedAt: _u, deleted: _d, ...rest }) => ({ ...rest, own: true }));
  return [...own, ...seedKnowledge(car.make)];
}

export function sanitizeKnowledge(raw: unknown): UserKnowledge[] {
  if (!Array.isArray(raw)) return [];
  const out: UserKnowledge[] = [];
  for (const r of raw) {
    if (!r || typeof r !== "object") continue;
    const o = r as Record<string, unknown>;
    if (typeof o.id !== "string" || typeof o.title !== "string" || typeof o.text !== "string") continue;
    out.push({
      id: o.id,
      title: o.title.slice(0, 120),
      text: o.text.slice(0, 2000),
      severity: o.severity === "bad" || o.severity === "warn" ? o.severity : "info",
      confidence: o.confidence === "confirmed" || o.confidence === "reported" ? o.confidence : "unverified",
      source: typeof o.source === "string" ? o.source.slice(0, 120) : "",
      sourceUrl: typeof o.sourceUrl === "string" && /^https:\/\//.test(o.sourceUrl) ? o.sourceUrl.slice(0, 500) : undefined,
      date: typeof o.date === "string" ? o.date.slice(0, 10) : SEEDS_DATE,
      carId: typeof o.carId === "string" ? o.carId : undefined,
      make: typeof o.make === "string" ? o.make : undefined,
      updatedAt: typeof o.updatedAt === "number" ? o.updatedAt : 0,
      deleted: o.deleted === true ? true : undefined,
    });
  }
  return out.slice(0, 2000);
}
