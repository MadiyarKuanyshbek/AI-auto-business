// Экран магнитолы до и после: что на нём сейчас, что будет после русификации и установки приложений.
// Это макет по данным о машине и конфигурации. Точный вид зависит от версии системы магнитолы.
import { RECOMMENDED_APPS } from "./adb";
import type { Car } from "./cars";
import type { CarConfig } from "./carConfig";
import { CHINESE_MAKES } from "./guides";

export type MonitorApp = { id: string; label: string; glyph: string; color: string; added?: boolean; blurb: string; kind: "nav" | "music" | "video" | "phone" | "settings" | "car" | "other" };
export type PageId = "home" | "apps" | "apps2" | "apps3" | "settings";
export type SettingRow = { label: string; value: string; changed?: boolean };

export type MonitorState = {
  language: string;
  /** Подписи на главной странице. */
  home: { nav: string; music: string; car: string; clock: string; network: string };
  apps: MonitorApp[];
  settings: SettingRow[];
  pages: PageId[];
};

export type MonitorChanges = {
  added: string[];
  changed: string[];
  removed: string[];
  unchanged: string[];
  /** Важная оговорка (закрытая система, китайский рынок). */
  note?: string;
};

export type MonitorModel = { before: MonitorState; after: MonitorState; changes: MonitorChanges; accent: string; brandName: string };

const BRAND_ACCENT: Record<string, string> = { Changan: "#2F80ED", Chery: "#E11D48", Exeed: "#9333EA", Omoda: "#F97316", Haval: "#DC2626", Tank: "#16A34A", Geely: "#0EA5E9", Zeekr: "#14B8A6", GAC: "#EF4444", BYD: "#10B981", JAC: "#3B82F6", FAW: "#F59E0B", Hongqi: "#B91C1C", DongFeng: "#2563EB" };

type Labels = { nav: string; radio: string; btmusic: string; phone: string; camera: string; carinfo: string; climate: string; files: string; gallery: string; mirror: string; voice: string; settings: string };

const LABELS_EN_CN: Labels = { nav: "Navigation 导航", radio: "Radio 收音机", btmusic: "BT Music 蓝牙音乐", phone: "Phone 电话", camera: "360 Camera 全景", carinfo: "Vehicle 车辆", climate: "A/C 空调", files: "Files 文件", gallery: "Gallery 相册", mirror: "Mirror 互联", voice: "Voice 语音", settings: "Settings 设置" };
const LABELS_EN: Labels = { nav: "Navigation", radio: "Radio", btmusic: "BT Music", phone: "Phone", camera: "360 Camera", carinfo: "Vehicle", climate: "A/C", files: "Files", gallery: "Gallery", mirror: "Mirror Link", voice: "Voice", settings: "Settings" };
const LABELS_RU: Labels = { nav: "Навигация", radio: "Радио", btmusic: "BT музыка", phone: "Телефон", camera: "Камера 360", carinfo: "Автомобиль", climate: "Климат", files: "Файлы", gallery: "Галерея", mirror: "Зеркало", voice: "Голос", settings: "Настройки" };

function factoryApps(l: Labels): MonitorApp[] {
  return [
    { id: "nav", label: l.nav, glyph: "🧭", color: "#2563EB", kind: "nav", blurb: "Штатная навигация. Карты и голос на языке системы." },
    { id: "radio", label: l.radio, glyph: "📻", color: "#F59E0B", kind: "music", blurb: "Радио и медиа из памяти." },
    { id: "btmusic", label: l.btmusic, glyph: "🎵", color: "#8B5CF6", kind: "music", blurb: "Музыка с телефона по Bluetooth." },
    { id: "phone", label: l.phone, glyph: "📞", color: "#22C55E", kind: "phone", blurb: "Вызовы через телефон по Bluetooth." },
    { id: "camera", label: l.camera, glyph: "📷", color: "#06B6D4", kind: "car", blurb: "Камеры кругового обзора и задняя камера." },
    { id: "carinfo", label: l.carinfo, glyph: "🚗", color: "#64748B", kind: "car", blurb: "Данные автомобиля и настройки." },
    { id: "climate", label: l.climate, glyph: "❄️", color: "#0EA5E9", kind: "car", blurb: "Управление климатом." },
    { id: "files", label: l.files, glyph: "📁", color: "#EAB308", kind: "other", blurb: "Файлы на флешке и во внутренней памяти." },
    { id: "gallery", label: l.gallery, glyph: "🖼️", color: "#EC4899", kind: "video", blurb: "Фото и видео." },
    { id: "mirror", label: l.mirror, glyph: "📱", color: "#14B8A6", kind: "other", blurb: "Подключение телефона к экрану." },
    { id: "voice", label: l.voice, glyph: "🎙️", color: "#A855F7", kind: "other", blurb: "Голосовой помощник производителя." },
    { id: "settings", label: l.settings, glyph: "⚙️", color: "#94A3B8", kind: "settings", blurb: "Настройки системы." },
  ];
}

const ADDED_META: Record<string, { glyph: string; color: string; kind: MonitorApp["kind"] }> = {
  "Яндекс Навигатор": { glyph: "🗺️", color: "#FACC15", kind: "nav" },
  "2ГИС": { glyph: "📍", color: "#16A34A", kind: "nav" },
  "Яндекс Музыка": { glyph: "🎧", color: "#EF4444", kind: "music" },
  VLC: { glyph: "🎬", color: "#F97316", kind: "video" },
  RuStore: { glyph: "🛍️", color: "#2563EB", kind: "other" },
};

/** Что стоит на экране сейчас и что будет после русификации и установки приложений. */
export function buildMonitor(car: Car, config?: CarConfig): MonitorModel {
  const chinese = (CHINESE_MAKES as readonly string[]).some((m) => m.toLowerCase() === car.make.toLowerCase());
  const factory = config?.head === "factory";
  const alreadyRu = config?.region === "ru";
  const beforeLabels = alreadyRu ? LABELS_RU : chinese || config?.region === "cn" ? LABELS_EN_CN : LABELS_EN;
  const langBefore = alreadyRu ? "Русский" : chinese || config?.region === "cn" ? "English / 中文" : "English";
  const apps0 = factoryApps(beforeLabels);

  const afterApps = factoryApps(LABELS_RU);
  const added: MonitorApp[] = factory
    ? []
    : [...RECOMMENDED_APPS.map((a) => a.name), "RuStore"].map((name) => ({ id: `new-${name}`, label: name, ...(ADDED_META[name] ?? { glyph: "📦", color: "#64748B", kind: "other" as const }), added: true, blurb: RECOMMENDED_APPS.find((a) => a.name === name)?.purpose ?? "Магазин приложений: через него ставятся остальные." }));
  const apps1 = [...afterApps, ...added];

  const mk = (apps: MonitorApp[], lang: string, ru: boolean, unknownApps: boolean): MonitorState => ({
    language: lang,
    home: { nav: ru ? "Навигация" : "Navigation 导航", music: ru ? "Музыка" : "Music 音乐", car: ru ? "Автомобиль" : "Vehicle 车辆", clock: "12:34", network: ru ? "Сеть" : "Network" },
    apps,
    settings: [
      { label: ru ? "Язык" : "Language", value: lang, changed: ru !== alreadyRu },
      { label: ru ? "Bluetooth" : "Bluetooth 蓝牙", value: ru ? "Включён" : "On" },
      { label: ru ? "Wi‑Fi" : "Wi‑Fi 无线", value: ru ? "Подключено" : "Connected" },
      { label: ru ? "Экран" : "Display 显示", value: ru ? "Авто яркость" : "Auto" },
      { label: ru ? "Звук" : "Sound 声音", value: "Standard" },
      { label: ru ? "Установка приложений" : "Install apps 安装", value: unknownApps ? "Разрешена" : ru ? "Закрыта" : "Off 关闭", changed: unknownApps },
      { label: ru ? "Обновление системы" : "System update 升级", value: ru ? "Вручную" : "Manual" },
    ],
    pages: ["home", "apps", ...(apps.length > 8 ? (["apps2"] as PageId[]) : []), ...(apps.length > 16 ? (["apps3"] as PageId[]) : []), "settings"],
  });
  const before = mk(apps0, langBefore, alreadyRu, false);
  const after = mk(apps1, "Русский", true, !factory);

  const changes: MonitorChanges = {
    added: added.map((a) => a.label),
    changed: [alreadyRu ? "Язык уже русский: меняться нечему" : `Язык системы: ${langBefore} → Русский`, ...(alreadyRu ? [] : ["Подписи в меню, приложениях и настройках станут русскими"]), ...(factory ? [] : ["Установка приложений из файлов станет разрешённой"])],
    removed: [],
    unchanged: ["Заводские приложения остаются (навигация, радио, климат, камеры)", "Приборная панель и блоки автомобиля не меняются", "Гарантийные данные и пробег не затрагиваются"],
  };
  if (factory) changes.note = "Вы указали штатную закрытую магнитолу: приложения туда обычно не ставятся, а язык меняет только официальное обновление системы. Здесь показан перевод, который даёт такое обновление.";
  else if (config?.region === "cn") changes.note = "Китайский рынок: в системе может не быть русского языка вовсе. Часто помогает версия системы для другого региона.";
  else if (!config?.head || config.head === "unknown") changes.note = "Тип магнитолы не указан. Если она на Android, приложения ставятся по Wi‑Fi или USB; если закрытая, только перевод официальным обновлением. Укажите тип во вкладке «Поиск файлов» → страница машины → «Комплектация и конфигурация».";
  return { before, after, changes, accent: BRAND_ACCENT[car.make] ?? "#3B82F6", brandName: car.make };
}
