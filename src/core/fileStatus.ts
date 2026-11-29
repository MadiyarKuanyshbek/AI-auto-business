// Единые статусы файлов. Один и тот же цвет, значок и слово везде: на полках, в списках, на странице файла.

export type FileStatus = "official" | "verified" | "modified" | "unverified" | "incompatible" | "corrupted" | "suspicious";

export const STATUS_META: Record<FileStatus, { label: string; english: string; icon: string; color: string; meaning: string }> = {
  official: { label: "Официальный", english: "Official", icon: "✔", color: "#22C55E", meaning: "Файл с сайта производителя или магазина приложений, проверки пройдены." },
  verified: { label: "Проверен", english: "Verified", icon: "☑", color: "#3B82F6", meaning: "Проверки пройдены, источник вы отметили надёжным или сами подтвердили файл." },
  modified: { label: "Изменённый", english: "Modified", icon: "✎", color: "#06B6D4", meaning: "Не заводской файл: изменён (русификация, приложения, доработка). Подходит, если сделан под вашу машину." },
  unverified: { label: "Не подтверждён", english: "Unverified", icon: "?", color: "#94A3B8", meaning: "Происхождение или совместимость пока не подтверждены. Ставить только после проверки." },
  incompatible: { label: "Не подходит", english: "Incompatible", icon: "⊘", color: "#F97316", meaning: "Файл сделан для другой машины или другой версии ПО блока." },
  corrupted: { label: "Повреждён", english: "Corrupted", icon: "✖", color: "#EF4444", meaning: "Файл оборван или испорчен. Принять его нельзя." },
  suspicious: { label: "Подозрительный", english: "Suspicious", icon: "⚠", color: "#D946EF", meaning: "Антивирус, тип файла или источник вызывают сомнения. Принять нельзя." },
};

export const STATUS_ORDER: FileStatus[] = ["official", "verified", "modified", "unverified", "incompatible", "corrupted", "suspicious"];

/** Статусы, которые вы можете поставить вручную. Остальные определяются проверками и вручную не меняются. */
export const MANUAL_STATUSES: FileStatus[] = ["verified", "modified", "unverified"];

export type StatusInput = {
  damaged?: boolean;
  blocked?: boolean;
  defender?: string;
  type?: string;
  fitLevel?: "ok" | "warn" | "bad" | "unknown";
  trust?: "official" | "store" | "community" | "filehost" | "unknown" | "local";
  rating?: "good" | "bad";
  manual?: FileStatus;
  name?: string;
  hasWarnings?: boolean;
};

const MODIFIED_NAME = /(^|[^a-z])(mod|modded|patched|custom|rus|russ|russian|stage)([^a-z]|$)|рус|мод|доработ/i;

/** Какой статус у файла и почему. Порядок строгий: сначала опасное и сломанное, потом совместимость, потом доверие. */
export function deriveStatus(i: StatusInput): { status: FileStatus; reason: string } {
  if (i.damaged) return { status: "corrupted", reason: "Не прошла проверка целостности." };
  if (i.type === "exe" || i.type === "elf" || i.defender === "threat" || i.blocked) return { status: "suspicious", reason: i.defender === "threat" ? "Антивирус нашёл угрозу." : "Исполняемый файл или блокировка проверкой." };
  if (i.rating === "bad") return { status: "suspicious", reason: "Источник отмечен вами как плохой." };
  if (i.fitLevel === "bad") return { status: "incompatible", reason: "Не подходит выбранной машине или блоку." };
  if (i.manual && MANUAL_STATUSES.includes(i.manual)) return { status: i.manual, reason: "Отмечено вами." };
  if (i.trust === "official" && !i.hasWarnings) return { status: "official", reason: "Официальный источник, проверки пройдены." };
  if (i.name && MODIFIED_NAME.test(i.name)) return { status: "modified", reason: "По названию похоже на изменённый файл." };
  if ((i.rating === "good" || i.trust === "store") && i.fitLevel !== "warn" && !i.hasWarnings) return { status: "verified", reason: i.rating === "good" ? "Источник отмечен вами как надёжный." : "Магазин приложений, проверки пройдены." };
  return { status: "unverified", reason: "Источник или совместимость не подтверждены." };
}
