// Как получить файл обновления для конкретной машины: маршрут по порядку, данные для порталов и готовые запросы дилеру.
import type { Car } from "./cars";
import { carYears } from "./cars";
import { installMethodFor } from "./installMethods";
import { originOf, type Origin } from "./origin";
import { UPDATE_SOURCES, type UpdateSource } from "./updateSources";

export type RouteKind = "vin" | "model" | "modelId" | "account" | "region" | "ota" | "dealer" | "vendor" | "community";

export type Route = {
  kind: RouteKind;
  title: string;
  /** Что вводить или сделать, простыми словами. */
  how: string;
  /** Что нужно знать заранее. */
  need: string[];
  /** Ссылки (только https). */
  links: { title: string; url: string }[];
  /** Насколько это надёжный путь. */
  trust: "official" | "dealer" | "community";
};

/** Как у марки выдают файлы: по каким данным. Марки, которых тут нет, идут по запасному маршруту. */
const BY_MAKE: Record<string, RouteKind[]> = {
  Hyundai: ["vin", "model"], Kia: ["vin", "model"], Genesis: ["vin", "model"], Ford: ["vin"],
  Toyota: ["modelId"], Lexus: ["modelId"],
  Changan: ["model", "ota", "dealer"],
  Haval: ["account", "ota", "dealer"], "Great Wall": ["account", "ota", "dealer"], Tank: ["account", "ota", "dealer"],
  Mazda: ["region", "dealer"], Volvo: ["region", "dealer"],
};
const DEFAULT_KINDS: RouteKind[] = ["ota", "dealer", "community"];

const ROUTE_TEXT: Record<RouteKind, { title: string; how: string; trust: Route["trust"] }> = {
  vin: { title: "Официальный портал: поиск по VIN", how: "На портале введите VIN: он покажет последнюю версию ПО мультимедиа именно для этой машины. Файл скачивается на компьютер и записывается на флешку.", trust: "official" },
  model: { title: "Официальный портал: выбор по модели и году", how: "Выберите марку, модель и год: портал покажет доступные пакеты. Сверьте версию в машине («О системе») с версией пакета.", trust: "official" },
  modelId: { title: "Официальный портал: по номеру блока (Model ID)", how: "Model ID мультимедиа виден в самой системе. Введите его на странице загрузки, файл скачайте на флешку.", trust: "official" },
  account: { title: "Официальный сайт с аккаунтом производителя", how: "Войдите в аккаунт производителя, привяжите машину и скачайте пакет для USB-обновления (флешка FAT32).", trust: "official" },
  region: { title: "Официальная страница: файл по региону", how: "Выберите регион и скачайте файл на флешку. Обычно это карты или база данных, а не вся прошивка.", trust: "official" },
  ota: { title: "Обновление по воздуху (OTA)", how: "Обновление приходит прямо в машину: «Настройки → Обновление системы». Нужны интернет (Wi‑Fi или точка доступа), стоянка и заряженная батарея.", trust: "official" },
  dealer: { title: "Дилер или сервисный центр", how: "Попросите пакет обновления мультимедиа по VIN. Дилер видит аппаратную версию блока и выдаёт совместимый файл. Готовый текст запроса ниже.", trust: "dealer" },
  vendor: { title: "Поддержка производителя магнитолы", how: "Если магнитола не заводская, напишите продавцу или в поддержку версию сборки и MCU из «О системе»: они выдают файл под вашу плату.", trust: "dealer" },
  community: { title: "Сообщества и форумы", how: "Файлы выкладывают владельцы: подлинность не гарантирована. Ищите по точной модели и версии, смотрите отзывы. Скачанное добавляйте только через «Центр проверки».", trust: "community" },
};

const NEED: Record<RouteKind, string[]> = {
  vin: ["VIN (17 знаков)"],
  model: ["марка, модель, год", "текущая версия мультимедиа"],
  modelId: ["Model ID мультимедиа", "рынок: США"],
  account: ["аккаунт производителя", "флешка FAT32 от 8 ГБ"],
  region: ["регион машины", "флешка"],
  ota: ["интернет", "заряженная батарея"],
  dealer: ["VIN", "версия мультимедиа"],
  vendor: ["версия сборки", "версия MCU"],
  community: ["точная модель", "версия платы"],
};

/** Ссылки производителя для марки из реестра источников (без сообществ: их показываем отдельным маршрутом). */
function officialLinks(make: string): UpdateSource[] {
  const key = make.toLowerCase();
  const tokens = (s: UpdateSource) => {
    const t = s.make.split("(")[0].toLowerCase().split(/[/,]/).map((x) => x.trim()).filter(Boolean);
    if (/great wall/i.test(s.make)) t.push("haval", "tank");
    return t;
  };
  return UPDATE_SOURCES.filter((s) => tokens(s).includes(key));
}

/** Маршрут получения файла для машины: по порядку от самого надёжного. */
export function buildRoutes(car: Pick<Car, "make" | "model">): Route[] {
  const kinds = BY_MAKE[car.make] ?? DEFAULT_KINDS;
  const sources = officialLinks(car.make);
  const routes: Route[] = kinds.map((kind) => {
    const t = ROUTE_TEXT[kind];
    const links =
      kind === "community"
        ? sources.filter((s) => s.status === "community").map((s) => ({ title: s.title, url: s.url }))
        : kind === "dealer" || kind === "ota" || kind === "vendor"
          ? []
          : sources.filter((s) => s.status === "portal" || s.status === "file").map((s) => ({ title: s.title, url: s.url }));
    return { kind, title: t.title, how: t.how, need: NEED[kind], links, trust: t.trust };
  });
  // Описание от самого производителя, если оно есть (инструкции и OTA).
  const docs = sources.filter((s) => s.status === "doc").map((s) => ({ title: s.title, url: s.url }));
  if (docs.length) {
    const ota = routes.find((r) => r.kind === "ota");
    if (ota) ota.links.push(...docs);
    else routes.push({ kind: "ota", title: "Инструкции производителя", how: installMethodFor(car.make).steps[0] ?? "", need: NEED.ota, links: docs, trust: "official" });
  }
  if (!routes.some((r) => r.kind === "community") && sources.some((s) => s.status === "community")) {
    routes.push({ kind: "community", title: ROUTE_TEXT.community.title, how: ROUTE_TEXT.community.how, need: NEED.community, links: sources.filter((s) => s.status === "community").map((s) => ({ title: s.title, url: s.url })), trust: "community" });
  }
  return routes;
}

export type RequestData = { vin?: string; car: Pick<Car, "make" | "model" | "from" | "to">; headUnitVersion?: string; market?: string };

const dash = (v?: string) => (v && v.trim() ? v.trim() : "не указано");

/** Готовый запрос дилеру: на русском. */
export function dealerRequestRu(d: RequestData): string {
  return [
    "Здравствуйте!",
    `Прошу сообщить, есть ли пакет обновления мультимедийной системы для автомобиля ${d.car.make} ${d.car.model}.`,
    `VIN: ${dash(d.vin)}`,
    `Годы выпуска модели: ${carYears(d.car as Car)}`,
    `Рынок: ${dash(d.market)}`,
    `Текущая версия мультимедиа: ${dash(d.headUnitVersion)}`,
    "Если пакет есть, пришлите файл или ссылку и инструкцию по установке с флешки. Спасибо.",
  ].join("\n");
}

/** То же на китайском: для заводов и сервисных центров в Китае. Перед отправкой проверьте текст у носителя языка. */
export function dealerRequestCn(d: RequestData): string {
  return [
    "您好！",
    `请问 ${d.car.make} ${d.car.model} 是否有车机系统升级包？`,
    `车架号 (VIN)：${dash(d.vin)}`,
    `车型年款：${carYears(d.car as Car)}`,
    `销售市场：${dash(d.market)}`,
    `当前车机版本：${dash(d.headUnitVersion)}`,
    "如有，请提供升级包（或下载链接）及 U 盘升级说明，谢谢。",
  ].join("\n");
}

export const isChinese = (make: string): boolean => (originOf(make) as Origin | undefined) === "Китай";
