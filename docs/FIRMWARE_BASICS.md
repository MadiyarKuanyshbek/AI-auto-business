# Что такое прошивка мультимедиа автомобиля

Документ основан на разборе реальных пакетов, скачанных программой (лаборатория прошивок, `desktop/fwlab.cjs`).

## Из чего состоит головное устройство (ГУ)

| Часть | Что это | Чем обновляется |
| --- | --- | --- |
| Процессор ГУ (SoC) | «Компьютер» магнитолы: Qualcomm (BYD DiLink, Snapdragon «trinket»), MediaTek (Changan CS55 Plus), Renesas R-Car H3 (GWM/Tank/Haval у Aptiv), реже Rockchip/Allwinner | образы разделов Android: `system`, `vendor`, `boot`… |
| Операционная система | почти всегда Android (8.1–13) с оболочкой производителя (GWM OS, DiLink, inCall, Flyme Auto) | пакет OTA или полный образ |
| MCU | отдельный микроконтроллер: питание, CAN-шина, кнопки, подсветка, «будит» ГУ | свой файл (`McuAppUpdate.img`, `mcu_13_*.xcd`, `mcu.zip`) |
| DSP / усилитель | обработка звука | `dsp.zip`, `dspres_*.xcd` |
| IOC / периферия | контроллер ввода-вывода (GWM) | `ioc_update_*.zip` |
| Голосовой помощник | движок распознавания (Cerence, iFlytek) + языковые модели | отдельный архив (`Cerence.rar`, `vr.zip`, `speech_*.bin`) |
| Навигация и карты | программа навигации + данные карт | `TurboDog`, `navidata.img`, `maps.zip` (MG) |

Приборная панель, камеры, парковка, ADAS, телематика (T-Box), ЭРА-ГЛОНАСС — отдельные блоки. Программа их только каталогизирует; неофициальные пакеты для них не готовятся.

## Виды пакетов, которые встречаются

1. **A/B OTA** (`payload.bin` + `payload_properties.txt` + `metadata`): BYD DiLink 3.0/5.0, Haval Jolion GWM OS, Changan CS55 Plus. Разделы сжаты внутри `payload.bin`; лаборатория распаковывает `system`, `product`, `vendor` во временную папку и читает их как ext4.
2. **Полные образы разделов** (`system/system.img`, `vendor.img`, `boot.img`, `vbmeta.img`): Tank 300 / Haval Dargo (платформа GWM V3, Aptiv, R-Car H3).
3. **Пакеты дилерской утилиты**: Exeed RX (`soc.zip`, `mcu.zip`, `dsp.zip`, `gps.zip`, `vr.zip`, `manifest.txt`), Exeed TXL (`9la_m36t2i_update_dmc_<номер блока>_<версия>.zip` + `.md5`).
4. **Папка для флешки**: Changan (`IncallUpgrade/HuOs/update.zip`, `IncallUpgrade/HuMcu/McuAppUpdate.img`, `os_versions.txt`), BYD (`BYDUpdatePackage/msm8953_64/UpdateFull.zip`).

## Подпись и проверка загрузки — почему «доработать» не всегда можно

- `ro.build.tags=release-keys` — сборка подписана заводскими ключами. Любое изменение образа ломает подпись; при включённой проверке загрузки (`vbmeta`, Android Verified Boot) ГУ не загрузит изменённую систему.
- `test-keys` (например, Tank 300 сток 4006: `APTIV/gwmv3 … user/test-keys`) — сборка подписана тестовыми ключами; именно на таких платформах клубы выпускают модифицированные прошивки.
- Перед любой доработкой нужно смотреть: тип подписи, наличие `vbmeta`, способ установки (флешка/дилерская утилита/ADB/программатор).

## CarPlay и Android Auto

- **Если приложение уже есть в прошивке** (Tank 300: `CarPlay`, `AndroidAuto`, `PhoneProjectionService`) — функция заложена производителем; в части прошивок она выключена настройкой или региональной конфигурацией.
- **Если нет** (BYD для Китая: вместо них `HiCar`; Changan: CarLife/CarbitLink):
  - **Apple CarPlay** требует аппаратного чипа аутентификации Apple (MFi) в ГУ и лицензии; программно «добавить» его в прошивку нельзя. Решение — внешний адаптер (CarbitLink/Carlinkit, «AI box») или версия прошивки, где CarPlay уже есть.
  - **Android Auto** — без лицензии Google в заводскую прошивку не встраивается; на ГУ, где разрешена установка приложений, работает Headunit Reloaded или адаптер.
- Лаборатория показывает для каждой прошивки: есть ли CarPlay, Android Auto, HiCar, CarLife, CarbitLink, установщик приложений, браузер, сервисы Google, Яндекс.

## Совместимость

Прошивка подходит только к блоку с той же аппаратной платформой и номером (пример: Exeed TXL — блок DMC `703000641AA`; Changan — версия HuOs/HuMcu; BYD — «чипсет» 13.x/15.x/21.x/23.x). Совпавшая контрольная сумма значит «файл подлинный и целый», а не «подходит этому автомобилю».
