import { describe, expect, it } from "vitest";
import { configNotes, configSummary, isEmptyConfig, sanitizeConfig, suggestFromVin } from "../src/core/carConfig";
import { ALL_CARS } from "../src/core/cars";
import { buildShelves, connectedEcusFor, matchEcuFiles } from "../src/core/shelves";
import { DEMO_CODING_DSG } from "../src/core/sim/demoCoding";
import { DEMO_PACKAGE_V1, DEMO_PACKAGES } from "../src/core/sim/demoPackage";
import { decodeVinOffline } from "../src/core/vin";
import { sanitizeData } from "../src/storage/model";
import type { ScannedEcu } from "../src/core/scanner";

const ecu = (txId: string, sw: string): ScannedEcu => ({ name: "Двигатель", txId, rxId: "7E8", ident: { softwareNumber: sw }, refused: 0 });
const golf = ALL_CARS.find((c) => c.make === "Volkswagen" && c.model === "Golf Mk6")!;

describe("конфигурация машины", () => {
  it("очищает мусор и хранит только допустимое", () => {
    expect(sanitizeConfig({ trim: "x", gearbox: "dct", engine: "  1.4 TSI  ", head: 5 })).toEqual({ gearbox: "dct", engine: "1.4 TSI" });
    expect(isEmptyConfig(sanitizeConfig(null))).toBe(true);
    expect(configSummary({ trim: "base", gearbox: "at" })).toContain("Комплектация: Базовая");
  });
  it("подсказывает замечания по магнитоле, рынку, коробке и двигателю", () => {
    expect(configNotes("apps", { head: "factory" }).join(" ")).toContain("штатную закрытую");
    expect(configNotes("language", { region: "cn" }).join(" ")).toContain("Китайский рынок");
    expect(configNotes("firmware", { gearbox: "dct", engine: "1.4 TSI" }).length).toBe(2);
    expect(configNotes("apps", {}).length).toBe(0);
  });
  it("выбирает данные из VIN-справочника", () => {
    expect(suggestFromVin({ displacementL: 1.5, turbo: "Yes", transmission: "Dual-Clutch Transmission (DCT)", drive: "FWD/Front-Wheel Drive" })).toEqual({ engine: "1.5 Turbo", gearbox: "dct", drive: "fwd" });
    expect(suggestFromVin(null)).toEqual({});
  });
  it("хранилище принимает конфигурации и отбрасывает пустые", () => {
    const d = sanitizeData({ carConfigs: { a: { head: "android" }, b: { head: "nope" }, c: 3 } });
    expect(Object.keys(d.carConfigs)).toEqual(["a"]);
  });
  it("комплектация меняет, какие файлы интерфейса подходят и в каком виде", () => {
    const base = buildShelves(golf, { packages: [], codingPackages: [], appLibrary: [], config: { trim: "base" } });
    const top = buildShelves(golf, { packages: [], codingPackages: [], appLibrary: [], config: { trim: "top" } });
    expect(base.interface.map((i) => i.id).join()).not.toBe(top.interface.map((i) => i.id).join());
    expect(top.interface.some((i) => (i.warnings ?? []).some((w) => w.includes("«Топ»")))).toBe(true);
  });
});

describe("«Что стоит сейчас» и пакеты", () => {
  const ctx = { packages: DEMO_PACKAGES.map((pkg) => ({ pkg })), codingPackages: [DEMO_CODING_DSG] };
  it("пакет подходит блоку только при совпадении номера ПО", () => {
    const ok = matchEcuFiles(ecu("7E0", "1037525811"), ctx.packages, ctx.codingPackages);
    expect(ok.some((m) => m.kind === "firmware" && m.state === "install")).toBe(true);
    const wrong = matchEcuFiles(ecu("7E0", "9999999999"), ctx.packages, ctx.codingPackages);
    expect(wrong.every((m) => m.state === "wrong-software")).toBe(true);
    expect(wrong[0].note).toContain("9999999999");
  });
  it("установленная версия помечается и предлагается обновление", () => {
    const cur = matchEcuFiles(ecu("7E0", "1037525811"), [{ pkg: DEMO_PACKAGE_V1 }], [], [{ ecuTxId: "7E0", packageId: DEMO_PACKAGE_V1.id, version: "1.0.0" }]);
    expect(cur[0].state).toBe("current");
  });
  it("статус прошивки на полке учитывает подключённый блок", () => {
    const s = buildShelves(golf, { ...ctx, appLibrary: [], ecus: [ecu("7E0", "1037525811")] });
    expect(s.firmware[0].statusText).toContain("Подходит вашему блоку");
    const bad = buildShelves(golf, { ...ctx, appLibrary: [], ecus: [ecu("7E0", "123")] });
    expect(bad.firmware[0].statusText).toContain("Не подходит вашему блоку");
  });
  it("подключённая машина находится только на своей странице", () => {
    const other = ALL_CARS.find((c) => c.make === "Toyota")!;
    const scan = { ecus: [ecu("7E0", "1")], vinInfo: { vin: "", valid: true, make: "Volkswagen", modelYear: 2011 } } as never;
    expect(connectedEcusFor(golf, scan)).not.toBeNull();
    expect(connectedEcusFor(other, scan)).toBeNull();
  });
});

describe("VIN китайских машин", () => {
  it("определяет производителя, страну и марки каталога", () => {
    const v = decodeVinOffline("LS5A3DBH5MF000001");
    expect(v.make).toBe("Changan");
    expect(v.country).toBe("Китай");
    expect(v.candidates).toEqual(["Changan"]);
    expect(decodeVinOffline("LGWEF4A55MH000001").candidates).toEqual(["Haval", "Tank"]);
    expect(decodeVinOffline("LVVDB11B5MD000001").candidates).toContain("Chery");
  });
  it("неизвестный китайский код всё равно даёт страну", () => {
    const v = decodeVinOffline("LXXXXXXXXXXXXXXXX".replace(/X/g, "A").slice(0, 17));
    expect(v.country).toBe("Китай");
  });
});

describe("марки каталога для VIN", () => {
  it("кандидаты не пустые и содержат марку каталога", () => {
    expect(decodeVinOffline("WVWZZZ1KZBW123456").candidates).toEqual(["Volkswagen"]);
    expect(decodeVinOffline("WBAFR7C57BC123456").candidates).toEqual(["BMW"]);
    expect(decodeVinOffline("TMBAG7NE5G0123456").candidates).toEqual(["Škoda"]);
    for (const vin of ["JTDKB20U093123456", "KMHD35LH5GU123456", "XTA210930Y2123456", "LGXC16DF7L0123456"]) {
      const c = decodeVinOffline(vin).candidates;
      expect(c?.length).toBeGreaterThan(0);
      expect(c?.every((x) => x.trim().length > 1)).toBe(true);
    }
  });
});
