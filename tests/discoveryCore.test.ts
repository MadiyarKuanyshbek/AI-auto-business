import { createRequire } from "node:module";
import { describe, expect, it } from "vitest";

const require = createRequire(import.meta.url);
const core = require("../desktop/discovery-core.cjs");
const registry = require("../desktop/registry.json");

const makeInfo = (make: string) => registry.makes.find((m: { make: string }) => m.make === make);
const carOf = (make: string, model: string) => makeInfo(make).cars.find((c: { model: string }) => c.model === model);

describe("стратегии поиска", () => {
  it("для китайской модели есть английские, русские и китайские запросы из ТЗ", () => {
    const info = makeInfo("Changan");
    const car = { make: "Changan", ...carOf("Changan", "CS55 Plus") };
    const s = core.strategiesFor(info, car);
    const queries = s.map((x: { query: string }) => x.query);
    for (const part of ["firmware", "head unit firmware", "infotainment update", "multimedia software", "full firmware", "factory firmware", "update package", "OTA firmware", "system image", "language package", "navigation update", "update.zip"]) {
      expect(queries.some((q: string) => q === `Changan CS55 Plus ${part}`)).toBe(true);
    }
    expect(s.some((x: { lang: string }) => x.lang === "ru")).toBe(true);
    expect(s.filter((x: { lang: string }) => x.lang === "zh").length).toBeGreaterThanOrEqual(5);
    expect(queries.some((q: string) => q.includes("长安"))).toBe(true);
    expect(queries.some((q: string) => q.includes("inCall"))).toBe(true);
    expect(s.some((x: { provider: string }) => x.provider === "github")).toBe(true);
    // идентификаторы уникальны
    expect(new Set(s.map((x: { id: string }) => x.id)).size).toBe(s.length);
  });
  it("для иномарки китайских запросов нет, продуктивные домены добавляют site-запросы", () => {
    const car = { make: "Hyundai", ...carOf("Hyundai", registry.makes.find((m: { make: string }) => m.make === "Hyundai").cars[0].model) };
    const s = core.strategiesFor(makeInfo("Hyundai"), car, { productiveDomains: ["example.org"] });
    expect(s.some((x: { lang: string }) => x.lang === "zh")).toBe(false);
    expect(s.some((x: { id: string }) => x.id === "site:example.org")).toBe(true);
  });
});

describe("задержки и расписание", () => {
  it("экспоненциальная задержка растёт и ограничена", () => {
    expect(core.backoffMs(1)).toBe(60_000);
    expect(core.backoffMs(2)).toBe(120_000);
    expect(core.backoffMs(3)).toBe(240_000);
    expect(core.backoffMs(30)).toBe(6 * 3600_000);
  });
  it("повторная проверка исчерпанной модели: 7, 14, затем 30 дней", () => {
    expect(core.recheckDelayMs(0)).toBe(7 * 86400_000);
    expect(core.recheckDelayMs(1)).toBe(14 * 86400_000);
    expect(core.recheckDelayMs(5)).toBe(30 * 86400_000);
  });
});

describe("ссылки и статусы", () => {
  it("тип ссылки определяется по расширению; исполняемые блокируются", () => {
    expect(core.kindOfUrl("https://x.org/a/update.zip")).toBe("file");
    expect(core.kindOfUrl("https://x.org/a/manual.pdf")).toBe("doc");
    expect(core.kindOfUrl("https://x.org/a/page.html")).toBe("page");
    expect(core.kindOfUrl("https://x.org/setup.exe")).toBe("blocked");
  });
  it("инструкция не становится прошивкой, страница остаётся источником", () => {
    expect(core.deriveStatus({ kind: "doc" })).toBe("DOCUMENTATION_ONLY");
    expect(core.deriveStatus({ kind: "page" })).toBe("SOURCE_ONLY");
  });
  it("статус файла идёт по стадиям и не смешивается с официальностью и совместимостью", () => {
    expect(core.deriveStatus({ kind: "file" })).toBe("DISCOVERED");
    expect(core.deriveStatus({ kind: "file", probe: { available: true } })).toBe("DOWNLOAD_AVAILABLE");
    expect(core.deriveStatus({ kind: "file", downloaded: true, flags: [] })).toBe("DOWNLOADED");
    expect(core.deriveStatus({ kind: "file", downloaded: true, flags: ["HASH_VERIFIED", "ARCHIVE_VALID"] })).toBe("ARCHIVE_VALID");
    expect(core.deriveStatus({ kind: "file", downloaded: true, flags: ["HASH_VERIFIED", "ARCHIVE_VALID", "METADATA_VERIFIED"] })).toBe("METADATA_VERIFIED");
    expect(core.deriveStatus({ kind: "file", downloaded: true, corrupted: true })).toBe("CORRUPTED");
    expect(core.deriveStatus({ kind: "file", duplicateOf: "k" })).toBe("DUPLICATE");
    const flags = core.extraFlags({ kind: "file", downloaded: true, trust: "official", flags: ["HASH_VERIFIED"] });
    expect(flags).toContain("OFFICIAL_SOURCE");
    expect(flags).toContain("COMPATIBILITY_UNKNOWN");
    expect(flags).not.toContain("COMPATIBILITY_CONFIRMED");
  });
  it("без публичных файлов модель получает NO_PUBLIC_FILE_FOUND только после всех стратегий", () => {
    const plan = { carId: "x", done: { a: { at: 1 }, b: { at: 1 } } };
    expect(core.modelState(plan, ["a", "b", "c"], []).state).toBe("searching");
    expect(core.modelState(plan, ["a", "b"], []).status).toBe("NO_PUBLIC_FILE_FOUND");
    expect(core.modelState(plan, ["a", "b"], [{ carId: "x", kind: "file" }]).status).toBeNull();
  });
  it("адрес нормализуется для дедупликации, trust определяется по спискам", () => {
    expect(core.normalizeUrl("https://Example.org/a.zip?utm_source=x#f")).toBe("https://example.org/a.zip");
    expect(core.trustOf("https://update.kia.com/EU/RU/home", registry.trust).level).toBe("official");
    expect(core.trustOf("http://update.kia.com/", registry.trust).level).toBe("unknown");
    expect(core.trustOf("https://mega.nz/file/x", registry.trust).level).toBe("filehost");
  });
  it("robots.txt запрещает путь", () => {
    expect(core.robotsDisallows("User-agent: *\nDisallow: /private", "/private/x")).toBe(true);
    expect(core.robotsDisallows("User-agent: *\nDisallow: /private", "/public/x")).toBe(false);
    expect(core.robotsDisallows("User-agent: bot\nDisallow: /", "/x")).toBe(false);
  });
  it("реестр: все марки из списка ТЗ присутствуют", () => {
    const need = ["BYD", "Changan", "Chery", "DongFeng", "Exeed", "FAW", "Foton", "GAC", "Geely", "Great Wall", "Haval", "Hongqi", "JAC", "Jetour", "Kaiyi", "Li", "Lifan", "Omoda", "Tank", "Zeekr", "Lada", "UAZ", "GAZ", "Toyota", "Volkswagen", "Hyundai", "Kia"];
    const have = new Set(registry.makes.map((m: { make: string }) => m.make));
    for (const m of need) expect(have.has(m)).toBe(true);
  });
});

describe("фильтр релевантности (короткие и двусмысленные названия)", () => {
  const rel = (make: string, model: string, title: string, url = "") => core.isRelevant({ title, url, snippet: "" }, makeInfo(make), { make, ...carOf(make, model) });
  it("марка «Li» не находится внутри любого слова", () => {
    expect(rel("Li", "L9", "firmware list for all products")).toBe(false);
  });
  it("посторонние прошивки (швейные машины, чужие репозитории) отклоняются", () => {
    expect(rel("Bestune", "B70", "b70_v14.55.zip", "https://www.bernette.com/b70")).toBe(false);
    expect(rel("Geometry", "A", "sticky-os.bin", "https://github.com/x/sticky-os")).toBe(false);
  });
  it("настоящие совпадения проходят", () => {
    expect(rel("Chery", "Tiggo 7 Pro", "Chery Tiggo 7 Pro head unit firmware")).toBe(true);
    expect(rel("Haval", "Jolion", "Прошивка ГУ Haval Jolion")).toBe(true);
  });
});

describe("архив без прошивки", () => {
  it("пресс-архив с картинками и таблицей не считается прошивкой", () => {
    expect(core.isMediaOnly(["media/", "media/contents.xlsx", "media/Images/img_1.jpg"])).toBe(true);
    expect(core.isMediaOnly(["update.zip", "readme.txt"])).toBe(false);
    expect(core.isMediaOnly([])).toBe(false);
  });
});
