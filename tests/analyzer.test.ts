import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createRequire } from "node:module";
import { describe, expect, it } from "vitest";

const require = createRequire(import.meta.url);
const { analyzeDeep, sniffFormat, readZip, zipSafety } = require("../desktop/analyzer.cjs");
const { makeZip } = require("../desktop/zipwriter.cjs");

const dir = mkdtempSync(join(tmpdir(), "af-an-"));
const put = (name: string, data: Buffer | string) => {
  const p = join(dir, name);
  writeFileSync(p, data);
  return p;
};

describe("анализатор файлов", () => {
  it("OTA-архив: оглавление, метаданные из build.prop, версия из имени, SHA-256, без распаковки на диск", async () => {
    const zip = makeZip([
      { name: "system/build.prop", data: "ro.build.display.id=HU_V2.09.1\nro.product.model=T3L\nro.board.platform=rk3399\nro.build.version.release=10\n", deflate: true },
      { name: "META-INF/com/android/metadata", data: "ota-type=BLOCK\npost-build=vendor/T3L/HU_V2.09.1\npre-device=t3l\n" },
      { name: "META-INF/CERT.RSA", data: "signature-bytes" },
      { name: "boot.img", data: Buffer.alloc(2048, 7) },
    ]);
    const f = put("head_unit_v2.09.1_20250301.zip", zip);
    const r = await analyzeDeep(f, "head_unit_v2.09.1_20250301.zip");
    expect(r.format).toBe("zip");
    expect(r.sha256).toMatch(/^[0-9a-f]{64}$/);
    expect(r.archive.valid).toBe(true);
    expect(r.archive.entries).toBe(4);
    expect(r.metadata.productModel).toBe("T3L");
    expect(r.metadata.chipset).toBe("rk3399");
    expect(r.metadata["ota_post-build"]).toContain("HU_V2.09.1");
    expect(r.metadata.versionFromName).toBe("2.09.1");
    expect(r.metadata.dateFromName).toBe("2025-03-01");
    expect(r.signature.status).toBe("signature-files-present");
    expect(r.flags).toContain("HASH_VERIFIED");
    expect(r.flags).toContain("ARCHIVE_VALID");
    expect(r.flags).toContain("METADATA_VERIFIED");
    // совместимость не заявляется никогда
    expect(r.flags).toContain("COMPATIBILITY_UNKNOWN");
    expect(r.flags).not.toContain("COMPATIBILITY_CONFIRMED");
  });

  it("ZIP Slip распознаётся", async () => {
    const f = put("evil.zip", makeZip([{ name: "../../Windows/evil.txt", data: "x" }, { name: "ok.txt", data: "y" }]));
    const r = await analyzeDeep(f, "evil.zip");
    expect(r.archive.zipSlip).toBe(true);
    expect(r.flags).toContain("CORRUPTED_OR_UNSAFE");
    expect(r.flags).not.toContain("ARCHIVE_VALID");
  });

  it("архивная бомба распознаётся по оглавлению, без распаковки", () => {
    const entries = [{ name: "big.bin", uncomp: 100 * 1024 ** 3, comp: 100 * 1024, encrypted: false }];
    const s = zipSafety(entries, 100 * 1024);
    expect(s.bomb).toBe(true);
  });

  it("обрезанный архив признаётся повреждённым", async () => {
    const zip = makeZip([{ name: "a.bin", data: Buffer.alloc(5000, 1) }]);
    const f = put("cut.zip", zip.subarray(0, zip.length - 30));
    const r = await analyzeDeep(f, "cut.zip");
    expect(r.archive.valid).toBe(false);
    expect(r.flags).toContain("CORRUPTED_OR_UNSAFE");
  });

  it("формат определяется по содержимому, а не по расширению; страница и exe не принимаются за прошивку", async () => {
    const html = put("fw.zip", "<!DOCTYPE html><html><body>Not found</body></html>");
    expect(sniffFormat(html).format).toBe("html");
    const r = await analyzeDeep(html, "fw.zip");
    expect(r.warnings.join(" ")).toContain("веб-страница");
    const exe = put("update.bin", Buffer.concat([Buffer.from("MZ"), Buffer.alloc(200)]));
    const re = await analyzeDeep(exe, "update.bin");
    expect(re.executableFound).toBe(true);
    const pdf = put("m.zip", Buffer.concat([Buffer.from("%PDF-1.7\n"), Buffer.alloc(100)]));
    expect(sniffFormat(pdf).format).toBe("pdf");
  });

  it("читает оглавление zip", () => {
    const f = put("list.zip", makeZip([{ name: "a.txt", data: "1" }, { name: "dir/b.txt", data: "2" }]));
    const z = readZip(f);
    expect(z.ok).toBe(true);
    expect(z.entries.map((e: { name: string }) => e.name)).toEqual(["a.txt", "dir/b.txt"]);
  });
});

describe("пакеты BYD DiLink (метаданные A/B OTA в корне архива)", () => {
  it("версия, внутренний номер сборки, кодовое имя платформы и дата берутся из файла metadata", async () => {
    const zip = makeZip([
      { name: "config", data: "qc+mcu\n" },
      { name: "metadata", data: "ota-type=AB\npost-build=qti/trinket/trinket:10/QKQ1.200816.002/77:user/release-keys\npost-inswver=Di3.0_USER_SIGN_S7161_202211200152_Q2700\npost-outswver=13.1.7.2211200.1\npost-security-patch-level=2020-08-05\npost-timestamp=1668891443\npre-device=trinket\n", deflate: true },
      { name: "update.zip", data: Buffer.alloc(4096, 1) },
    ]);
    const f = put("Di3.0_13.1.7.2211200.1_0.zip", zip);
    const r = await analyzeDeep(f, "Di3.0_13.1.7.2211200.1_0.zip");
    expect(r.metadata.softwareVersion).toBe("13.1.7.2211200.1");
    expect(r.metadata.internalBuild).toBe("Di3.0_USER_SIGN_S7161_202211200152_Q2700");
    expect(r.metadata.chipset).toBe("trinket");
    expect(r.metadata.buildDate).toBe("2022-11-19");
    expect(r.flags).toContain("METADATA_VERIFIED");
  });
});
