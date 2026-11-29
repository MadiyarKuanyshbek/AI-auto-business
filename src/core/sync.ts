// Синхронизация между компьютерами. Передаются только заметки и настройки (не файлы и не данные блоков):
// база знаний, конфигурации машин, оценки источников, отметки статусов файлов.
// Слияние по времени: у каждой записи своя отметка; побеждает более новая; удаление передаётся пометкой.
import type { CarConfig } from "./carConfig";
import type { FileStatus } from "./fileStatus";
import { sanitizeKnowledge, type UserKnowledge } from "./knowledge";

export type SyncItem = { v: unknown; t: number };
export type SyncSnapshot = {
  format: "autoflash-sync";
  version: 1;
  device: string;
  at: number;
  knowledge: UserKnowledge[];
  /** Ключи: cfg:<carId>, rate:<домен>, mark:<ключ файла>. v = null означает «удалено». */
  items: Record<string, SyncItem>;
};

export type SyncState = {
  knowledge: UserKnowledge[];
  carConfigs: Record<string, CarConfig>;
  sourceRatings: Record<string, "good" | "bad">;
  fileMarks: Record<string, FileStatus>;
  /** Время последнего изменения каждого ключа (cfg:, rate:, mark:). */
  stamps: Record<string, number>;
};

export function buildSnapshot(s: SyncState, device: string, now = Date.now()): SyncSnapshot {
  const items: Record<string, SyncItem> = {};
  const add = (key: string, v: unknown) => {
    items[key] = { v, t: s.stamps[key] ?? 0 };
  };
  for (const [id, c] of Object.entries(s.carConfigs)) add(`cfg:${id}`, c);
  for (const [d, r] of Object.entries(s.sourceRatings)) add(`rate:${d}`, r);
  for (const [k, m] of Object.entries(s.fileMarks)) add(`mark:${k}`, m);
  for (const key of Object.keys(s.stamps)) if (!(key in items)) items[key] = { v: null, t: s.stamps[key] };
  return { format: "autoflash-sync", version: 1, device, at: now, knowledge: s.knowledge, items };
}

export function parseSnapshot(raw: unknown): SyncSnapshot | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Record<string, unknown>;
  if (o.format !== "autoflash-sync" || o.version !== 1) return null;
  const items: Record<string, SyncItem> = {};
  if (o.items && typeof o.items === "object") {
    for (const [k, v] of Object.entries(o.items as Record<string, unknown>)) {
      if (!/^(cfg|rate|mark):/.test(k) || !v || typeof v !== "object") continue;
      const it = v as Record<string, unknown>;
      if (typeof it.t === "number") items[k] = { v: it.v ?? null, t: it.t };
    }
  }
  return { format: "autoflash-sync", version: 1, device: typeof o.device === "string" ? o.device : "", at: typeof o.at === "number" ? o.at : 0, knowledge: sanitizeKnowledge(o.knowledge), items };
}

/** Сливает чужой снимок со своими данными. Возвращает новые данные и число изменений у вас. */
export function mergeSnapshot(local: SyncState, remote: SyncSnapshot): { state: SyncState; changes: number } {
  let changes = 0;
  const state: SyncState = { knowledge: [...local.knowledge], carConfigs: { ...local.carConfigs }, sourceRatings: { ...local.sourceRatings }, fileMarks: { ...local.fileMarks }, stamps: { ...local.stamps } };
  // база знаний: по id, побеждает более новая запись
  const byId = new Map(state.knowledge.map((k) => [k.id, k]));
  for (const r of remote.knowledge) {
    const cur = byId.get(r.id);
    if (!cur || r.updatedAt > cur.updatedAt) {
      byId.set(r.id, r);
      changes++;
    }
  }
  state.knowledge = [...byId.values()];
  // остальное: по ключам
  for (const [key, it] of Object.entries(remote.items)) {
    const cur = state.stamps[key] ?? -1;
    if (it.t <= cur) continue;
    const [kind, ...rest] = key.split(":");
    const name = rest.join(":");
    state.stamps[key] = it.t;
    changes++;
    if (kind === "cfg") {
      if (it.v && typeof it.v === "object") state.carConfigs[name] = it.v as CarConfig;
      else delete state.carConfigs[name];
    } else if (kind === "rate") {
      if (it.v === "good" || it.v === "bad") state.sourceRatings[name] = it.v;
      else delete state.sourceRatings[name];
    } else if (kind === "mark") {
      if (typeof it.v === "string") state.fileMarks[name] = it.v as FileStatus;
      else delete state.fileMarks[name];
    }
  }
  return { state, changes };
}
