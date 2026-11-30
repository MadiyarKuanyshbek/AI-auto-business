// Как на самом деле меняют ПО и экраны у конкретной марки.
// Сведения собраны из общедоступных обсуждений владельцев и заметок производителей и не заменяют инструкцию
// именно вашей версии: прошивки у китайских марок отличаются по рынкам и годам.

export type InstallMethod = {
  /** Как называется основной способ. */
  headline: string;
  /** Что реально доступно без адаптера. */
  steps: string[];
  /** Что приложение пока не умеет или чего делать нельзя. */
  limits: string[];
  /** Насколько надёжны сведения. */
  confidence: "official" | "community";
  /** Страницы, где это описано (проверяйте на вашей версии). */
  sources?: { title: string; url: string }[];
};

const OEM_USB: InstallMethod = {
  headline: "Обновление магнитолы: по воздуху или с флешки у дилера",
  steps: [
    "Откройте в машине «Настройки → Обновление системы». Если включён интернет, пакет скачается и установится по подтверждению.",
    "Если интернета нет или обновления не видно, у части моделей есть обновление с USB-флешки: файл берётся у дилера или на официальной странице поддержки, флешка форматируется в FAT32 или exFAT.",
    "Во время обновления машина не должна глохнуть: заряженная батарея и стоянка на месте.",
  ],
  limits: [
    "Менять вид приборной панели и экранов своим файлом заводские системы обычно не позволяют: файлы подписаны производителем.",
    "Неофициальные файлы с форумов могут не подойти к вашему блоку. Сначала спросите версию ПО у дилера.",
  ],
  confidence: "community",
};

const BYD: InstallMethod = {
  headline: "BYD: система на Android, но установка приложений закрыта",
  steps: [
    "Официальные обновления приходят по воздуху через раздел обновления системы.",
    "Владельцы описывают скрытое меню разработчика: в настройках несколько раз нажать пункт «Восстановление». Через него включают ADB по Wi-Fi и ставят приложения (.apk).",
  ],
  limits: [
    "Новые версии ПО у BYD закрывают меню разработчика и установку из файла. Гарантировать, что способ работает на вашей версии, нельзя.",
    "Изменения могут повлиять на гарантию. Тема приборной панели на части версий блокируется системой.",
    "Приложение AutoFlash такие изменения не делает: это ручная работа через сторонние инструменты.",
  ],
  confidence: "community",
  sources: [
    { title: "BYD: руководство по меню разработчика", url: "https://github.com/wheregoes/byd-dolphin-hacking" },
    { title: "BYD: ADB и региональная разблокировка", url: "https://sesamedisk.com/community-modding-byd-android-head-unit/" },
    { title: "BYD Wiki (сообщество): прошивка головного устройства, версии, восстановление. Файлы неофициальные, подлинность не проверена", url: "https://byd-wiki.github.io/docs/head-unit/firmware/" },
  ],
};

const OTA_COMMON = [
  "Включите на телефоне точку доступа Wi-Fi и подключите к ней магнитолу (Настройки → Wi-Fi).",
  "Поставьте машину на стоянку (P), подключите питание или оставьте заряженную батарею: во время обновления ездить нельзя, оно может идти до часа и дольше.",
  "Не прерывайте обновление и не глушите машину. После него проверьте настройки: они иногда сбрасываются.",
];

const CHERY_GROUP: InstallMethod = {
  headline: "Chery / Exeed / Omoda: «Настройки → О системе → Обновление системы»",
  steps: ["В магнитоле откройте настройки и найдите «Обновление системы» (на разных моделях путь немного отличается). Если обновление есть, система сама предложит поставить его.", ...OTA_COMMON],
  limits: ["Обновление доступно владельцу машины, привязанному к аккаунту. Пакеты выходят партиями, у вас оно может появиться не сразу.", "Некоторые модели умеют обновляться и с USB-флешки: файл даёт дилер."],
  confidence: "community",
  sources: [
    { title: "Chery Tiggo 9: обновления по воздуху", url: "https://www1.ru/en/news/2024/12/04/kak-smartfon-rossiiskii-chery-tiggo-9-budet-polucat-obnovleniia-po-vozduxu.html" },
    { title: "Omoda: OTA и приложение", url: "https://omodaauto.co.uk/mobile-app" },
  ],
};

const HAVAL_GROUP: InstallMethod = {
  headline: "Haval / GWM / Tank: «Настройки → Обновление» (сеть или USB)",
  steps: ["У Haval Jolion в настройках магнитолы есть две кнопки: обновление по сети и обновление с USB-флешки. Нажмите нужную и следуйте подсказкам.", ...OTA_COMMON],
  limits: ["Во время обновления система недоступна, машина перезапускается.", "Файл для USB даёт дилер или официальная поддержка; чужие файлы с форумов не ставьте."],
  confidence: "community",
  sources: [{ title: "Haval Jolion: обновление по сети и USB", url: "https://www.bitauto.com/ask/100110025955/" }],
};

const GEELY_GROUP: InstallMethod = {
  headline: "Geely / Zeekr: обновление с экрана «Моя машина» и из приложения",
  steps: ["Geely рекомендует обновляться по домашнему Wi-Fi или точке доступа телефона. Скачать и поставить можно с экрана магнитолы, там же можно назначить время установки.", "У части моделей обновление можно запустить и дистанционно из приложения производителя.", ...OTA_COMMON.slice(1)],
  limits: ["Инструкции собраны по моделям EX5 и Starray, на Coolray, Atlas, Monjaro пункты меню могут называться иначе.", "Обновления приходят партиями и не у всех в один день."],
  confidence: "community",
  sources: [{ title: "Geely: руководство по OTA (EX5)", url: "https://a-ap.storyblok.com/f/3000753/x/648ff7a00b/ota-how-to-guide-20250612.pdf" }],
};

const CHANGAN_GROUP: InstallMethod = {
  headline: "Changan / Deepal: обновление по воздуху с подтверждением на экране",
  steps: ["Changan присылает обновления в машину сама, на экране нужно подтвердить установку. В приложении MyChangan есть пункт планирования OTA.", ...OTA_COMMON.slice(1)],
  limits: ["Подробных инструкций для вашей модели в открытых источниках не нашлось: смотрите руководство и страницу поддержки Changan."],
  confidence: "community",
  sources: [
    { title: "Changan: программное обеспечение и обновления", url: "https://www.changaneurope.com/uk/owners/software-and-updates" },
    { title: "Changan (Китай): инструкция по обновлению системы машины с U-диска (PDF на китайском)", url: "https://www.changan.com.cn/download/datas/large_file/file/%E8%BD%A6%E6%9C%BA%E7%B3%BB%E7%BB%9FU%E7%9B%98%E5%8D%87%E7%BA%A7%E6%93%8D%E4%BD%9C%E6%8C%87%E5%8D%97__001075_2020_OS.pdf" },
  ],
};

const GAC_GROUP: InstallMethod = {
  headline: "GAC (Empow, GS4, GS8, M6, M8): обновление магнитолы у официального дилера",
  steps: [
    "В России GAC выпускает обновления мультимедиа через дилеров: версию и совместимость проверяют по VIN на официальном сайте GAC, а установку делает дилер.",
    "Обновление 2025 года добавило поддержку Android Auto: сначала для GS8 II, а Empow, GS8, GS8 Traveller, M8 и GS4 должны получить его позже.",
    "В руководстве Empow есть раздел «OTA-обновление», где описано обновление по воздуху: откройте его в инструкции к вашей машине.",
  ],
  limits: [
    "Приложения (.apk) в заводскую магнитолу установить нельзя, подтверждений обратного для GAC я не нашёл.",
    "Вышло ли обновление именно для вашей машины и какие в нём изменения, уточняйте у дилера.",
  ],
  confidence: "community",
  sources: [
    { title: "GAC: обновление мультимедиа и Android Auto", url: "https://trashbox.ru/link/2025-07-11-nuzhno-lish-obnovit-multimedia" },
    { title: "GAC Empow: руководство владельца", url: "https://en.gacmotorsaudi.com/pdfs/empow-manual-english.pdf" },
  ],
};

const HYUNDAI_KIA: InstallMethod = {
  headline: "Hyundai / Kia / Genesis: официальный файл обновления мультимедиа по VIN",
  steps: [
    "Откройте официальный сайт обновлений своей марки (ссылка ниже), введите VIN или выберите модель: сайт покажет последнюю версию ПО мультимедиа и навигации.",
    "Файл скачивается на компьютер и записывается на USB-флешку или SD-карту (инструкция «How to update Infotainment System» есть на самом сайте).",
    "Флешка вставляется в машину, обновление запускается из меню мультимедиа. Машина на стоянке, батарея заряжена.",
  ],
  limits: [
    "Это единственный случай, когда производитель сам выкладывает файл обновления мультимедиа. Сайт европейский: для других рынков файл может не подойти.",
    "Сайт ограничивает число запросов в день (по VIN примерно 30). Файл подходит только к той версии мультимедиа, которую назовёт сайт.",
  ],
  confidence: "official",
  sources: [
    { title: "Hyundai: обновление мультимедиа (Европа)", url: "https://update.hyundai.com/EU/EN/home" },
    { title: "Kia: обновление мультимедиа (Европа)", url: "https://update.kia.com/EU/EN/home" },
    { title: "Kia: то же на русском языке", url: "https://update.kia.com/EU/RU/home" },
  ],
};

const TOYOTA_LEXUS: InstallMethod = {
  headline: "Toyota / Lexus: обновление Audio Multimedia с флешки (портал США)",
  steps: [
    "На официальном портале введите данные машины: для поддерживаемых машин будет предложен файл обновления Audio Multimedia.",
    "Нужна совместимая USB-флешка: на неё записывается файл, затем обновление запускается в машине.",
  ],
  limits: ["Портал рассчитан на машины рынка США. Для российских и европейских машин файла там нет: смотрите у официального дилера."],
  confidence: "official",
  sources: [{ title: "Toyota: Software Updates (США)", url: "https://www.toyota.com/firmware-updates" }],
};

const FORD: InstallMethod = {
  headline: "Ford: обновления SYNC по VIN на официальной странице",
  steps: ["На официальной странице Ford введите VIN: сайт покажет доступные обновления SYNC и инструкцию. Для части машин обновление идёт по воздуху."],
  limits: ["Страница рассчитана на рынок США. Автоматически я её открыть не смог (сайт отказал в доступе), проверьте в браузере."],
  confidence: "official",
  sources: [{ title: "Ford: Software Updates (США)", url: "https://www.ford.com/technology/software-updates/" }],
};

const MAZDA: InstallMethod = {
  headline: "Mazda: обновление базы Gracenote с флешки (не вся прошивка)",
  steps: ["На официальной странице выберите свой регион (Европа и Россия в Region 1), скачайте файл .mcg на корень USB-флешки и запустите «Настройки → Системные настройки → Gracenote» в машине."],
  limits: ["Это база данных обложек и названий композиций, а не прошивка мультимедиа. Обновление ПО самой системы делает дилер."],
  confidence: "official",
  sources: [{ title: "Mazda Connect: обновление Gracenote", url: "https://connect.mazda.com/en/support/gracenote_update/" }],
};

const BY_MAKE: Record<string, InstallMethod> = {
  Hyundai: HYUNDAI_KIA,
  Kia: HYUNDAI_KIA,
  Genesis: HYUNDAI_KIA,
  Toyota: TOYOTA_LEXUS,
  Lexus: TOYOTA_LEXUS,
  Mazda: MAZDA,
  Ford: FORD,
  BYD,
  Chery: CHERY_GROUP,
  Exeed: CHERY_GROUP,
  Omoda: CHERY_GROUP,
  Haval: HAVAL_GROUP,
  "Great Wall": HAVAL_GROUP,
  Tank: HAVAL_GROUP,
  Geely: GEELY_GROUP,
  Zeekr: GEELY_GROUP,
  Changan: CHANGAN_GROUP,
  GAC: GAC_GROUP,
  JAC: OEM_USB,
  FAW: OEM_USB,
};

const GENERIC: InstallMethod = {
  headline: "Способ зависит от магнитолы",
  steps: [
    "Заводская магнитола обновляется только официальными файлами: по воздуху, с флешки или у дилера.",
    "Если стоит неоригинальная Android-магнитола, обновляется файлом от продавца с флешки, а темы и приложения ставятся как обычные .apk.",
  ],
  limits: ["Для блоков двигателя и приборной панели нужен адаптер на чипе STN и пакет прошивки под этот блок."],
  confidence: "community",
};

export function installMethodFor(make: string): InstallMethod {
  const key = Object.keys(BY_MAKE).find((k) => k.toLowerCase() === make.trim().toLowerCase());
  return (key && BY_MAKE[key]) || GENERIC;
}

export const ANDROID_HEADUNIT_NOTE =
  "Неоригинальные китайские Android-магнитолы: прошивка берётся у продавца и ставится с флешки. Чужие сборки могут содержать лишние программы, ставьте только проверенное.";
