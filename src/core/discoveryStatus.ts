// Статусы Firmware Discovery (зеркало desktop/discovery-core.cjs: совпадение проверяет тест).
export const STATUS_RU: Record<string, string> = {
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

export const STATUS_TONE: Record<string, "good" | "accent" | "warn" | "bad" | "muted"> = {
  DISCOVERED: "muted", SOURCE_ONLY: "muted", DOWNLOAD_AVAILABLE: "accent", DOWNLOADED: "accent", HASH_VERIFIED: "accent", ARCHIVE_VALID: "good", METADATA_VERIFIED: "good",
  OFFICIAL_SOURCE: "good", COMPATIBILITY_UNKNOWN: "warn", COMPATIBILITY_CONFIRMED: "good", UNVERIFIED: "warn", CORRUPTED: "bad", DUPLICATE: "muted", REJECTED: "bad", DOCUMENTATION_ONLY: "warn", NO_PUBLIC_FILE_FOUND: "muted",
};
