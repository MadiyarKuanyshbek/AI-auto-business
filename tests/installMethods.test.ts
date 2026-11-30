import { describe, expect, it } from "vitest";
import { installMethodFor } from "../src/core/installMethods";

describe("способы установки по маркам", () => {
  it("для китайских марок есть описание, для неизвестной — общее", () => {
    expect(installMethodFor("BYD").headline).toContain("BYD");
    expect(installMethodFor("Chery").steps.length).toBeGreaterThan(0);
    expect(installMethodFor("Неизвестная").headline).toContain("магнитолы");
  });
});

describe("GAC", () => {
  it("есть в справочнике и со способом обновления", async () => {
    const { searchCars } = await import("../src/core/cars");
    expect(searchCars("gac empow").some((c) => c.make === "GAC" && c.model.includes("Empow"))).toBe(true);
    expect(installMethodFor("GAC").headline).toContain("GAC");
  });
});

describe("официальные порталы обновления мультимедиа", () => {
  it("у Hyundai, Kia и Toyota есть официальные ссылки на обновления", () => {
    for (const make of ["Hyundai", "Kia", "Genesis", "Toyota", "Lexus", "Mazda"]) {
      const m = installMethodFor(make);
      expect(m.confidence).toBe("official");
      expect(m.sources?.[0]?.url.startsWith("https://")).toBe(true);
    }
  });
  it("у Changan есть инструкция производителя по обновлению с U-диска", () => {
    expect(installMethodFor("Changan").sources?.some((s) => s.url.includes("changan.com.cn"))).toBe(true);
  });
});

describe("Ford и BYD", () => {
  it("у Ford есть официальная страница, у BYD есть справочник сообщества с пометкой о неподтверждённых файлах", () => {
    expect(installMethodFor("Ford").sources?.[0]?.url).toContain("ford.com");
    expect(installMethodFor("BYD").sources?.some((s) => s.url.includes("byd-wiki") && s.title.includes("не проверена"))).toBe(true);
  });
});

describe("источники обновлений", () => {
  it("у каждого источника есть https-ссылка и честный статус, файлы сообщества не выдаются за официальные", async () => {
    const { UPDATE_SOURCES } = await import("../src/core/updateSources");
    expect(UPDATE_SOURCES.length).toBeGreaterThan(10);
    for (const s of UPDATE_SOURCES) {
      expect(s.url.startsWith("https://")).toBe(true);
      expect(["file", "portal", "doc", "community"]).toContain(s.status);
    }
    expect(UPDATE_SOURCES.filter((s) => s.status === "file").every((s) => s.size)).toBe(true);
  });
});
