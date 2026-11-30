import { describe, expect, it } from "vitest";
import { ALL_CARS } from "../src/core/cars";
import { DEMO_PACKAGES } from "../src/core/sim/demoPackage";
import { backgroundEligibility, isHeadUnitName, isObdAdapterName, looksLikeFileUrl, newLinks, queriesForCar, shouldAutoDownload } from "../src/core/background";
import { STATUS_META, STATUS_ORDER, deriveStatus } from "../src/core/fileStatus";
import { knowledgeFor, sanitizeKnowledge, seedKnowledge, type UserKnowledge } from "../src/core/knowledge";
import { buildSnapshot, mergeSnapshot, parseSnapshot, type SyncState } from "../src/core/sync";
import { sanitizeData } from "../src/storage/model";

describe("статусы файлов", () => {
  it("у каждого статуса свой цвет, значок и название", () => {
    expect(new Set(STATUS_ORDER.map((s) => STATUS_META[s].color)).size).toBe(7);
    expect(new Set(STATUS_ORDER.map((s) => STATUS_META[s].icon)).size).toBe(7);
    expect(new Set(STATUS_ORDER.map((s) => STATUS_META[s].label)).size).toBe(7);
  });
  it("опасное и сломанное важнее всего остального", () => {
    expect(deriveStatus({ damaged: true, trust: "official" }).status).toBe("corrupted");
    expect(deriveStatus({ defender: "threat", trust: "official" }).status).toBe("suspicious");
    expect(deriveStatus({ type: "exe" }).status).toBe("suspicious");
    expect(deriveStatus({ rating: "bad", fitLevel: "ok" }).status).toBe("suspicious");
    expect(deriveStatus({ fitLevel: "bad", trust: "official", manual: "verified" }).status).toBe("incompatible");
  });
  it("официальный, проверенный, изменённый и неподтверждённый", () => {
    expect(deriveStatus({ trust: "official", fitLevel: "ok" }).status).toBe("official");
    expect(deriveStatus({ trust: "official", hasWarnings: true }).status).toBe("unverified");
    expect(deriveStatus({ trust: "community", rating: "good", fitLevel: "ok" }).status).toBe("verified");
    expect(deriveStatus({ trust: "community", name: "tiggo8_russian_patched.zip" }).status).toBe("modified");
    expect(deriveStatus({ trust: "unknown" }).status).toBe("unverified");
    expect(deriveStatus({ trust: "unknown", manual: "verified" }).status).toBe("verified");
    expect(deriveStatus({ trust: "local", manual: "modified" }).status).toBe("modified");
  });
});

describe("база знаний", () => {
  it("справочные записи есть у любой марки, у китайских добавлены общие проблемы", () => {
    for (const make of new Set(ALL_CARS.map((c) => c.make))) expect(seedKnowledge(make).length).toBeGreaterThan(0);
    expect(seedKnowledge("Changan").length).toBeGreaterThan(seedKnowledge("Toyota").length);
    expect(seedKnowledge("Changan").every((k) => k.date && k.source && k.confidence)).toBe(true);
    expect(seedKnowledge("Changan").some((k) => k.confidence === "confirmed")).toBe(false);
  });
  it("ваши записи показываются по машине и по марке, удалённые не показываются", () => {
    const car = ALL_CARS.find((c) => c.make === "Changan")!;
    const u = (o: Partial<UserKnowledge>): UserKnowledge => ({ id: "a", title: "t", text: "x", severity: "info", confidence: "reported", source: "s", date: "2026-01-01", updatedAt: 1, ...o });
    const list = knowledgeFor(car, [u({ id: "1", carId: car.id }), u({ id: "2", make: "Changan" }), u({ id: "3", make: "Toyota" }), u({ id: "4", carId: car.id, deleted: true })]);
    expect(list.filter((k) => k.own).map((k) => k.id).sort()).toEqual(["1", "2"]);
  });
  it("мусор в хранилище отбрасывается", () => {
    expect(sanitizeKnowledge([{ id: "x", title: "a", text: "b", sourceUrl: "http://evil" }, 5, { id: 1 }]).length).toBe(1);
    expect(sanitizeKnowledge([{ id: "x", title: "a", text: "b", sourceUrl: "http://evil" }])[0].sourceUrl).toBeUndefined();
    const d = sanitizeData({ knowledge: "x", notes: [{ id: "n", title: "t", text: "x", read: false, at: 1, kind: "info" }], foundLinks: { a: [{ url: "http://bad" }, { url: "https://ok.com/a.zip" }] } });
    expect(d.foundLinks.a.length).toBe(1);
    expect(d.notes.length).toBe(1);
    expect(d.knowledge).toEqual([]);
  });
});

describe("синхронизация", () => {
  const base = (): SyncState => ({ knowledge: [], carConfigs: {}, sourceRatings: {}, fileMarks: {}, stamps: {} });
  it("побеждает более новая запись, удаление передаётся", () => {
    const a: SyncState = { ...base(), carConfigs: { c1: { engine: "1.5" } }, stamps: { "cfg:c1": 100, "rate:a.com": 100 }, sourceRatings: { "a.com": "good" } };
    const remote = buildSnapshot({ ...base(), carConfigs: { c1: { engine: "2.0" } }, stamps: { "cfg:c1": 200, "rate:a.com": 300 } }, "pc2");
    const { state, changes } = mergeSnapshot(a, remote);
    expect(state.carConfigs.c1.engine).toBe("2.0");
    expect(state.sourceRatings["a.com"]).toBeUndefined();
    expect(changes).toBe(2);
    expect(mergeSnapshot(state, remote).changes).toBe(0);
  });
  it("база знаний сливается по id, более новая запись заменяет", () => {
    const k = (o: Partial<UserKnowledge>): UserKnowledge => ({ id: "k1", title: "старое", text: "x", severity: "info", confidence: "reported", source: "s", date: "2026-01-01", updatedAt: 10, ...o });
    const local = { ...base(), knowledge: [k({})] };
    const remote = buildSnapshot({ ...base(), knowledge: [k({ title: "новое", updatedAt: 20 }), k({ id: "k2" })] }, "pc2");
    const { state } = mergeSnapshot(local, remote);
    expect(state.knowledge.find((x) => x.id === "k1")!.title).toBe("новое");
    expect(state.knowledge.length).toBe(2);
  });
  it("чужой мусор не принимается", () => {
    expect(parseSnapshot({ format: "x" })).toBeNull();
    expect(parseSnapshot(null)).toBeNull();
    const p = parseSnapshot({ format: "autoflash-sync", version: 1, items: { "evil:key": { v: 1, t: 1 }, "cfg:a": { v: { head: "android" }, t: 5 } } });
    expect(Object.keys(p!.items)).toEqual(["cfg:a"]);
  });
});

describe("фоновый поиск", () => {
  const net = { wifi: true, ssid: "Home", internet: true };
  it("работает только при включении, Wi-Fi и интернете", () => {
    expect(backgroundEligibility({ enabled: true, desktop: true, net, online: true }).ok).toBe(true);
    expect(backgroundEligibility({ enabled: false, desktop: true, net, online: true }).ok).toBe(false);
    expect(backgroundEligibility({ enabled: true, desktop: true, net: { wifi: false, internet: true }, online: true }).reason).toContain("Wi");
    expect(backgroundEligibility({ enabled: true, desktop: true, net, online: false }).ok).toBe(false);
    expect(backgroundEligibility({ enabled: true, desktop: true, net: { wifi: true, internet: false }, online: true }).ok).toBe(false);
    expect(backgroundEligibility({ enabled: true, desktop: false, net, online: true }).ok).toBe(false);
  });
  it("по одному запросу на вид файлов, с двигателем из конфигурации", () => {
    const car = ALL_CARS.find((c) => c.make === "Changan")!;
    const q = queriesForCar(car, { engine: "1.5T" });
    expect(q.length).toBe(4);
    expect(q.every((x) => x.query.includes("Changan") && x.query.includes("1.5T"))).toBe(true);
  });
  it("новые ссылки: без повторов и без плохих источников", () => {
    const known = [{ url: "https://a.com/x", title: "", snippet: "", kind: "apps" as const, at: 1, trust: "unknown" }];
    const out = newLinks(known, [{ url: "https://a.com/x", title: "old", snippet: "" }, { url: "https://b.com/y", title: "new", snippet: "" }, { url: "https://bad.com/z", title: "bad", snippet: "" }], "apps", { "bad.com": "bad" });
    expect(out.map((l) => l.url)).toEqual(["https://b.com/y"]);
  });
  it("автоскачивание только прямых файлов из надёжных источников", () => {
    expect(looksLikeFileUrl("https://get.videolan.org/vlc-android/3.7.0/VLC.apk")).toBe(true);
    expect(looksLikeFileUrl("https://example.com/page.html")).toBe(false);
    expect(looksLikeFileUrl("https://example.com/setup.exe")).toBe(false);
    expect(shouldAutoDownload("https://example.com/a.zip", {})).toBe(false);
    expect(shouldAutoDownload("https://example.com/a.zip", { "example.com": "good" })).toBe(true);
    expect(shouldAutoDownload("https://example.com/a.zip", { "example.com": "bad" })).toBe(false);
  });
  it("узнаёт имена OBD-адаптеров", () => {
    expect(["OBDII", "Vgate iCar Pro", "ELM327 v2.1", "V-LINK", "Veepeak"].every(isObdAdapterName)).toBe(true);
    expect(["JBL Flip 5", "Galaxy Buds", "Без имени"].some(isObdAdapterName)).toBe(false);
  });
});

describe("центр проверки и сервер", () => {
  it("последнее решение по файлу берётся из журнала", async () => {
    const { lastDecision } = await import("../src/ui/reviewActions");
    const log = [
      { id: "3", at: 3, kind: "other", action: "accepted", name: "a", sha256: "S" },
      { id: "2", at: 2, kind: "other", action: "returned", name: "a", sha256: "S" },
      { id: "1", at: 1, kind: "other", action: "downloaded", name: "a", sha256: "S" },
    ] as never[];
    expect(lastDecision(log, "S")?.action).toBe("accepted");
    expect(lastDecision(log.slice(1), "S")?.action).toBe("returned");
    expect(lastDecision(log.slice(2), "S")).toBeUndefined();
    expect(lastDecision(log, "OTHER")).toBeUndefined();
  });
  it("настройки сервера на этом компьютере проходят проверку", () => {
    const d = sanitizeData({ sync: { mode: "server", serverUrl: "http://192.168.1.5:47600/sync", host: { enabled: true, token: "x".repeat(20), port: 80 } } });
    expect(d.sync.mode).toBe("server");
    expect(d.sync.serverUrl).toContain("192.168");
    expect(d.sync.host?.port).toBe(47600);
    expect(sanitizeData({ sync: { serverUrl: "ftp://x" } }).sync.serverUrl).toBeUndefined();
  });
});

describe("экран магнитолы и установка", () => {
  it("до и после различаются: язык, приложения, страницы", async () => {
    const { buildMonitor } = await import("../src/core/monitor");
    const changan = ALL_CARS.find((c) => c.make === "Changan")!;
    const m = buildMonitor(changan, undefined);
    expect(m.before.language).toContain("中文");
    expect(m.after.language).toBe("Русский");
    expect(m.changes.added).toContain("Яндекс Навигатор");
    expect(m.after.apps.length).toBeGreaterThan(m.before.apps.length);
    expect(m.after.pages.length).toBeGreaterThan(m.before.pages.length);
    expect(m.before.apps.some((a) => a.added)).toBe(false);
    expect(m.after.apps.filter((a) => a.added).length).toBe(m.changes.added.length);
    expect(m.changes.removed).toEqual([]);
  });
  it("закрытая магнитола: приложения не добавляются, оговорка показана", async () => {
    const { buildMonitor } = await import("../src/core/monitor");
    const m = buildMonitor(ALL_CARS.find((c) => c.make === "Haval")!, { head: "factory" });
    expect(m.changes.added).toEqual([]);
    expect(m.changes.note).toContain("закрытую");
  });
  it("русский рынок: язык уже русский, менять нечего", async () => {
    const { buildMonitor } = await import("../src/core/monitor");
    const m = buildMonitor(ALL_CARS.find((c) => c.make === "Toyota")!, { region: "ru" });
    expect(m.before.language).toBe("Русский");
    expect(m.changes.changed[0]).toContain("уже русский");
  });
  it("у любой машины страницы экрана строятся без ошибок", async () => {
    const { buildMonitor } = await import("../src/core/monitor");
    for (const c of ALL_CARS) {
      const m = buildMonitor(c, undefined);
      expect(m.before.pages[0]).toBe("home");
      expect(m.after.pages.at(-1)).toBe("settings");
      expect(m.accent).toMatch(/^#[0-9A-F]{6}$/i);
    }
  });
  it("кнопка установки: пакет и блок совпали, иначе переход к описанию", async () => {
    const { installActionFor } = await import("../src/ui/installAction");
    const { buildShelves } = await import("../src/core/shelves");
    const golf = ALL_CARS.find((c) => c.model === "Golf Mk6")!;
    const packages = DEMO_PACKAGES.map((pkg) => ({ pkg }));
    const ecu = { name: "Двигатель", txId: "7E0", rxId: "7E8", ident: { softwareNumber: "1037525811" }, refused: 0 } as never;
    const shelves = buildShelves(golf, { packages, codingPackages: [], appLibrary: [] });
    const fw = shelves.firmware[0];
    expect(installActionFor(fw, packages, [], [ecu])?.title).toBe("Установить");
    expect(installActionFor(fw, packages, [], null)).toBeNull();
    expect(installActionFor(shelves.language[0], packages, [], null)?.title).toBe("Русификация магнитолы");
    expect(installActionFor(shelves.apps[0], packages, [], null)?.route).toBe("/cars/apps");
  });
  it("сведения о файле очищаются и ограничиваются", () => {
    const d = sanitizeData({ fileMeta: { a: { hardware: "  HW 2  ", notes: "x".repeat(5000), junk: 1 }, b: {}, c: 3 } });
    expect(d.fileMeta.a.hardware).toBe("HW 2");
    expect(d.fileMeta.a.notes?.length).toBe(1000);
    expect(Object.keys(d.fileMeta)).toEqual(["a"]);
  });
  it("интервалы фонового поиска только из допустимых", () => {
    expect(sanitizeData({ bg: { intervalMin: 60 } }).bg.intervalMin).toBe(60);
    expect(sanitizeData({ bg: { intervalMin: 7 } }).bg.intervalMin).toBe(30);
  });
});

describe("магнитола и сеть по кабелю", () => {
  it("узнаёт магнитолы по имени и не путает с OBD", () => {
    expect(isHeadUnitName("CAR MULTIMEDIA")).toBe(true);
    expect(isHeadUnitName("Teyes CC3")).toBe(true);
    expect(isHeadUnitName("UIS7862")).toBe(true);
    expect(isHeadUnitName("OBDII")).toBe(false);
    expect(isHeadUnitName("Galaxy Buds")).toBe(false);
  });
  it("поиск разрешён и по сетевому кабелю", () => {
    const r = backgroundEligibility({ enabled: true, desktop: true, net: { wifi: false, wired: true, internet: true }, online: true });
    expect(r.ok).toBe(true);
    expect(r.reason).toContain("кабель");
  });
});
