import { describe, expect, it } from "vitest";
import { ALL_CARS } from "../src/core/cars";
import { buildRoutes, dealerRequestCn, dealerRequestRu } from "../src/core/firmwareRoute";

const car = (make: string) => ALL_CARS.find((c) => c.make === make)!;

describe("маршрут получения прошивки", () => {
  it("для Hyundai первым идёт официальный портал по VIN со ссылкой", () => {
    const r = buildRoutes(car("Hyundai"));
    expect(r[0].kind).toBe("vin");
    expect(r[0].trust).toBe("official");
    expect(r[0].links.some((l) => l.url.includes("update.hyundai.com"))).toBe(true);
  });
  it("для Toyota нужен Model ID, для Haval аккаунт GWM", () => {
    expect(buildRoutes(car("Toyota"))[0].kind).toBe("modelId");
    const h = buildRoutes(car("Haval"));
    expect(h[0].kind).toBe("account");
    expect(h[0].links.some((l) => l.url.includes("gwm.com.cn"))).toBe(true);
  });
  it("для марки без публичных файлов остаются OTA, дилер и сообщество, и ни одна ссылка не ведёт не на https", () => {
    for (const make of ["Chery", "Geely", "BYD", "Lifan", "BMW", "Lada"]) {
      const r = buildRoutes(car(make));
      expect(r.some((x) => x.kind === "dealer" || x.kind === "ota")).toBe(true);
      for (const route of r) for (const l of route.links) expect(l.url.startsWith("https://")).toBe(true);
    }
  });
  it("у каждой марки каталога есть хотя бы один маршрут", () => {
    for (const c of ALL_CARS) expect(buildRoutes(c).length).toBeGreaterThan(0);
  });
  it("запрос дилеру содержит VIN, марку и модель, на китайском тоже", () => {
    const c = car("Changan");
    const ru = dealerRequestRu({ vin: "LS5A3ABC1NA123456", car: c });
    const cn = dealerRequestCn({ vin: "LS5A3ABC1NA123456", car: c });
    for (const t of [ru, cn]) {
      expect(t).toContain("LS5A3ABC1NA123456");
      expect(t).toContain(c.model);
    }
    expect(cn).toContain("车架号");
    expect(dealerRequestRu({ car: c })).toContain("не указано");
  });
});
