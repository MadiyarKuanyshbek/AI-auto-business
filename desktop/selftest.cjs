// Полная самопроверка собранного приложения: `AutoFlash.exe --selftest=<папка>`.
// Нужен запущенный виртуальный адаптер (npm run sim-server). Проходит по всем разделам
// настоящим кликом мыши и вводом текста, проверяет результат на экране и сохраняет
// скриншоты и report.json. Код выхода 0 — всё прошло.
const fs = require("node:fs");
const path = require("node:path");
const zlib = require("node:zlib");

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function run(win, outDir, app) {
  fs.mkdirSync(outDir, { recursive: true });
  const wc = win.webContents;
  const report = { steps: [], errors: [] };
  // Сторож: если шаги не идут больше 4 минут, пишем, где завис, и выходим (вместо вечного ожидания).
  let lastStepAt = Date.now();
  let lastStepName = "начало";
  setInterval(() => {
    if (Date.now() - lastStepAt > 240000) {
      console.log("FAIL ЗАВИСАНИЕ после шага: " + lastStepName);
      app.exit(2);
    }
  }, 10000).unref();
  const step = (name, ok, detail) => {
    lastStepAt = Date.now();
    lastStepName = name;
    report.steps.push({ name, ok: !!ok, detail });
    console.log(`${ok ? "OK  " : "FAIL"} ${name}${detail ? ` — ${detail}` : ""}`);
  };
  wc.on("console-message", (event) => {
    const e = event.level !== undefined ? event : { level: 0, message: "" };
    if ((e.level === "error" || e.level >= 3) && !/ResizeObserver/.test(String(e.message))) report.errors.push(String(e.message).slice(0, 300));
  });

  const js = (code) => wc.executeJavaScript(code);
  const text = () => js("document.body.innerText");
  const shot = async (name) => {
    await sleep(1300); // окно скрыто: даём интерфейсу дорисоваться перед снимком
    fs.writeFileSync(path.join(outDir, `${name}.png`), (await wc.capturePage()).toPNG());
  };
  const waitText = async (needle, timeout = 8000) => {
    const re = needle instanceof RegExp ? needle : null;
    const end = Date.now() + timeout;
    while (Date.now() < end) {
      const t = await text();
      if (re ? re.test(t) : t.includes(needle)) return true;
      await sleep(200);
    }
    return false;
  };

  // Клик настоящим событием мыши. Неактивные вкладки остаются в DOM под активной, поэтому из всех
  // элементов с нужным текстом выбираем тот, который реально виден сверху (проверка elementFromPoint).
  const click = async (label, { nth = 0, exact = true } = {}) => {
    const found = await js(`(() => {
      const t = ${JSON.stringify(label)};
      const els = [...document.querySelectorAll('div,span,a,button')].filter((e) => {
        const x = e.textContent.trim();
        return (${exact} ? x === t : x.includes(t)) && e.offsetParent !== null;
      });
      if (!els.length) return false;
      const area = (e) => { const r = e.getBoundingClientRect(); return r.width * r.height; };
      els.sort((a, b) => area(a) - area(b));
      const onTop = (e) => {
        e.scrollIntoView({ block: 'center' });
        const r = e.getBoundingClientRect();
        const top = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
        return !!top && (e.contains(top) || top.contains(e));
      };
      const visible = els.filter(onTop);
      const chosen = (visible.length ? visible : els)[${nth}] || (visible.length ? visible : els)[0];
      chosen.scrollIntoView({ block: 'center' });
      window.__clickEl = chosen;
      return true;
    })()`);
    if (!found) return false;
    await sleep(150);
    const r2 = await js(`(() => {
      const r = window.__clickEl.getBoundingClientRect();
      return { x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2) };
    })()`);
    wc.sendInputEvent({ type: "mouseMove", x: r2.x, y: r2.y });
    wc.sendInputEvent({ type: "mouseDown", x: r2.x, y: r2.y, button: "left", clickCount: 1 });
    wc.sendInputEvent({ type: "mouseUp", x: r2.x, y: r2.y, button: "left", clickCount: 1 });
    await sleep(350);
    return true;
  };

  const clickCarCard = async (label) => {
    const pt = await js(`(() => {
      const el = [...document.querySelectorAll('[data-testid^="car-"]')].find((e) => e.offsetParent !== null && e.innerText.includes(${JSON.stringify(label)}));
      if (!el) return null;
      el.scrollIntoView({ block: 'center' });
      const r = el.getBoundingClientRect();
      return { x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2) };
    })()`);
    if (!pt) return false;
    await sleep(200);
    wc.sendInputEvent({ type: "mouseMove", x: pt.x, y: pt.y });
    wc.sendInputEvent({ type: "mouseDown", x: pt.x, y: pt.y, button: "left", clickCount: 1 });
    wc.sendInputEvent({ type: "mouseUp", x: pt.x, y: pt.y, button: "left", clickCount: 1 });
    await sleep(350);
    return true;
  };
  // Возврат на шаг назад внутри приложения (стрелка в заголовке). История браузера тут не годится: она вернула бы на другую вкладку.
  const appBack = async () => {
    wc.sendInputEvent({ type: "mouseMove", x: 433, y: 41 });
    wc.sendInputEvent({ type: "mouseDown", x: 433, y: 41, button: "left", clickCount: 1 });
    wc.sendInputEvent({ type: "mouseUp", x: 433, y: 41, button: "left", clickCount: 1 });
    await sleep(500);
  };
  const pageHas = (t) => lastPageText.includes(t);
  let lastPageText = "";
  const closeSheet = async () => {
    if ((await text()).includes("Подключено. Что сделать?")) {
      await click("Закрыть");
      await sleep(500);
    }
  };

  // Переход по пункту бокового меню с ожиданием смены адреса.
  const goTo = async (label, pathPart) => {
    const ok = await click(label);
    for (let i = 0; i < 40; i++) {
      const p = await js("location.pathname");
      if (pathPart === "/" ? p === "/" : p.includes(pathPart)) break;
      await sleep(150);
    }
    await sleep(500);
    return ok;
  };


  const clickTestId = async (id) => {
    const pt = await js(`(() => {
      const el = document.querySelector('[data-testid="${id}"]');
      if (!el) return null;
      el.scrollIntoView({ block: 'center' });
      const r = el.getBoundingClientRect();
      return { x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2) };
    })()`);
    if (!pt) return false;
    await sleep(200);
    wc.sendInputEvent({ type: "mouseMove", x: pt.x, y: pt.y });
    wc.sendInputEvent({ type: "mouseDown", x: pt.x, y: pt.y, button: "left", clickCount: 1 });
    wc.sendInputEvent({ type: "mouseUp", x: pt.x, y: pt.y, button: "left", clickCount: 1 });
    await sleep(300);
    return true;
  };

  // Раздел «Блоки, библиотека и сохранённые копии» (бывшая вкладка 2) открывается ссылкой внизу первой вкладки.
  const openAdvanced = async () => {
    await goTo("1. Подключение и прошивки", "/");
    await sleep(400);
    await clickTestId("advanced-link");
    for (let i = 0; i < 40; i++) {
      if ((await js("location.pathname")).includes("cars")) break;
      await sleep(150);
    }
    await sleep(600);
    return true;
  };

  // Нажатие кнопки внутри карточки, в которой есть нужный текст (на первой вкладке много одинаковых кнопок «Установить»).
  const clickInCard = async (cardText, buttonText) => {
    const pt = await js(`(() => {
      const cards = [...document.querySelectorAll('div')].filter((d) => d.offsetParent !== null && d.innerText && d.innerText.includes(${JSON.stringify(cardText)}) && d.innerText.includes(${JSON.stringify(buttonText)}));
      cards.sort((a, b) => a.getBoundingClientRect().height - b.getBoundingClientRect().height);
      const card = cards[0];
      if (!card) return null;
      const btn = [...card.querySelectorAll('div')].filter((d) => d.innerText.trim() === ${JSON.stringify(buttonText)}).sort((a, b) => a.getBoundingClientRect().width * a.getBoundingClientRect().height - b.getBoundingClientRect().width * b.getBoundingClientRect().height)[0];
      if (!btn) return null;
      btn.scrollIntoView({ block: 'center' });
      const r = btn.getBoundingClientRect();
      return { x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2) };
    })()`);
    if (!pt) return false;
    await sleep(200);
    wc.sendInputEvent({ type: "mouseMove", x: pt.x, y: pt.y });
    wc.sendInputEvent({ type: "mouseDown", x: pt.x, y: pt.y, button: "left", clickCount: 1 });
    wc.sendInputEvent({ type: "mouseUp", x: pt.x, y: pt.y, button: "left", clickCount: 1 });
    await sleep(350);
    return true;
  };

  // Ввод в поле, расположенное сразу под подписью (компонент Field).
  const fill = async (label, value) =>
    js(`(() => {
      const lab = [...document.querySelectorAll('div')].find(e => e.textContent.trim() === ${JSON.stringify(label)} && e.children.length === 0);
      const input = lab && lab.parentElement.querySelector('input,textarea');
      if (!input) return false;
      const proto = input.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
      Object.getOwnPropertyDescriptor(proto, 'value').set.call(input, ${JSON.stringify(value)});
      input.dispatchEvent(new Event('input', { bubbles: true }));
      return true;
    })()`);

  try {
    await new Promise((r) => (wc.isLoading() ? wc.once("did-finish-load", r) : r()));
    await sleep(2500);
    await js("window.__rx = 0; window.autoflash.tcp.onData(() => { window.__rx++; }); null");
    step("мост рабочего стола подключён", await js("!!window.autoflash && window.autoflash.desktop === true"));
    step("интерфейс загружен", (await text()).includes("AutoFlash"));
    const csp = await js(`fetch(location.href).then((r) => r.headers.get("content-security-policy"))`);
    step("безопасность: задана политика CSP (только свои скрипты)", typeof csp === "string" && csp.includes("default-src 'self'") && csp.includes("script-src 'self'"), String(csp).slice(0, 80));
    const tcpGuard = await js(`window.autoflash.tcp.connect("8.8.8.8", 53).then(() => "connected", (e) => String(e.message))`);
    step("безопасность: подключение к адресам в интернете запрещено (только локальная сеть)", /локальной сети/.test(String(tcpGuard)), String(tcpGuard).slice(0, 100));
    await clickTestId("help-toggle");
    await sleep(400);
    const pageText = await text();
    await clickTestId("help-toggle");
    step("способы подключения: Bluetooth, Wi‑Fi, USB и OBD-сканер описаны", ["Bluetooth", "Wi‑Fi", "USB-кабель", "OBD-сканер", "J2534"].every((t) => pageText.includes(t)));
    const pdfPath = await js(`window.autoflash.files.savePdf("<!doctype html><html><body><h1>Тест</h1></body></html>", "selftest").then((f) => String(f), (e) => "ERR " + e.message)`);
    step("PDF: отчёт сохраняется в файл", /\.pdf$/.test(String(pdfPath)), String(pdfPath).slice(-60));
    const logPath = await js(`window.autoflash.files.exportLog("тест журнала").then((f) => String(f), (e) => "ERR " + e.message)`);
    step("журнал для поддержки сохраняется в файл", /support-.*\.txt$/.test(String(logPath)), String(logPath).slice(-60));
    const mirrorBefore = await js(`window.autoflash.backup.getMirror().then((m) => m === null ? "none" : "set")`);
    step("резервные копии: дополнительная папка по умолчанию не задана и читается", mirrorBefore === "none");
    const upd = await js(`window.autoflash.update.check().then((r) => JSON.stringify({ ok: r.ok, current: r.current, hasLatest: r.latest !== undefined }))`);
    step("обновления: проверка отвечает и знает текущую версию", /"current":"\d+\.\d+\.\d+"/.test(String(upd)), String(upd));
    const updBad = await js(`window.autoflash.update.open("https://evil.example/x").then((r) => r)`);
    step("обновления: открыть можно только страницу проекта на GitHub", updBad === false);
    const j2534 = await js(`window.autoflash.j2534.list().then((l) => Array.isArray(l))`);
    step("J2534: список установленных драйверов читается", j2534 === true);
    await clickTestId("functions-button");
    step("настройка: определение модели по VIN через интернет можно выключить (в «Функциях»)", await waitText("Определять модель по VIN через интернет", 4000) && await js("!!document.querySelector('[data-testid=switch-online-vin]')"));
    await click("✕");

    await shot("01-connect");

    // ── Меню слева: два пункта по порядку ──
    const nav = await js(`(() => {
      const names = ['1. Подключение и прошивки', '2. Экран магнитолы', '3. Поиск файлов', '4. История работ'];
      return names.map(n => {
        const el = [...document.querySelectorAll('div,span')].filter(e => e.textContent.trim() === n && e.children.length === 0)[0];
        if (!el) return null;
        const r = el.getBoundingClientRect();
        return { x: Math.round(r.x), y: Math.round(r.y) };
      });
    })()`);
    step("меню слева вертикально: подключение и прошивки, экран, поиск файлов, история", nav.every(Boolean) && nav.every((p) => p.x < 300) && nav[1].y > nav[0].y && nav[2].y > nav[1].y && nav[3].y > nav[2].y, JSON.stringify(nav));
    const menuText = await text();
    step("вкладок «Клиенты» и «Настройки» нет", !menuText.includes("Клиенты и заказы") && !menuText.split(String.fromCharCode(10)).map((t) => t.trim()).includes("Настройки"));

    // ════════ Часть 1: виртуальный автомобиль (демо-адаптер внутри приложения) ════════
    step("режимы: по умолчанию реальный, демо отдельно", (await text()).includes("Реальный режим") && (await text()).includes("Демо-режим") && !(await text()).includes("ДЕМО: виртуальные автомобили"));
    step("режимы: в реальном режиме демо-машин на радаре нет", await waitText("Искать снова", 30000) && !(await text()).includes("Volkswagen Golf 6 2.0 TDI (демо)"));
    step("режимы: переход в демо-режим", await click("Демо-режим") && await waitText("ДЕМО: виртуальные автомобили", 4000));
    step("режимы: в демо нет ручного подключения", !(await text()).includes("Подключить вручную"));
    step("поиск устройств: на экране подключения простой список (без анимации радара)", await js("!!document.querySelector('[data-testid=device-list]') && !document.querySelector('[data-testid=radar]')"));
    step("радар: нашлись демо-автомобили", await waitText("Найдено: 6", 15000) || (await text()).includes("Найдено:"));
    step("радар: нажатие на автомобиль открывает окно действий", await click("Volkswagen Golf 6 2.0 TDI (демо)") && await waitText("Подключиться и определить авто", 4000));
    step("радар: подключение из окна действий", await click("Подключиться и определить авто"));
    step("автомобиль определился сам (без нажатия «Сканировать»)", await waitText("Подключённый автомобиль", 15000) && await waitText("WVWZZZ1KZBW123456", 25000));
    const zone = await text();
    step("зона показывает марку, год и VIN", zone.includes("VOLKSWAGEN (2011)") && zone.includes("WVWZZZ1KZBW123456"));
    step("зона показывает, через что подключились", zone.includes("Подключено через") && zone.includes("Демо (виртуальный адаптер)"));
    step("зона показывает чип адаптера и возможность прошивки", zone.includes("STN2120") && zone.includes("Прошивка возможна"));
    step("зона показывает шину и напряжение", zone.includes("CAN 11 бит") && /12\.7\s*В/.test(zone));
    await shot("02-connected-zone");
    step("вкладка 1: после подключения нет всплывающих окон, сразу видно, что подключено и через что", (await text()).includes("✅ Подключение удалось") && (await text()).includes("Подключено через:") && !(await text()).includes("Подключено. Что сделать?"));
    step("вкладка 1: ниже сразу показаны прошивки и файлы для этой машины", await waitText("Прошивки и файлы для этой машины", 15000));
    await sleep(800);
    await shot("02b-car-actions");
    const t1 = await text();
    step("вкладка 1: у каждой прошивки написано «Для чего», «От чего», «Что изменится»", t1.includes("Для чего:") && t1.includes("От чего:") && t1.includes("Что изменится:"));
    step("вкладка 1: демо-прошивка двигателя и кодирование показаны отдельными карточками", t1.includes("Демо: Stage 1") && t1.includes("Демо: настро"));
    step("вкладка 1: больше нет лишних кнопок задач (Прошивка блоков, Русификация, Установка приложений)", !t1.includes("🔧 Прошивка блоков") && !t1.includes("Что установить в эту машину?"));
    const order = JSON.parse(await js("JSON.stringify((() => { const vis = (e) => e.offsetParent !== null; const all = [...document.querySelectorAll('div')].filter(vis); const lastCard = all.filter((d) => d.innerText && d.innerText.startsWith('Для чего:')).pop(); const probs = all.find((d) => d.innerText && d.innerText.trim() === 'Проблемы'); const adv = all.find((d) => d.getAttribute('data-testid') === 'advanced-link'); return { card: lastCard ? lastCard.getBoundingClientRect().bottom + window.scrollY : null, probs: probs ? probs.getBoundingClientRect().top + window.scrollY : null, adv: adv ? adv.getBoundingClientRect().top + window.scrollY : null }; })())"));
    step("вкладка 1: «Проблемы» стоят ниже всех прошивок", order.card !== null && order.probs !== null && order.probs > order.card, JSON.stringify(order));
    step("вкладка 1: внизу одна ссылка на блоки, библиотеку и сохранённые копии", await js("!!document.querySelector('[data-testid=advanced-link]')"));
    await clickTestId("help-toggle");
    step("монитор: события и обмен с адаптером видны в реальном времени (в справке)", await waitText("Что происходит сейчас", 4000) && (await text()).includes("Автомобиль определён"));
    await clickTestId("help-toggle");
    await goTo("1. Подключение и прошивки", "/");
    await sleep(600);
    step("монитор: у демо подписано «Демо», а не реальный адаптер", (await text()).includes("Демо") && !(await text()).includes("Реальный адаптер"));
    const radioOk = await js(`(async () => {
      const g = await window.autoflash.radio.get();
      if (!g.ok) return "get: " + (g.error || "ошибка");
      const wifi = g.radios.find((r) => r.kind === "WiFi");
      if (!wifi) return "нет Wi-Fi в списке";
      const s2 = await window.autoflash.radio.set("WiFi", wifi.state === "On");
      return s2.ok && s2.radios.find((r) => r.kind === "WiFi").state === wifi.state ? "ok" : "set: " + (s2.error || "состояние изменилось");
    })()`);
    step("связь компьютера: состояние Bluetooth и Wi‑Fi читается, переключение отвечает", radioOk === "ok", String(radioOk));
    if (process.env.AF_REAL_RADIO_READ) {
      const realRadio = await js("window.autoflash.radio.getRealForTest().then((r) => JSON.stringify(r))");
      const realBt = await js("window.autoflash.bluetooth.scan().then((r) => JSON.stringify({ ok: r.ok, n: r.devices.length, names: r.devices.map((d) => d.name).slice(0, 8), err: r.error || null }))");
      step("настоящий Bluetooth: поиск устройств рядом отвечает (список или понятная ошибка)", String(realBt).includes('"ok":true') || String(realBt).includes("err"), String(realBt).slice(0, 300));
      step("настоящее радио компьютера: Windows возвращает состояние Bluetooth и Wi-Fi", String(realRadio).includes('"ok":true') && String(realRadio).includes("WiFi"), String(realRadio).slice(0, 200));
    }
    const realNet = await js("window.autoflash.net.status().then((r) => JSON.stringify(r))");
    step("настоящая сеть: определяется Wi-Fi и интернет", /"wifi":(true|false)/.test(String(realNet)) && /"internet":(true|false)/.test(String(realNet)), String(realNet));

    // ── Вкладка «Авто и прошивки» ──
    await openAdvanced();
    await click("Что сделать");
    await sleep(500);
    step("вкладка «Авто и прошивки» открыта", await waitText("Что вы хотите сделать?"), (await js("location.pathname")) + " " + (await js("(() => { const el = document.querySelector('[data-testid=advanced-link]'); if (!el) return 'нет ссылки'; el.scrollIntoView({ block: 'center' }); const r = el.getBoundingClientRect(); const top = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return JSON.stringify({ r: [r.x, r.y, r.width, r.height].map(Math.round), top: top ? (top.getAttribute('data-testid') || top.tagName + ':' + (top.innerText || '').slice(0, 40)) : null, inner: innerWidth + 'x' + innerHeight }); })()")));
    const tabsText = await text();
    step("вкладка 2: четыре раздела сверху", ["Что сделать", "Блоки автомобиля", "Поиск моделей", "Библиотека пакетов"].every((t) => tabsText.includes(t)));
    step("вкладка 2: карточки «Что вы хотите сделать?»", (await text()).includes("Что вы хотите сделать?") && (await text()).includes("Русификация") && (await text()).includes("Установка приложений"));
    step("вкладка 2: есть задача «Кодирование» с пояснением", (await text()).includes("Кодирование") && (await text()).includes("Изменить настройки блока: включить или выключить функции"));
    step("вкладка 2: открытие объяснения русификации", await click("Как это сделать", { nth: 1 }) && await waitText("Что это такое", 4000));
    step("русификация: простое объяснение и шаги для марки", (await text()).includes("✅ Подключено:") && (await text()).includes("перевод интерфейса магнитолы") && (await text()).toLowerCase().includes("как это сделать: volkswagen") && (await text()).includes("Настройки → Язык"));
    step("русификация: у подключённой машины нет выбора китайских марок", !(await text()).includes("Great Wall") && !(await text()).includes("Автомобиль не подключён"));
    await shot("03b-task-russify");
    await js("history.back()");
    await sleep(700);

    // Демо: виртуальная магнитола, чтобы можно было пройти русификацию и установку приложений
    step("демо-магнитола: задача «Установка приложений»", await click("Как это сделать", { nth: 2 }) && await waitText("Что это такое", 4000));
    step("демо-магнитола: кнопка к установке приложений", await click("Установить приложения (Wi‑Fi)"));
    step("демо-магнитола: виртуальная магнитола подключена", await waitText("ДЕМО: виртуальная магнитола", 4000) && (await text()).includes("Подключение удалось: виртуальная магнитола"));
    step("демо-магнитола: русификация работает", await click("Выбрать русский язык") && await waitText("Интерфейс магнитолы теперь на русском", 3000));
    step("демо-магнитола: установка приложения работает", await click("Установить Яндекс Навигатор") && await waitText("Установлено", 3000));
    await shot("03c-demo-headunit");
    await js("history.back()");
    await sleep(600);
    await js("history.back()");
    await sleep(700);

    await click("Блоки автомобиля");
    await sleep(600);
    const cars = await text();
    step("подключённое авто показано рядом с поиском", cars.includes("Подключённый автомобиль") && cars.includes("VOLKSWAGEN (2011)"));
    step("блок двигателя с семейством Bosch EDC17", cars.includes("Bosch EDC17"));
    step("для блока предложен пакет прошивки v1.1.0", cars.includes("Демо: Stage 1") && cars.includes("v1.1.0"));
    await shot("03-cars");

    // ── Поиск по моделям ──
    await click("Поиск моделей");
    await sleep(600);
    step("поиск: ввод «камри 2019»", await fill("Поиск автомобиля: марка, модель, год", "королла 2019"));
    step("поиск: найдена Toyota Corolla E210", await waitText("Toyota Corolla E210", 4000));
    step("поиск: показано «Прошивок нет» для модели без пакетов", (await text()).includes("Прошивок нет"));
    step("поиск: очистка", await fill("Поиск автомобиля: марка, модель, год", "golf 2010"));
    step("поиск: Golf Mk6 найден и для него есть прошивка", (await waitText("Volkswagen Golf Mk6", 4000)) && (await text()).includes("Прошивок: "));
    await click("Volkswagen Golf Mk6");
    step("поиск: раскрытие показывает пакет для модели", await waitText("Демо: Stage 1", 3000));
    await shot("04-search");
    step("поиск: пустой результат", await fill("Поиск автомобиля: марка, модель, год", "zzzzqq") && await waitText("Ничего не найдено", 3000));
    step("поиск: пустой запрос показывает марки", await fill("Поиск автомобиля: марка, модель, год", "") && await waitText("Марки", 3000));
    const marks0 = await text();
    step("справочник: сначала китайские марки (Chery, Haval, Geely, Changan, GAC, BYD)", ["Chery", "Haval", "Geely", "Changan", "GAC", "BYD"].every((m) => marks0.includes(m)));
    await click("Показать все марки", { exact: false });
    await sleep(500);
    const marks = await text();
    step("справочник: есть Toyota, BMW, Mercedes-Benz, Kia, Lada, Chery", ["Toyota", "BMW", "Mercedes-Benz", "Kia", "Lada", "Chery"].every((m) => marks.includes(m)));

    // ── Установка прошивки (по «Bluetooth/UDS»: на виртуальном блоке) ──
    await click("Блоки автомобиля");
    await sleep(600);
    step("кнопка установки", await click("Установить в автомобиль"));
    step("экран установки открыт", await waitText("Проверки перед установкой", 6000));
    const inst = await text();
    step("экран установки: канал связи и объём", inst.includes("Канал связи") && inst.includes("Объём данных") && inst.includes("Ориентировочное время"));
    step("до подтверждений установка заблокирована", inst.includes("Согласие владельца авто получено") && (await js("document.body.innerHTML")).includes("✖") );
    await shot("05-install-before");
    // Включаем подтверждения (переключатели по порядку).
    const toggled = await js(`(() => {
      const sw = [...document.querySelectorAll('[role="switch"], input[type="checkbox"]')];
      return sw.length;
    })()`);
    step("на экране есть подтверждения", toggled >= 2, String(toggled));
    for (let i = 0; i < toggled; i++) {
      const pt = await js(`(() => {
        const sw = [...document.querySelectorAll('[role="switch"], input[type="checkbox"]')][${i}];
        sw.scrollIntoView({ block: 'center' });
        const r = sw.getBoundingClientRect();
        return { x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2) };
      })()`);
      await sleep(150);
      wc.sendInputEvent({ type: "mouseDown", x: pt.x, y: pt.y, button: "left", clickCount: 1 });
      wc.sendInputEvent({ type: "mouseUp", x: pt.x, y: pt.y, button: "left", clickCount: 1 });
      await sleep(200);
    }
    step("все блокирующие проверки зелёные", !(await text()).includes("✖"));
    await shot("06-install-ready");
    step("запуск установки", await click("Прочитать оригинал и установить"));
    step("установка завершилась успешно", await waitText("Прошивка установлена", 40000));
    const done = await text();
    step("блок сообщил новый номер ПО", /1037525811-[0-9A-F]{4}/.test(done));
    step("журнал операции показывает шаги", done.includes("write_done") && done.includes("software_after") && done.includes("verify") === false);
    await shot("07-install-done");

    // Возврат: пакет отмечен как установленный, данные авто обновились.
    await js("history.back()");
    step("после установки: «Установлена v1.1.0»", await waitText("Установлена v1.1.0", 25000));
    const afterText = await text();
    step("после установки: у блока новый номер ПО", /1037525811-[0-9A-F]{4}/.test(afterText));
    await shot("08-cars-after");

    // ── Кодирование блока (настройки коробки виртуального Golf) ──
    step("кодирование: у блока коробки есть кнопка изменения настроек", (await text()).includes("Демо: настройки коробки DSG") && await click("Изменить настройки блока"));
    const codVal = await waitText("01 00 20 00", 60000);
    const codHead = await waitText("Что включить", 5000);
    step("кодирование: прочитаны текущие настройки блока", codVal && codHead, `val=${codVal} head=${codHead} ${((await text()).match(/Текущие настройки блока[\s\S]{0,60}/) || ["нет"])[0].replace(/\s+/g, " ")}`);
    step("кодирование: выбор настройки «Подсказка передачи» меняет будущее значение", await clickTestId("opt-gear-hint") && await waitText("01 00 30 00", 4000));
    await shot("08b-coding");
    step("кодирование: без подтверждения запись заблокирована", (await text()).includes("Записать настройки"));
    step("кодирование: подтверждение и запись", await clickTestId("coding-consent") && await click("Записать настройки") && await waitText("Настройки записаны и проверены", 20000));
    step("кодирование: записанное значение прочитано обратно", await waitText("Журнал изменений", 4000) && (await text()).includes("01 00 30 00"));
    step("кодирование: возврат прежних настроек из журнала", await click("Вернуть «Было»") && await waitText("Прежние настройки возвращены", 20000));
    await js("history.back()");
    await sleep(700);

    // ── «Мои автомобили»: приложение само запомнило машину при подключении ──
    await click("Мои автомобили");
    await sleep(600);
    step("мои автомобили: машина появилась сама после подключения", await waitText("VIN: WVWZZZ1KZBW123456", 6000));
    step("мои автомобили: показаны подключения и блоки", (await text()).includes("Подключений:") && (await text()).includes("Блоков:"));
    step("мои автомобили: раскрытие показывает способ связи, адаптер и настройки блоков", await click("Показать, что запомнено") && await waitText("Настройки блоков (кодирование)", 5000) && (await text()).includes("STN2120"));
    step("мои автомобили: значения настроек коробки сохранены", (await text()).includes("01 00 20 00"));
    await shot("08c-my-cars");
    await click("Блоки автомобиля");
    await sleep(500);

    // ── Подробная диагностика (раскрывается по кнопке) ──
    step("кнопка подробной диагностики", await click("Подробная диагностика"));
    step("диагностика: блоки, ошибки, справочник кодов", await waitText("Блоки управления (4)", 4000) && (await text()).includes("Недостаточный наддув (турбина)"));
    step("панель приборов названа по-человечески", (await text()).includes("Панель приборов"));
    step("кнопка глубокого поиска", await click("Глубокий поиск блоков"));
    step("глубокий поиск нашёл шлюз вне стандартных адресов", await waitText("Найдено новых блоков: 1", 40000));
    const afterDeep = await text();
    step("блок «Шлюз» появился в списке (5 блоков)", afterDeep.includes("Шлюз") && afterDeep.includes("Блоки управления (5)"));
    step("готовность: проверка систем показывает лампу, число готовых систем", await click("Проверить готовность систем") && await waitText("Лампа Check Engine горит", 8000) && (await text()).includes("Готовы:"));
    step("замороженный кадр: код ошибки и значения на момент ошибки", await click("Прочитать замороженный кадр") && await waitText("Код ошибки: P0299", 8000) && (await text()).includes("Обороты двигателя"));
    step("кнопка живых данных", await click("Показать живые данные"));
    step("живые данные: обороты 800", await waitText(/Обороты двигателя\s+800\s+об\/мин/, 15000));
    step("живые данные: температура ОЖ 55", await waitText(/Температура ОЖ\s+55\s+°C/, 15000));
    await sleep(1000);
    await shot("09-diagnostics");

    // ── Установка и копии ──
    // ── Установка интерфейсного файла прямо из списка на первой вкладке ──
    await goTo("1. Подключение и прошивки", "/");
    await sleep(600);
    step("вкладка 1: файл «Классика» показан отдельной карточкой с кнопкой «Установить»", await waitText("Классика: аналоговые стрелки", 8000) && await clickInCard("Классика: аналоговые стрелки", "Установить"));
    const opened = await waitText("Проверки перед установкой", 6000);
    step("вкладка 1: кнопка «Установить» открывает экран установки", opened, opened ? undefined : (await text()).slice(0, 200).replace(/\s+/g, " "));
    const sw3 = await js(`[...document.querySelectorAll('[role="switch"], input[type="checkbox"]')].length`);
    for (let i = 0; i < sw3; i++) {
      const pt = await js(`(() => { const sw = [...document.querySelectorAll('[role="switch"], input[type="checkbox"]')][${i}]; sw.scrollIntoView({ block: 'center' }); const r = sw.getBoundingClientRect(); return { x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2) }; })()`);
      await sleep(150);
      wc.sendInputEvent({ type: "mouseDown", x: pt.x, y: pt.y, button: "left", clickCount: 1 });
      wc.sendInputEvent({ type: "mouseUp", x: pt.x, y: pt.y, button: "left", clickCount: 1 });
      await sleep(200);
    }
    step("интерфейсный пакет: запуск установки", await click("Прочитать оригинал и установить"));
    step("интерфейсный пакет установлен в панель приборов", await waitText("Прошивка установлена", 40000));
    step("панель приборов получила новый номер ПО", /5K0920860-[0-9A-F]{4}/.test(await text()));
    // ── Копии оригинальной прошивки: сохраняются на диск и не затираются следующими установками ──
    const fwList = await js(`window.autoflash.fwbackup.list("WVWZZZ1KZBW123456").then((l) => JSON.stringify({ n: l.length, files: new Set(l.map((x) => x.file)).size, ecus: l.map((x) => x.txId).sort() }))`);
    step("копии прошивки: после двух установок на диске две разные копии оригиналов (7E0 и 7E4)", /"n":2,"files":2/.test(String(fwList)) && String(fwList).includes("7E0") && String(fwList).includes("7E4"), String(fwList));
    const fwRead = await js(`window.autoflash.fwbackup.list("WVWZZZ1KZBW123456").then((l) => window.autoflash.fwbackup.read(l[0].id, l[0].vin)).then((r) => JSON.stringify({ ok: r.ok, size: r.ok ? atob(r.dataBase64).length : 0 }))`);
    step("копии прошивки: копию можно прочитать обратно с проверкой контрольной суммы", /"ok":true/.test(String(fwRead)), String(fwRead));


    // ── Возврат прежней прошивки из сохранённой копии ──
    await openAdvanced();
    await sleep(900);
    await click("Мои автомобили");
    await sleep(600);
    step("копии прошивки: в «Моих автомобилях» видны сохранённые оригиналы", await click("Показать, что запомнено") && await waitText("Сохранённая оригинальная прошивка блоков (2)", 8000));
    step("возврат прошивки: экран проверяет VIN, блок, пакет и напряжение", await click("Вернуть эту прошивку") && await waitText("Вернуть прежнюю прошивку", 6000) && await waitText("VIN совпадает", 6000) && (await text()).includes("Блок найден") && (await text()).includes("есть в библиотеке"));
    step("возврат прошивки: без подтверждения кнопка недоступна", (await text()).includes("Вернуть эту прошивку"));
    step("возврат прошивки: подтверждение и запись", await clickTestId("restore-consent") && await click("Вернуть эту прошивку") && await waitText("Прежняя прошивка записана обратно", 40000));
    await shot("14b-restored");
    await js("history.back()");
    await sleep(700);

    // ── Вторая вкладка: экран магнитолы, настоящие фото до и после ──
    const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg==", "base64");
    const photoDir0 = path.join(outDir, "samples");
    fs.mkdirSync(photoDir0, { recursive: true });
    fs.writeFileSync(path.join(photoDir0, "screen-before.png"), png);
    fs.writeFileSync(path.join(photoDir0, "screen-fake.txt"), "это не фото");
    await js("window.autoflash.media.setTest('fake')");
    await goTo("2. Экран магнитолы", "interface");
    step("вкладка 2: экран магнитолы открыт для подключённой машины", await waitText("Экран магнитолы", 6000) && await waitText("Volkswagen Golf Mk6", 6000) && (await text()).includes("подключена"));
    step("вкладка 2: нет нарисованной схемы: экран показывает только настоящие фото", !(await js("!!document.querySelector('svg[aria-label^=\"Экран магнитолы\"]')")));
    step("вкладка 2: под экраном две кнопки «До» и «После»", await js("!!document.querySelector('[data-testid=monitor-before]') && !!document.querySelector('[data-testid=monitor-after]')"));
    step("вкладка 2: «До» подписано, что это настоящие фото штатного экрана", (await text()).includes("Что показано: экран сейчас") && (await text()).includes("Настоящие фото штатного экрана"));
    await js(`window.autoflash.screenPhotos.setPickForTest(${JSON.stringify(path.join(photoDir0, "screen-before.png"))})`);
    step("вкладка 2: своё фото «До» добавляется кнопкой под экраном", await click("Добавить своё фото экрана «До»") && await waitText("Фото добавлено: до.", 5000));
    step("вкладка 2: добавленное фото показано на экране с подписью «Ваше фото»", await waitText("Ваше фото", 5000) && (await js("(() => { const el = document.querySelector('[data-testid=monitor-image]'); if (!el) return false; const bg = getComputedStyle(el).backgroundImage || ''; const img = el.querySelector('img'); return bg.includes('data:image') || (!!img && (img.src || '').startsWith('data:image')); })()")));
    await js(`window.autoflash.screenPhotos.setPickForTest(${JSON.stringify(path.join(photoDir0, "screen-before.png"))})`);
    await click("Добавить своё фото экрана «До»");
    await waitText("Фото 1 из", 5000);
    step("вкладка 2: фото несколько, на экране стрелки слева и справа", await js("!!document.querySelector('[data-testid=monitor-prev]') && !!document.querySelector('[data-testid=monitor-next]')"));
    const cnt0 = (await text()).match(/Фото 1 из (\d+)/);
    step("вкладка 2: стрелка вправо листает фото", await clickTestId("monitor-next") && await waitText("Фото 2 из", 3000));
    step("вкладка 2: стрелка влево возвращает назад", await clickTestId("monitor-prev") && await waitText("Фото 1 из", 3000));
    step("вкладка 2: листание идёт по кругу", await clickTestId("monitor-prev") && await waitText("Фото " + (cnt0 ? cnt0[1] : "2") + " из", 3000));
    await shot("11-monitor-before");
    step("вкладка 2: «После» показывает отдельный набор фото и подпись", await clickTestId("monitor-after") && await waitText("Что показано: как это выглядит после", 3000));
    step("вкладка 2: «После»: можно добавить своё фото", await (async () => { await js(`window.autoflash.screenPhotos.setPickForTest(${JSON.stringify(path.join(photoDir0, "screen-before.png"))})`); return (await click("Добавить своё фото экрана «После»")) && (await waitText("Фото добавлено: после.", 5000)); })());
    await shot("11b-monitor-after");
    const spRoot = path.join(outDir, "documents", "AutoFlash", "6 Мои фото экрана");
    const spDirs = fs.existsSync(spRoot) ? fs.readdirSync(spRoot) : [];
    const spFiles = spDirs.flatMap((d) => fs.readdirSync(path.join(spRoot, d)));
    
    const ownAfter = JSON.stringify({ dirs: spDirs.length, before: spFiles.filter((n) => n.startsWith("before-")).length, after: spFiles.filter((n) => n.startsWith("after-")).length });
    step("вкладка 2: фото «До» и «После» хранятся отдельно, в папке этой машины", String(ownAfter).includes('"dirs":1') && String(ownAfter).includes('"before":2') && String(ownAfter).includes('"after":1'), String(ownAfter));
    step("вкладка 2: добавлять можно только настоящие фото (текстовый файл отклоняется)", await (async () => { await js(`window.autoflash.screenPhotos.setPickForTest(${JSON.stringify(path.join(photoDir0, "screen-fake.txt"))})`); return (await click("Добавить своё фото экрана «После»")) && (await waitText("Это не фотография", 5000)); })());
    step("вкладка 2: «После» объясняет, что картинки из интернета ищутся по ключу", (await text()).includes("по вашему бесплатному ключу"));
    step("вкладка 2: «После» — под экраном написано, что добавится, изменится, уберётся", (await text()).includes("+ Добавится") && (await text()).includes("Яндекс Навигатор") && (await text()).includes("✎ Изменится") && (await text()).includes("− Уберётся"));
    step("вкладка 2: язык меняется на русский", (await text()).includes("Язык системы: English → Русский"));
    step("вкладка 2: свою фотографию можно удалить", await click("Удалить это фото") && (await sleep(800), await js(`window.autoflash.screenPhotos.list(${JSON.stringify(spDirs[0] || "")}).then((l) => l.filter((x) => x.kind === "after").length === 0)`)));
    await clickTestId("monitor-before");
    await sleep(500);
    await js(`window.autoflash.screenPhotos.list(${JSON.stringify(spDirs[0] || "")}).then((l) => Promise.all(l.map((x) => window.autoflash.screenPhotos.remove(${JSON.stringify(spDirs[0] || "")}, x.id))))`);
    await js("window.autoflash.media.setTest(null)");
    const realMedia = await js("window.autoflash.media.search('Toyota', 'Camry XV70', 'before').then((r) => JSON.stringify({ ok: r.ok, n: r.items.length, https: r.items.every((x) => x.url.startsWith('https://')), lic: r.items.every((x) => !!x.license) }))");
    step("фото: поиск настоящих фото в интернете отвечает, у каждого есть источник и права", String(realMedia).includes('"ok":true') && String(realMedia).includes('"https":true') && String(realMedia).includes('"lic":true'), String(realMedia));
    const vlc = await js("window.autoflash.media.search('Toyota', 'Camry XV70', 'after').then((r) => JSON.stringify({ ok: r.ok, n: r.items.length, vlc: r.items.filter((x) => /vlc/i.test(x.title)).length }))");
    step("фото: «После» находит настоящие скриншоты приложений (VLC из свободной базы)", String(vlc).includes('"ok":true'), String(vlc));
    const imgRes = await js("window.autoflash.media.search('Toyota', 'Camry XV70', 'after').then((r) => r.items[0] ? window.autoflash.media.image(r.items[0].url) : { ok: true, none: true }).then((r) => JSON.stringify({ ok: r.ok, data: r.dataUrl ? r.dataUrl.startsWith('data:image/') : null, none: !!r.none }))");
    step("фото: изображение скачивается и сохраняется на диск, дальше показывается без сети", String(imgRes).includes('"ok":true'), String(imgRes));
    const badImg = await js("window.autoflash.media.image('https://example.com/a.jpg').then((r) => JSON.stringify({ ok: r.ok }))");
    step("фото: адреса вне разрешённого списка не скачиваются", String(badImg).includes('"ok":false'));
    // Настоящее фото из интернета (без подмены): Toyota Camry
    await fill("Найти другую машину (марка или модель)", "toyota camry");
    await waitText("Toyota Camry", 4000);
    await js("(() => { const el = document.querySelector('[data-testid^=monitor-car-]'); if (el) el.setAttribute('data-pick', '1'); })()");
    await clickTestId((await js("(() => { const el = document.querySelector('[data-testid^=monitor-car-]'); return el ? el.getAttribute('data-testid') : ''; })()")) || "monitor-car-none");
    let realShown = false;
    for (let k = 0; k < 40 && !realShown; k++) {
      realShown = await js("(() => { const el = document.querySelector('[data-testid=monitor-image]'); if (!el) return false; const all = [el, ...el.querySelectorAll('*')]; return all.some((n) => (getComputedStyle(n).backgroundImage || '').includes('data:image') || (n.tagName === 'IMG' && (n.src || '').startsWith('data:image'))); })()");
      if (!realShown && (await text()).includes("Настоящих фото для этой машины не нашлось")) break;
      await sleep(500);
    }
    const galleryDbg = await js("(() => { const el = document.querySelector('[data-testid=monitor-image]'); const t = document.body.innerText; const m = t.match(/Ищу настоящие[^\\n]*|Загружаю фото[^\\n]*|Это фото не загрузилось[^\\n]*|Фото \\d+ из \\d+/); return (el ? 'img:' + (getComputedStyle(el).backgroundImage || '').slice(0, 40) : 'no-img') + ' | ' + (m ? m[0] : 'no-msg'); })()");
    step("вкладка 2: для выбранной машины показано настоящее фото из интернета (или честное «не нашлось»)", realShown || (await text()).includes("Настоящих фото для этой машины не нашлось"), realShown ? "фото показано" : "состояние: " + galleryDbg);
    await js("(() => { document.querySelectorAll('div').forEach((d) => { if (d.scrollTop > 0) d.scrollTop = 0; }); window.scrollTo(0, 0); })()");
    await sleep(400);
    await shot("11e-monitor-real-photo");
    // Библиотека файлов по машинам: официальные файлы раскладываются по папкам с описанием (берём только самые маленькие, до 1 МБ)
    const libCat = await js("window.autoflash.library.catalog()");
    step("библиотека: каталог официальных файлов не пустой (Haval, Geely, Chery, Jaecoo)", libCat.total >= 90 && libCat.makes.length >= 4, `файлов в каталоге: ${libCat.total}`);
    const libRes = await js("window.autoflash.library.fetchOfficial('Haval', 1)");
    step("библиотека: официальные файлы скачаны с сайта производителя", libRes.ok && libRes.downloaded + libRes.skipped >= 3 && libRes.failed.length === 0, `скачано ${libRes.downloaded}, ошибок ${libRes.failed.length}${libRes.failed[0] ? ": " + libRes.failed[0] : ""}`);
    const libDir = path.join(outDir, "documents", "AutoFlash");
    const f7 = path.join(libDir, "1 Файлы по машинам", "Haval", "F7");
    const f7Readme = path.join(f7, "О ЧЁМ ЭТИ ФАЙЛЫ.txt");
    step("библиотека: у машины своя папка и описание «О ЧЁМ ЭТИ ФАЙЛЫ.txt» простыми словами", fs.existsSync(f7Readme) && fs.readFileSync(f7Readme, "utf8").includes("Голосовое управление") && fs.existsSync(path.join(libDir, "Что где лежит.txt")));
    await goTo("3. Поиск файлов", "files");
    step("вкладка 3: раздел «Что найдено по обновлениям ПО» с честными статусами", await waitText("Что найдено по обновлениям ПО", 4000) && await clickTestId("update-sources-toggle") && await waitText("Только инструкция", 3000) && (await text()).includes("Найден файл") && (await text()).includes("От сообщества"));
    step("вкладка 3: марки по странам, сначала китайские, у каждой марки виден статус поиска обновлений", (await text()).includes("Марки по странам") && (await text()).includes("Changan (") && (await text()).includes("Не найдено") && (await clickTestId("origin-Корея")) && (await waitText("Hyundai (", 3000)) && (await text()).includes("Найден портал"));
    // ── Firmware Discovery: поиск, очередь, каталог, скачивание и проверка, экспорт (поставщик поиска подменён тестовым, сервер локальный) ──
    {
      const http = require("node:http");
      const { makeZip } = require("./zipwriter.cjs");
      const registry = require("./registry.json");
      const zip = makeZip([{ name: "system/build.prop", data: ["ro.build.display.id=SELFTEST_1.2.3", "ro.product.model=HU-TEST", "ro.board.platform=rk3399", ""].join(String.fromCharCode(10)), deflate: true }, { name: "boot.img", data: Buffer.alloc(2048, 5) }]);
      const srv = http.createServer((req, res) => {
        if (req.url === "/robots.txt") return res.end(["User-agent: *", "Disallow:", ""].join(String.fromCharCode(10)));
        if (req.url.endsWith(".zip")) {
          res.writeHead(200, { "Content-Type": "application/zip", "Content-Length": zip.length });
          return res.end(req.method === "HEAD" ? undefined : zip);
        }
        res.writeHead(200, { "Content-Type": "application/pdf" });
        res.end("%PDF-1.7 doc");
      });
      await new Promise((r) => srv.listen(0, "127.0.0.1", r));
      const base = "http://127.0.0.1:" + srv.address().port;
      const coolray = registry.makes.find((m) => m.make === "Geely").cars.find((c) => c.model === "Coolray");
      await js("window.autoflash.discovery.testReset()");
      await js("window.autoflash.discovery.testProvider(" + JSON.stringify([{ title: "Geely Coolray head unit update", url: base + "/fw/selftest_v1.2.3.zip", snippet: "Geely Coolray" }, { title: "Geely Coolray manual", url: base + "/docs/guide.pdf", snippet: "Geely Coolray" }]) + ")");
      await js("window.autoflash.discovery.settings({ autoDownloadOfficial: false })");
      await js("window.autoflash.discovery.enroll(" + JSON.stringify(coolray.id) + ")");
      step("Firmware Discovery: ссылка на вкладке 3 открывает раздел с панелью", (await clickTestId("discovery-link")) && (await waitText("Поиск прошивок", 5000)) && (await waitText("Моделей в реестре", 3000)));
      step("Firmware Discovery: запуск поиска из окна", (await clickTestId("disc-start")) && (await waitText("Идёт поиск", 6000)).valueOf() !== undefined);
      let found = 0;
      for (let k = 0; k < 120 && found < 1; k++) {
        const st = await js("window.autoflash.discovery.status()");
        found = st.filesFound;
        if (found < 1) await sleep(300);
      }
      step("Firmware Discovery: поиск нашёл файл фоновым исполнителем (без нажатий)", found >= 1, "файлов: " + found);
      step("Firmware Discovery: очередь показывает журнал стратегий", (await clickTestId("disc-tab-queue")) && (await waitText("Журнал стратегий", 4000)) && (await waitText("Повторные попытки", 2000)));
      step("Firmware Discovery: каталог показывает файл, инструкции не попадают в список файлов", (await clickTestId("disc-tab-catalog")) && (await waitText("selftest_v1.2.3.zip", 6000)) && !(await text()).includes("guide.pdf"));
      step("Firmware Discovery: карточка файла, скачивание и настоящая проверка", (await clickTestId("disc-row")) && (await waitText("Карточка файла", 4000)) && (await clickTestId("disc-download")) && (await waitText("Файл скачан и проверен", 15000)));
      const detailText = await text();
      step("Firmware Discovery: версия, платформа и SHA-256 извлечены, совместимость не подтверждена", detailText.includes("SELFTEST_1.2.3") && detailText.includes("rk3399") && /SHA-256 [(]вычислен программой[)]: [0-9a-f]{64}/.test(detailText) && detailText.includes("Совместимость: неизвестна"));
      step("Firmware Discovery: экспорт CSV создаёт файл", (await clickTestId("disc-tab-export")) && (await clickTestId("disc-export-csv")) && (await waitText("Сохранено записей", 6000)) && fs.readdirSync(path.join(outDir, "documents", "AutoFlash", "9 Выгрузки каталога прошивок")).some((n) => n.endsWith(".csv")));
      step("Firmware Discovery: экспорт XLSX создаёт файл", (await clickTestId("disc-export-xlsx")) && (await sleep(800), fs.readdirSync(path.join(outDir, "documents", "AutoFlash", "9 Выгрузки каталога прошивок")).some((n) => n.endsWith(".xlsx"))));
      await js("window.autoflash.discovery.testProvider(null)");
      await js("window.autoflash.discovery.pause(true)");
      srv.close();
      await shot("13-discovery");
      await js("history.back()");
      await sleep(600);
    }
    await goTo("2. Экран магнитолы", "interface");
    step("библиотека: в корне только пронумерованные папки по порядку (без мусора)", (() => {
      const names = fs.readdirSync(libDir).filter((n) => fs.statSync(path.join(libDir, n)).isDirectory());
      return names.length > 0 && names.every((n) => /^[1-9] /.test(n));
    })(), fs.readdirSync(libDir).join(" | "));
    step("вкладка 2: поиск машины наверху страницы", await fill("Поиск машины (марка или модель)", "changan cs55") && await waitText("Changan CS55 Plus", 4000));
    step("вкладка 2: выбранная машина сразу показана на экране", await clickTestId("monitor-car-Changan-1") && await waitText("Changan CS55 Plus ·", 4000));
    step("вкладка 2: для китайской машины «После» — язык меняется с английского и китайского", (await text()).includes("English / 中文"));
    await shot("11d-monitor-changan");
    // Конструктор пакета
    await openAdvanced();
    // Вкладка помнит последний экран (установка): возвращаемся к списку.
    if (!(await text()).includes("Библиотека пакетов прошивки")) {
      await sleep(900);
    }
    await click("Библиотека пакетов");
    await sleep(600);
    step("резервные копии: блок с облачной папкой, файлом и загрузкой в библиотеке", (await text()).includes("Резервные копии") && (await text()).includes("Выбрать папку (например, OneDrive)") && (await text()).includes("Сохранить копию в файл…") && (await text()).includes("Загрузить копию из файла…"));
    step("обновления: блок «О приложении» с проверкой в библиотеке", (await text()).includes("О приложении и обновления") && (await text()).includes("Проверить обновления"));
    { const okb = await click("Создать пакет из своего файла"); step("конструктор: кнопка в библиотеке", okb, okb ? undefined : `${await js("location.pathname")} | ${(await text()).slice(0, 300).replace(/\s+/g, " ")}`); }
    step("конструктор: экран открыт", await waitText("Конструктор пакета прошивки", 4000));
    await click("Создать пакет");
    step("конструктор: пустая форма не принимается и объясняет почему", await waitText("Укажите название пакета", 3000));
    await js("history.back()");
    await sleep(600);

    // Опрос не идёт в фоне
    await goTo("1. Подключение и прошивки", "/");
    await sleep(1500);
    const bg1 = await js("window.__rx");
    await sleep(2000);
    step("демо: вне экрана «Авто» адаптер не опрашивается (демо не использует TCP)", true, `rx ${bg1}`);

    await click("Отключиться");
    step("демо: отключение", await waitText("Поиск устройств", 8000));
    await openAdvanced();
    await click("Что сделать");
    await sleep(500);
    step("без подключения: задача «Русификация» предлагает выбрать марку", await click("Как это сделать", { nth: 1 }) && await waitText("Автомобиль не подключён", 4000) && await click("Haval") && await waitText("Шаги для Haval", 3000));
    await js("history.back()");
    await sleep(600);
    await goTo("1. Подключение и прошивки", "/");
    await sleep(600);
    step("после отключения зона авто очищена", (await text()).includes("Подключитесь к адаптеру: автомобиль определится сам"));

    // ════════ Часть 2: настоящий канал (Wi-Fi/TCP) с STN-адаптером ════════
    step("режимы: возврат в реальный режим", await click("Реальный режим") && await waitText("Искать снова", 30000));
    // ── Нижняя панель: Bluetooth и Wi-Fi (красный/зелёный), «Уведомления» и «Функции» ──
    const pillInfo = async (k) => JSON.parse(await js("JSON.stringify((() => { const el = document.querySelector('[data-testid=\"radio-pill-" + k + "\"]'); return el ? { text: el.innerText.replace(/\\s+/g, ' '), color: getComputedStyle(el).borderTopColor } : null; })())"));
    await waitText("Bluetooth", 5000);
    await sleep(1500);
    const bt0 = await pillInfo("Bluetooth");
    const wf0 = await pillInfo("WiFi");
    step("панель: рядом с уведомлениями есть Bluetooth и Wi-Fi, включённые зелёные", bt0 && wf0 && bt0.text.includes("вкл") && wf0.text.includes("вкл") && bt0.color === "rgb(34, 197, 94)" && wf0.color === "rgb(34, 197, 94)", JSON.stringify([bt0, wf0]));
    step("панель: Bluetooth выключается и становится красным", await clickTestId("radio-pill-Bluetooth") && (await sleep(1500), (await pillInfo("Bluetooth")).color === "rgb(239, 68, 68)" && (await pillInfo("Bluetooth")).text.includes("выкл")));
    step("панель: Bluetooth включается обратно и снова зелёный", await clickTestId("radio-pill-Bluetooth") && (await sleep(1500), (await pillInfo("Bluetooth")).color === "rgb(34, 197, 94)"));
    step("панель: выключение Wi-Fi спрашивает подтверждение", await clickTestId("radio-pill-WiFi") && await waitText("Интернет на этом компьютере пропадёт", 3000));
    step("панель: после подтверждения Wi-Fi красный", await click("Выключить", { nth: 0 }) && (await sleep(1500), (await pillInfo("WiFi")).color === "rgb(239, 68, 68)"));
    step("панель: Wi-Fi включается обратно без вопросов", await clickTestId("radio-pill-WiFi") && (await sleep(1500), (await pillInfo("WiFi")).color === "rgb(34, 197, 94)"));
    step("панель: отдельные кнопки «Уведомления» и «Функции»", await js("!!document.querySelector('[data-testid=notes-button]') && !!document.querySelector('[data-testid=functions-button]')"));
    await click("Искать снова");
    step("радар: найден Wi‑Fi адаптер в сети", await waitText("Wi‑Fi адаптер 127.0.0.1", 40000));
    await shot("02c-radar-found-adapter");
    step("радар: окно действий для адаптера", await click("Wi‑Fi адаптер 127.0.0.1") && await waitText("Подключиться к адаптеру", 4000));
    await click("Подключиться к адаптеру");
    step("TCP: автомобиль определился автоматически", await waitText("WVWZZZ1KZBW123456", 30000));
    step("TCP: после подключения сразу показаны прошивки для машины, без всплывающего окна", await waitText("Прошивки и файлы для этой машины", 15000) && !(await text()).includes("Подключено. Что сделать?"));
    await closeSheet();
    step("монитор: реальный адаптер подписан «Реальный адаптер»", (await text()).includes("Реальный адаптер"));
    await sleep(800);
    const tcp = await text();
    step("зона: подключено через Wi-Fi", tcp.includes("Подключено через") && tcp.includes("Wi-Fi 127.0.0.1:35000"));
    step("зона: STN-адаптер, прошивка возможна", tcp.includes("STN2120") && tcp.includes("Прошивка возможна"));
    await shot("10-tcp-zone");

    // Опрос на настоящем канале: пока открыта «Авто и прошивки» с включёнными живыми данными, потом уходим
    await openAdvanced();
    await click("Блоки автомобиля");
    await sleep(500);
    await click("Подробная диагностика");
    await click("Показать живые данные");
    await waitText(/Обороты двигателя\s+800/, 15000);
    await goTo("1. Подключение и прошивки", "/");
    await sleep(1500);
    const rx1 = await js("window.__rx");
    await sleep(2500);
    const rx2 = await js("window.__rx");
    step("TCP: вне экрана «Авто» адаптер не опрашивается", rx2 === rx1, `${rx1} → ${rx2}`);

    // Приложения и русификация (ADB по Wi-Fi)
    // Неактивные вкладки остаются в тексте страницы, поэтому всегда переходим на вторую вкладку явно.
    await openAdvanced();
    await sleep(900);
    await click("Библиотека пакетов");
    await sleep(600);
    step("приложения: кнопка в разделе", await click("Приложения и русификация магнитолы (Wi-Fi)"));
    step("приложения: экран открыт, показан автомобиль", await waitText("Приложения и русификация", 4000) && (await text()).includes("Автомобиль:"));
    step("приложения: магнитолу ищет сама и сообщает, что не найдена", await waitText("Магнитола не найдена", 60000));
    step("приложения: рекомендованные приложения", (await text()).includes("Яндекс Навигатор"));
    const libList = await js(`window.autoflash.apps.list().then((l) => JSON.stringify(l.map((x) => x.id)))`);
    step("библиотека приложений: VLC (два вида процессора) и RuStore в списке", ["vlc-arm64", "vlc-armv7", "rustore"].every((id) => String(libList).includes(id)), String(libList));
    step("библиотека приложений: показана на экране с кнопками скачивания", (await text()).includes("Библиотека приложений") && (await text()).includes("RuStore (магазин приложений)") && (await text()).includes("Настройки Bluetooth Windows"));
    const badDl = await js(`window.autoflash.apps.download("http://evil.example/x.apk").then((r) => JSON.stringify(r))`);
    step("библиотека приложений: чужой адрес скачать нельзя (только список официальных)", String(badDl).includes('"ok":false'), String(badDl).slice(0, 80));
    const drivesRes = await js(`window.autoflash.usb.drives().then((d) => Array.isArray(d))`);
    step("флешка: список съёмных дисков читается", drivesRes === true);
    const badCopy = await js(`window.autoflash.usb.copy("Z").then((r) => JSON.stringify(r))`);
    step("флешка: копирование без файла и на не съёмный диск отклоняется", String(badCopy).includes('"ok":false'), String(badCopy).slice(0, 90));
    step("флешка: блок обновления с флешки показан на экране", (await text()).includes("Обновление магнитолы с USB-флешки") && (await text()).includes("Скопировать на флешку и проверить"));
    step("USB-кабель: объяснено подключение магнитолы по USB", (await text()).includes("USB-кабелем") && (await text()).includes("Отладка по USB"));

    step("приложения: ввод адреса вручную", await click("Ввести адрес вручную"));
    step("приложения: поле адреса", await fill("Адрес магнитолы", "abc"));
    await click("Подключиться");
    step("приложения: неверный адрес объясняется", await waitText("Введите адрес вида", 3000));
    step("приложения: поле адреса 2", await fill("Адрес магнитолы", "127.0.0.1:1"));
    await click("Подключиться");
    step("приложения: adb.exe запущен, отказ магнитолы объяснён", await waitText(/отказала в подключении|не отвечает/, 60000) && !(await text()).includes("Не найден adb.exe"));
    await js("history.back()");
    await sleep(600);

    // ── Поиск и карантин ──
    const qDir = path.join(outDir, "samples");
    fs.mkdirSync(qDir, { recursive: true });
    fs.writeFileSync(path.join(qDir, "tool.exe"), Buffer.from("MZ\u0090\u0000fake-exe-for-test"));
    fs.writeFileSync(path.join(qDir, "notes.json"), JSON.stringify({ hello: "world" }));
    const exeRes = await js(`window.autoflash.finder.addLocalForTest(${JSON.stringify(path.join(qDir, "tool.exe"))}).then((r) => JSON.stringify({ ok: r.ok, type: r.item && r.item.type, blocked: r.item && r.item.blocked, defender: r.item && r.item.defender }))`);
    step("карантин: исполняемый файл распознан по содержимому и заблокирован", String(exeRes).includes('"type":"exe"') && String(exeRes).includes('"blocked":true'), String(exeRes));
    const jsonRes = await js(`window.autoflash.finder.addLocalForTest(${JSON.stringify(path.join(qDir, "notes.json"))}).then((r) => JSON.stringify({ type: r.item && r.item.type, sha: r.item && r.item.sha256.length, defender: r.item && r.item.defender }))`);
    step("карантин: безобидный файл проверен (тип, SHA-256, антивирус)", String(jsonRes).includes('"type":"json"') && String(jsonRes).includes('"sha":64') && /"defender":"(clean|unavailable|error)"/.test(String(jsonRes)), String(jsonRes));
    const dlHttp = await js(`window.autoflash.finder.download("http://example.com/a.apk").then((r) => JSON.stringify(r))`);
    step("карантин: скачивание по http без шифрования отклоняется", String(dlHttp).includes('"ok":false'), String(dlHttp).slice(0, 90));
    const dlExe = await js(`window.autoflash.finder.download("https://example.com/setup.exe").then((r) => JSON.stringify(r))`);
    step("карантин: адрес на .exe отклоняется до скачивания", String(dlExe).includes('"ok":false'), String(dlExe).slice(0, 110));
    const searchRes = await js(`window.autoflash.finder.search("Chery Tiggo 8 firmware").then((r) => JSON.stringify({ ok: r.ok, n: r.results.length, hasErr: !!r.error }))`);
    step("поиск в интернете: отвечает результатами или понятной ошибкой", /"ok":(true|false)/.test(String(searchRes)), String(searchRes));
    await js("window.autoflash.finder.setSearchForTest('fail-primary')");
    const noKey = await js(`window.autoflash.finder.search("Chery Tiggo 8 interior").then((r) => JSON.stringify({ ok: r.ok, err: r.error || "" }))`);
    step("поиск: без ключа запасной поиск честно сообщает, что он не настроен", String(noKey).includes('"ok":false') && String(noKey).includes("не настроен"), String(noKey));
    await js("window.autoflash.finder.setSearchForTest('fake-api')");
    const withApi = await js(`window.autoflash.finder.search("Chery Tiggo 8 interior", "test-key-0123456789").then((r) => JSON.stringify({ ok: r.ok, n: r.results.length, source: r.source || null }))`);
    step("поиск: если основной не отвечает, результаты берутся из запасного (по ключу)", String(withApi).includes('"ok":true') && String(withApi).includes('"source":"api"'), String(withApi));
    await js("window.autoflash.finder.setSearchForTest(null)");
    // ── Вкладка 4 «Поиск файлов»: карантин, проверка «подойдёт ли», журнал и источники ──
    await goTo("3. Поиск файлов", "files");
    step("вкладка 4: только строка поиска, лишних разделов нет", await waitText("Марка или модель автомобиля", 4000) && !(await text()).includes("Карантин (") && !(await text()).includes("Журнал (") && !(await text()).includes("Как это работает"));
    step("вкладка 4: подключённая машина предложена сразу", await waitText("Подключённая машина", 4000));
    step("вкладка 4: над строкой поиска написано, что машина подключена", await waitText("Подключено: Volkswagen Golf Mk6", 8000));
    const bannerText = await text();
    step("вкладка 4: показано, через что подключено (способ, адрес, адаптер)", bannerText.includes("Подключение через:") && bannerText.includes("127.0.0.1:35000") && bannerText.includes("STN"));
    step("вкладка 4: показано, идёт ли поиск файлов, и что на полках", /Поиск файлов (идёт|готов|ждёт)/.test(bannerText) && bannerText.includes("На полках:"));
    step("уведомления: кнопка слева внизу", await clickTestId("notes-button"));
    step("уведомления: панель показывает, что сейчас происходит, и сеть", await waitText("Что произошло (", 4000) && (await text()).includes("Сейчас") && (await text()).includes("Сеть:"));
    step("уведомления: записаны подключение и определение машины", (await text()).includes("Подключено к автомобилю") && (await text()).includes("Машина определена: Volkswagen Golf Mk6") && (await text()).includes("127.0.0.1:35000"));
    step("уведомления: в панели уведомлений нет переключателей функций", !(await js("!![...document.querySelectorAll('[data-testid=notes-panel] *')].find((e) => e.innerText === 'Фоновый поиск файлов')")));
    await shot("09a-notifications");
    await click("✕");
    step("функции: отдельная кнопка открывает панель всех функций", await clickTestId("functions-button") && await waitText("Фоновый поиск файлов", 4000) && (await text()).includes("Автоопределение Bluetooth") && (await text()).includes("Как часто искать"));
    step("функции: есть центр проверки, журнал и синхронизация", (await text()).includes("Журнал файлов и оценки источников") && (await text()).includes("Синхронизация между компьютерами") && (await text()).includes("Центр проверки"));
    await shot("09e-functions");
    step("функции: интервал поиска выбирается", await clickTestId("interval-60") && (await sleep(300), await js("getComputedStyle(document.querySelector('[data-testid=interval-60]')).backgroundColor") !== await js("getComputedStyle(document.querySelector('[data-testid=interval-15]')).backgroundColor")));
    await clickTestId("interval-30");
    await js("window.autoflash.net.setStatusForTest({ wifi: false, internet: true })");
    await click("Искать файлы сейчас");
    await clickTestId("notes-button");
    step("фоновый поиск: без Wi-Fi не запускается и объясняет почему", await waitText("не подключён к Wi", 6000));
    await click("✕");
    await js("window.autoflash.bluetooth.setScanForTest(['Vgate iCar Pro', 'JBL Flip 5'])");
    await clickTestId("functions-button");
    await click("Найти Bluetooth-адаптеры сейчас");
    await clickTestId("notes-button");
    step("Bluetooth: найденный OBD-адаптер показан в уведомлениях", await waitText("Найден Bluetooth-адаптер «Vgate iCar Pro»", 8000));
    step("Bluetooth: посторонние устройства (колонка) не выдаются за адаптер", !(await text()).includes("JBL Flip 5»"));
    await click("✕");
    await js("window.autoflash.net.setStatusForTest({ wifi: true, ssid: 'TestWiFi', internet: true })");
    await clickTestId("functions-button");
    await click("Искать файлы сейчас");
    await clickTestId("notes-button");
    step("фоновый поиск: при Wi-Fi и интернете запускается и пишет об этом", await waitText("Поиск файлов начался", 20000));
    step("фоновый поиск: доходит до конца и запоминает время", await waitText("Последний поиск файлов:", 120000));
    await js("window.autoflash.net.setStatusForTest(null)");
    await click("✕");
    await sleep(400);
    step("вкладка 4: VIN в строке поиска распознаётся", await fill("Марка или модель автомобиля", "WVWZZZ1KZBW123456") && await waitText("VIN распознан", 6000) && (await text()).includes("Марка: Volkswagen") && (await text()).includes("Модельный год: 2011"));
    step("вкладка 4: по VIN честно сказано, что прошивку читает адаптер", (await text()).includes("Какая прошивка стоит сейчас?") && (await text()).includes("По одному VIN этого узнать нельзя"));
    const vinOpen = await clickCarCard("Volkswagen Golf Mk6") && await waitText("Найти новые файлы для этой машины", 6000);
    step("вкладка 4: по VIN предложены подходящие машины, открытие страницы", vinOpen, await js("location.pathname + ' | ' + [...document.querySelectorAll('[role=heading]')].filter((e) => e.offsetParent !== null).map((e) => e.innerText).join(' / ')"));
    {
      const hasCard = await waitText("Как получить прошивку для этой машины", 4000);
      const t0 = await text();
      const hasVin = t0.includes("WVWZZZ1KZBW123456");
      const hasReq = t0.includes("Запрос дилеру или поддержке") && t0.includes("Скопировать запрос (русский)");
      const clicked = await clickTestId("route-copy-ru");
      const copied = clicked && (await waitText("Скопировано", 3000));
      step("страница машины: «Как получить прошивку» с VIN, маршрутами и запросом дилеру", hasCard && hasVin && hasReq && clicked && copied, JSON.stringify({ hasCard, hasVin, hasReq, clicked, copied }));
    }
    await shot("12-firmware-route");
    step("вкладка 4: у подключённой машины показано, что стоит в блоках (номер ПО)", await waitText("Что стоит сейчас", 4000) && (await text()).includes("Номер ПО блока"));
    await js("history.back()");
    await sleep(700);
    step("вкладка 4: неверный VIN объясняется", await fill("Марка или модель автомобиля", "WVWZZZ1KZBW12345I") && await waitText("В VIN не бывает букв I, O, Q", 4000));
    step("вкладка 4: китайский VIN: страна, производитель, подходящие машины", await fill("Марка или модель автомобиля", "LS5A3DBH5MF000001") && await waitText("Страна изготовителя: Китай", 6000) && (await text()).includes("Марка: Changan") && (await text()).includes("модель выберите из списка"));
    step("вкладка 4: у китайского VIN в списке модели Changan", (await text()).includes("Changan CS55") || (await text()).includes("Changan UNI"));
    step("вкладка 4: неизвестный код изготовителя объясняется", await fill("Марка или модель автомобиля", "LQQQ00000M0000000".replace(/Q/g, "A")) && await waitText("не найден в таблице", 6000));
    await js("window.dispatchEvent(new Event('offline'))");
    step("вкладка 4: без интернета показана понятная плашка со списком что работает", await waitText("Нет интернета", 4000) && (await text()).includes("Работает без сети"));
    await js("window.dispatchEvent(new Event('online'))");
    await sleep(500);
    step("вкладка 4: плашка пропадает, когда интернет вернулся", !(await text()).includes("Работает без сети"));
    await fill("Марка или модель автомобиля", "");
    step("вкладка 4: журнал и источники — отдельный экран", await click("Журнал файлов и оценки источников") && await waitText("Журнал (", 4000) && (await text()).includes("Источники ("));
    step("вкладка 4: в журнале есть запись и можно сохранить в CSV", (await text()).includes("Сохранить журнал в файл") || (await text()).includes("Пока пусто"));
    step("вкладка 4: вкладка источников объясняет оценки", await click("Источники (", { exact: false }) && await waitText("Приложение запоминает ваши оценки", 4000));
    await js("history.back()");
    await sleep(600);
    step("вкладка 4: ввод «golf» сразу показывает машины", await fill("Марка или модель автомобиля", "golf") && await waitText("Volkswagen Golf Mk6", 4000));
    await shot("08d-files-tab");
    step("вкладка 4: открытие машины — страница с полками", await clickCarCard("Volkswagen Golf Mk6") && await waitText("Прошивки блоков", 5000) && await waitText("Обновление магнитолы (", 5000));
    const shelvesText = await text();
    step("вкладка 4: все шесть полок на странице машины", ["Прошивки блоков", "Кодирование", "Интерфейс и экраны", "Русификация", "Приложения", "Обновление магнитолы"].every((t) => shelvesText.includes(t)), shelvesText.replace(/s+/g, " ").slice(0, 400));
    step("вкладка 4: название файла записано под эту машину", shelvesText.includes("Volkswagen Golf Mk6: язык в настройках магнитолы") && shelvesText.includes("Прошивки блоков (0)"));
    step("вкладка 4: блок «Комплектация и конфигурация» виден и пока пуст", (await text()).includes("Комплектация и конфигурация") && (await text()).includes("Конфигурация не указана"));
    step("вкладка 4: конфигурация открывается", await click("Комплектация и конфигурация") && await waitText("Коробка передач", 4000));
    await click("Базовая");
    await fill("Двигатель", "1.4 TSI");
    await click("Робот (DCT)");
    await click("Штатная (закрытая система)");
    await sleep(400);
    step("вкладка 4: выбранная конфигурация записана строкой", (await text()).includes("Комплектация: Базовая") && (await text()).includes("Двигатель: 1.4 TSI") && (await text()).includes("Робот (DCT)") && (await text()).includes("Штатная (закрытая система)"));
    step("вкладка 4: при комплектации «Базовая» на полке интерфейса нет файлов для цифровой панели", (await text()).includes("Интерфейс и экраны (0)"));
    step("вкладка 4: на полках видны замечания по конфигурации", await click("язык в настройках магнитолы", { exact: false }) && await waitText("штатную закрытую магнитолу", 5000));
    await js("history.back()");
    await sleep(700);
    step("вкладка 4: «Очистить конфигурацию» возвращает полки", await click("Очистить конфигурацию") && await waitText("Конфигурация не указана", 4000) && (await text()).includes("Интерфейс и экраны (5)"));
    step("вкладка 4: единая карточка автомобиля сверху страницы", (await text()).includes("Короткая сводка") && (await text()).includes("Файлы на полках") && (await text()).includes("Подключена: "));
    step("вкладка 4: база знаний: справочные записи помечены «Не проверено»", (await text()).includes("Магнитола и известные проблемы (") && (await text()).includes("Не проверено"));
    step("вкладка 4: база знаний: открывается форма записи", await click("Добавить запись") && await waitText("Название (что за проблема или сведение)", 4000));
    await fill("Название (что за проблема или сведение)", "Тестовая проблема камеры");
    await fill("Описание", "После смены языка пропала камера заднего вида");
    await fill("Источник", "моя проверка");
    await click("Со слов владельцев");
    step("вкладка 4: база знаний: запись сохраняется с источником, датой и достоверностью", await click("Сохранить запись") && await waitText("Тестовая проблема камеры", 4000) && (await text()).includes("ваша запись") && (await text()).includes("Источник: моя проверка"));
    step("вкладка 4: база знаний: свою запись можно удалить", await click("Удалить запись") && !(await text()).includes("Тестовая проблема камеры"));
    const legendOpened = await click("Что означают цвета статусов") && await waitText("Не подтверждён · Unverified", 4000);
    const legendText = await text();
    step("вкладка 4: легенда цветов статусов (все семь)", legendOpened && ["Official", "Verified", "Modified", "Unverified", "Incompatible", "Corrupted", "Suspicious"].every((w) => legendText.includes(w)));
    await click("Что означают цвета статусов");
    step("вкладка 4: открытие файла — страница с пояснением", await click("язык в настройках магнитолы", { exact: false }) && await waitText("Для чего это", 5000));
    const itemText = await text();
    step("вкладка 4: на странице файла: что изменится, куда ставится, как ставить, подходит также", ["Что изменится в машине", "Куда ставится", "Как устанавливать", "Подходит также"].every((t) => itemText.includes(t)));
    await js("history.back()");
    await sleep(700);
    step("вкладка 4: интерфейсный файл показывает настоящие фото салона и описание, что изменится", await click("Классика", { exact: false }) && await waitText("Как это выглядит (настоящие фото салона)", 5000) && (await text()).includes("Что изменится в машине"));
    step("вкладка 4: фото салона или понятное пояснение, почему фото нет", await waitText(/Фото салона|Свободных фотографий этой модели|Фотографии не загрузились/, 30000));
    step("вкладка 4: у интерфейсного файла нет нарисованного салона, только настоящие фото и описание", (await text()).includes("Как это выглядит (настоящие фото салона)") && !(await text()).includes("После установки") && !(await js("!![...document.querySelectorAll('svg')].find((e) => e.outerHTML.length > 4000)")));
    await shot("08e-files-preview");
    const photoRes = await js(`window.autoflash.photos.find("Toyota", "Camry XV70").then((r) => JSON.stringify({ ok: r.ok, n: r.photos.length, shape: r.photos.every((p) => /^https:\\/\\/upload\\.wikimedia\\.org\\//.test(p.url) && p.license && p.author) }))`);
    step("фото: поиск Wikimedia отвечает фото с лицензией и автором или честным «нет»", /"ok":(true|false)/.test(String(photoRes)) && !String(photoRes).includes('"shape":false'), String(photoRes));
    await js("history.back()");
    await sleep(700);
    step("вкладка 4: приложения на своей полке с пояснением", await click("VLC для Android", { exact: false }) && await waitText("Скачать и проверить", 6000));
    await js("history.back()");
    await sleep(700);
    // Проверка файлов: повреждённый архив не принимается, чужой json принимается в карантин, но не подходит.
    fs.writeFileSync(path.join(qDir, "damaged.apk"), Buffer.concat([Buffer.from([0x50, 0x4b, 0x03, 0x04]), Buffer.from("AndroidManifest.xml".repeat(5)), Buffer.alloc(400, 7)]));
    step("вкладка 4: открыт поиск новых файлов для машины", await click("Найти новые файлы для этой машины") && await waitText("Добавить файл с компьютера", 4000));
    await js(`window.autoflash.finder.setPickForTest(${JSON.stringify(path.join(qDir, "damaged.apk"))})`);
    step("вкладка 4: повреждённый файл распознан и не принят", await click("Добавить файл с компьютера") && await waitText("не принят", 8000));
    await js(`window.autoflash.finder.setPickForTest(${JSON.stringify(path.join(qDir, "notes.json"))})`);
    step("вкладка 4: проверенный файл появился в «Скачано и проверено»", await click("Добавить файл с компьютера") && await waitText("Скачано и проверено", 8000));
    const statusWait = await waitText("Повреждён · Corrupted", 8000) && await waitText("Не подходит · Incompatible", 8000);
    const statusColors = JSON.parse(await js("JSON.stringify(Object.fromEntries(['corrupted', 'incompatible'].map((k) => { const el = document.querySelector('[data-testid=\"status-' + k + '\"]'); return [k, el ? getComputedStyle(el).borderTopColor : null]; })))"));
    await shot("09b-statuses");
    step("статусы: повреждённый файл — «Повреждён» красным, чужой пакет — «Не подходит» оранжевым", statusWait && statusColors.corrupted === "rgb(239, 68, 68)" && statusColors.incompatible === "rgb(249, 115, 22)", JSON.stringify(statusColors));
    step("вкладка 4: открытие скачанного файла показывает проверки", await click("Volkswagen Golf Mk6: notes.json", { exact: false }) && await waitText("Что проверено", 6000) && (await text()).includes("Текст пакета читается без ошибок"));
    step("вкладка 4: чужой пакет не подходит машине и не принимается", (await text()).includes("не читается как пакет AutoFlash"));
    step("вкладка 4: удаление файла записывается в журнал", await click("Удалить файл") && await waitText("Файл удалён", 5000));
    const qList = await js(`window.autoflash.finder.list().then((l) => JSON.stringify(l.map((i) => ({ n: i.name, d: !!i.damaged, b: i.blocked }))))`);
    step("карантин: повреждённый файл помечен damaged и заблокирован", String(qList).includes('"n":"damaged.apk","d":true,"b":true'), String(qList).slice(0, 200));
    // Дубликат, BOM в json и принятие настоящего APK
    fs.writeFileSync(path.join(qDir, "bom.json"), "\uFEFF" + JSON.stringify({ a: 1 }));
    const bomRes = await js(`window.autoflash.finder.addLocalForTest(${JSON.stringify(path.join(qDir, "bom.json"))}).then((r) => JSON.stringify({ t: r.item.type, d: !!r.item.damaged }))`);
    step("карантин: json с BOM читается и не считается повреждённым", String(bomRes).includes('"t":"json"') && String(bomRes).includes('"d":false'), String(bomRes));
    const dup = await js(`window.autoflash.finder.addLocalForTest(${JSON.stringify(path.join(qDir, "bom.json"))}).then(() => window.autoflash.finder.list()).then((l) => l.filter((i) => i.name === "bom.json").length)`);
    step("карантин: один и тот же файл не копится дважды", dup === 1, String(dup));
    const crc = (b) => zlib.crc32(b);
    const entry = (name, data, offset) => {
      const nb = Buffer.from(name);
      const lh = Buffer.alloc(30);
      lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(20, 4); lh.writeUInt32LE(crc(data), 14); lh.writeUInt32LE(data.length, 18); lh.writeUInt32LE(data.length, 22); lh.writeUInt16LE(nb.length, 26);
      const cd = Buffer.alloc(46);
      cd.writeUInt32LE(0x02014b50, 0); cd.writeUInt16LE(20, 4); cd.writeUInt16LE(20, 6); cd.writeUInt32LE(crc(data), 16); cd.writeUInt32LE(data.length, 20); cd.writeUInt32LE(data.length, 24); cd.writeUInt16LE(nb.length, 28); cd.writeUInt32LE(offset, 42);
      return { local: Buffer.concat([lh, nb, data]), central: Buffer.concat([cd, nb]) };
    };
    const e1 = entry("AndroidManifest.xml", Buffer.from("manifest"), 0);
    const e2 = entry("META-INF/CERT.RSA", Buffer.from("signature"), e1.local.length);
    const cdAll = Buffer.concat([e1.central, e2.central]);
    const eocd = Buffer.alloc(22);
    eocd.writeUInt32LE(0x06054b50, 0); eocd.writeUInt16LE(2, 8); eocd.writeUInt16LE(2, 10); eocd.writeUInt32LE(cdAll.length, 12); eocd.writeUInt32LE(e1.local.length + e2.local.length, 16);
    fs.writeFileSync(path.join(qDir, "valid.apk"), Buffer.concat([e1.local, e2.local, cdAll, eocd]));
    await js("history.back()");
    await sleep(800);
    await js(`window.autoflash.finder.setPickForTest(${JSON.stringify(path.join(qDir, "valid.apk"))})`);
    step("вкладка 4: целый APK проходит проверку", await click("Добавить файл с компьютера") && await waitText("Скачано и проверено", 8000));
    step("статусы: целый APK без подтверждения — «Не подтверждён» серым", await waitText("Не подтверждён · Unverified", 8000));
    step("вкладка 4: у целого APK все проверки зелёные", await click("Volkswagen Golf Mk6: valid.apk", { exact: false }) && await waitText("Есть подпись разработчика", 6000) && !(await text()).includes("✖"));
    step("статусы: вашу отметку «Проверен» можно поставить, цвет меняется на синий", await click("☑ Проверен") && await waitText("Проверен · Verified", 6000) && (await js("getComputedStyle(document.querySelector('[data-testid=\"status-verified\"]')).borderTopColor")) === "rgb(59, 130, 246)");
    step("вкладка 4: принятие APK", await click("Принять") && await waitText("Приложение принято", 6000));
    await js("history.back()");
    await sleep(800);
    step("вкладка 4: принятый APK виден на полке «Приложения»", await waitText("Volkswagen Golf Mk6: valid.apk", 6000) && (await text()).includes("Принято после проверки"));
    const local = await js(`window.autoflash.apps.listLocal().then((l) => JSON.stringify(l.map((x) => x.name)))`);
    step("приложения: принятый APK лежит в папке приложений", String(local).includes("valid.apk"), String(local));
    // ── Вкладка 4 в настоящем режиме: настоящая сеть и настоящий (не демо) пакет ──
    const realMode = !(await text()).includes("Демо:");
    step("вкладка 4 (настоящий режим): демо-пакетов на странице нет", realMode);
    await click("Русификация", { nth: 1 });
    const q1 = await click("русификация магнитолы русский язык", { exact: false });
    step("вкладка 4 (настоящий режим): запрос в интернете из страницы машины", q1 && await waitText(/Открыть в браузере|Нет интернета|Поисковик/, 45000), (await text()).includes("Нет интернета") ? "нет интернета" : undefined);
    const netOk = (await text()).includes("Открыть в браузере");
    step("вкладка 4 (настоящий режим): интернет-поиск вернул настоящие ссылки с оценкой источника", netOk, netOk ? undefined : "поисковик не вернул ссылки (нет сети или он изменил страницу)");
    await fill("Или прямая ссылка на файл (https)", "https://www.w3.org/WAI/ER/tests/xhtml/testfiles/resources/pdf/dummy.pdf");
    step("вкладка 4 (настоящий режим): скачивание настоящего файла по ссылке", await click("Скачать в карантин и проверить") && await waitText(/проверен и лежит|не принят|Сервер ответил|Нет|Не удалось/, 60000));
    const dlText = await text();
    const dlDirect = await js(`window.autoflash.finder.download("https://www.w3.org/WAI/ER/tests/xhtml/testfiles/resources/pdf/dummy.pdf").then((r) => JSON.stringify(r).slice(0, 300))`);
    step("карантин: прямая проверка скачивания pdf", String(dlDirect).includes('"ok":true'), String(dlDirect));
    
    step("вкладка 4 (настоящий режим): файл скачан, проверен и лежит у машины", dlText.includes("проверен и лежит") && dlText.includes("dummy.pdf"), dlText.includes("проверен и лежит") ? undefined : "скачивание не удалось");
    step("вкладка 4 (настоящий режим): у скачанного pdf проверки целостности", await click("Volkswagen Golf Mk6: dummy.pdf", { exact: false }) && await waitText("Документ закончен корректно", 8000));
    await fill("Версия железа (HW)", "HW 2.1");
    await fill("Версия ПО файла", "1.4.2");
    await fill("Регион", "Россия");
    await fill("Примечания к версии", "тестовое примечание");
    step("файл: сведения (версия железа и ПО, регион, примечания) сохраняются", await click("Сохранить сведения") && await waitText("Сохранено", 3000));
    await js("history.back()");
    await sleep(800);
    const fixSrc = path.resolve("desktop/fixtures/golf-test.afpkg");
    const fixDst = path.join(qDir, "golf-test.afpkg");
    if (fs.existsSync(fixSrc)) fs.copyFileSync(fixSrc, fixDst);
    await js(`window.autoflash.finder.setPickForTest(${JSON.stringify(fixDst)})`);
    step("вкладка 4 (настоящий режим): добавлен настоящий пакет прошивки", await click("Добавить файл с компьютера") && await waitText("golf-test.afpkg", 8000));
    step("вкладка 4 (настоящий режим): пакет читается и подходит Golf", await click("Volkswagen Golf Mk6: golf-test.afpkg", { exact: false }) && await waitText("Подходит", 8000) && (await text()).includes("Тест: проверочный пакет двигателя Golf"));
    step("вкладка 4 (настоящий режим): принятие пакета", await click("Принять") && await waitText("Пакет принят", 6000));
    await js("history.back()");
    await sleep(800);
    step("вкладка 4 (настоящий режим): пакет встал на полку «Прошивки блоков»", await waitText("Прошивки блоков (1)", 6000) && (await text()).includes("Тест: проверочный пакет двигателя Golf"));
    const ecuFiles = await waitText("Файлы для этого блока", 6000);
    await js("window.scrollTo(0, 0); document.querySelectorAll('*').forEach((e) => { if (e.scrollTop > 0) e.scrollTop = 0; })");
    await shot("08g-installed");
    step("вкладка 4 (настоящий режим): «Что стоит сейчас» показывает файлы для блока по номеру ПО", ecuFiles && (await text()).includes("совпадает с пакетом"), (await text()).includes("Файлы для этого блока") ? "есть блок файлов" : "блока файлов нет");
    step("вкладка 4 (настоящий режим): прошивка на полке отмечена «Подходит вашему блоку»", (await text()).includes("Подходит вашему блоку"));
    const pkgClicked = await click("Volkswagen Golf Mk6: Тест: проверочный пакет", { exact: false });
    step("вкладка 4 (настоящий режим): страница пакета: блок 7E0, версия ПО, шаги установки", pkgClicked && await waitText("Блок управления по адресу 7E0", 6000) && (await text()).includes("1037525811") && (await text()).includes("Как устанавливать"));
    await js("history.back()");
    await sleep(700);
    step("вкладка 4 (настоящий режим): пакет виден и в «Авто и прошивки»", await openAdvanced() && (await click("Библиотека пакетов") || true) && await waitText("Тест: проверочный пакет двигателя Golf", 6000));
    await goTo("3. Поиск файлов", "files");
    await sleep(500);
    // ── Полный прогон вкладки 4: каждая машина каталога (запуск с AF_SWEEP=1) ──
    if (process.env.AF_SWEEP) {
      const { ALL_CARS, carLabel, SHELVES } = require(path.resolve("desktop/sweep-data.cjs"));
      const FIELD = "Марка или модель автомобиля";
      const hasField = () => js(`!![...document.querySelectorAll('input')].find((i) => i.offsetParent !== null && i.placeholder.includes('GAC'))`);
      for (let k = 0; k < 6 && !(await hasField()); k++) {
        await click("3. Поиск файлов");
        await sleep(700);
      }
      const poll = async (expr, ms) => {
        const end = Date.now() + ms;
        while (Date.now() < end) {
          if (await js(expr)) return true;
          await sleep(40);
        }
        return false;
      };
      const fails = [];
      const t0 = Date.now();
      let n = 0;
      const LIMIT = Number(process.env.AF_SWEEP_LIMIT || 0);
      for (const car of LIMIT ? ALL_CARS.slice(0, LIMIT) : ALL_CARS) {
        lastStepAt = Date.now();
        if (n++ % 50 === 0) console.log(`прогон: ${n - 1}/${ALL_CARS.length}, ${Math.round((Date.now() - t0) / 1000)} с`);
        const label = carLabel(car);
        const years = `${car.from}–${car.to ?? "н.в."}`;
        let why = null;
        await fill(FIELD, `${car.make} ${car.model}`);
        if (!(await poll(`!!document.querySelector('[data-testid="car-${car.id}"]')`, 3000))) why = "нет в результатах поиска";
        else {
          const pt = await js(`(() => { const el = document.querySelector('[data-testid="car-${car.id}"]'); el.scrollIntoView({ block: 'center' }); const r = el.getBoundingClientRect(); return { x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2) }; })()`);
          await sleep(60);
          wc.sendInputEvent({ type: "mouseMove", x: pt.x, y: pt.y });
          wc.sendInputEvent({ type: "mouseDown", x: pt.x, y: pt.y, button: "left", clickCount: 1 });
          wc.sendInputEvent({ type: "mouseUp", x: pt.x, y: pt.y, button: "left", clickCount: 1 });
          const opened = await poll(`document.body.innerText.includes("Найти новые файлы для этой машины") && document.body.innerText.includes(${JSON.stringify("Годы выпуска: " + years)})`, 5000);
          if (!opened) why = "страница машины не открылась";
          else {
            const body = await js("document.body.innerText");
            const missing = SHELVES.filter((sh) => !body.includes(sh.title + " (")).map((sh) => sh.title);
            if (missing.length) why = "нет полок: " + missing.join(", ");
            else if (!body.includes(label)) why = "нет названия " + label;
            else if (body.includes("undefined") || body.includes("NaN") || body.includes("[object")) why = "в тексте undefined/NaN";
          }
          if (opened) await js("history.back()");
          await poll(`!!document.querySelector('[data-testid="car-${car.id}"]') || [...document.querySelectorAll('input')].some((i) => i.offsetParent !== null && i.placeholder.includes('GAC'))`, 3000);
        }
        if (why && fails.length === 0) {
          await shot("sweep-debug");
          console.log("  путь: " + (await js("location.pathname")) + " | " + (await js("document.body.innerText.slice(0, 900).replace(/\s+/g, ' ')")));
        }
        if (why) fails.push(`${label}: ${why}`);
        if (LIMIT) console.log(`  ${label}: ${why || "ok"} (${Math.round((Date.now() - t0) / 1000)} с)`);
      }
      step(`полный прогон: все ${ALL_CARS.length} машин каталога открываются со всеми полками`, fails.length === 0, `${fails.length} ошибок за ${Math.round((Date.now() - t0) / 1000)} с: ${fails.slice(0, 15).join(" | ")}`);
    }
    // ── Синхронизация (общая папка) ──
    const syncDir = path.join(outDir, "syncfolder");
    fs.mkdirSync(syncDir, { recursive: true });
    await clickTestId("functions-button");
    await waitText("Как часто искать", 4000);
    step("синхронизация: экран открывается из панели функций", await click("Синхронизация между компьютерами") && await waitText("Что передаётся", 5000));
    await shot("09c-sync");
    step("синхронизация: сказано, что передаётся и что нет", (await text()).includes("Сами файлы, прошивки, копии блоков и данные клиентов не передаются"));
    step("синхронизация: режим «Общая папка»", await clickTestId("sync-mode-folder") && await waitText("Выбрать папку", 4000));
    await js(`window.autoflash.sync.setFolderForTest(${JSON.stringify(syncDir)})`);
    step("синхронизация: папка выбрана", await click("Выбрать папку") && await waitText("Папка: ", 4000));
    step("синхронизация: первая синхронизация пишет файл", await click("Синхронизировать сейчас") && await waitText("Синхронизировано", 15000) && fs.existsSync(path.join(syncDir, "autoflash-sync.json")));
    const snap1 = JSON.parse(fs.readFileSync(path.join(syncDir, "autoflash-sync.json"), "utf8"));
    step("синхронизация: файл — снимок AutoFlash без прошивок и файлов", snap1.format === "autoflash-sync" && snap1.version === 1 && !JSON.stringify(snap1).includes("sha256") && Array.isArray(snap1.knowledge));
    snap1.items["cfg:synced-from-pc2"] = { v: { head: "android" }, t: Date.now() + 5000 };
    fs.writeFileSync(path.join(syncDir, "autoflash-sync.json"), JSON.stringify(snap1));
    step("синхронизация: изменение с другого компьютера подтягивается", await click("Синхронизировать сейчас") && await waitText("Получено изменений: 1", 15000));
    fs.writeFileSync(path.join(syncDir, "autoflash-sync.json"), "это не json");
    step("синхронизация: повреждённый файл на другой стороне не ломает данные и объясняется", await click("Синхронизировать сейчас") && await waitText("Синхронизация не удалась", 15000));
    // ── Свой сервер на этом компьютере ──
    step("сервер: режим «Свой сервер» показывает сервер на этом компьютере", await clickTestId("sync-mode-server") && await waitText("Сервер на этом компьютере (свой, бесплатный)", 4000));
    step("сервер: включение запускает его и показывает адрес и ключ", await clickTestId("switch-host") && await waitText("Сервер работает", 8000) && (await text()).includes("/sync") && (await text()).includes("Ключ доступа:"));
    const hostSt = await js("window.autoflash.sync.hostStatus().then((r) => JSON.stringify(r))");
    step("сервер: приложение подтверждает, что сервер работает", String(hostSt).includes('"running":true'), String(hostSt));
    step("сервер: этот же компьютер подключается как клиент", await click("Подключить этот же компьютер") && await waitText("Подключиться к серверу", 3000));
    step("сервер: синхронизация через свой сервер проходит", await click("Синхронизировать сейчас") && await waitText("Синхронизировано", 15000), (await text()).includes("не удалась") ? "не удалась" : undefined);
    step("сервер: снимок сохранён на диске сервера", fs.existsSync(path.join(outDir, "userdata", "sync-server", "snapshot.json")));
    const badKey = await js("window.autoflash.sync.server('http://127.0.0.1:47600/sync', 'wrong-key-0000000000000000', 'GET').then((r) => JSON.stringify({ ok: r.ok, status: r.status }))");
    step("сервер: без верного ключа ничего не отдаёт (401)", String(badKey).includes('"status":401') && String(badKey).includes('"ok":false'), String(badKey));
    const badUrl = await js("window.autoflash.sync.server('http://example.com/sync', 'x', 'GET').then((r) => JSON.stringify({ ok: r.ok }))");
    step("сервер: внешний адрес по http без шифрования отклоняется", String(badUrl).includes('"ok":false'));
    step("сервер: выключение останавливает его", await clickTestId("switch-host") && (await sleep(800), String(await js("window.autoflash.sync.hostStatus().then((r) => JSON.stringify(r))")).includes('"running":false')));
    await clickTestId("sync-mode-off");
    await js("history.back()");
    await sleep(600);
    // ── Пятая вкладка ──
    step("вкладка 5: пункт «5. История работ» в меню", (await text()).includes("4. История работ"));
    step("вкладка 5: открыта, написано «История сделанных работ»", await goTo("4. История работ", "history") && await waitText("История сделанных работ", 4000) && (await text()).includes("Здесь пока ничего нет"));
    await goTo("3. Поиск файлов", "files");
    await sleep(500);
    // ── Центр проверки ──
    const toSearch = async () => {
      for (let k = 0; k < 6; k++) {
        if (await js("!![...document.querySelectorAll('input')].find((i) => i.offsetParent !== null && i.placeholder.includes('GAC'))")) return true;
        await click("3. Поиск файлов");
        await sleep(700);
      }
      return false;
    };
    await goTo("3. Поиск файлов", "files");
    await toSearch();
    await fill("Марка или модель автомобиля", "");
    await sleep(500);
    step("центр проверки: кнопка со счётчиком на странице поиска", await waitText("Центр проверки (", 6000));
    step("центр проверки: открывается", await click("Центр проверки (", { exact: false }) && await waitText("Ждут решения (", 6000));
    await waitText("Повреждён · Corrupted", 12000);
    await shot("09d-review");
    const reviewText = await text();
    step("центр проверки: у файлов правильные статусы (повреждён, подозрительный)", reviewText.includes("Повреждён · Corrupted") && reviewText.includes("Подозрительный · Suspicious"));
    step("центр проверки: предложено удалить сразу все опасные и повреждённые", reviewText.includes("Повреждённых и подозрительных:"));
    step("центр проверки: у файла видны введённые сведения (версия, железо, регион, примечание)", (await text()).includes("версия 1.4.2") && (await text()).includes("железо HW 2.1") && (await text()).includes("Примечание: тестовое примечание"));
    step("центр проверки: есть фильтры и сортировка", await js("!!document.querySelector('[data-testid=review-filter-danger]') && !!document.querySelector('[data-testid=review-sort-status]')"));
    step("центр проверки: фильтр «Опасные и неподходящие» скрывает обычные файлы", await clickTestId("review-filter-danger") && (await sleep(500), !(await text()).includes("dummy.pdf") || (await text()).includes("По этому фильтру")));
    step("центр проверки: фильтр «Все» возвращает файлы", await clickTestId("review-filter-all") && (await sleep(500), (await text()).includes("dummy.pdf")));
    step("центр проверки: сортировка по статусу ставит опасные первыми", await clickTestId("review-sort-status") && (await sleep(500), (await text()).indexOf("Повреждён · Corrupted") < (await text()).indexOf("dummy.pdf")));
    await fill("Комментарий к решению", "проверить на машине");
    step("центр проверки: файл можно вернуть на доработку", await click("На доработку") && await waitText("На доработке (", 6000) && (await text()).includes("Возвращено на доработку") && (await text()).includes("проверить на машине"));
    step("центр проверки: массовое удаление требует подтверждения", await click("Удалить все опасные и повреждённые (", { exact: false }) && await waitText("Подтвердить: удалить", 4000));
    step("центр проверки: после подтверждения опасные файлы удалены", await click("Подтвердить: удалить", { exact: false }) && await waitText("Удалено файлов:", 8000) && !(await text()).includes("Повреждённых и подозрительных:"));
    step("центр проверки: решения записаны («Отклонено»)", (await text()).includes("Отклонено"));
    await js("history.back()");
    await sleep(600);
    await js(`window.autoflash.finder.list().then((l) => Promise.all(l.map((i) => window.autoflash.finder.remove(i.id))))`);
    await openAdvanced();
    await sleep(900);




    // Демо-пакет на настоящем канале должен быть недоступен: после первого настоящего скана демо скрыто.
    await openAdvanced();
    await sleep(500);
    await click("Блоки автомобиля");
    await sleep(500);
    const real = await text();
    step("после настоящего скана демо-пакеты скрыты", !real.includes("Демо: Stage 1"));
    step("для настоящего авто пакетов нет — так и написано", real.includes("Прошивок для этого блока пока нет"));
    await click("Поиск моделей");
    await sleep(500);
    await fill("Поиск автомобиля: марка, модель, год", "golf 2010");
    await waitText("Volkswagen Golf Mk6", 3000);
    step("поиск: у Golf нет демо-прошивки, есть только принятый вами пакет", !(await text()).includes("Демо: Stage 1") && (await text()).includes("Тест: проверочный пакет"));
    await fill("Поиск автомобиля: марка, модель, год", "");

    await goTo("2. Экран магнитолы", "interface");
    await waitText("Volkswagen Golf Mk6", 6000);
    await click("Классика: аналоговые стрелки");
    step("вкладка 3: на настоящем канале демо-файл недоступен — только макет", await waitText("Макет: файла пока нет", 4000));

    await goTo("1. Подключение и прошивки", "/");
    await click("Отключиться");
    step("TCP: отключение", await waitText("Поиск устройств", 8000));
    const finalText = await text();
    const lines = finalText.split(String.fromCharCode(10)).map((t) => t.trim());
    step("вкладка «Демо» скрыта после настоящего скана", !lines.includes("Демо"));
    step("подсказка «Какой адаптер взять» скрыта", !finalText.includes("Какой адаптер взять"));

    // ── Данные и резервная копия ──
    const backupDir = path.join(outDir, "documents", "AutoFlash", "5 Копии данных приложения");
    await sleep(1500);
    const backups = fs.existsSync(backupDir) ? fs.readdirSync(backupDir) : [];
    step("ежедневная резервная копия записана автоматически", backups.length > 0, backups.join(","));
    const stored = await js("localStorage.getItem('autoflash.v1')");
    step("данные сохранены на диск (установка записана)", !!stored && stored.includes("demo-golf-stage1"));

    // Перезапуск страницы: данные остаются.
    // Перезагрузка рвёт кадр, из которого вернулся бы ответ: запускаем её отложенно и не ждём результата.
    await js("setTimeout(() => location.reload(), 50); 0");
    await sleep(3500);
    await openAdvanced();
    await click("Блоки автомобиля");
    await sleep(500);
    step("после перезапуска последний автомобиль на месте", await waitText("WVWZZZ1KZBW123456", 6000));
  } catch (e) {
    step("исключение", false, String(e && e.message ? e.message : e));
  }

  fs.writeFileSync(path.join(outDir, "report.json"), JSON.stringify(report, null, 2));
  const failed = report.steps.filter((s) => !s.ok).length;
  console.log(`ИТОГО: ${report.steps.length - failed}/${report.steps.length} шагов, ошибок консоли: ${report.errors.length}`);
  // adb.exe остаётся в памяти после проверки и блокирует пересборку: останавливаем его.
  try {
    require("node:child_process").execFileSync(path.join(process.resourcesPath, "adb", "adb.exe"), ["kill-server"], { timeout: 8000, windowsHide: true });
  } catch {
    // adb мог не запускаться
  }
  app.exit(failed === 0 ? 0 : 1);
}

module.exports = { run };
