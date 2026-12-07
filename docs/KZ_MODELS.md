# Модели, которые ездят в Казахстане, и статус прошивок

Источник частоты — число объявлений на kolesa.kz (декабрь 2026). Платформы магнитол указаны **только** там, где они подтверждены разбором реальной прошивки лабораторией; остальное помечено «не определено» и не додумывается.

| Марка | Модели (объявления) | Платформа ГУ (подтверждено) | Прошивки в базе |
|---|---|---|---|
| Changan | CS75 Plus 484, CS55 Plus 402, X5 Plus 214, UNI-K 113, Qiyuan Q07 94, Alsvin 66, UNI-V 66, CS75 Pro 57, Eado 49, Hunter Plus 49, CS35 Max 44 | CS55 Plus — MediaTek alps, Android 9, CarPlay | CS55 Plus (резервная копия системы); остальные — нет |
| Geely | Coolray 121, Monjaro 118, Atlas 99+54, Emgrand 89, Galaxy 90, Okavango 59, Emgrand X7 49 | не определено | Emgrand: 3 файла на СберДиске ждут ручного скачивания |
| GAC | GS3 79, GS8 55, GS4 41, Empow 36, M8 15 | не определено | нет |
| Chery | Tiggo (разные), C8 20 | не определено | нет |
| Jetour | X70 Plus 112, X70 99, X90 Plus 93, T2 86, Dashing 61, X50 45, T1 31 | не определено | нет (самый большой пробел) |
| Tank | 300 — 300 | GWM V3, Aptiv R-Car H3, Android 9, CarPlay + Android Auto | есть |
| Haval | Jolion 145, M6 133, H6 115, Dargo 67, H5 40, H9 30, F7x 26 | Dargo/H6 — GWM V3; H3 — Qualcomm msmnile; Jolion — Harman Android 8.1; M6 — закрытый контейнер GWM | Dargo, H6, H3, Jolion есть; M6 — контейнер, не разобран |
| Exeed | LX 90, VX 76, TXL 64, MX 23, RX 23 | TXL — Intel Broxton Android 9; RX — DesaySV Android 11 (SA8155P + QNX) | TXL, RX есть |
| Jaecoo | J7 33, J5 13, J8 9 | не определено | загружаются |
| Omoda | C5 90, S5 45 | не определено | нет |

Приоритет обработки в поиске (`kzPriority` в реестре): Changan, Chery, Haval, Jetour, JAC, Geely, Omoda, Exeed, Jaecoo, Tank, GAC, затем остальные.

Модели добавлены в реестр поиска через `EXTRA_MODELS_KZ` (`src/core/registryExtra.ts`); годы и поколения не придумываются и уточняются при разборе источников.
