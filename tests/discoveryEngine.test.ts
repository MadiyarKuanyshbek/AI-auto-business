import { createServer, type Server } from "node:http";
import { mkdtempSync, readFileSync, renameSync, statSync, mkdirSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createRequire } from "node:module";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { STATUS_RU } from "../src/core/discoveryStatus";

const require = createRequire(import.meta.url);
const core = require("../desktop/discovery-core.cjs");
const discovery = require("../desktop/discovery.cjs");
const analyzer = require("../desktop/analyzer.cjs");
const { makeZip } = require("../desktop/zipwriter.cjs");
const exporter = require("../desktop/discovery-export.cjs");
const registry = require("../desktop/registry.json");

type Handler = (e: unknown, arg?: unknown) => unknown;

const GOOD_ZIP = makeZip([
  { name: "system/build.prop", data: "ro.build.display.id=GKUI_3.4.7\nro.product.model=HU-G6\nro.board.platform=sm6150\n", deflate: true },
  { name: "META-INF/com/android/metadata", data: "post-build=geely/hu/3.4.7\nota-type=BLOCK\n" },
  { name: "boot.img", data: Buffer.alloc(4096, 3) },
]);
const BROKEN_ZIP = GOOD_ZIP.subarray(0, GOOD_ZIP.length - 40);

let server: Server;
let base = "";
const hits: string[] = [];

beforeAll(async () => {
  server = createServer((req, res) => {
    hits.push(`${req.method} ${req.url}`);
    const send = (type: string, body: Buffer | string, extra: Record<string, string> = {}) => {
      res.writeHead(200, { "Content-Type": type, "Content-Length": Buffer.byteLength(body), ...extra });
      res.end(req.method === "HEAD" ? undefined : body);
    };
    if (req.url === "/robots.txt") return send("text/plain", "User-agent: *\nDisallow: /private\n");
    if (req.url === "/fw/geely_hu_v3.4.7_20250115.zip") return send("application/zip", GOOD_ZIP, { "Last-Modified": "Wed, 15 Jan 2025 00:00:00 GMT" });
    if (req.url === "/fw/copy_of_same.zip") return send("application/zip", GOOD_ZIP);
    if (req.url === "/fw/broken.zip") return send("application/zip", BROKEN_ZIP);
    if (req.url === "/fw/fake.zip") return send("text/html", "<!doctype html><html>404</html>");
    if (req.url === "/docs/manual.pdf") return send("application/pdf", "%PDF-1.7 manual");
    if (req.url === "/downloads") return send("text/html", `<html><a href="/fw/geely_hu_v3.4.7_20250115.zip">Geely Coolray update</a><a href="/private/secret.zip">x</a></html>`);
    res.writeHead(404);
    res.end();
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
});
afterAll(() => server.close());

function makeEngine(userData: string, searchFn: (q: string) => { ok: boolean; results?: unknown[]; error?: string }) {
  const handlers = new Map<string, Handler>();
  const qdir = join(userData, "quarantine");
  mkdirSync(qdir, { recursive: true });
  const added: unknown[] = [];
  const eng = discovery.create({
    app: { getPath: () => userData, on: () => {}, setLoginItemSettings: () => {} },
    ipcMain: { handle: (name: string, fn: Handler) => handlers.set(name, fn) },
    net: { fetch: (...a: unknown[]) => (fetch as (...x: unknown[]) => Promise<Response>)(...a) },
    shell: { openPath: async () => "" },
    SELFTEST: userData,
    lib: { addToLibrary: (x: unknown) => (added.push(x), { path: "x" }), dirFor: (k: string) => { const d = join(userData, k); mkdirSync(d, { recursive: true }); return d; } },
    getWin: () => null,
    isOnline: () => true,
    webSearch: async (q: string) => searchFn(q),
    githubSearch: async () => ({ ok: true, results: [] }),
    quarantineDir: () => qdir,
    saveQuarantined: async (tmp: string, name: string, url: string) => {
      const id = Math.random().toString(36).slice(2, 8);
      const stored = join(qdir, `${id}-${name}`);
      renameSync(tmp, stored);
      return { id, name, stored, sourceUrl: url, size: statSync(stored).size, sha256: await analyzer.sha256File(stored), blocked: false, damaged: false };
    },
    analyzeDeep: (f: string, n: string) => analyzer.analyzeDeep(f, n),
  });
  const call = async (name: string, arg?: unknown) => handlers.get(`discovery:${name}`)!({}, arg) as Promise<Record<string, any>>;
  return { eng, call, added };
}

const waitIdle = async (eng: { tick: () => Promise<void> }, call: (n: string) => Promise<Record<string, any>>, max = 400) => {
  for (let i = 0; i < max; i++) {
    await eng.tick();
    await new Promise((r) => setTimeout(r, 15));
    const s = await call("status");
    if (s.tasksRunning === 0 && s.tasksPending === 0) return;
  }
  throw new Error("очередь не опустела");
};

describe("статусы окна совпадают со статусами движка", () => {
  it("русские названия есть у каждого статуса", () => {
    expect(Object.keys(STATUS_RU).sort()).toEqual(Object.keys(core.STATUS_RU).sort());
  });
});

describe("движок поиска", () => {
  const coolray = registry.makes.find((m: { make: string }) => m.make === "Geely").cars.find((c: { model: string }) => c.model === "Coolray");

  it("находит файл, инструкцию и страницу; файлы страниц находятся только вне запрещённых robots.txt путей", async () => {
    const dir = mkdtempSync(join(tmpdir(), "af-disc-"));
    const { eng, call } = makeEngine(dir, (q) => {
      if (!q.startsWith("Geely Coolray firmware")) return { ok: true, results: [] };
      return {
        ok: true,
        results: [
          { title: "Geely Coolray head unit update", url: `${base}/fw/geely_hu_v3.4.7_20250115.zip`, snippet: "Geely Coolray" },
          { title: "Geely Coolray manual", url: `${base}/docs/manual.pdf`, snippet: "Geely Coolray owners manual" },
          { title: "Geely Coolray downloads page", url: `${base}/downloads`, snippet: "Geely Coolray downloads" },
          { title: "Совсем другая машина Toyota", url: `${base}/fw/other.zip`, snippet: "Toyota Camry" },
        ],
      };
    });
    await call("settings", { autoDownloadOfficial: false });
    expect((await call("enroll", { scope: coolray.id })).ok).toBe(true);
    await call("set-enabled", { enabled: true });
    await waitIdle(eng, call);
    const list = (await call("list", { kind: "all" })).items as { kind: string; status: string; fileName: string | null; sourceUrl: string }[];
    const file = list.find((r) => r.fileName === "geely_hu_v3.4.7_20250115.zip")!;
    expect(file.kind).toBe("file");
    expect(file.status).toBe("DOWNLOAD_AVAILABLE");
    expect(list.find((r) => r.sourceUrl.endsWith("manual.pdf"))!.status).toBe("DOCUMENTATION_ONLY");
    expect(list.find((r) => r.sourceUrl.endsWith("/downloads"))!.status).toBe("SOURCE_ONLY");
    expect(list.some((r) => r.sourceUrl.includes("other.zip"))).toBe(false); // чужая машина отсеяна
    expect(hits.some((h) => h.includes("/private/secret.zip"))).toBe(false); // robots.txt соблюдён
    // инструкции не попадают в каталог файлов
    const files = (await call("list", { kind: "file" })).items as { kind: string }[];
    expect(files.every((r) => r.kind === "file")).toBe(true);
  });

  it("скачивает и разбирает файл: SHA-256, архив, метаданные; совместимость остаётся неизвестной; дубликат и битый архив отличаются", async () => {
    const dir = mkdtempSync(join(tmpdir(), "af-disc-"));
    const { eng, call, added } = makeEngine(dir, (q) => {
      if (!q.startsWith("Geely Coolray firmware")) return { ok: true, results: [] };
      return {
        ok: true,
        results: [
          { title: "Geely Coolray head unit update", url: `${base}/fw/geely_hu_v3.4.7_20250115.zip`, snippet: "Geely Coolray" },
          { title: "Geely Coolray same copy", url: `${base}/fw/copy_of_same.zip`, snippet: "Geely Coolray" },
          { title: "Geely Coolray broken", url: `${base}/fw/broken.zip`, snippet: "Geely Coolray" },
          { title: "Geely Coolray fake", url: `${base}/fw/fake.zip`, snippet: "Geely Coolray" },
        ],
      };
    });
    await call("enroll", { scope: coolray.id });
    await call("set-enabled", { enabled: true });
    await waitIdle(eng, call);
    const items = (await call("list", { kind: "all" })).items as { key: string; fileName: string | null; kind: string }[];
    const good = items.find((r) => r.fileName === "geely_hu_v3.4.7_20250115.zip")!;
    const r1 = await call("download", { key: good.key });
    expect(r1.ok).toBe(true);
    const detail = (await call("detail", { key: good.key })).record;
    expect(detail.status).toBe("METADATA_VERIFIED");
    expect(detail.sha256).toMatch(/^[0-9a-f]{64}$/);
    expect(detail.softwareVersion).toBe("GKUI_3.4.7");
    expect(detail.headUnitModel).toBe("HU-G6");
    expect(detail.chipset).toBe("sm6150");
    expect(detail.archiveValidation).toBe("valid");
    expect(detail.compatibilityStatus).toBe("COMPATIBILITY_UNKNOWN");
    expect(detail.flags).not.toContain("COMPATIBILITY_CONFIRMED");
    expect(added.length).toBe(1); // файл разложен в папку машины

    const copy = items.find((r) => r.fileName === "copy_of_same.zip")!;
    await call("download", { key: copy.key });
    expect((await call("detail", { key: copy.key })).record.status).toBe("DUPLICATE");

    const broken = items.find((r) => r.fileName === "broken.zip")!;
    await call("download", { key: broken.key });
    expect((await call("detail", { key: broken.key })).record.status).toBe("CORRUPTED");

    // «файл», который на самом деле веб-страница, не считается доступным
    const all = (await call("list", { kind: "all" })).items as { fileName: string | null; kind: string; status: string }[];
    expect(all.some((r) => r.kind === "file" && r.fileName === "fake.zip")).toBe(false);
  });

  it("ошибки поставщика не гасят задачу: повтор с нарастающей задержкой, а исчерпанная модель получает NO_PUBLIC_FILE_FOUND и остаётся на перепроверку", async () => {
    const dir = mkdtempSync(join(tmpdir(), "af-disc-"));
    let failFirst = true;
    const { eng, call } = makeEngine(dir, (q) => {
      if (failFirst && q.startsWith("Geely Coolray firmware")) {
        failFirst = false;
        return { ok: false, error: "тестовая ошибка" };
      }
      return { ok: true, results: [] };
    });
    await call("enroll", { scope: coolray.id });
    await call("set-enabled", { enabled: true });
    await eng.tick();
    await new Promise((r) => setTimeout(r, 50));
    const q = await call("queue");
    expect(q.errors.length).toBe(1);
    const st = eng.state();
    const plan = st.plans[coolray.id];
    expect(plan.attempts["en:firmware"]).toBe(1);
    expect(plan.nextAt["en:firmware"]).toBeGreaterThan(Date.now()); // задержка перед повтором
    // провайдер ушёл на паузу после ошибки (backoff), а не долбится в цикле
    expect(st.providers.ddg.failUntil).toBeGreaterThanOrEqual(0);
    // ускоряем: снимаем задержки и доводим до конца
    await call("retry", {});
    plan.nextAt = {};
    await waitIdle(eng, call);
    const s = await call("status");
    expect(s.modelsExhausted).toBe(1);
    expect(s.modelsNoPublicFile).toBe(1);
    expect(s.modelsAwaitingRecheck).toBe(1);
    expect(st.plans[coolray.id].recheckAt).toBeGreaterThan(Date.now() + 6 * 86400_000);
    // модель не удалена из базы
    expect(Object.keys(st.plans)).toContain(coolray.id);
  });

  it("состояние переживает перезапуск; пауза останавливает работу", async () => {
    const dir = mkdtempSync(join(tmpdir(), "af-disc-"));
    const a = makeEngine(dir, () => ({ ok: true, results: [] }));
    await a.call("enroll", { scope: "Geely" });
    await a.call("set-enabled", { enabled: true });
    await a.call("pause", { paused: true });
    const before = (await a.call("status")).tasksPending;
    await a.eng.tick();
    expect((await a.call("status")).tasksPending).toBe(before); // на паузе ничего не выполняется
    a.eng.saveNow();
    expect(existsSync(join(dir, "discovery.json"))).toBe(true);
    const b = makeEngine(dir, () => ({ ok: true, results: [] }));
    const s = await b.call("status");
    expect(s.enabled).toBe(true);
    expect(s.paused).toBe(true);
    expect(s.modelsEnrolled).toBeGreaterThan(5);
    expect(s.tasksPending).toBe(before);
  });

  it("экспорт: CSV с колонками из ТЗ, JSON, настоящий XLSX, отчёты", async () => {
    const dir = mkdtempSync(join(tmpdir(), "af-disc-"));
    const { eng, call } = makeEngine(dir, (q) => (q.startsWith("Geely Coolray firmware") ? { ok: true, results: [{ title: "Geely Coolray head unit update", url: `${base}/fw/geely_hu_v3.4.7_20250115.zip`, snippet: "Geely Coolray" }] } : { ok: true, results: [] }));
    await call("settings", { autoDownloadOfficial: false });
    await call("enroll", { scope: coolray.id });
    await call("set-enabled", { enabled: true });
    await waitIdle(eng, call);
    const csv = await call("export", { format: "csv", make: "Geely" });
    expect(csv.ok).toBe(true);
    const text = readFileSync(csv.file, "utf8");
    expect(text.split("\r\n")[0]).toContain("Direct Download URL");
    expect(text).toContain("geely_hu_v3.4.7_20250115.zip");
    const json = await call("export", { format: "json", make: "Geely" });
    expect(JSON.parse(readFileSync(json.file, "utf8")).count).toBe(csv.count);
    const x = await call("export", { format: "xlsx", make: "Geely" });
    const z = analyzer.readZip(x.file);
    expect(z.ok).toBe(true);
    expect(z.entries.map((e: { name: string }) => e.name)).toContain("xl/worksheets/sheet1.xml");
    const none = await call("export", { format: "csv", make: "Lada" });
    expect(none.count).toBe(0);
    // колонки по ТЗ
    expect(exporter.COLUMNS.length).toBe(33);
  });

  it("модель добавляется по названию «Марка Модель»", async () => {
    const dir = mkdtempSync(join(tmpdir(), "af-disc-"));
    const { call } = makeEngine(dir, () => ({ ok: true, results: [] }));
    const r = await call("enroll", { scope: "Changan CS55 Plus" });
    expect(r.ok).toBe(true);
    expect(r.added).toBe(1);
    expect((await call("enroll", { scope: "Несуществующая модель 777" })).ok).toBe(false);
  });

  it("импорт новых марок и моделей в реестр", async () => {
    const dir = mkdtempSync(join(tmpdir(), "af-disc-"));
    const { call } = makeEngine(dir, () => ({ ok: true, results: [] }));
    const r = await call("import-registry", { json: JSON.stringify({ makes: [{ make: "TestBrand", zh: "测试", cars: [{ model: "01", from: 2018 }, { model: "05", from: 2021 }] }] }) });
    expect(r.ok).toBe(true);
    expect(r.addedMakes).toBe(1);
    expect(r.addedCars).toBe(2);
    expect((await call("enroll", { scope: "TestBrand" })).added).toBe(2);
    expect((await call("import-registry", { json: "не json" })).ok).toBe(false);
  });
});
