import { classifyUrl } from "../core/finder";
import type { Car } from "../core/cars";
import { carLabel } from "../core/shelves";
import type { FileLogEntry } from "../storage/model";
import type { useStore } from "../storage/store";
import type { DesktopBridge, QuarantineItem } from "../transport/desktop";

type Store = ReturnType<typeof useStore>;
export type Decision = { ok: boolean; text: string };

const logEntry = (q: QuarantineItem, car: Car | null | undefined) => ({ name: q.name, source: q.sourceUrl, sha256: q.sha256, size: q.size, car: car ? { title: carLabel(car), vin: "" } : undefined, carId: car?.id });

/** Принять файл из карантина: приложение уходит в библиотеку приложений, пакет прошивки или кодирования на свою полку. */
export async function acceptQuarantine(bridge: DesktopBridge, store: Store, q: QuarantineItem, car: Car | null | undefined): Promise<Decision> {
  const r = await bridge.finder.accept(q.id);
  if (!r.ok) return { ok: false, text: r.error };
  const entry = logEntry(q, car);
  if (r.kind === "apk") {
    store.addFileLog({ ...entry, kind: "apk", action: "accepted", shelf: "apps", note: "Приложение в библиотеке приложений" });
    if (q.sourceUrl !== "local") {
      const host = classifyUrl(q.sourceUrl).host;
      store.rateSource(host, store.data.sourceRatings[host] ?? "good");
    }
    return { ok: true, text: `Приложение принято и лежит в библиотеке: ${r.dest}. Установить можно в разделе «Приложения и русификация».` };
  }
  let parsed: unknown = null;
  try {
    parsed = JSON.parse(r.text);
  } catch {
    parsed = null;
  }
  const res = parsed ? store.addPackage(parsed) : ({ ok: false, error: "Файл не читается как пакет AutoFlash" } as const);
  if (!res.ok) return { ok: false, text: `Пакет не принят: ${res.error}` };
  const coding = (parsed as { format?: string }).format === "autoflash-coding";
  store.addFileLog({ ...entry, kind: coding ? "coding" : "firmware", action: "accepted", shelf: coding ? "coding" : "firmware", note: `Пакет в библиотеке: ${res.title}` });
  await bridge.finder.remove(q.id);
  return { ok: true, text: `Пакет принят: ${res.title}. Он появился на нужной полке машины.` };
}

/** Отклонить: файл удаляется из карантина, решение остаётся в журнале. */
export async function rejectQuarantine(bridge: DesktopBridge, store: Store, q: QuarantineItem, car: Car | null | undefined, note = "Удалён из карантина"): Promise<Decision> {
  store.addFileLog({ ...logEntry(q, car), kind: "other", action: "rejected", note });
  await bridge.finder.remove(q.id);
  return { ok: true, text: "Файл удалён." };
}

/** Вернуть на доработку: файл остаётся в карантине, но уходит из очереди «ждут решения». */
export function returnToRework(store: Store, q: QuarantineItem, car: Car | null | undefined, note = "Нужна доработка или проверка на машине"): Decision {
  store.addFileLog({ ...logEntry(q, car), kind: "other", action: "returned", note });
  return { ok: true, text: "Файл отправлен на доработку. Он остаётся в карантине." };
}

/** Последнее решение по файлу (по SHA-256): принят, отклонён или возвращён на доработку. */
export function lastDecision(log: FileLogEntry[], sha256: string): FileLogEntry | undefined {
  return log.find((f) => f.sha256 === sha256 && (f.action === "accepted" || f.action === "rejected" || f.action === "returned"));
}
