// Что реально найдено по обновлениям ПО. Четыре честных статуса, чтобы инструкцию не выдавали за прошивку:
// file: производитель сам выкладывает файл; portal: файл выдаёт официальный портал по VIN или модели;
// doc: найдена только инструкция; community: файлы выкладывает сообщество (подлинность не проверена, сами не скачиваем).

export type SourceStatus = "file" | "portal" | "doc" | "community";

export type UpdateSource = {
  status: SourceStatus;
  make: string;
  /** Модели или «все модели». */
  models: string;
  /** Что именно обновляется или описывается. */
  what: string;
  /** Рынок или регион. */
  region: string;
  title: string;
  url: string;
  /** Размер файла, если известен. */
  size?: string;
  /** Пояснение простыми словами. */
  note: string;
  /** Когда проверено вручную. */
  checked: string;
};

export const STATUS_TEXT: Record<SourceStatus, { label: string; meaning: string }> = {
  file: { label: "Найден файл", meaning: "Производитель сам выкладывает файл по прямой ссылке." },
  portal: { label: "Найден портал", meaning: "Файл выдаёт официальный портал по VIN или модели машины." },
  doc: { label: "Только инструкция", meaning: "Найдена инструкция или описание. Самого файла обновления в ней нет." },
  community: { label: "От сообщества", meaning: "Файлы выкладывают владельцы и энтузиасты. Подлинность и совместимость не подтверждены, приложение их само не скачивает." },
};

const D = "30.11.2026";

export const UPDATE_SOURCES: UpdateSource[] = [
  {
    status: "file",
    make: "MG (SAIC)",
    models: "ZS EV, MG4, MG5 (редакции Luxury и Comfort)",
    what: "Навигационные карты (Maps)",
    region: "Европа",
    title: "MG: карты для USB-обновления (maps.zip)",
    url: "https://www.mgmotor.eu/downloads/maps.zip",
    size: "около 19 ГБ",
    note: "Официальный файл карт на сервере MG, обновлён 16.09.2025. Это карты, а не прошивка системы. Распаковывается на флешку по инструкции MG.",
    checked: D,
  },
  {
    status: "doc",
    make: "MG (SAIC)",
    models: "ZS EV Luxury, MG4 Luxury",
    what: "Как обновить карты с флешки",
    region: "Европа",
    title: "MG: обновление карт (ZS EV Luxury, MG4 Luxury)",
    url: "https://cdn.mgmotor.eu/manuals/MAP-Data-Update-for-EZS-MCE-LUX-and-MG4-LUX2-15.26.44.pdf",
    note: "Официальная инструкция: проверка версии, подготовка флешки, установка.",
    checked: D,
  },
  {
    status: "doc",
    make: "MG (SAIC)",
    models: "ZS EV Comfort, MG5 (все редакции)",
    what: "Как обновить карты с флешки",
    region: "Европа",
    title: "MG: обновление карт (ZS EV Comfort, MG5)",
    url: "https://cdn.mgmotor.eu/manuals/Map-Update_-ZS-EV-Comfort-edition-MG5_All-editions-04-2023.pdf",
    note: "Официальная инструкция, 04.2023. Нужна флешка на 15–20 ГБ.",
    checked: D,
  },
  {
    status: "portal",
    make: "Changan",
    models: "CS75, CS75 Plus, CS95, Eado, Eado Plus, Yuexiang V7 и др.",
    what: "Пакеты обновления системы inCall (скачиваются по модели, ставятся с U-диска) и карты",
    region: "Китай",
    title: "Changan: центр загрузки (download) на официальном сайте",
    url: "https://www.changan.com.cn/download",
    note: "Инструкции Changan прямо говорят: выберите модель на этой странице и скачайте пакет обновления. Это настоящий источник прошивок систем Changan. Мой запрос из-за границы сайт отклонил (ошибка 403), поэтому пакеты я не скачал: откройте страницу у себя в браузере. Инструкции к пакетам (7 штук для CS75, CS95, Eado и др.) уже в библиотеке.",
    checked: D,
  },
  {
    status: "portal",
    make: "Great Wall (Haval, Tank, Poer, Ora)",
    models: "Модели с USB-обновлением",
    what: "Системное обновление по USB (нужен аккаунт GWM)",
    region: "Китай",
    title: "GWM: сайт USB-обновления",
    url: "https://usb-fota.gwm.com.cn/System_upgrade.html",
    note: "Официальный сайт Great Wall: вход по аккаунту GWM, нужна флешка FAT32 от 8 ГБ. Мне сайт не открылся из-за границы (в поиске он значится с адресом http://, если https не откроется, попробуйте http). Проверьте у себя в браузере.",
    checked: D,
  },
  {
    status: "doc",
    make: "Dasaita (магнитолы)",
    models: "G13, Vivid11 и др.",
    what: "Прошивка MCU и системы Android-магнитол",
    region: "Мир",
    title: "Dasaita: прошивки (форум производителя)",
    url: "https://www.dasaita.com/community/forum/topic/209455/update-on-mcu-support-downloads",
    note: "С декабря 2025 производитель убрал публичные ссылки на MCU: файл под конкретное устройство выдаёт поддержка. Версия платы и MCU видны в «О системе». Прошивку другого производителя ставить нельзя.",
    checked: D,
  },
  {
    status: "doc",
    make: "Changan",
    models: "Все модели (платформа OS S201)",
    what: "Обновление системы машины с U-диска",
    region: "Китай",
    title: "Changan: инструкция по обновлению системы с U-диска (2020, на китайском)",
    url: "https://www.changan.com.cn/download/datas/large_file/file/%E8%BD%A6%E6%9C%BA%E7%B3%BB%E7%BB%9FU%E7%9B%98%E5%8D%87%E7%BA%A7%E6%93%8D%E4%BD%9C%E6%8C%87%E5%8D%97__001075_2020_OS.pdf",
    note: "Официальная инструкция: нужны пакет обновления и приложение IncallUpgrade. Пакета на сайте нет, его выдаёт производитель или дилер.",
    checked: D,
  },
  {
    status: "doc",
    make: "Changan",
    models: "CS55 Plus",
    what: "Руководство: обновление по USB и WLAN",
    region: "Казахстан",
    title: "Changan CS55 Plus: руководство (Казахстан)",
    url: "https://changan-auto.kz/userdata/manuals/cs55plus_kaz.pdf",
    note: "Подтверждает, что обновление возможно по USB и по сети. Файла обновления в руководстве нет.",
    checked: D,
  },
  {
    status: "doc",
    make: "Changan",
    models: "Все модели",
    what: "Обновления по воздуху и примечания к версиям",
    region: "Европа",
    title: "Changan: программное обеспечение и обновления",
    url: "https://www.changaneurope.com/uk/owners/software-and-updates",
    note: "Обновления приходят в машину по воздуху; примечания к версиям лежат на сайте, файлов нет.",
    checked: D,
  },
  {
    status: "doc",
    make: "Geely",
    models: "EX5, Starray",
    what: "Обновление по воздуху (OTA)",
    region: "Мир",
    title: "Geely: руководство по OTA",
    url: "https://a-ap.storyblok.com/f/3000753/x/648ff7a00b/ota-how-to-guide-20250612.pdf",
    note: "Официальная инструкция производителя. Файла обновления нет.",
    checked: D,
  },
  {
    status: "doc",
    make: "Haval",
    models: "F7, F7x, H3, H7, H9, Jolion",
    what: "Обновление мультимедиа по воздуху",
    region: "Россия",
    title: "Haval: инструкции и руководства владельца",
    url: "https://haval.ru/owners/instructions/",
    note: "Руководства скачаны в библиотеку. Обновление идёт по воздуху (с октября для F7, F7x, H3, H7, H9) или у дилера.",
    checked: D,
  },
  {
    status: "doc",
    make: "BYD",
    models: "Все модели",
    what: "Обновления по воздуху (OTA)",
    region: "Мир",
    title: "BYD: OTA-обновления (Япония)",
    url: "https://www.byd.com/jp/forowner/ota/update-guide",
    note: "Официального публичного архива прошивок BYD не выкладывает: обновление приходит в машину или через приложение владельца.",
    checked: D,
  },
  {
    status: "community",
    make: "BYD",
    models: "Dolphin, Atto 3 и др. (по описанию сообщества)",
    what: "Прошивка головного устройства (ZIP-пакеты)",
    region: "Мир",
    title: "BYD Wiki: прошивка ГУ и версии",
    url: "https://byd-wiki.github.io/docs/head-unit/firmware/",
    note: "Справочник сообщества. Прошивка от китайского рынка не подходит к машине для глобального рынка и наоборот. Файлы неофициальные.",
    checked: D,
  },
  {
    status: "community",
    make: "BYD",
    models: "Разные",
    what: "Приложения и прошивки (канал Telegram)",
    region: "Мир",
    title: "Telegram: канал сообщества BYD",
    url: "https://t.me/just_byd",
    note: "Канал сообщества. Подлинность файлов не подтверждена, приложение их само не скачивает.",
    checked: D,
  },
  {
    status: "portal",
    make: "Hyundai / Genesis",
    models: "По VIN или модели",
    what: "Мультимедиа и навигация",
    region: "Европа",
    title: "Hyundai: обновление мультимедиа",
    url: "https://update.hyundai.com/EU/EN/home",
    note: "Свежие пакеты (последний от ноября 2026). Файл скачивается на компьютер и ставится с флешки.",
    checked: D,
  },
  {
    status: "portal",
    make: "Kia",
    models: "По VIN или модели",
    what: "Мультимедиа и навигация",
    region: "Европа (есть русский язык)",
    title: "Kia: обновление мультимедиа",
    url: "https://update.kia.com/EU/RU/home",
    note: "Работает так же, как у Hyundai.",
    checked: D,
  },
  {
    status: "portal",
    make: "Toyota / Lexus",
    models: "Поддерживаемые модели",
    what: "Audio Multimedia",
    region: "США",
    title: "Toyota: Software Updates",
    url: "https://www.toyota.com/firmware-updates",
    note: "Портал только для машин рынка США.",
    checked: D,
  },
  {
    status: "portal",
    make: "Ford",
    models: "По VIN",
    what: "SYNC",
    region: "США",
    title: "Ford: Software Updates",
    url: "https://www.ford.com/technology/software-updates/",
    note: "Автоматически страницу открыть не удалось (сайт отказал в доступе): проверьте в браузере.",
    checked: D,
  },
  {
    status: "portal",
    make: "Mazda",
    models: "Mazda Connect",
    what: "База Gracenote (названия треков)",
    region: "Европа и Россия (Region 1)",
    title: "Mazda: обновление Gracenote",
    url: "https://connect.mazda.com/en/support/gracenote_update/",
    note: "Скачивается файл .mcg на флешку. Это база данных, а не прошивка мультимедиа.",
    checked: D,
  },
  {
    status: "portal",
    make: "Polestar (Geely/Volvo)",
    models: "Polestar 1 и 2",
    what: "Голосовое управление и карты",
    region: "Мир",
    title: "Polestar: обновление голосового управления",
    url: "https://www.polestar.com/uk/manual/polestar-1/2020/article/2b9fd16e0821ecb4c0a801514cc502a3/",
    note: "Файлы голосового управления скачиваются программой на флешку (два раза в год). Основное ПО обновляется по воздуху.",
    checked: D,
  },
  {
    status: "community",
    make: "Chery",
    models: "Tiggo 8 Pro Max",
    what: "Обновление ГУ 2.09, VR и карты (описание владельца)",
    region: "Россия",
    title: "Drive2: обновление ГУ 2.09 + VR + карты TURBODOG",
    url: "https://www.drive2.ru/l/719476979581060510/",
    note: "Рассказ владельца: флешка 64 ГБ (NTFS), 30–40 минут, версию смотреть в инженерном меню. Файлы неофициальные, ссылки на них у автора.",
    checked: "01.12.2026",
  },
  {
    status: "community",
    make: "Chery / Omoda / Jaecoo / Exeed / Jetour",
    models: "Модели с мультимедиа Chery-группы",
    what: "Лаунчер и голосовой помощник Jarvis",
    region: "Россия",
    title: "Jarvis: лаунчер и помощник",
    url: "https://jarvis-cars.ru/",
    note: "Сторонний сервис с пошаговой инструкцией по моделям. Сбрасывает настройки мультимедиа. Заявления о гарантии принадлежат самому сервису.",
    checked: "01.12.2026",
  },
  {
    status: "community",
    make: "Jaecoo / Exeed / Jetour / Tenet",
    models: "J6, J7, J8",
    what: "Приложения для мультимедиа",
    region: "Россия",
    title: "DriveLabs: приложения для мультимедиа",
    url: "https://drivelabs.pro/",
    note: "Коммерческое приложение: нужны Windows-ноутбук, кабель USB-A – USB-A и флешка. Сторонний продукт, не от производителя.",
    checked: "01.12.2026",
  },
  {
    status: "community",
    make: "Jaecoo",
    models: "J6, J7, J8",
    what: "Установка приложений и откат версий ГУ",
    region: "Россия",
    title: "Jetour.tech: установка приложений в Jaecoo",
    url: "https://jetour.tech/jaecoo",
    note: "Сторонняя мастерская (откат ГУ платный). Не официальный источник.",
    checked: "01.12.2026",
  },
];

export function groupSources(list: UpdateSource[] = UPDATE_SOURCES): { status: SourceStatus; items: UpdateSource[] }[] {
  const order: SourceStatus[] = ["file", "portal", "doc", "community"];
  return order.map((status) => ({ status, items: list.filter((s) => s.status === status) })).filter((g) => g.items.length > 0);
}
