// Дополнительные китайские марки и модели только для поиска прошивок (в базе диагностики их нет).
// Названия моделей общеизвестные; годы и рынки уточняются при разборе источников.
export const EXTRA_CHINA: Record<string, { zh: string; models: string[]; platforms?: string[] }> = {
  Jaecoo: { zh: "捷途纵横/杰酷", models: ["J7", "J8", "J5", "J6"] },
  Tenet: { zh: "Tenet", models: ["T4", "T7", "T8"] },
  MG: { zh: "名爵", models: ["ZS", "HS", "5", "6", "RX5", "MG4", "Cyberster", "MG7"] },
  Aion: { zh: "埃安", models: ["Y", "S", "V", "LX", "Hyper GT"] },
  Hyptec: { zh: "昊铂", models: ["HT", "GT", "SSR"] },
  Nio: { zh: "蔚来", models: ["ES6", "ES8", "ET5", "ET7", "EC6"] },
  Xpeng: { zh: "小鹏", models: ["P7", "G6", "G9", "G3", "X9", "Mona M03"] },
  "Lynk & Co": { zh: "领克", models: ["01", "03", "05", "06", "07", "08", "09"] },
  Voyah: { zh: "岚图", models: ["Free", "Dream", "Passion", "Courage"] },
  Wey: { zh: "魏牌", models: ["Mocha", "Latte", "Blue Mountain", "Tank 300"] },
  Ora: { zh: "欧拉", models: ["Good Cat", "Funky Cat", "Ballet Cat", "Lightning Cat"] },
  Smart: { zh: "精灵", models: ["#1", "#3", "#5"] },
  Denza: { zh: "腾势", models: ["D9", "N7", "N8", "Z9 GT"] },
  Avatr: { zh: "阿维塔", models: ["11", "12", "07", "06"] },
  Zotye: { zh: "众泰", models: ["T600", "T700", "Coupa"] },
  Brilliance: { zh: "华晨中华", models: ["H530", "V5", "Junjie"] },
  BAIC: { zh: "北京汽车", models: ["X7", "BJ40", "BJ60", "U5 Plus", "EU5", "Arcfox α-S"] },
  Haima: { zh: "海马", models: ["8S", "M8", "Family"] },
  SWM: { zh: "斯威", models: ["G01", "G05", "X7"] },
  Soueast: { zh: "东南", models: ["DX3", "DX5", "DX7"] },
  Livan: { zh: "睿蓝", models: ["X3", "9", "7"] },
  Wuling: { zh: "五菱", models: ["Hongguang Mini EV", "Starlight", "Bingo", "Almaz"] },
  Baojun: { zh: "宝骏", models: ["510", "530", "Yep", "KiWi EV"] },
  Maxus: { zh: "上汽大通", models: ["T60", "D90", "G10", "Mifa 9"] },
  Roewe: { zh: "荣威", models: ["RX5", "i5", "Marvel R", "iMAX8", "RX8"] },
  Hycan: { zh: "合创", models: ["Z03", "A06", "V09"] },
  Neta: { zh: "哪吒", models: ["V", "U", "S", "X"] },
  Leapmotor: { zh: "零跑", models: ["C10", "C11", "T03", "C01"] },
  Seres: { zh: "赛力斯", models: ["SF5", "Aito M5", "Aito M7", "Aito M9"] },
  Polestar: { zh: "极星", models: ["2", "3", "4"] },
  "Zeekr (extra)": { zh: "极氪", models: ["001", "009", "7X", "X", "007"] },
  Xiaomi: { zh: "小米汽车", models: ["SU7", "YU7"] },
  Yangwang: { zh: "仰望", models: ["U7", "U8", "U9"] },
  Fangchengbao: { zh: "方程豹", models: ["Leopard 5", "Leopard 8", "Titanium 3", "Titanium 7"] },
  Forthing: { zh: "风行", models: ["T5", "Friday", "SX6", "Thunder"] },
  Exlantix: { zh: "Exlantix", models: ["ET", "ES"] },
  Bestune: { zh: "奔腾", models: ["T77", "T99", "B70", "NAT"] },
  Dayun: { zh: "大运", models: ["Yuanhang", "Y3", "Y5"] },
  Skywell: { zh: "天美", models: ["ET5", "HT-i"] },
  Lotus: { zh: "路特斯", models: ["Eletre", "Emeya", "Emira"] },
  Geometry: { zh: "几何", models: ["A", "C", "E", "G6"] },
};

/**
 * Модели, которых не было в базе диагностики, но которые массово ездят в Казахстане (по объявлениям kolesa.kz и продажам 2026).
 * Названия взяты из каталога Колёс; годы и поколения не придумываются — уточняются при разборе источников.
 */
export const EXTRA_MODELS_KZ: Record<string, string[]> = {
  Changan: ["CS35 Max", "CS35 Plus", "CS75 Pro", "UNI-S", "UNI-Z", "UNI-T", "UNI-V", "UNI-K", "X5 Plus", "X7 Plus", "Hunter", "Hunter Plus", "Eado", "Eado Plus", "Alsvin", "Qiyuan A05", "Qiyuan A06", "Qiyuan A07", "Qiyuan Q05", "Qiyuan Q07", "Benni", "BenBen Mini"],
  Geely: ["Galaxy EX5", "Galaxy EX5 EM-i", "Galaxy EX2", "Galaxy E5", "Azkarra", "Okavango", "SC7", "GC6", "Emgrand X7", "Atlas Pro", "Monjaro", "Tugella", "Preface"],
  GAC: ["S7", "GS3", "GS4", "GS8", "Empow", "M8", "Emkoo"],
  Chery: ["C8", "Tiggo 2", "Tiggo 4 Pro", "Tiggo 7", "Tiggo 7 Pro Max", "Tiggo 8", "Tiggo 8 Pro Max", "Arrizo 8", "Bonus", "Fora", "Amulet", "QQ", "Explore"],
  Jetour: ["X50", "X70", "X70 Plus", "X70 Pro", "X70S", "X90", "X90 Plus", "T1", "T2", "Dashing", "Shanhai L9"],
  Tank: ["300", "500", "700"],
  Haval: ["H3", "H5", "H7", "H9", "M6", "F7", "F7x", "Dargo", "Dargo X", "H6 GT", "Jolion"],
  Exeed: ["LX", "VX", "TXL", "MX", "RX", "RXD", "Exlantix ET"],
  Jaecoo: ["J5", "J7", "J8"],
  Omoda: ["C5", "S5", "C7", "C9"],
  JAC: ["S3 Pro", "S3", "S5", "J7", "JS4", "T8", "T9", "Sunray", "N35"],
};

/** Приоритет казахстанского рынка: чем раньше марка, тем раньше её модели обрабатывает поиск. */
export const KZ_PRIORITY = ["Changan", "Chery", "Haval", "Jetour", "JAC", "Geely", "Omoda", "Exeed", "Jaecoo", "Tank", "GAC", "BYD", "Zeekr", "Li", "Hongqi", "Voyah"];
