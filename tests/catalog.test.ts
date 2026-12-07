import { describe, expect, it } from "vitest";
import { ALL_CARS, ALL_MAKES, matchScannedCar, searchCars } from "../src/core/cars";
import { decodeVinOffline, looksLikeVin } from "../src/core/vin";
import { carLabel } from "../src/core/shelves";

describe("каталог машин для вкладки поиска файлов", () => {
  it("идентификаторы и годы корректны", () => {
    const ids = new Set<string>();
    for (const c of ALL_CARS) {
      expect(ids.has(c.id)).toBe(false);
      ids.add(c.id);
      expect(c.make.length).toBeGreaterThan(0);
      expect(c.model.length).toBeGreaterThan(0);
      expect(c.from).toBeGreaterThan(1949);
      if (c.to !== null) expect(c.to).toBeGreaterThanOrEqual(c.from);
    }
  });
  it("каждая машина находится по «марка модель» и по одному названию модели", () => {
    for (const c of ALL_CARS) {
      expect(searchCars(`${c.make} ${c.model}`, 400).some((x) => x.id === c.id), `${c.make} ${c.model}`).toBe(true);
      expect(searchCars(c.model, 400).some((x) => x.id === c.id), c.model).toBe(true);
    }
  }, 60_000);
  it("каждая марка находится и показывает все свои модели", () => {
    for (const m of ALL_MAKES) {
      const own = ALL_CARS.filter((c) => c.make === m);
      const found = searchCars(m, 400);
      for (const c of own) expect(found.some((x) => x.id === c.id), `${m} → ${c.model}`).toBe(true);
    }
  });
  it("названия под машину различаются, даже если у модели несколько поколений", () => {
    const labels = ALL_CARS.map(carLabel);
    expect(new Set(labels).size).toBe(labels.length);
  });
  it("числа в названии модели не путаются с годом", () => {
    expect(searchCars("peugeot 2008", 20).some((c) => c.model === "2008")).toBe(true);
    expect(searchCars("2008", 20).some((c) => c.model === "2008")).toBe(true);
    expect(searchCars("camry 2019", 20).every((c) => c.from <= 2019 && (c.to ?? 2026) >= 2019)).toBe(true);
  });
  it("VIN определяет марку и год и подбирает машины каталога", () => {
    const v = decodeVinOffline("WVWZZZ1KZBW123456");
    expect(v.make).toBe("Volkswagen");
    expect(v.modelYear).toBe(2011);
    expect(matchScannedCar(v.make, undefined, v.modelYear).some((c) => c.model === "Golf Mk6")).toBe(true);
  });
  it("название машины из 17 знаков не принимается за VIN", () => {
    for (const c of ALL_CARS) expect(looksLikeVin(`${c.make} ${c.model}`), `${c.make} ${c.model}`).toBe(false);
    expect(looksLikeVin("WVWZZZ1KZBW123456")).toBe(true);
    expect(looksLikeVin(" wvwzzz1kzbw123456 ")).toBe(true);
    expect(looksLikeVin("Toyota Corolla E170")).toBe(false);
  });
});

import { ALL_CARS as CARS_FOR_ORIGIN } from "../src/core/cars";
import { ORIGIN_OF, groupByOrigin, makeFirmwareStatus } from "../src/core/origin";

describe("страны марок", () => {
  it("у каждой марки каталога есть страна, китайские идут первыми", () => {
    const makes = [...new Set(CARS_FOR_ORIGIN.map((c) => c.make))];
    expect(makes.filter((m) => !ORIGIN_OF[m])).toEqual([]);
    const groups = groupByOrigin();
    expect(groups[0].origin).toBe("Китай");
    expect(groups.reduce((a, g) => a + g.cars, 0)).toBe(CARS_FOR_ORIGIN.length);
  });
  it("статус обновлений по марке честный: у Hyundai найден портал, у Lifan пока ничего", () => {
    expect(makeFirmwareStatus("Hyundai").status).toBe("portal");
    expect(makeFirmwareStatus("Lifan").status).toBe("none");
    expect(makeFirmwareStatus("Haval").status).not.toBe("none");
  });
});
