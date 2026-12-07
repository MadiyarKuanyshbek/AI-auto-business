import { createRequire } from "node:module";
import { describe, expect, it } from "vitest";

const require = createRequire(import.meta.url);
const core = require("../desktop/discovery-core.cjs");
const gp = require("../desktop/ghpackage.cjs");
const byd = require("../desktop/collections/byd.json");
const gwm = require("../desktop/collections/gwm.json");

describe("строгие метки проверки", () => {
  it("ссылка без файла: FILE_LINK_FOUND и COMPATIBILITY_UNKNOWN, слова VERIFIED нет", () => {
    const l = core.strictLabels({ kind: "file", downloaded: false, directUrl: "https://x/y.zip" });
    expect(l).toEqual(["FILE_LINK_FOUND", "COMMUNITY_SOURCE", "COMPATIBILITY_UNKNOWN"]);
    expect(l.join(" ")).not.toMatch(/VERIFIED/);
  });
  it("скачанный файл: HASH_MATCHED только при совпадении с опубликованным значением", () => {
    const base = { kind: "file", downloaded: true, archiveValidation: "valid", flags: ["METADATA_VERIFIED"] };
    expect(core.strictLabels({ ...base, sha256: "ab", hashMatched: false })).toEqual(["BINARY_DOWNLOADED", "HASH_CALCULATED", "ARCHIVE_VALID", "METADATA_EXTRACTED", "COMMUNITY_SOURCE", "COMPATIBILITY_UNKNOWN"]);
    expect(core.strictLabels({ ...base, hashMatched: true })).toContain("HASH_MATCHED");
  });
  it("страницы и документы не называются файлами", () => {
    expect(core.strictLabels({ kind: "page", trust: "official" })).toEqual(["SOURCE_ONLY", "OFFICIAL_SOURCE"]);
    expect(core.strictLabels({ kind: "doc" })).toEqual(["DOCUMENTATION_ONLY", "COMMUNITY_SOURCE"]);
  });
  it("доказанная несовместимость выводится отдельно", () => {
    expect(core.strictLabels({ kind: "file", downloaded: true, incompatible: true })).toContain("INCOMPATIBLE");
  });
});

describe("многотомные пакеты GitHub", () => {
  const tree = [
    { path: "Di3/x/a.zip.7z.002", size: 5 },
    { path: "Di3/x/a.zip.7z.001", size: 10 },
    { path: "Di3/x/a.zip.7z.003", size: 1 },
    { path: "Di3/x/b.zip.7z.001", size: 7 },
    { path: "Di3/x/a.zip.txt", size: 1 },
  ];
  it("тома выбираются по имени и сортируются по номеру", () => {
    const p = gp.partsOf(tree, "Di3/x/a.zip");
    expect(p.map((x: { path: string }) => x.path.slice(-3))).toEqual(["001", "002", "003"]);
    expect(gp.partsOf(tree, "Di3/x/zzz.zip")).toEqual([]);
  });
  it("манифест в UTF-16LE читается, хэш ищется по имени файла без учёта регистра", () => {
    const text = "SHA256          A51AACAD354F0BF37213321DA094AC11A6D76CDAB7EFCD8CC9DA517642F5CC63       batch1\\x\\Di3.0_13.1.7.2211200.1_0.zip   \r\n";
    const buf = Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(text, "utf16le")]);
    const decoded = gp.decodeText(buf);
    const man = gp.parseManifest(decoded);
    expect(man).toHaveLength(1);
    expect(gp.hashesFor(man, "di3.0_13.1.7.2211200.1_0.ZIP")).toEqual(["a51aacad354f0bf37213321da094ac11a6d76cdab7efcd8cc9da517642f5cc63"]);
  });
});

describe("коллекции", () => {
  it("пять пакетов BYD из задания есть в каталоге с реальными путями и опубликованными SHA-256", () => {
    const want: Record<string, string> = {
      "Di3.0_13.1.7.2211200.1_0.zip": "d44cf5761c4b4a2bb7facee07bad10e6427a364f91d12ea96d2ac6a52d04a1ed",
      "Di3.0_13.1.22.2212160.1_0.zip": "bebf018c54e8a394c310c86a5e43145968da555c8945edd2f79a4595fd10baf0",
      "Di5.0_23.1.2.2209151.1.23.2.2.2209151.2.zip": "581f346780bc968f3da43e7ced51ee33735b99fa488b6c8e05e2ff3f9e96deff",
      "Di5.0_23.1.2.2209156.1.23.2.2.2209152.2.zip": "ce585c21dba8852d0dc621e41c3152f2fef8771fe053a40bc410980aed0fcf05",
    };
    for (const [name, sha] of Object.entries(want)) {
      const p = byd.packages.find((x: { fileName: string }) => x.fileName === name);
      expect(p, name).toBeTruthy();
      expect(p.multipart).toBe(true);
      expect(p.parts).toBeGreaterThan(10);
      expect(p.publishedSha256).toContain(sha);
    }
    const atto = byd.packages.find((x: { fileName: string }) => x.fileName === "Di3.0_13.1.32.2212081.1_0.zip");
    expect(atto.repo).toBe("BYDcar/BYDGlobalFactoryImages1");
    expect(atto.publishedSha256).toEqual([]); // независимого значения нет: так и показываем
  });
  it("платные сторонние прошивки GWM Club только ссылки, не скачиваются", () => {
    const paid = gwm.packages.filter((p: { policy: string }) => p.policy === "paid");
    expect(paid.length).toBeGreaterThan(0);
    expect(gwm.packages.filter((p: { policy: string; name: string }) => p.policy === "free" && /stock|4013|4006|20240805/.test(p.name)).length).toBeGreaterThan(0);
  });
});

describe("проверка RAR/7z через 7-Zip (без распаковки на диск)", () => {
  const a7z = require("../desktop/archive7z.cjs");
  const sevenZ = gp.find7z();
  it.skipIf(!sevenZ)("целый архив проходит тест, повреждённый — нет", async () => {
    const { mkdtempSync, writeFileSync, readFileSync } = require("node:fs");
    const { join } = require("node:path");
    const { tmpdir } = require("node:os");
    const { execFileSync } = require("node:child_process");
    const dir = mkdtempSync(join(tmpdir(), "af-7z-"));
    writeFileSync(join(dir, "update.img"), Buffer.alloc(200_000, 7));
    const arc = join(dir, "pkg.7z");
    execFileSync(sevenZ, ["a", arc, join(dir, "update.img")], { stdio: "ignore" });
    const ok = await a7z.verify(arc);
    expect(ok.checked).toBe(true);
    expect(ok.valid).toBe(true);
    expect(ok.listing).toContain("update.img");
    const buf = readFileSync(arc);
    for (let i = 40; i < buf.length - 40; i += 7) buf[i] ^= 0xff;
    const bad = join(dir, "bad.7z");
    writeFileSync(bad, buf);
    const r = await a7z.verify(bad);
    expect(r.valid).toBe(false);
  });
});

describe("проверка на вирусы и сбор ссылок", () => {
  const malware = require("../desktop/malware.cjs");
  const harvest = require("../desktop/harvest.cjs");
  it("исполняемые файлы Windows и двойные расширения внутри архива отмечаются", () => {
    const r = malware.inspectListing(["system/build.prop", "tools/flash.exe", "update.zip.exe", "payload.bin"]);
    expect(r.winExecCount).toBe(2);
    expect(r.doubleExt).toEqual(["update.zip.exe"]);
    expect(malware.inspectListing(["payload.bin", "META-INF/CERT.RSA"]).winExecCount).toBe(0);
  });
  it("метки антивируса: чисто, удалён заражённый, подозрительно", () => {
    expect(core.strictLabels({ kind: "file", downloaded: true, malware: { verdict: "clean" } })).toContain("MALWARE_SCAN_CLEAN");
    expect(core.strictLabels({ kind: "file", downloaded: true, malware: { verdict: "malware" } })).toContain("MALWARE_ISOLATED");
    expect(core.strictLabels({ kind: "file", downloaded: true, malware: { verdict: "malware" }, treatment: { cleanedPath: "x.cleaned.zip" } })).toContain("MALWARE_ISOLATED_CLEANED_COPY");
    expect(core.strictLabels({ kind: "file", downloaded: true, malware: { verdict: "suspicious" } })).toContain("SUSPICIOUS_CONTENT");
  });
  it("сбор ссылок: страницы сообществ, марка из заголовка drive2, тип и платность файла", () => {
    expect(harvest.isCommunityPage("https://www.drive2.ru/l/123/")).toBe(true);
    expect(harvest.isCommunityPage("https://example.com/x")).toBe(false);
    expect(harvest.carFromTitle("Прошивка ГУ 11.55 fw — Haval Jolion бензин, 1,5 л, 2025 года")).toEqual({ make: "Haval", model: "Jolion" });
    expect(harvest.typeOf("chery_update.rar")).toBe("Head Unit / IVI OS");
    expect(harvest.typeOf("Buttons+remapper.apk")).toBe("Application Package");
    expect(harvest.typeOf("TurboDog.rar")).toBe("Navigation / Maps");
    expect(harvest.policy("tank_premium_lite.zip")).toBe("paid");
    expect(harvest.policy("4013_stock.zip")).toBe("free");
  });
});

describe("что оставляем для работы с прошивками", () => {
  const need = (o: Record<string, unknown>) => core.firmwareNeed(o).keep;
  it("прошивки, голос, карты, русификация и программы прошивки остаются", () => {
    expect(need({ fileName: "v5.9.zip", firmwareType: "Head Unit / IVI OS", report: { archive: { listing: ["IncallUpgrade/HuOS/update.zip"] } } })).toBe(true);
    expect(need({ fileName: "Cerence.rar", firmwareType: "Voice Package" })).toBe(true);
    expect(need({ fileName: "TurboDog.rar", firmwareType: "Navigation / Maps" })).toBe(true);
    expect(need({ fileName: "WwR_2.51_Rus.zip", firmwareType: "Language Package" })).toBe(true);
    expect(need({ fileName: "SP_Flash_Tool_2228.zip", firmwareType: "Head Unit / IVI OS" })).toBe(true);
  });
  it("приложения, сборники APK, анимации, пресс-архивы и утилиты взлома убираются", () => {
    expect(need({ fileName: "RuStore.apk", firmwareType: "Application Package" })).toBe(false);
    expect(need({ fileName: "Джо.zip", firmwareType: "Head Unit / IVI OS", report: { archive: { listing: ["a/x.apk", "a/y.apk"] } } })).toBe(false);
    expect(need({ fileName: "bootanimation.zip", firmwareType: "Head Unit / IVI OS", report: { archive: { listing: ["part0/1.png", "desc.txt"] } } })).toBe(false);
    expect(need({ fileName: "hack_cs75p.rar", firmwareType: "Service tool (не прошивка)" })).toBe(false);
    expect(need({ fileName: "press.zip", kind: "doc" })).toBe(false);
  });
});

describe("лаборатория прошивок", () => {
  const lab = require("../desktop/fwlab.cjs");
  it("метки сортировки по паспорту прошивки", () => {
    const t = core.labTags({ android: "9", signing: "test-keys", apps: 80, features: { carplay: ["CarPlay"], androidAuto: ["AndroidAuto"], installer: ["PackageInstaller"] } });
    expect(t).toEqual(expect.arrayContaining(["Android 9", "Есть CarPlay", "Есть Android Auto", "Есть установщик приложений", "Подпись test-keys (доработка возможна)"]));
    expect(core.labTags({ android: "10", signing: "release-keys", apps: 166, features: { hicar: ["HiCar"] }, hasVbmeta: true })).toEqual(expect.arrayContaining(["Есть HiCar", "Нет CarPlay и Android Auto", "Подпись release-keys (заводская)", "Проверка загрузки (vbmeta)"]));
  });
  it("разделы из заголовка A/B OTA payload.bin", () => {
    const { mkdtempSync, writeFileSync } = require("node:fs");
    const { join } = require("node:path");
    const { tmpdir } = require("node:os");
    const str = (no: number, s: string) => Buffer.concat([Buffer.from([(no << 3) | 2, s.length]), Buffer.from(s)]);
    const msg = (no: number, b: Buffer) => Buffer.concat([Buffer.from([(no << 3) | 2, b.length]), b]);
    const part = (name: string) => msg(13, Buffer.concat([str(1, name), msg(7, Buffer.from([(1 << 3) | 0, 0x80, 0x20]))]));
    const manifest = Buffer.concat([part("system"), part("vendor")]);
    const head = Buffer.alloc(24);
    head.write("CrAU", 0, "latin1");
    head.writeBigUInt64BE(2n, 4);
    head.writeBigUInt64BE(BigInt(manifest.length), 12);
    head.writeUInt32BE(0, 20);
    const f = join(mkdtempSync(join(tmpdir(), "af-pl-")), "payload.bin");
    writeFileSync(f, Buffer.concat([head, manifest]));
    const r = lab.payloadPartitions(f);
    expect(r.parts.map((p: { name: string }) => p.name)).toEqual(["system", "vendor"]);
    expect(r.parts[0].size).toBe(4096);
  });
  it("свойства сборки из build.prop", () => {
    expect(lab.parseProps("ro.build.tags=test-keys\n# comment\nro.product.brand=APTIV")).toEqual({ "ro.build.tags": "test-keys", "ro.product.brand": "APTIV" });
  });
});

describe("мастер установки и гарантия", () => {
  const pf = require("../desktop/platforms.cjs");
  const rec = (fileName: string, listing: string[]) => ({ fileName, report: { archive: { listing } } });
  it("платформа определяется по содержимому пакета", () => {
    expect(pf.detect(rec("tank4006.zip", ["CHWM_V3/Image/GWM_V3_App_USB.bin", "system/system.img"])).id).toBe("gwm-v3");
    expect(pf.detect(rec("v5.9.zip", ["IncallUpgrade/HuOs/update.zip", "IncallUpgrade/HuMcu/McuAppUpdate.img"])).id).toBe("changan-incall");
    expect(pf.detect(rec("Di3.0_13.1.7.2211200.1_0.zip", ["update.zip", "mcu_13_2_1.xcd"])).id).toBe("byd-dilink");
    expect(pf.detect(rec("G7PH_T22_INT_SOP4_FULL_4490_240326_R.zip", ["soc.zip", "mcu.zip", "dsp.zip"])).id).toBe("exeed-rx-t22");
    expect(pf.detect(rec("chery_update.rar", ["chery_update/9la_m36t2i_update_dmc_703000641AA_008151-008151.zip"])).id).toBe("exeed-dmc");
    expect(pf.detect(rec("random.zip", ["a.txt"]))).toBeNull();
  });
  it("флешка проверяется по файловой системе, объёму и месту", () => {
    const gwm = pf.PLATFORMS.find((p: { id: string }) => p.id === "gwm-v3");
    expect(pf.checkDrive(gwm, { fs: "NTFS", size: 16e9, free: 15e9 }, 5e9)[0]).toMatch(/FAT32/);
    expect(pf.checkDrive(gwm, { fs: "FAT32", size: 64e9, free: 60e9 }, 5e9)[0]).toMatch(/Объём/);
    expect(pf.checkDrive(gwm, { fs: "FAT32", size: 16e9, free: 2e9 }, 5e9)[0]).toMatch(/Мало места/);
    expect(pf.checkDrive(gwm, { fs: "FAT32", size: 16e9, free: 15e9 }, 5e9)).toEqual([]);
  });
  it("для машин на гарантии: заводские прошивки отличаются от изменённых", () => {
    expect(core.warrantyClass({ fileName: "tank4006.zip", firmwareName: "TANK 300 сток (заводская) 4006" })).toBe("official");
    expect(core.warrantyClass({ fileName: "tank_4006_v.1.0.0.zip", firmwareName: "TANK 300 «Бесплатная» сторонняя 4006 v1.0.0" })).toBe("modified");
    expect(core.warrantyClass({ fileName: "G7PH_T22_INT_SOP4_FULL_4490_240326_R.zip" })).toBe("official");
    expect(core.warrantyClass({ fileName: "ChanganModRU 2.2.rar" })).toBe("modified");
  });
});

describe("оглавление ZIP по сети до скачивания", () => {
  it("читается по запросам Range без загрузки всего файла", async () => {
    const http = require("node:http");
    const yd = require("../desktop/yadisk.cjs");
    const { makeZip } = require("../desktop/zipwriter.cjs");
    const zip: Buffer = makeZip([{ name: "IncallUpgrade/HuOs/update.zip", data: Buffer.alloc(50000, 1) }, { name: "IncallUpgrade/HuMcu/McuAppUpdate.img", data: Buffer.alloc(1000, 2) }]);
    let served = 0;
    const srv = http.createServer((req: { headers: { range?: string } }, res: { writeHead: (c: number, h: Record<string, string | number>) => void; end: (b?: Buffer) => void }) => {
      const m = /bytes=(\d+)-(\d+)/.exec(req.headers.range || "");
      if (!m) return res.end(zip);
      const part = zip.subarray(Number(m[1]), Number(m[2]) + 1);
      served += part.length;
      res.writeHead(206, { "Content-Length": part.length });
      res.end(part);
    });
    await new Promise((r) => srv.listen(0, "127.0.0.1", r));
    const url = `http://127.0.0.1:${srv.address().port}/fw.zip`;
    const names = await yd.remoteZipListing(url, zip.length);
    srv.close();
    expect(names).toEqual(["IncallUpgrade/HuOs/update.zip", "IncallUpgrade/HuMcu/McuAppUpdate.img"]);
    expect(core.firmwareNeed({ fileName: "fw.zip", firmwareType: "Unknown", report: { archive: { listing: names } } }).keep).toBe(true);
    expect(core.firmwareNeed({ fileName: "Приложения.rar", firmwareType: "Head Unit / IVI OS" }).keep).toBe(false);
  });
});

describe("Geely Emgrand SS11 (IHU718P)", () => {
  const pf = require("../desktop/platforms.cjs");
  it("платформа определяется, мастер — прошивка с компьютера через SP Flash Tool", () => {
    const p = pf.detect({ fileName: "IHU718P-AYH.rar", report: { archive: { listing: ["IHU718P-AYH/MT6771_Android_scatter.txt", "IHU718P-AYH/boot.img", "IHU718P-AYH/system.img"] } } });
    expect(p.id).toBe("geely-ihu718p-mtk");
    expect(p.layout).toBe("pc-folder");
    expect(p.steps.join(" ")).toMatch(/preloader/);
    expect(core.warrantyClass({ fileName: "IHU718P-AYH.rar", firmwareType: "Head Unit / IVI OS (модифицированная)" })).toBe("modified");
  });
  it("инструменты прошивки MediaTek сохраняются", () => {
    expect(core.firmwareNeed({ fileName: "MTKAuthBypassToolV11.exe", firmwareType: "Flash tool" }).keep).toBe(true);
    expect(core.firmwareNeed({ fileName: "UsbDk_1.0.22_x64.msi", firmwareType: "Flash tool" }).keep).toBe(true);
  });
});

describe("резервные копии систем и наборы утилит", () => {
  it("копия системы сохраняется, набор приложений и утилит — нет", () => {
    expect(core.firmwareNeed({ fileName: "backup system CS55plus.rar", firmwareType: "Head Unit / IVI OS", report: { archive: { listing: ["system/app/Launcher/Launcher.apk", "system/build.prop", "system/framework/framework.jar"] } } }).keep).toBe(true);
    expect(core.firmwareNeed({ fileName: "SpecForBAICu5Plus.rar", firmwareType: "Head Unit / IVI OS", report: { archive: { listing: ["Spec/apk/AutoKit.apk", "Spec/PC/ch3.8/adb.exe", "Spec/PC/ch3.8/system/app/Total/Total.apk"] } } }).keep).toBe(false);
  });
});

describe("телематика и общие утилиты не собираются", () => {
  it("T-Box и программы для ПК отсеиваются, прошивка ГУ Voyah остаётся", () => {
    expect(core.firmwareNeed({ fileName: "t-box rooted.zip", firmwareType: "Head Unit / IVI OS" }).keep).toBe(false);
    expect(core.firmwareNeed({ fileName: "T-BOX_H97A3630812BF.zip", firmwareType: "Head Unit / IVI OS" }).keep).toBe(false);
    expect(core.firmwareNeed({ fileName: "putty-0.73-ru-17-portable.zip", firmwareType: "Head Unit / IVI OS" }).keep).toBe(false);
    expect(core.firmwareNeed({ fileName: "upgrade_dreamer.zip", firmwareType: "Head Unit / IVI OS" }).keep).toBe(true);
  });
});
