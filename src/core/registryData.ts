// Данные реестра марок для поискового движка. Только подтверждённое источниками; чего нет, то пусто (не выдумываем).

export type MakeInfo = {
  /** Название на китайском для китайских запросов. */
  zh?: string;
  /** Концерн или группа. */
  group?: string;
  /** Известные названия мультимедийных платформ (из официальных документов или обзоров). */
  platforms: string[];
  /** Откуда взято название платформы. */
  platformSource?: string;
};

export const MAKE_INFO: Record<string, MakeInfo> = {
  BYD: { zh: "比亚迪", platforms: ["DiLink"], platformSource: "обзоры рынка Китая" },
  Changan: { zh: "长安", platforms: ["inCall"], platformSource: "инструкции Changan (changan.com.cn)" },
  Chery: { zh: "奇瑞", group: "Chery", platforms: ["Lion"], platformSource: "обзоры рынка Китая" },
  DongFeng: { zh: "东风", group: "Dongfeng", platforms: [] },
  Exeed: { zh: "星途", group: "Chery", platforms: [] },
  FAW: { zh: "一汽", group: "FAW", platforms: [] },
  Foton: { zh: "福田", platforms: [] },
  GAC: { zh: "广汽", group: "GAC", platforms: ["ADiGO"], platformSource: "руководства Empow, GS3 Emzoom, Emkoo (en.gacmotorsaudi.com)" },
  Geely: { zh: "吉利", group: "Geely", platforms: ["GKUI", "Galaxy OS", "Flyme Auto"], platformSource: "обзоры рынка Китая" },
  "Great Wall": { zh: "长城", group: "Great Wall", platforms: [] },
  Haval: { zh: "哈弗", group: "Great Wall", platforms: [] },
  Hongqi: { zh: "红旗", group: "FAW", platforms: [] },
  JAC: { zh: "江淮", platforms: [] },
  Jetour: { zh: "捷途", group: "Chery", platforms: [] },
  Kaiyi: { zh: "凯翼", group: "Chery", platforms: [] },
  Li: { zh: "理想", group: "Li Auto", platforms: [] },
  Lifan: { zh: "力帆", platforms: [] },
  Omoda: { zh: "欧萌达", group: "Chery", platforms: [] },
  Tank: { zh: "坦克", group: "Great Wall", platforms: [] },
  Zeekr: { zh: "极氪", group: "Geely", platforms: [] },
  Kia: { platforms: ["ccNC"], platformSource: "руководство Kia (ownersmanual.kia.com)" },
};
