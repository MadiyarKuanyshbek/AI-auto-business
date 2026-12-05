// Сборка настольного приложения: веб-интерфейс → папка → AutoFlash.exe (Windows x64).
//   npm run desktop:build
import { execSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";

const root = path.resolve(import.meta.dirname, "..");
const stage = path.join(root, "desktop", "stage");
const out = path.join(root, "desktop", "out");
const require = createRequire(import.meta.url);
const electronVersion = require("electron/package.json").version;

fs.rmSync(stage, { recursive: true, force: true });
fs.mkdirSync(stage, { recursive: true });

console.log("1/3 Сборка интерфейса…");
execSync(`npx expo export --platform web --output-dir "${path.join(stage, "web")}"`, { cwd: root, stdio: "inherit" });

console.log("2/3 Подготовка приложения…");
for (const f of ["main.cjs", "preload.cjs", "selftest.cjs", "library.cjs", "official-catalog.json", "discovery.cjs", "discovery-core.cjs", "discovery-export.cjs", "analyzer.cjs", "zipwriter.cjs", "collections.cjs", "ghpackage.cjs", "yadisk.cjs", "archive7z.cjs", "malware.cjs", "disinfect.cjs", "fwlab.cjs", "fwlab-worker.cjs", "platforms.cjs", "harvest.cjs", "registry.json", "icon.ico"]) {
  fs.copyFileSync(path.join(root, "desktop", f), path.join(stage, f));
}
fs.writeFileSync(
  path.join(stage, "package.json"),
  JSON.stringify({ name: "autoflash", productName: "AutoFlash", version: require(path.join(root, "package.json")).version ?? "0.1.0", description: "Диагностика и прошивки автомобилей", main: "main.cjs" }, null, 2),
);

fs.cpSync(path.join(root, "desktop", "collections"), path.join(stage, "collections"), { recursive: true });
console.log("3/3 Упаковка в .exe…");
const mod = await import("@electron/packager");
const packager = mod.packager ?? mod.default;
const result = await packager({
  dir: stage,
  out,
  name: "AutoFlash",
  platform: "win32",
  arch: "x64",
  electronVersion,
  icon: path.join(root, "desktop", "icon.ico"),
  overwrite: true,
  asar: true,
  // adb.exe должен лежать вне архива, чтобы запускаться
  extraResource: fs.existsSync(path.join(root, "desktop", "adb", "adb.exe")) ? [path.join(root, "desktop", "adb")] : [],
  prune: false,
  appCopyright: "AutoFlash",
});
// Из встроенного Chromium оставляем только русский и английский язык интерфейса: остальные ~45 МБ приложению не нужны.
const localesDir = path.join(result[0], "locales");
if (fs.existsSync(localesDir)) {
  for (const f of fs.readdirSync(localesDir)) if (!["ru.pak", "en-US.pak"].includes(f)) fs.rmSync(path.join(localesDir, f), { force: true });
}
console.log("Готово:", result.join(", "));

// Подпись приложения (необязательно). Нужен купленный сертификат подписи кода (OV или EV): без него Windows
// показывает «неизвестный издатель» у скачанных копий. Укажите путь и пароль, и сборка подпишет AutoFlash.exe:
//   $env:AUTOFLASH_SIGN_PFX="C:\путь\сертификат.pfx"; $env:AUTOFLASH_SIGN_PASSWORD="пароль"; npm run desktop:build
const pfx = process.env.AUTOFLASH_SIGN_PFX;
if (pfx) {
  const exe = path.join(result[0], "AutoFlash.exe");
  try {
    const kits = "C:/Program Files (x86)/Windows Kits/10/bin";
    const versions = fs.existsSync(kits) ? fs.readdirSync(kits).filter((v) => /^10\./.test(v)).sort().reverse() : [];
    const signtool = versions.map((v) => path.join(kits, v, "x64", "signtool.exe")).find((p) => fs.existsSync(p)) ?? "signtool";
    execSync(`"${signtool}" sign /f "${pfx}" /p "${process.env.AUTOFLASH_SIGN_PASSWORD ?? ""}" /fd SHA256 /tr http://timestamp.digicert.com /td SHA256 /d "AutoFlash" "${exe}"`, { stdio: "inherit" });
    console.log("Приложение подписано.");
  } catch {
    console.error("Подпись не удалась: проверьте сертификат, пароль и установленный Windows SDK (signtool).");
    process.exitCode = 1;
  }
} else {
  console.log("Подпись не настроена: приложение не подписано (см. README).");
}
