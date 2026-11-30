// Логика фонового поиска и уведомлений внутри приложения (без уведомлений Windows).
import type { Car } from "./cars";
import type { CarConfig } from "./carConfig";
import { buildQueries, classifyUrl, extVerdict, type SearchKind } from "./finder";

export type NoteKind = "search" | "found" | "download" | "bluetooth" | "connect" | "sync" | "info" | "error";

export type Note = {
  id: string;
  at: number;
  kind: NoteKind;
  title: string;
  text: string;
  /** Машина, к которой относится событие: по нажатию «Открыть» откроется её страница. */
  carId?: string;
  /** Куда ведёт кнопка «Открыть», если это не машина. */
  target?: "connect" | "sync" | "review";
  read: boolean;
};

export type FoundLink = { url: string; title: string; snippet: string; kind: SearchKind; at: number; trust: string; downloaded?: boolean };

export type NetStatus = { wifi: boolean; ssid?: string; wired?: boolean; internet: boolean };

export const SEARCH_KINDS: SearchKind[] = ["firmware", "russify", "apps", "headunit"];
export const KIND_TEXT: Record<SearchKind, string> = { firmware: "прошивки", russify: "русификация", apps: "приложения", headunit: "обновление магнитолы" };

/** Можно ли сейчас искать в фоне: включено, есть настольная программа, Wi‑Fi подключён и интернет работает. */
export function backgroundEligibility(i: { enabled: boolean; desktop: boolean; net: NetStatus | null; online: boolean }): { ok: boolean; reason: string } {
  if (!i.enabled) return { ok: false, reason: "Фоновый поиск выключен." };
  if (!i.desktop) return { ok: false, reason: "Фоновый поиск работает в настольной программе." };
  if (!i.online) return { ok: false, reason: "Нет интернета: поиск начнётся, когда он появится." };
  if (!i.net) return { ok: false, reason: "Определяю подключение к сети…" };
  if (!i.net.wifi && !i.net.wired) return { ok: false, reason: "Компьютер не подключён к Wi‑Fi или сетевому кабелю: поиск начнётся, когда он подключится (чтобы не тратить мобильный интернет)." };
  if (!i.net.internet) return { ok: false, reason: "Сеть есть, но интернет не отвечает: поиск начнётся, когда он появится." };
  if (!i.net.wifi) return { ok: true, reason: "Сетевой кабель подключён, интернет есть." };
  return { ok: true, reason: i.net.ssid ? `Wi‑Fi «${i.net.ssid}», интернет есть.` : "Wi‑Fi подключён, интернет есть." };
}

/** По одному запросу на каждый вид файлов: фоновый поиск не должен засыпать поисковик. */
export function queriesForCar(car: Car, config?: CarConfig): { kind: SearchKind; query: string }[] {
  const model = [car.model, config?.engine].filter(Boolean).join(" ");
  return SEARCH_KINDS.map((kind) => ({ kind, query: buildQueries(kind, { make: car.make, model, year: car.from })[0] }));
}

export function looksLikeFileUrl(url: string): boolean {
  try {
    const path = new URL(url).pathname;
    const name = decodeURIComponent(path.split("/").pop() ?? "");
    const v = extVerdict(name);
    return /\.\w{2,5}$/.test(path) && v.ok && !["html", "htm", "php", "aspx"].includes(v.ext);
  } catch {
    return false;
  }
}

/** Какие ссылки из ответа поисковика новые (ещё не показывали для этой машины) и не из плохих источников. */
export function newLinks(known: FoundLink[], results: { url: string; title: string; snippet: string }[], kind: SearchKind, ratings: Record<string, "good" | "bad">, now = Date.now()): FoundLink[] {
  const have = new Set(known.map((k) => k.url));
  const out: FoundLink[] = [];
  for (const r of results) {
    if (have.has(r.url)) continue;
    const a = classifyUrl(r.url);
    if (ratings[a.host] === "bad") continue;
    out.push({ url: r.url, title: r.title || r.url, snippet: r.snippet, kind, at: now, trust: a.trust });
    have.add(r.url);
  }
  return out;
}

/** Автоскачивание только с официальных, магазинных и отмеченных вами надёжными источников и только прямых файлов. */
export function shouldAutoDownload(url: string, ratings: Record<string, "good" | "bad">): boolean {
  if (!looksLikeFileUrl(url)) return false;
  const a = classifyUrl(url);
  if (ratings[a.host] === "bad") return false;
  return a.trust === "official" || a.trust === "store" || ratings[a.host] === "good";
}

const OBD_NAMES = /(obd|elm|vgate|veepeak|konnwei|vlink|v-link|carista|lelink|icar|viecar|kw9|bluedriver|torque|scantool|fixd|autel|launch|thinkdiag|foxwell)/i;
/** Похоже ли имя Bluetooth-устройства на OBD-адаптер. */
export const isObdAdapterName = (name: string) => OBD_NAMES.test(name);

const HEAD_UNIT_NAMES = /(car[\s_-]?(multimedia|audio|kit|stereo|radio|play)|android[\s_-]?(car|auto|head)|head[\s_-]?unit|multimedia|carplay|carbit|teyes|dasaita|junsun|ownice|erisin|xtrons|witson|topway|mekede|carlinkit|zlink|uis\d{4}|auto[\s_-]?audio|bt[\s_-]?(car|audio))/i;
/** Похоже ли имя Bluetooth-устройства на магнитолу (по названиям, которые обычно дают китайские Android-магнитолы). Это догадка по имени, не гарантия. */
export const isHeadUnitName = (name: string) => !OBD_NAMES.test(name) && HEAD_UNIT_NAMES.test(name);

export const MAX_NOTES = 100;
export const MAX_FOUND_PER_CAR = 60;
export const INTERVALS_MIN = [15, 30, 60, 120] as const;
export const DEFAULT_INTERVAL_MIN = 30;
export const BLUETOOTH_EVERY_MS = 90 * 1000;
export const NET_EVERY_MS = 45 * 1000;

/** Человеческое «через что подключено» для названия соединения. */
export function connectionKindText(kind: string): string {
  return { ble: "Bluetooth", webbluetooth: "Bluetooth", wifi: "Wi‑Fi", serial: "USB / COM-порт", demo: "Демо (виртуальный автомобиль)" }[kind] ?? kind;
}

/** Как подключено, без повторов: если в названии уже есть способ, берём его как есть. */
export function describeConnection(kind: string, label: string): string {
  const norm = (t: string) => t.toLowerCase().replace(/[\u2010-\u2015-]/g, "");
  const k = connectionKindText(kind);
  return norm(label).includes(norm(k)) ? label : `${k}: ${label}`;
}
