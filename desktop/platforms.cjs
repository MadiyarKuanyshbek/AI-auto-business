// Платформы головных устройств и мастер установки: как именно ставится каждый вид пакета.
// Шаги взяты из первоисточников (инструкции в самих архивах, README репозиториев BYDcar, инструкция Exeed RX T22,
// бюллетень Exeed TBE2023066V2, посты владельцев) — ссылки на источник хранятся вместе с шагами.
// Программа не записывает прошивку в блок сама: она готовит флешку (раскладывает файлы так, как требует блок)
// и проверяет, что всё подготовлено правильно. Саму установку запускает человек в машине.
"use strict";
const fs = require("node:fs");
const path = require("node:path");
const { execFile } = require("node:child_process");
const gp = require("./ghpackage.cjs");

const has = (listing, re) => (listing || []).some((p) => re.test(String(p).replace(/\\/g, "/")));

/** Платформы. layout: как разложить на флешке. */
const PLATFORMS = [
  {
    id: "gwm-v3",
    name: "GWM V3 (Aptiv, Renesas R-Car H3): Tank 300/500, Haval Dargo, H6 3-го поколения",
    detect: (l) => has(l, /CHWM_V3|GWM_V3_(App|Boot)_USB\.bin/i),
    fs: ["FAT32"],
    sizeGb: [8, 32],
    layout: "extract-root",
    engine: "двигатель заведён",
    duration: "20–30 минут",
    steps: [
      "Флешка 8–32 ГБ, отформатирована в Windows в FAT32.",
      "Распакованное содержимое архива — в корень флешки (программа делает это сама).",
      "Перед установкой модифицированной прошивки поставить стандартную тему вместо «колодцев».",
      "Завести машину, вставить флешку: ГУ перезагрузится, приборная панель погаснет, начнётся обновление.",
      "Если начался хотя бы один индикатор прогресса — не вынимать флешку и не глушить машину до сообщения о завершении.",
      "После установки сделать сброс к заводским настройкам (очистка кешей).",
    ],
    checks: ["Версия ПО в «Настройки → О системе» (последние 4 цифры) до и после", "Подходит ли пакет к текущей версии: 4006/4008 — только для ПО 4003–4008, 4013 — для 4009–4013; не ставить на «китайский» Tank"],
    warranty: "Заводские пакеты «сток» той же ветки (4006/4008/4013) — официальное ПО. Модифицированные («бесплатная», Max, Ultra…) меняют систему.",
    source: "инструкции в архивах wiki.gwm-club.ru (Яндекс Диск), https://wiki.gwm-club.ru/ru/firmware-list",
  },
  {
    id: "changan-incall",
    name: "Changan inCall (MediaTek): CS55 Plus 2-го поколения, UNI-S и родственные",
    detect: (l) => has(l, /IncallUpgrade\/(HuOs|HuMcu)/i),
    fs: ["FAT32"],
    layout: "extract-root",
    engine: "двигатель заведён, P, стояночный тормоз",
    duration: "около 10 минут",
    steps: [
      "Флешка в FAT32.",
      "В корне флешки должна лежать папка IncallUpgrade (HuOs — система, HuMcu — MCU); программа раскладывает её сама.",
      "Машина неподвижна, стояночный тормоз, селектор P, двигатель заведён.",
      "Вставить флешку → приложение «Обновление» на ГУ → убедиться, что флешка определилась → «Установить сейчас».",
      "Не глушить двигатель и не трогаться до перезагрузки ГУ.",
    ],
    checks: ["Версия HuOs/HuMcu в IncallUpgrade/*/versions.txt и в меню ГУ", "Не для машин параллельного импорта: на них ГУ превращается в «кирпич»"],
    warranty: "Дилерские пакеты v5.7/v5.9 — официальное ПО Changan для РФ.",
    source: "https://www.drive2.ru/l/680157619138084057/",
  },
  {
    id: "byd-dilink",
    name: "BYD DiLink (Qualcomm): Di3.0 / Di4.0 / Di5.0",
    detect: (l, name) => /^di[345]\.\d/i.test(name || "") || (has(l, /^update\.zip$/i) && has(l, /mcu_\d+_\d+\.xcd/i)),
    fs: ["FAT32"],
    layout: "byd-updatefull",
    engine: "система включена",
    duration: "около 10 минут",
    steps: [
      "Флешка в FAT32.",
      "Файл кладётся как BYDUpdatePackage\\msm8953_64\\UpdateFull.zip (программа переименовывает и раскладывает сама).",
      "Вставить флешку в USB для передачи данных при работающей системе: обновление определяется само, примерно 10 минут, затем перезагрузка.",
      "Если не определилось: второй способ — достать из пакета update.zip и положить его под именем UpdateFull.zip по тому же пути.",
    ],
    checks: ["Чипсет блока (13.x / 15.x / 21.x / 23.x) должен совпадать с пакетом", "Рынок: китайские пакеты (HiCar) и мировые (CarPlay/Android Auto) разные"],
    warranty: "Заводские пакеты BYD; у машин мирового рынка ПО может отличаться от китайского и быть невзаимозаменяемым.",
    source: "README репозиториев https://github.com/BYDcar",
  },
  {
    id: "exeed-rx-t22",
    name: "Exeed RX (T22), дилерские машины РФ: пакет дилерской утилиты G7PH",
    detect: (l) => has(l, /^soc\.zip$/i) && has(l, /^mcu\.zip$/i),
    fs: ["exFAT", "NTFS"],
    sizeGb: [16, 2048],
    layout: "extract-root",
    engine: "двигатель НЕ заводить, питание не отключать",
    duration: "около 25 минут",
    steps: [
      "Флешка от 16 ГБ, exFAT или NTFS; файлы пакета — в корень (программа распаковывает сама).",
      "На ГУ: Settings → System → язык English; несколько раз долго нажать в отмеченной зоне — инженерное меню → «Version info»: записать модель DMC и версию (сфотографировать).",
      "Инженерное меню → «System update» → «Select the USB package» → выбрать основной пакет → «Confirm»; дождаться окончания, сфотографировать результат.",
      "Повторить «System update» и выбрать mcu.zip → подтвердить; после сообщения об успехе система перезагрузится.",
      "Проверить версию ПО и Android Auto (телефон с Android, Bluetooth, уверенный приём 4G).",
    ],
    checks: ["Ветка прошивки: машины без IoV — SOP4/SOP9, с IoV (интернет-пакет от дилера) — SOP5/SOP8; не смешивать", "Только USB 2.0 / 3.0"],
    warranty: "Официальные дилерские пакеты Exeed для РФ (по ветке IoV/без IoV).",
    source: "инструкция «Приложение_1_Инструкция_для_автомобиля_EXEED_RXT22.docx» и https://www.drive2.ru/b/722259018877255452/",
  },
  {
    id: "exeed-dmc",
    name: "Exeed TXL / VX (DMC M32T/M36T): прошивка 8151, голос и карты",
    detect: (l, name) => /chery_update/i.test(name || "") || has(l, /chery_update\//i) || /^(cerence|turbodog)\.rar$/i.test(name || ""),
    fs: ["FAT32"],
    layout: "extract-root",
    engine: "зажигание включено, двигатель не работает",
    duration: "по пакету",
    steps: [
      "Качественная флешка, FAT32 с размером кластера по умолчанию.",
      "В корень флешки — папки chery_update (прошивка), cerence (голосовой помощник), TurboDog (карты); программа распаковывает сама.",
      "Зажигание включено, двигатель не работает — затем обновление.",
    ],
    checks: ["Номер блока DMC: пакет 8151 — для 703000641AA", "Бюллетень Exeed TBE2023066V2 от 18.01.2024: при жалобах на мультимедиа TXL (M32TFL) и VX (M36T) обновить DMC до 8151"],
    warranty: "Официальная прошивка 8151 по бюллетеню производителя — дилер обязан её ставить по гарантии.",
    source: "https://www.drive2.ru/l/673334049976094289/",
  },
];

function detect(rec) {
  const listing = rec.report?.archive?.listing || [];
  return PLATFORMS.find((p) => p.detect(listing, rec.fileName)) || null;
}

/** Съёмные диски Windows: буква, файловая система, размер, свободно. */
function removableDrives() {
  return new Promise((resolve) => {
    if (process.platform !== "win32") return resolve([]);
    const ps = "Get-Volume | Where-Object { $_.DriveType -eq 'Removable' -and $_.DriveLetter } | Select-Object DriveLetter,FileSystemType,FileSystemLabel,Size,SizeRemaining | ConvertTo-Json -Compress";
    execFile("powershell.exe", ["-NoProfile", "-Command", ps], { windowsHide: true, timeout: 20000 }, (err, out) => {
      if (err || !String(out).trim()) return resolve([]);
      try {
        const j = JSON.parse(out);
        resolve((Array.isArray(j) ? j : [j]).map((v) => ({ letter: `${v.DriveLetter}:`, fs: v.FileSystemType, label: v.FileSystemLabel, size: v.Size, free: v.SizeRemaining })));
      } catch {
        resolve([]);
      }
    });
  });
}

/** Проверка флешки под платформу. */
function checkDrive(platform, drive, needBytes) {
  const problems = [];
  if (platform.fs && !platform.fs.some((f) => String(drive.fs).toUpperCase() === f.toUpperCase())) problems.push(`Файловая система ${drive.fs}, нужна ${platform.fs.join(" или ")} (отформатируйте флешку в Windows)`);
  if (platform.sizeGb) {
    const gb = drive.size / 1e9;
    if (gb < platform.sizeGb[0] * 0.9 || gb > platform.sizeGb[1] * 1.1) problems.push(`Объём ${gb.toFixed(0)} ГБ, нужен ${platform.sizeGb[0]}–${platform.sizeGb[1]} ГБ`);
  }
  if (needBytes && drive.free < needBytes * 1.05) problems.push(`Мало места: свободно ${(drive.free / 1e9).toFixed(1)} ГБ, нужно ${(needBytes / 1e9).toFixed(1)} ГБ`);
  return problems;
}

/**
 * Подготовка флешки: раскладывает файлы пакета так, как требует платформа. Ничего не форматирует.
 * Перед записью проверяет флешку; после — сверяет размеры файлов.
 */
async function prepareUsb(rec, platform, driveLetter, onStage) {
  const drives = await removableDrives();
  const drive = drives.find((d) => d.letter.toUpperCase() === String(driveLetter).toUpperCase());
  if (!drive) return { ok: false, error: "Флешка не найдена (вставьте её и обновите список)" };
  const root = `${drive.letter}\\`;
  const sevenZ = gp.find7z();
  const total = rec.report?.archive?.totalUncompressed || rec.fileSize || 0;
  const problems = checkDrive(platform, drive, platform.layout === "byd-updatefull" ? rec.fileSize : total);
  if (problems.length) return { ok: false, error: problems.join("; "), problems };
  if (!rec.storedPath || !fs.existsSync(rec.storedPath)) return { ok: false, error: "Файл прошивки не найден на диске" };
  onStage?.("copy");
  if (platform.layout === "byd-updatefull") {
    const dir = path.join(root, "BYDUpdatePackage", "msm8953_64");
    fs.mkdirSync(dir, { recursive: true });
    await fs.promises.copyFile(rec.storedPath, path.join(dir, "UpdateFull.zip"));
    const ok = fs.statSync(path.join(dir, "UpdateFull.zip")).size === fs.statSync(rec.storedPath).size;
    return { ok, written: ["BYDUpdatePackage\\msm8953_64\\UpdateFull.zip"] };
  }
  if (!sevenZ) return { ok: false, error: "Нужен 7-Zip для распаковки на флешку" };
  // распаковка во временную папку на самой флешке, затем содержимое — в корень
  // (если в архиве всё лежит в одной верхней папке, она «снимается»; служебные __MACOSX не копируются)
  const tmp = path.join(root, "_autoflash_tmp");
  fs.rmSync(tmp, { recursive: true, force: true });
  const r = await gp.run(sevenZ, ["x", "-y", rec.storedPath, `-o${tmp}`, "-xr!__MACOSX"]);
  if (r.code !== 0) {
    fs.rmSync(tmp, { recursive: true, force: true });
    return { ok: false, error: "Распаковка на флешку не удалась: " + r.out.slice(-200) };
  }
  let src = tmp;
  const top = fs.readdirSync(tmp);
  const keepFolders = /^(IncallUpgrade|chery_update|cerence|TurboDog|BYDUpdatePackage)$/i;
  if (top.length === 1 && fs.statSync(path.join(tmp, top[0])).isDirectory() && !keepFolders.test(top[0])) src = path.join(tmp, top[0]);
  const written = [];
  for (const n of fs.readdirSync(src)) {
    const to = path.join(root, n);
    fs.rmSync(to, { recursive: true, force: true });
    fs.renameSync(path.join(src, n), to);
    written.push(n);
  }
  fs.rmSync(tmp, { recursive: true, force: true });
  return { ok: true, written };
}

module.exports = { PLATFORMS, detect, removableDrives, checkDrive, prepareUsb };
