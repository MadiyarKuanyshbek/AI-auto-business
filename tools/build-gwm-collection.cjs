// Строит desktop/collections/gwm.json по странице https://wiki.gwm-club.ru/ru/firmware-list:
// метаданные (имя, размер, SHA-256) берутся из открытого API публичных ссылок Яндекс Диска.
// policy: "free" (заводская/бесплатная: скачивается), "paid" (платная сторонняя: только ссылка, не скачивается).
const fs = require("node:fs");
const yd = require("../desktop/yadisk.cjs");

const PAGE = "https://wiki.gwm-club.ru/ru/firmware-list";
const ITEMS = [
  // Tank 300
  { id: "hT_DnVZW1L9zpA", brand: "Tank", model: "300", title: "TANK 300 Max_4013 (сторонняя платная прошивка)", policy: "paid", sw: "4013" },
  { id: "cdRKWe-tErBqHg", brand: "Tank", model: "300", title: "TANK 300 Assist 2.0 (сторонняя платная, снята с продажи)", policy: "paid" },
  { id: "sLXZrr7V3wX7Ug", brand: "Tank", model: "300", title: "TANK 300 Ultra 2.0 (сторонняя платная прошивка)", policy: "paid" },
  { id: "KFZGPoF3DJaoWQ", brand: "Tank", model: "300", title: "TANK 300 Lite 1.0 (сторонняя платная прошивка)", policy: "paid" },
  { id: "hR9x1Yl7phlYqg", brand: "Tank", model: "300", title: "TANK 300 «Бесплатная» сторонняя 4006 v1.0.0 (для версий ПО 4003–4008)", policy: "free", sw: "4006", note: "Сторонняя модифицированная прошивка, не заводская." },
  { id: "3DebFoiGx_79eg", brand: "Tank", model: "300", title: "TANK 300 сток (заводская) 4006", policy: "free", sw: "4006", factory: true },
  { id: "YNe5CLx_HEk7TA", brand: "Tank", model: "300", title: "TANK 300 сток (заводская) 4008", policy: "free", sw: "4008", factory: true },
  { id: "3t9JQvh9QLmEsw", brand: "Tank", model: "300", title: "TANK 300 сток (заводская) 4013 (для версий ПО 4009–4013)", policy: "free", sw: "4013", factory: true },
  // Haval Dargo gen1 / H6 gen3 (дилерские)
  { id: "H-aI81_DWLd9GA", brand: "Haval", model: "Dargo / H6 gen3", title: "HAVAL Max_4013 (сторонняя платная прошивка)", policy: "paid", sw: "4013" },
  { id: "Sz1ZgZCyNoiXQQ", brand: "Haval", model: "Dargo / H6 gen3", title: "HAVAL Assist 2.0 (сторонняя платная прошивка)", policy: "paid" },
  { id: "v2AMWeiOOhEq9w", brand: "Haval", model: "Dargo / H6 gen3", title: "HAVAL Ultra 2.0 (сторонняя платная прошивка)", policy: "paid" },
  { id: "JsxDcNs5Ka482A", brand: "Haval", model: "Dargo / H6 gen3", title: "HAVAL Lite 1.0 (сторонняя платная прошивка)", policy: "paid" },
  { id: "DiPs1FxzdYZX5A", brand: "Haval", model: "Dargo / H6 gen3", title: "HAVAL «Бесплатная» сторонняя 5006 v1.1.0", policy: "free", sw: "5006", note: "Сторонняя модифицированная прошивка, не заводская." },
  { id: "pg6zDzWVKFqbjA", brand: "Haval", model: "Dargo / H6 gen3", title: "HAVAL сток 5012 (заводская)", policy: "free", sw: "5012", factory: true },
];

(async () => {
  const packages = [];
  for (const it of ITEMS) {
    const url = `https://disk.yandex.ru/d/${it.id}`;
    let files = [];
    try {
      files = await yd.listFiles(url);
    } catch (e) {
      console.log("недоступно:", url, e.message);
    }
    const archives = files.filter((f) => /\.(zip|7z|rar|img|bin|exe|iso)$/i.test(f.name));
    if (!archives.length) {
      packages.push({ brand: it.brand, model: it.model, title: it.title, url, name: "(файл недоступен)", size: null, sha256: null, policy: "unavailable", description: "Публичная ссылка не отвечает", region: "Россия (дилерские авто РФ)", sw: it.sw });
      continue;
    }
    for (const f of archives) {
      packages.push({
        brand: it.brand, model: it.model, title: it.title, url, path: f.path, name: f.name, size: f.size, sha256: f.sha256, md5: f.md5, policy: it.policy, softwareVersion: it.sw ?? null,
        region: "Россия (дилерские авто РФ)", platform: "Haval/GWM HU (Android)", firmwareType: it.factory ? "Head Unit / IVI OS" : "Head Unit / IVI OS (модифицированная)",
        description: `${it.title}. ${it.note ?? ""} Источник: ${PAGE}. Опубликованный SHA-256 выдан API Яндекс Диска для этого файла.`,
      });
    }
  }
  fs.mkdirSync("desktop/collections", { recursive: true });
  fs.writeFileSync("desktop/collections/gwm.json", JSON.stringify({ id: "gwm-club", type: "yadisk", version: 1, sourcePage: PAGE, generatedAt: new Date().toISOString(), packages }, null, 1));
  console.log("пакетов", packages.length, "free", packages.filter((p) => p.policy === "free").length, "paid", packages.filter((p) => p.policy === "paid").length);
})();
