import { describe, expect, it } from "vitest";
import { ALL_CARS, searchCars } from "../src/core/cars";
import { SHELVES, buildShelves, compactCars, shelfCounts } from "../src/core/shelves";
import { DEMO_CODING_DSG } from "../src/core/sim/demoCoding";
import { DEMO_PACKAGES } from "../src/core/sim/demoPackage";

const ctx = { packages: DEMO_PACKAGES.map((pkg) => ({ pkg })), codingPackages: [DEMO_CODING_DSG], appLibrary: [] };

describe("полки машины", () => {
  const golf = searchCars("golf 2010")[0] ?? searchCars("golf")[0];
  it("поиск находит машину по названию", () => {
    expect(golf).toBeTruthy();
    expect(searchCars("gac empow").length).toBeGreaterThan(0);
  });
  it("все шесть полок существуют у любой машины и у каждого пункта есть название, назначение и шаги", () => {
    for (const car of [golf, ALL_CARS[0], searchCars("empow")[0]]) {
      const s = buildShelves(car, ctx);
      expect(Object.keys(s).sort()).toEqual(SHELVES.map((x) => x.id).sort());
      for (const items of Object.values(s)) {
        for (const it of items) {
          expect(it.title).toContain(car.make);
          expect(it.forWhat.length).toBeGreaterThan(5);
          expect(it.inCar.length).toBeGreaterThan(0);
          expect(it.how.length).toBeGreaterThan(0);
          expect(it.target.length).toBeGreaterThan(3);
        }
      }
      expect(shelfCounts(s).length).toBe(6);
    }
  });
  it("у Golf есть демо-прошивка и кодирование, у других марок демо-пакета нет", () => {
    const s = buildShelves(golf, ctx);
    expect(s.firmware.length).toBeGreaterThan(0);
    expect(s.coding.length).toBeGreaterThan(0);
    const emp = buildShelves(searchCars("empow")[0], ctx);
    expect(emp.firmware.length).toBe(0);
    expect(emp.language.length).toBeGreaterThan(0);
    expect(emp.apps.length).toBeGreaterThan(0);
  });
  it("идентификаторы пунктов уникальны на странице машины", () => {
    const all = Object.values(buildShelves(golf, ctx)).flat().map((i) => i.id);
    expect(new Set(all).size).toBe(all.length);
  });
  it("«подходит также» не содержит саму машину", () => {
    const s = buildShelves(golf, ctx);
    for (const it of Object.values(s).flat()) expect(it.fitsAlso.some((t) => t.startsWith(`${golf.make} ${golf.model} (`))).toBe(false);
  });
  it("compactCars сокращает длинный список", () => {
    const out = compactCars(ALL_CARS.slice(0, 20), ALL_CARS[0], 3);
    expect(out.length).toBe(4);
    expect(out[3]).toMatch(/и ещё/);
  });
});

describe("полки для всех машин каталога", () => {
  it("ни у одной машины нет пустых строк и повторяющихся идентификаторов", () => {
    for (const car of ALL_CARS) {
      const all = Object.values(buildShelves(car, ctx)).flat();
      expect(new Set(all.map((i) => i.id)).size).toBe(all.length);
      for (const it of all) {
        for (const line of [it.title, it.forWhat, it.target, ...it.inCar, ...it.how, ...it.fitsAlso]) {
          expect(typeof line).toBe("string");
          expect(line.length).toBeGreaterThan(1);
          expect(line).not.toContain("undefined");
        }
      }
    }
  }, 30_000);
});
