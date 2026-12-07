// Firmware Discovery: постоянная очередь поисковых задач, фоновый исполнитель, поставщики поиска, проверка и каталог.
// Работает в главном процессе, независимо от окна. Состояние хранится в userData/discovery.json и переживает перезапуск.
// Ничего не записывается в автомобиль; скачанное лежит в карантине и ждёт решения в «Центре проверки».

const fs = require("node:fs");
const path = require("node:path");
const { Readable } = require("node:stream");
const { pipeline } = require("node:stream/promises");
const core = require("./discovery-core.cjs");
const exporter = require("./discovery-export.cjs");
const collectionsModule = require("./collections.cjs");
const harvest = require("./harvest.cjs");
const fwlab = require("./fwlab.cjs");
const platforms = require("./platforms.cjs");

const { STATUS } = core;
const MAX_PARALLEL = 5;
// Рабочие марки на сейчас: поиск идёт по ним первым; автоскачивание выключено, пока пользователь не включит.
const FOCUS_DEFAULT = ["Changan", "Jetour", "GAC"];
const MAX_DOWNLOAD = 600 * 1024 * 1024;
const HISTORY_LIMIT = 300;
const LOG_LIMIT = 300;
const SEARCH_ENGINES = ["duckduckgo.com", "google.com", "bing.com", "yandex.ru", "yandex.com", "baidu.com", "brave.com"];

function create(deps) {
  const { app, ipcMain, net, shell, SELFTEST, isOnline, webSearch, saveQuarantined, quarantineDir, lib, analyzeDeep, getWin } = deps;
  const registry = JSON.parse(fs.readFileSync(path.join(__dirname, "registry.json"), "utf8"));
  const stateFile = () => path.join(app.getPath("userData"), "discovery.json");

  const fresh = () => ({
    version: 1,
    enabled: false,
    paused: false,
    enrolled: [],
    plans: {},
    results: {},
    sources: {},
    providers: {},
    history: [],
    log: [],
    custom: { makes: [] },
    seeded: false,
    downloads: { queue: [], meta: {} },
    settings: { githubToken: "", braveKey: "", autoDownloadOfficial: true, maxAutoMb: 300, openAtLogin: false, autoDownload: SELFTEST, focusBrands: FOCUS_DEFAULT },
  });

  let state = fresh();
  try {
    const loaded = JSON.parse(fs.readFileSync(stateFile(), "utf8"));
    state = { ...fresh(), ...loaded, settings: { ...fresh().settings, ...(loaded.settings || {}) } };
  } catch {
    // первый запуск или повреждённый файл: начинаем с чистого состояния
  }

  // ───────────── сохранение ─────────────
  let saveTimer = null;
  function saveNow() {
    try {
      const tmp = `${stateFile()}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(state), "utf8");
      fs.renameSync(tmp, stateFile());
    } catch {
      // диск недоступен: повторим при следующем изменении
    }
  }
  function save() {
    if (saveTimer) return;
    saveTimer = setTimeout(() => {
      saveTimer = null;
      saveNow();
    }, 2500);
  }
  const log = (level, text) => {
    state.log.push({ at: Date.now(), level, text: String(text).slice(0, 300) });
    if (state.log.length > LOG_LIMIT) state.log.splice(0, state.log.length - LOG_LIMIT);
    save();
  };

  // ───────────── реестр ─────────────
  const kzRank = (m) => { const focus = (state.settings && state.settings.focusBrands) || FOCUS_DEFAULT; const fi = focus.findIndex((x) => x.toLowerCase() === String(m.make).toLowerCase()); if (fi >= 0) return fi - 100; const p = registry.kzPriority || []; const i = p.findIndex((x) => x.toLowerCase() === String(m.make).toLowerCase()); return i < 0 ? 999 : i; };
  const allMakes = () => [...registry.makes, ...state.custom.makes].sort((a, b) => kzRank(a) - kzRank(b));
  const makeInfo = (make) => allMakes().find((m) => m.make === make);
  const findCar = (carId) => {
    for (const m of allMakes()) {
      const c = m.cars.find((x) => x.id === carId);
      if (c) return { make: m.make, info: m, car: { make: m.make, ...c } };
    }
    return null;
  };
  const originRank = (m) => (m.origin === "Китай" ? 0 : 1);

  function enrollMake(make) {
    const m = makeInfo(make);
    if (!m) return 0;
    if (!state.enrolled.includes(make)) state.enrolled.push(make);
    let n = 0;
    for (const c of m.cars) {
      if (!state.plans[c.id]) {
        state.plans[c.id] = { carId: c.id, make, model: c.model, done: {}, attempts: {}, nextAt: {}, round: 0, status: "active", recheckAt: 0, lastExhaustedAt: 0 };
        n++;
      }
    }
    save();
    return n;
  }
  function enrollScope(scope) {
    if (scope === "china") return allMakes().filter((m) => m.origin === "Китай").reduce((a, m) => a + enrollMake(m.make), 0);
    if (scope === "all") return [...allMakes()].sort((a, b) => originRank(a) - originRank(b)).reduce((a, m) => a + enrollMake(m.make), 0);
    if (makeInfo(scope)) return enrollMake(scope);
    // Название «Марка Модель» или только модель: добавляем все подходящие модели
    const q = String(scope).toLowerCase().replace(/\s+/g, " ").trim();
    if (q.length >= 2 && !findCar(scope)) {
      const matched = allMakes().flatMap((m) => m.cars.map((c) => ({ m, c }))).filter(({ m, c }) => {
        const full = `${m.make} ${c.model}`.toLowerCase();
        return full === q || c.model.toLowerCase() === q || full.startsWith(q) || (q.length >= 4 && full.includes(q));
      });
      if (matched.length && matched.length <= 40) {
        let n = 0;
        for (const { m, c } of matched) {
          if (!state.enrolled.includes(m.make)) state.enrolled.push(m.make);
          if (!state.plans[c.id]) {
            state.plans[c.id] = { carId: c.id, make: m.make, model: c.model, done: {}, attempts: {}, nextAt: {}, round: 0, status: "active", recheckAt: 0, lastExhaustedAt: 0 };
            n++;
          }
        }
        save();
        return n || matched.length;
      }
    }
    const hit = findCar(scope);
    if (hit) {
      if (!state.enrolled.includes(hit.make)) state.enrolled.push(hit.make);
      if (!state.plans[scope]) state.plans[scope] = { carId: scope, make: hit.make, model: hit.car.model, done: {}, attempts: {}, nextAt: {}, round: 0, status: "active", recheckAt: 0, lastExhaustedAt: 0 };
      save();
      return 1;
    }
    return 0;
  }

  // ───────────── источники ─────────────
  function noteSource(url, field) {
    const t = core.trustOf(url, registry.trust);
    if (!t.host || SEARCH_ENGINES.some((d) => t.host === d || t.host.endsWith(`.${d}`))) return t;
    const s = state.sources[t.host] || (state.sources[t.host] = { domain: t.host, type: t.level, firstSeen: Date.now(), lastSeen: 0, hits: 0, fileHits: 0, docHits: 0, pageHits: 0, checks: { ok: 0, fail: 0, lastChecked: 0, lastStatus: null } });
    s.type = t.level;
    s.lastSeen = Date.now();
    s.hits++;
    if (field) s[field]++;
    save();
    return t;
  }
  // Продуктивный источник: сайт, на котором найден файл, прошедший фильтр релевантности для конкретной модели
  // (счётчики источников для этого не годятся: туда попадали посторонние сайты, например сетевое оборудование).
  // Пересчитывается не чаще раза в минуту: раньше считался заново на каждую модель при каждом выборе задачи,
  // это тысячи проходов по всем записям в секунду и постоянная нагрузка на процессор.
  let pdCache = { at: 0, value: [] };
  const productiveDomains = () => {
    if (!SELFTEST && Date.now() - pdCache.at < 60_000) return pdCache.value;
    pdCache = { at: Date.now(), value: productiveDomainsNow() };
    return pdCache.value;
  };
  const productiveDomainsNow = () => {
    const n = {};
    for (const r of Object.values(state.results)) {
      if (r.kind !== "file" || !r.carId || r.known || !r.sourceDomain || r.sourceDomain === "github.com" || r.trust === "filehost") continue;
      n[r.sourceDomain] = (n[r.sourceDomain] || 0) + 1;
    }
    return Object.entries(n).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([d]) => d);
  };

  // ───────────── результаты ─────────────
  const keyOf = (carId, url) => `${carId}|${core.normalizeUrl(url)}`;

  function upsert(plan, hit, extra) {
    const kind = extra.kind;
    const car = findCar(plan.carId);
    const url = core.normalizeUrl(extra.directUrl || hit.url);
    const key = keyOf(plan.carId, url);
    let rec = state.results[key];
    const t = noteSource(extra.sourceUrl || hit.url, kind === "file" ? "fileHits" : kind === "doc" ? "docHits" : "pageHits");
    if (!rec) {
      rec = state.results[key] = {
        key,
        carId: plan.carId,
        brand: plan.make,
        model: plan.model,
        generation: null,
        year: car ? `${car.car.from}${car.car.to ? `–${car.car.to}` : "–н.в."}` : null,
        market: null,
        region: null,
        platform: car && car.info.platforms.length ? car.info.platforms.join(", ") : null,
        infotainmentManufacturer: null,
        headUnitModel: null,
        chipset: null,
        hardwareVersion: null,
        softwareVersion: null,
        firmwareType: core.firmwareTypeGuess(`${hit.title} ${url}`),
        firmwareName: String(hit.title || "").slice(0, 160),
        fileName: kind === "file" ? decodeURIComponent(url.split("?")[0].split("/").pop() || "") : null,
        fileFormat: kind === "file" ? core.extOf(url) : null,
        fileSize: null,
        directUrl: kind === "file" ? url : null,
        sourceUrl: extra.sourceUrl || hit.url,
        sourceDomain: t.host,
        trust: t.level,
        publicationDate: null,
        discoveredAt: Date.now(),
        downloadedAt: null,
        sha256: null,
        signatureStatus: null,
        archiveValidation: null,
        compatibilityStatus: "COMPATIBILITY_UNKNOWN",
        description: String(hit.snippet || "").slice(0, 300),
        languages: null,
        releaseNotes: null,
        kind,
        probe: null,
        downloaded: false,
        flags: [],
        status: STATUS.DISCOVERED,
        searchHistory: [],
        report: null,
      };
    }
    rec.searchHistory.push({ at: Date.now(), provider: extra.provider, strategy: extra.strategy, query: extra.query });
    if (rec.searchHistory.length > 20) rec.searchHistory.shift();
    rec.status = core.deriveStatus(rec);
    save();
    return rec;
  }

  // ───────────── сеть: вежливые запросы ─────────────
  const hostGap = new Map();
  async function polite(host, ms = 1200) {
    const last = hostGap.get(host) || 0;
    const wait = Math.max(0, last + (SELFTEST ? 0 : ms) - Date.now());
    hostGap.set(host, Date.now() + wait);
    if (wait) await new Promise((r) => setTimeout(r, wait));
  }
  const allowedUrl = (u) => u.protocol === "https:" || (SELFTEST && u.protocol === "http:" && u.hostname === "127.0.0.1");

  const robotsCache = new Map();
  async function robotsAllows(u) {
    const hit = robotsCache.get(u.origin);
    let text = hit && Date.now() - hit.at < 86400_000 ? hit.text : null;
    if (text === null) {
      try {
        await polite(u.hostname);
        const r = await net.fetch(`${u.origin}/robots.txt`, { signal: AbortSignal.timeout(8000) });
        text = r.ok ? await r.text() : r.status === 404 ? "" : null;
      } catch {
        text = null;
      }
      if (text === null) return false; // robots.txt недоступен: не рискуем
      robotsCache.set(u.origin, { at: Date.now(), text });
    }
    return !core.robotsDisallows(text, u.pathname);
  }

  async function probe(rec) {
    try {
      const u = new URL(rec.directUrl);
      if (!allowedUrl(u)) return;
      await polite(u.hostname);
      let r = await net.fetch(u.toString(), { method: "HEAD", redirect: "follow", signal: AbortSignal.timeout(12000) });
      if (r.status === 405 || r.status === 403) r = await net.fetch(u.toString(), { headers: { Range: "bytes=0-0" }, redirect: "follow", signal: AbortSignal.timeout(12000) });
      const ctype = String(r.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
      const range = /\/(\d+)$/.exec(String(r.headers.get("content-range") || ""));
      const len = Number(r.headers.get("content-length") || 0);
      const size = range ? Number(range[1]) : len;
      rec.probe = { at: Date.now(), status: r.status, contentType: ctype, available: r.ok && !ctype.includes("text/html"), size: size || null };
      if (size) rec.fileSize = size;
      const lm = r.headers.get("last-modified");
      if (lm) rec.publicationDate = new Date(lm).toISOString().slice(0, 10);
      if (ctype.includes("text/html")) {
        rec.kind = "page";
        rec.directUrl = null;
        rec.fileName = null;
      }
    } catch (err) {
      rec.probe = { at: Date.now(), status: 0, available: false, error: err instanceof Error ? err.message : String(err) };
    }
    rec.status = core.deriveStatus(rec);
    save();
  }

  async function scanPage(plan, hit, info, car, ctx) {
    try {
      const u = new URL(hit.url);
      if (!allowedUrl(u) || !(await robotsAllows(u))) return 0;
      await polite(u.hostname);
      const r = await net.fetch(u.toString(), { signal: AbortSignal.timeout(12000), headers: { "User-Agent": "AutoFlash-Discovery/1.0 (+firmware catalog research)" } });
      if (!r.ok || !String(r.headers.get("content-type") || "").includes("text/html")) return 0;
      const html = (await r.text()).slice(0, 1_500_000);
      let found = 0;
      const seen = new Set();
      for (const m of html.matchAll(/href\s*=\s*["']([^"'#]+)["']/gi)) {
        let link;
        try {
          link = new URL(m[1].replace(/&amp;/g, "&"), u);
        } catch {
          continue;
        }
        if (!allowedUrl(link) || seen.has(link.toString())) continue;
        seen.add(link.toString());
        if (core.kindOfUrl(link.toString()) !== "file") continue;
        if (!(await robotsAllows(link))) continue; // ссылка на запрещённый robots.txt путь: не трогаем
        const rec = upsert(plan, { url: link.toString(), title: decodeURIComponent(link.pathname.split("/").pop() || ""), snippet: `Найдено на странице: ${hit.title || u.hostname}` }, { kind: "file", directUrl: link.toString(), sourceUrl: u.toString(), ...ctx });
        await probe(rec);
        found++;
        if (found >= 8) break;
      }
      return found;
    } catch {
      return 0;
    }
  }

  // ───────────── поставщики поиска ─────────────
  const GAP = { ddg: 2500, brave: 1200, github: 7000, githubToken: 2500 };
  const prov = (id) => state.providers[id] || (state.providers[id] = { id, nextAllowedAt: 0, failUntil: 0, fails: 0, ok: 0, errors: 0, lastError: null, lastOkAt: 0 });
  const providerReady = (id) => {
    const p = prov(id);
    return Date.now() >= p.nextAllowedAt && Date.now() >= p.failUntil;
  };
  const providerNeeds = (id) => (id === "brave" && !state.settings.braveKey ? "нужен ключ Brave Search API" : null);

  let fakeProvider = null; // только для самопроверки

  async function runProvider(id, query) {
    const p = prov(id);
    p.nextAllowedAt = Date.now() + (SELFTEST ? 0 : id === "github" ? (state.settings.githubToken ? GAP.githubToken : GAP.github) : GAP[id] || 3000);
    if (SELFTEST && fakeProvider) return fakeProvider(query, id);
    if (id === "ddg") return webSearch(query, "");
    if (id === "brave") return webSearch(query, state.settings.braveKey, true);
    if (id === "github") return (deps.githubSearch || githubSearch)(query);
    return { ok: false, results: [], error: "неизвестный поставщик" };
  }

  async function githubSearch(query) {
    const headers = { Accept: "application/vnd.github+json", "User-Agent": "AutoFlash-Discovery" };
    if (state.settings.githubToken) headers.Authorization = `Bearer ${state.settings.githubToken}`;
    try {
      const r = await net.fetch(`https://api.github.com/search/repositories?q=${encodeURIComponent(query)}&per_page=6`, { headers, signal: AbortSignal.timeout(15000) });
      if (r.status === 403 || r.status === 429) {
        const reset = Number(r.headers.get("x-ratelimit-reset") || 0) * 1000;
        const p = prov("github");
        p.failUntil = Math.max(Date.now() + 60_000, reset || 0);
        return { ok: false, results: [], error: "GitHub: лимит запросов (нужен токен для большего лимита)" };
      }
      if (!r.ok) return { ok: false, results: [], error: `GitHub ответил ${r.status}` };
      const j = await r.json();
      const hits = [];
      for (const repo of (j.items || []).slice(0, 4)) {
        hits.push({ title: repo.full_name, url: repo.html_url, snippet: repo.description || "", via: "github" });
        const rr = await net.fetch(`https://api.github.com/repos/${repo.full_name}/releases?per_page=2`, { headers, signal: AbortSignal.timeout(15000) }).catch(() => null);
        if (rr && rr.ok) {
          for (const rel of await rr.json()) {
            for (const a of rel.assets || []) {
              if (core.kindOfUrl(a.browser_download_url) === "file") hits.push({ title: a.name, url: a.browser_download_url, snippet: `${repo.full_name} ${repo.description || ""} ${rel.tag_name}: ${(rel.name || "").slice(0, 80)}`, size: a.size, via: "github", page: repo.html_url });
            }
          }
        }
      }
      return { ok: true, results: hits };
    } catch {
      return { ok: false, results: [], error: "GitHub недоступен" };
    }
  }

  // ───────────── планировщик ─────────────
  let rr = 0;
  const strategyCache = new Map();
  function strategiesOf(plan) {
    const domains = productiveDomains();
    const key = `${plan.carId}|${domains.join(",")}`;
    let s = strategyCache.get(key);
    if (!s) {
      const hit = findCar(plan.carId);
      if (!hit) return [];
      s = core.strategiesFor(hit.info, hit.car, { productiveDomains: domains });
      strategyCache.clear;
      if (strategyCache.size > 3000) strategyCache.clear();
      strategyCache.set(key, s);
    }
    return s;
  }

  function pickProvider(strategy) {
    if (strategy.provider === "github") return providerReady("github") ? "github" : null;
    if (providerReady("ddg")) return "ddg";
    if (state.settings.braveKey && providerReady("brave")) return "brave";
    return null;
  }

  const running = new Map();

  function nextTask() {
    const all = Object.keys(state.plans);
    if (!all.length) return null;
    // Сначала китайские марки (по порядку работы пользователя), остальные берутся, когда у китайских нет доступных задач.
    const tier = (id) => (makeInfo(state.plans[id].make)?.origin === "Китай" ? 0 : 1);
    const chinese = all.filter((id) => tier(id) === 0);
    // Внутри китайских — сначала марки рынка Казахстана (kzPriority), потом остальные.
    const kz = chinese.filter((id) => kzRank(makeInfo(state.plans[id].make) || {}) < 999);
    return pickFrom(kz) || pickFrom(chinese) || pickFrom(all.filter((id) => tier(id) === 1));
  }

  function pickFrom(ids) {
    if (!ids.length) return null;
    const now = Date.now();
    for (let i = 0; i < ids.length; i++) {
      rr = (rr + 1) % ids.length;
      const plan = state.plans[ids[rr]];
      if (plan.status === "stopped") continue;
      if (plan.status === "exhausted" && plan.recheckAt && now >= plan.recheckAt) {
        plan.round++;
        plan.done = {};
        plan.attempts = {};
        plan.nextAt = {};
        plan.status = "active";
        log("info", `Повторная проверка ${plan.make} ${plan.model} (круг ${plan.round + 1})`);
      }
      for (const s of strategiesOf(plan)) {
        if (plan.done[s.id] || running.has(`${plan.carId}|${s.id}`)) continue;
        if ((plan.nextAt[s.id] || 0) > now) continue;
        const provider = pickProvider(s);
        if (!provider) continue;
        return { plan, strategy: s, provider };
      }
    }
    return null;
  }

  function pushHistory(entry) {
    state.history.push({ at: Date.now(), ...entry });
    if (state.history.length > HISTORY_LIMIT) state.history.splice(0, state.history.length - HISTORY_LIMIT);
  }

  async function processHits(plan, strategy, provider, hits) {
    const hit = findCar(plan.carId);
    if (!hit) return 0;
    let accepted = 0;
    let scanned = 0;
    const ctx = { provider, strategy: strategy.id, query: strategy.query };
    for (const h of hits) {
      if (!h.url || !/^https?:\/\//.test(h.url)) continue;
      const url = core.normalizeUrl(h.url);
      const kind = core.kindOfUrl(url);
      if (kind === "blocked") continue;
      const relevant = core.isRelevant(h, hit.info, hit.car);
      if (!relevant) continue;
      if (kind === "file") {
        const rec = upsert(plan, h, { kind: "file", directUrl: url, sourceUrl: h.page || url, ...ctx });
        if (h.size && !rec.fileSize) rec.fileSize = h.size;
        if (!rec.probe) await probe(rec);
        accepted++;
      } else if (kind === "doc") {
        upsert(plan, h, { kind: "doc", ...ctx });
        accepted++;
      } else {
        const rec = upsert(plan, h, { kind: "page", ...ctx });
        accepted++;
        const t = core.trustOf(url, registry.trust);
        if (scanned < 2 && rec.kind === "page" && (t.level === "official" || t.level === "store" || t.level === "community" || t.level === "unknown")) {
          scanned++;
          await scanPage(plan, h, hit.info, hit.car, ctx);
        }
      }
    }
    // Автоскачивание: только из официальных источников и магазинов, в пределах лимита
    if (state.settings.autoDownloadOfficial && state.settings.autoDownload) {
      for (const rec of Object.values(state.results)) {
        if (rec.carId !== plan.carId || rec.kind !== "file" || rec.downloaded || rec.rejected || rec.autoTried) continue;
        if ((rec.trust === "official" || rec.trust === "store") && rec.probe?.available && (!rec.fileSize || rec.fileSize <= state.settings.maxAutoMb * 1024 * 1024)) {
          rec.autoTried = true;
          await downloadResult(rec.key, { auto: true }).catch(() => null);
        }
      }
    }
    return accepted;
  }

  async function runTask(task) {
    const { plan, strategy, provider } = task;
    const tkey = `${plan.carId}|${strategy.id}`;
    running.set(tkey, { carId: plan.carId, make: plan.make, model: plan.model, strategy: strategy.id, query: strategy.query, provider, startedAt: Date.now() });
    try {
      const res = await runProvider(provider, strategy.query);
      const p = prov(provider);
      if (!res.ok) {
        p.errors++;
        p.fails++;
        p.lastError = res.error || "ошибка";
        if (provider !== "github") p.failUntil = Date.now() + core.backoffMs(p.fails, 30_000, 30 * 60_000);
        plan.attempts[strategy.id] = (plan.attempts[strategy.id] || 0) + 1;
        const n = plan.attempts[strategy.id];
        if (n >= 5) plan.done[strategy.id] = { at: Date.now(), failed: true, error: res.error || "ошибка", provider };
        else plan.nextAt[strategy.id] = Date.now() + core.backoffMs(n);
        pushHistory({ carId: plan.carId, make: plan.make, model: plan.model, strategy: strategy.id, provider, ok: false, error: res.error || "ошибка", attempt: n });
        log("warn", `${provider}: ${res.error || "ошибка"} (${plan.make} ${plan.model}, ${strategy.id}, попытка ${n})`);
        return;
      }
      p.ok++;
      p.fails = 0;
      p.lastOkAt = Date.now();
      p.lastError = null;
      const accepted = await processHits(plan, strategy, provider, res.results || []);
      plan.done[strategy.id] = { at: Date.now(), found: accepted, total: (res.results || []).length, provider };
      pushHistory({ carId: plan.carId, make: plan.make, model: plan.model, strategy: strategy.id, provider, ok: true, found: accepted, total: (res.results || []).length });
      log("info", `${plan.make} ${plan.model} · ${strategy.id}: результатов ${(res.results || []).length}, относится к машине ${accepted}`);
    } catch (err) {
      plan.attempts[strategy.id] = (plan.attempts[strategy.id] || 0) + 1;
      plan.nextAt[strategy.id] = Date.now() + core.backoffMs(plan.attempts[strategy.id]);
      log("error", `Задача ${tkey}: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      running.delete(tkey);
      checkExhausted(plan);
      save();
    }
  }

  function checkExhausted(plan) {
    const ids = strategiesOf(plan).map((s) => s.id);
    if (ids.length && ids.every((id) => plan.done[id])) {
      if (plan.status !== "exhausted") {
        plan.status = "exhausted";
        plan.lastExhaustedAt = Date.now();
        plan.recheckAt = Date.now() + core.recheckDelayMs(plan.round);
        const st = core.modelState(plan, ids, Object.values(state.results));
        plan.noPublicFile = st.status === STATUS.NO_PUBLIC_FILE_FOUND;
        log("info", `${plan.make} ${plan.model}: стратегии исчерпаны, ${plan.noPublicFile ? STATUS.NO_PUBLIC_FILE_FOUND : "файлы-кандидаты найдены"}; повторная проверка ${new Date(plan.recheckAt).toLocaleDateString("ru-RU")}`);
      }
    } else if (plan.status === "exhausted" && ids.some((id) => !plan.done[id])) {
      plan.status = "active"; // появились новые стратегии (новые продуктивные источники)
    }
  }

  let maintenanceAt = 0;
  async function maintenance() {
    if (Date.now() - maintenanceAt < 60_000) return;
    maintenanceAt = Date.now();
    // Проверка доступности источников: не чаще раза в сутки
    let n = 0;
    for (const s of Object.values(state.sources)) {
      if (n >= 3) break;
      if (s.hits > 0 && Date.now() - s.checks.lastChecked > 86400_000) {
        n++;
        try {
          const u = new URL(`https://${s.domain}/`);
          await polite(u.hostname);
          const r = await net.fetch(u.toString(), { method: "HEAD", redirect: "follow", signal: AbortSignal.timeout(10000) });
          s.checks.lastStatus = r.status;
          r.status < 500 ? s.checks.ok++ : s.checks.fail++;
        } catch {
          s.checks.lastStatus = 0;
          s.checks.fail++;
        }
        s.checks.lastChecked = Date.now();
      }
    }
    save();
  }

  let timer = null;
  async function tick() {
    if (!state.enabled || state.paused || !isOnline()) return;
    for (let i = running.size; i < MAX_PARALLEL; i++) {
      const t = nextTask();
      if (!t) {
        if (!running.size) void maintenance();
        return;
      }
      void runTask(t);
    }
  }
  function startWorker() {
    if (timer) return;
    // Новые модели реестра для уже подключённых марок получают планы поиска автоматически.
    if (!SELFTEST) for (const mk of [...state.enrolled]) enrollMake(mk);
    timer = setInterval(() => void tick(), SELFTEST ? 200 : 1500);
  }

  // ───────────── менеджер загрузок: очередь сохраняется, после перезапуска продолжается с места обрыва ─────────────
  const MAX_DOWNLOADS = 3;
  const RESERVE_GB = 20;
  const archiveRoot = () => state.settings.archiveRoot || quarantineDir();
  const freeBytes = () => {
    try {
      const s = fs.statfsSync(archiveRoot());
      return s.bavail * s.bsize;
    } catch {
      return null;
    }
  };
  // китайские марки — в приоритете; остальные качаются, только если так настроено
  const isChineseBrand = (b) => {
    const info = makeInfo(b);
    return !info || info.origin === "Китай" || /не определена/i.test(String(b));
  };
  const dlActive = new Set();
  const DL_TYPES = /Head Unit|Voice|Navigation|Maps|MCU|Language|DSP/i;
  const dl = () => (state.downloads = state.downloads || { queue: [], meta: {} });
  function dlRemove(key) {
    const d = dl();
    d.queue = d.queue.filter((k) => k !== key);
  }
  function enqueueDownloads(opts = {}) {
    const d = dl();
    let keys = opts.keys || [];
    if (opts.scope === "free" || opts.scope === "all-free") {
      keys = results()
        .filter((r) => r.package && !r.downloaded && r.downloadPolicy !== "paid" && r.downloadPolicy !== "unavailable" && (opts.scope === "all-free" || DL_TYPES.test(r.firmwareType || "")) && (r.package.type !== "github" || (opts.includeAllByd && r.brand === "BYD")))
        .filter((r) => !opts.brand || String(r.brand).toLowerCase() === String(opts.brand).toLowerCase())
        .sort((a, b) => (a.fileSize || 0) - (b.fileSize || 0))
        .map((r) => r.key);
    }
    let added = 0;
    for (const k of keys) {
      if (!state.results[k] || state.results[k].downloaded || state.results[k].excluded || d.queue.includes(k)) continue;
      if (!core.firmwareNeed(state.results[k]).keep) continue;
      if (!state.settings.downloadAllBrands && !opts.force && !isChineseBrand(state.results[k].brand)) continue;
      d.queue.push(k);
      d.meta[k] = { attempts: 0, nextAt: 0, addedAt: Date.now() };
      added++;
    }
    save();
    return added;
  }
  function dlTick() {
    if (!isOnline()) return;
    const d = dl();
    for (const key of [...d.queue]) {
      if (dlActive.size >= MAX_DOWNLOADS) break;
      if (dlActive.has(key)) continue;
      const m = d.meta[key] || (d.meta[key] = { attempts: 0, nextAt: 0 });
      if (!state.settings.autoDownload && !m.manual) continue; // автоскачивание выключено: запись и источник сохранены, файл не качаем
      if (m.nextAt > Date.now()) continue;
      const rec = state.results[key];
      if (!rec || rec.downloaded) {
        dlRemove(key);
        continue;
      }
      // запас места: после загрузки на диске должно остаться не меньше RESERVE_GB
      const free = freeBytes();
      if (free != null && free - (rec.fileSize || 0) < RESERVE_GB * 1e9) {
        m.lastError = `мало места на диске: свободно ${(free / 1e9).toFixed(1)} ГБ, нужно ${(((rec.fileSize || 0) / 1e9) + RESERVE_GB).toFixed(1)} ГБ (перенесите архив на другой диск)`;
        m.nextAt = Date.now() + 10 * 60_000;
        continue;
      }
      dlActive.add(key);
      downloadResult(key)
        .then((r) => {
          if (r.ok || /уже скачан|Платная|не является|не из коллекции|Не прошивка/i.test(r.error || "")) {
            dlRemove(key);
            m.doneAt = Date.now();
          } else {
            m.attempts++;
            m.lastError = r.error;
            m.nextAt = Date.now() + core.backoffMs(Math.min(m.attempts, 6), 30_000, 30 * 60_000);
            if (m.attempts >= 12) {
              dlRemove(key);
              m.failed = true;
              log("warn", `Загрузка ${rec.fileName} снята с очереди после ${m.attempts} попыток: ${r.error}`);
            }
          }
          save();
        })
        .catch(() => null)
        .finally(() => dlActive.delete(key));
    }
  }
  // ───────────── автоматический сбор ссылок со страниц сообществ, найденных поиском ─────────────
  let harvestBusy = false;
  const pause = (ms) => new Promise((r) => setTimeout(r, ms));
  async function harvestTick() {
    if (SELFTEST || harvestBusy || !isOnline()) return;
    harvestBusy = true;
    state.harvest = state.harvest || { pages: {} };
    try {
      const pages = results().filter((r) => r.kind === "page" && harvest.isCommunityPage(r.sourceUrl) && !state.harvest.pages[r.sourceUrl]).slice(0, 15);
      for (const r of pages) {
        await pause(2000);
        let info;
        try {
          info = await harvest.pageLinks(r.sourceUrl);
        } catch (e) {
          state.harvest.pages[r.sourceUrl] = { at: Date.now(), error: e instanceof Error ? e.message : String(e) };
          continue;
        }
        const car = harvest.carFromTitle(info.title);
        const added = [];
        for (const link of info.links) {
          await pause(700);
          try {
            const files = await harvest.yandexFiles(link);
            added.push(...collections.addYadiskFiles(files, { url: link, brand: car.make || r.brand, model: car.model || r.model, title: info.title, sourcePage: r.sourceUrl, policy: harvest.policy, typeOf: harvest.typeOf }));
          } catch {
            // ссылка удалена или закрыта
          }
        }
        state.harvest.pages[r.sourceUrl] = { at: Date.now(), links: info.links.length, files: added.length };
        if (added.length) {
          const n = enqueueDownloads({ keys: added.filter((k) => state.results[k]?.downloadPolicy === "free") });
          log("info", `Сбор ссылок: ${info.title.slice(0, 80)} → файлов ${added.length}, в загрузку ${n}`);
        }
        save();
      }
    } finally {
      harvestBusy = false;
    }
  }
  const harvestTimer = setInterval(() => void harvestTick(), 10 * 60_000);
  if (harvestTimer.unref) harvestTimer.unref();
  setTimeout(() => void harvestTick(), 90_000).unref?.();

  // ───────────── лаборатория: разбор каждой скачанной прошивки ГУ (по одной, в фоне) ─────────────
  let labBusy = null;
  const LAB_TYPES = /Head Unit|MCU/i;
  const LAB_VERSION = 2; // повышается при улучшении разбора: старые паспорта пересчитываются
  async function labTick() {
    if (SELFTEST || labBusy) return;
    const rec = results().find((r) => r.downloaded && !r.excluded && r.storedPath && fs.existsSync(r.storedPath) && LAB_TYPES.test(r.firmwareType || "") && core.firmwareNeed(r).category !== "Программа для прошивки блоков" && (!r.lab || (r.lab.version || 1) < LAB_VERSION || (!r.lab.summary?.android && (r.labRetries || 0) < 1)) && !(r.labError && r.labTries >= 2));
    if (!rec) return;
    labBusy = { key: rec.key, fileName: rec.fileName, stage: "start", startedAt: Date.now() };
    try {
      // разбор идёт в отдельном процессе: окно программы не подвисает на распаковке гигабайтных образов
      const p = await new Promise((resolve, reject) => {
        const { fork } = require("node:child_process");
        const child = fork(path.join(__dirname, "fwlab-worker.cjs"), [], { stdio: "ignore" });
        const kill = setTimeout(() => child.kill(), 60 * 60_000);
        child.on("message", (m) => {
          if (m.type === "stage") labBusy.stage = m.stage;
          else if (m.type === "done") resolve(m.passport);
          else if (m.type === "error") reject(new Error(m.error));
        });
        child.on("exit", (code) => {
          clearTimeout(kill);
          reject(new Error(`процесс разбора завершился (${code})`));
        });
        child.send({ type: "analyze", file: rec.storedPath });
      });
      const apps = [...new Set(p.images.flatMap((i) => i.apps || []))].sort();
      if (rec.lab && !rec.lab.summary?.android) rec.labRetries = (rec.labRetries || 0) + 1;
      rec.lab = { version: LAB_VERSION, at: Date.now(), summary: p.summary, images: p.images.map((i) => ({ name: i.name, type: i.type, files: i.files, apps: (i.apps || []).length })), apps: apps.slice(0, 400), partitions: p.payload?.parts || null, texts: p.texts, notes: p.notes, tags: core.labTags(p.summary) };
      if (p.summary.android && !rec.softwareVersion) rec.softwareVersion = p.summary.buildId;
      if (p.summary.platform) rec.chipset = rec.chipset || p.summary.platform;
      if (p.summary.supplier) rec.infotainmentManufacturer = p.summary.supplier;
      if (p.summary.model) rec.headUnitModel = rec.headUnitModel || p.summary.model;
      log("info", `Лаборатория: ${rec.fileName} — Android ${p.summary.android || "?"}, ${p.summary.supplier || "поставщик ?"}, ${rec.lab.tags.join(", ")}`);
    } catch (e) {
      rec.labError = e instanceof Error ? e.message : String(e);
      rec.labTries = (rec.labTries || 0) + 1;
    } finally {
      labBusy = null;
      save();
    }
  }
  const labTimer = setInterval(() => void labTick(), 60_000);
  if (labTimer.unref) labTimer.unref();

  const dlTimer = setInterval(dlTick, SELFTEST ? 500 : 5000);
  if (dlTimer.unref) dlTimer.unref();
  function downloadsView() {
    const d = dl();
    return {
      queued: d.queue.length,
      active: [...dlActive].map((k) => ({ key: k, fileName: state.results[k]?.fileName, brand: state.results[k]?.brand, progress: collections.progressOf(k) })),
      waiting: d.queue.filter((k) => !dlActive.has(k)).slice(0, 50).map((k) => ({ key: k, fileName: state.results[k]?.fileName, brand: state.results[k]?.brand, size: state.results[k]?.fileSize, attempts: d.meta[k]?.attempts || 0, lastError: d.meta[k]?.lastError || null })),
      failed: Object.entries(d.meta).filter(([, m]) => m.failed).map(([k, m]) => ({ key: k, fileName: state.results[k]?.fileName, lastError: m.lastError })),
    };
  }

  // ───────────── скачивание и анализ ─────────────
  async function downloadResult(key, opts = {}) {
    const rec = state.results[key];
    if (!rec || rec.kind !== "file" || !rec.directUrl) return { ok: false, error: "Запись не является файлом" };
    if (rec.package) return collections.download(rec, opts);
    if (rec.downloaded) return { ok: false, error: "Файл уже скачан" };
    let u;
    try {
      u = new URL(rec.directUrl);
    } catch {
      return { ok: false, error: "Некорректный адрес" };
    }
    if (!allowedUrl(u)) return { ok: false, error: "Скачивать можно только по https" };
    if (core.BLOCKED_EXT.includes(core.extOf(rec.directUrl))) return { ok: false, error: "Исполняемые файлы не скачиваются" };
    const tmp = path.join(quarantineDir(), `disc-${Date.now().toString(36)}.part`);
    try {
      await polite(u.hostname);
      const res = await net.fetch(u.toString(), { redirect: "follow" });
      if (!res.ok || !res.body) throw new Error(`сервер ответил ${res.status}`);
      const final = res.url ? new URL(res.url) : u;
      if (!allowedUrl(final)) throw new Error("перенаправление на небезопасный адрес");
      const ctype = String(res.headers.get("content-type") || "").toLowerCase();
      if (ctype.includes("text/html")) throw new Error("вместо файла отдаётся веб-страница");
      const len = Number(res.headers.get("content-length") || 0);
      if (len > MAX_DOWNLOAD) throw new Error("файл больше 600 МБ");
      let bytes = 0;
      const src = Readable.fromWeb(res.body);
      src.on("data", (c) => {
        bytes += c.length;
        if (bytes > MAX_DOWNLOAD) src.destroy(new Error("файл больше 600 МБ"));
      });
      await pipeline(src, fs.createWriteStream(tmp));
      const name = rec.fileName || path.basename(final.pathname) || "file.bin";
      const meta = await saveQuarantined(tmp, name, final.toString());
      const deep = await analyzeDeep(meta.stored, name);
      rec.storedPath = meta.stored;
      rec.quarantineMeta = path.join(quarantineDir(), `${meta.id}.json`);
      // Архив только с картинками, таблицами и документами (например, пресс-материалы) — не прошивка
      if (core.isMediaOnly(deep.archive?.listing || [])) {
        rec.kind = "doc";
        rec.notFirmware = "в архиве только изображения и документы";
        log("info", `${rec.fileName}: не прошивка (${rec.notFirmware}), перенесено в документы`);
      }
      rec.downloaded = true;
      rec.downloadedAt = Date.now();
      rec.autoTried = true;
      rec.fileSize = deep.size;
      rec.sha256 = deep.sha256;
      rec.fileFormat = deep.format;
      rec.report = deep;
      rec.flags = deep.flags.filter((f) => f !== "CORRUPTED_OR_UNSAFE");
      rec.signatureStatus = deep.signature.status;
      rec.archiveValidation = deep.archive.checked ? (deep.archive.valid === true && !deep.archive.problems.length ? "valid" : deep.archive.valid === false || deep.archive.problems.length ? "invalid" : "not-verified") : "not-applicable";
      const m = deep.metadata || {};
      rec.softwareVersion = m.buildId || m.versionFromName || rec.softwareVersion;
      rec.headUnitModel = m.productModel || rec.headUnitModel;
      rec.chipset = m.chipset || rec.chipset;
      rec.infotainmentManufacturer = m.manufacturer || rec.infotainmentManufacturer;
      if (m.dateFromName && !rec.publicationDate) rec.publicationDate = m.dateFromName;
      if (deep.flags.includes("CORRUPTED_OR_UNSAFE") || meta.damaged) rec.corrupted = true;
      if (meta.blocked || deep.executableFound || deep.format === "html" || deep.format === "pe" || deep.format === "elf") rec.rejected = true;
      if (meta.duplicate) {
        const other = Object.values(state.results).find((r) => r.key !== key && r.sha256 === deep.sha256 && r.downloaded);
        if (other) rec.duplicateOf = other.key;
      } else {
        const other = Object.values(state.results).find((r) => r.key !== key && r.sha256 === deep.sha256 && r.downloaded);
        if (other) {
          rec.duplicateOf = other.key;
          fs.rmSync(meta.stored, { force: true });
          fs.rmSync(path.join(quarantineDir(), `${meta.id}.json`), { force: true });
        }
      }
      if (!rec.rejected && !rec.corrupted && !rec.duplicateOf) {
        const car = findCar(rec.carId);
        if (car) {
          try {
            const kind = rec.firmwareType === "Language Package" ? "russify" : rec.firmwareType === "Application Package" ? "apps" : "firmware";
            lib.addToLibrary({ make: car.make, model: car.car.model, kind, title: rec.firmwareName || rec.fileName, url: rec.directUrl, page: rec.sourceUrl, srcFile: meta.stored, name: name, sha256: deep.sha256, size: deep.size, check: `найдено поиском (${rec.trust}); SHA-256 вычислен; ${rec.archiveValidation === "valid" ? "архив цел" : "архив не проверен"}; совместимость не подтверждена`, move: false });
          } catch {
            // раскладка по папкам не должна ломать скачивание
          }
        }
      }
      rec.status = core.deriveStatus(rec);
      log("info", `${opts.auto ? "Автоскачивание" : "Скачано"}: ${rec.fileName} (${deep.size} байт) → ${rec.status}`);
      save();
      return { ok: true, status: rec.status };
    } catch (err) {
      fs.rmSync(tmp, { force: true });
      rec.lastDownloadError = err instanceof Error ? err.message : String(err);
      log("warn", `Не удалось скачать ${rec.fileName}: ${rec.lastDownloadError}`);
      save();
      return { ok: false, error: rec.lastDownloadError };
    }
  }

  // ───────────── начальные данные из прежних находок ─────────────
  function seedKnown() {
    if (state.seeded) return;
    state.seeded = true;
    const makeNames = new Set(allMakes().map((m) => m.make));
    for (const s of registry.updateSources) {
      const tokens = s.make.split("(")[0].split(/[/,]/).map((x) => x.trim()).filter(Boolean);
      const brand = tokens.find((t) => makeNames.has(t)) || tokens[0] || s.make;
      const kind = s.status === "file" ? "file" : s.status === "doc" ? "doc" : "page";
      const t = core.trustOf(s.url, registry.trust);
      const key = `known|${core.normalizeUrl(s.url)}`;
      state.results[key] = {
        key, carId: null, brand, model: s.models, generation: null, year: null, market: s.region || null, region: s.region || null, platform: null, infotainmentManufacturer: null,
        headUnitModel: null, chipset: null, hardwareVersion: null, softwareVersion: null, firmwareType: core.firmwareTypeGuess(`${s.what} ${s.title}`), firmwareName: s.title,
        fileName: kind === "file" ? s.url.split("/").pop() : null, fileFormat: kind === "file" ? core.extOf(s.url) : null, fileSize: null, directUrl: kind === "file" ? s.url : null, sourceUrl: s.url,
        sourceDomain: t.host, trust: t.level, publicationDate: null, discoveredAt: Date.now(), downloadedAt: null, sha256: null, signatureStatus: null, archiveValidation: null,
        compatibilityStatus: "COMPATIBILITY_UNKNOWN", description: `${s.what}. ${s.note}`, languages: null, releaseNotes: null, kind, probe: null, downloaded: false, flags: [], status: STATUS.DISCOVERED, searchHistory: [{ at: Date.now(), provider: "registry", strategy: "known-sources", query: "найдено вручную" }], report: null, known: true,
      };
      state.results[key].status = core.deriveStatus(state.results[key]);
      noteSource(s.url, kind === "file" ? "fileHits" : kind === "doc" ? "docHits" : "pageHits");
    }
    log("info", `Перенесено прежних находок: ${registry.updateSources.length}`);
    save();
  }
  seedKnown();
  const collections = collectionsModule.create({ state: new Proxy({}, { get: (_, k) => state[k], set: (_, k, v) => ((state[k] = v), true) }), save, log, core, analyzeDeep, quarantineDir, trash: shell && shell.trashItem ? (p) => shell.trashItem(p) : null, archiveDir: () => (state.settings.archiveRoot && fs.existsSync(state.settings.archiveRoot) ? state.settings.archiveRoot : null) });
  collections.seed();
  // RAR/7z, скачанные до проверки через 7-Zip: проверяем один раз в фоне
  setTimeout(async () => {
    for (const r of Object.values(state.results)) if (r.package && r.downloaded && ["rar", "7z"].includes(r.fileFormat) && r.archiveValidation !== "valid") await collections.reverifyArchive(r).catch(() => null);
    // уборка: всё скачанное, что не нужно для работы с прошивками, — в Корзину; из очереди убираем ненужное
    dl().queue = dl().queue.filter((k) => state.results[k] && core.firmwareNeed(state.results[k]).keep && (state.settings.downloadAllBrands || isChineseBrand(state.results[k].brand)));
    for (const r of Object.values(state.results)) if (r.package && r.excluded) collections.restoreIfNeeded(r);
    for (const r of Object.values(state.results)) if (r.package && r.downloaded && !r.excluded) await collections.excludeIfNotNeeded(r).catch(() => null);
    // файлы, скачанные поиском напрямую (не из коллекций), которые не являются прошивками: убрать из «Центра проверки»
    for (const r of Object.values(state.results)) {
      if (r.package || !r.downloaded || r.excluded) continue;
      if (r.kind === "file" && core.isMediaOnly(r.report?.archive?.listing || [])) r.kind = "doc";
      if (core.firmwareNeed(r).keep) continue;
      try {
        let stored = r.storedPath;
        let metaFile = r.quarantineMeta;
        if (!stored) {
          for (const f of fs.readdirSync(quarantineDir()).filter((x) => /^[a-z0-9]+\.json$/.test(x))) {
            const m = JSON.parse(fs.readFileSync(path.join(quarantineDir(), f), "utf8"));
            if (m.name === r.fileName && (!r.sha256 || m.sha256 === r.sha256)) {
              stored = m.stored;
              metaFile = path.join(quarantineDir(), f);
              break;
            }
          }
        }
        for (const p of [stored, metaFile]) if (p && fs.existsSync(p)) await (shell && shell.trashItem ? shell.trashItem(p) : fs.promises.rm(p, { force: true }));
        r.excluded = { reason: r.notFirmware || "не прошивка", at: Date.now() };
        log("info", `Убран из карантина (не прошивка): ${r.fileName}`);
      } catch {
        // файл занят
      }
    }
    // скачанные ранее архивы только с картинками и документами — не прошивки
    for (const r of Object.values(state.results)) {
      if (r.kind === "file" && r.downloaded && core.isMediaOnly(r.report?.archive?.listing || [])) {
        r.kind = "doc";
        r.notFirmware = "в архиве только изображения и документы";
        r.status = core.deriveStatus(r);
      }
    }
    // файлы с несовпавшим SHA-256 (испорчены при докачке): удалить и поставить в очередь заново
    for (const r of Object.values(state.results)) {
      if (r.package?.type === "yadisk" && r.downloaded && r.hashMismatch && !r.refetched) {
        r.refetched = true;
        r.downloaded = false;
        r.corrupted = false;
        try {
          if (r.storedPath) fs.rmSync(r.storedPath, { force: true });
        } catch {
          // файл занят
        }
        enqueueDownloads({ keys: [r.key] });
        log("warn", `${r.fileName}: SHA-256 не совпал, файл удалён и поставлен на повторную загрузку`);
      }
    }
    // дубликаты среди уже скачанных
    for (const r of Object.values(state.results)) if (r.package && r.downloaded && !r.duplicateOf) collections.dedupe(r);
    // антивирус для всего, что скачано до появления проверки (по одному файлу, в фоне)
    if (!SELFTEST) for (const r of Object.values(state.results)) if (r.package && r.downloaded) await collections.rescanMalware(r).catch(() => null);
  }, SELFTEST ? 60_000 : 20_000).unref?.();
  // Однократная очистка: записи, найденные до ужесточения фильтра релевантности (посторонние сайты и приложения)
  if ((state.relevanceVersion || 0) < 2) {
    let dropped = 0;
    for (const [k, r] of Object.entries(state.results)) {
      if (!r.carId || r.known || r.package) continue;
      const hit = findCar(r.carId);
      if (!hit) continue;
      const probe = { title: r.firmwareName, url: `${r.sourceUrl} ${r.directUrl || ""}`, snippet: r.description };
      if (!core.isRelevant(probe, hit.info, hit.car)) {
        delete state.results[k];
        dropped++;
      }
    }
    state.relevanceVersion = 2;
    if (dropped) log("info", `Очистка каталога: убрано записей, не относящихся к машинам: ${dropped}`);
    save();
  }

  // ───────────── интерфейс для окна ─────────────
  const results = () => Object.values(state.results);

  let pendingCache = { at: 0, value: 0 };
  function dashboard() {
    const rs = results();
    const files = rs.filter((r) => r.kind === "file");
    const plans = Object.values(state.plans);
    const stat = (s) => rs.filter((r) => r.status === s).length;
    // число задач в очереди считается не чаще раза в 30 секунд (обход всех моделей и стратегий — дорогой)
    if (SELFTEST || Date.now() - pendingCache.at > 30_000) pendingCache = { at: Date.now(), value: plans.reduce((a, p) => a + Math.max(0, strategiesOf(p).filter((s) => !p.done[s.id]).length), 0) };
    const pendingTasks = pendingCache.value;
    const doneTasks = plans.reduce((a, p) => a + Object.keys(p.done).length, 0);
    return {
      enabled: state.enabled,
      paused: state.paused,
      online: isOnline(),
      makesInRegistry: allMakes().length,
      modelsInRegistry: allMakes().reduce((a, m) => a + m.cars.length, 0),
      makesEnrolled: state.enrolled.length,
      modelsEnrolled: plans.length,
      filesFound: files.length,
      filesDownloaded: files.filter((r) => r.downloaded).length,
      filesVerified: files.filter((r) => r.downloaded && r.flags.includes("HASH_VERIFIED") && !r.rejected && !r.corrupted).length,
      filesAwaiting: files.filter((r) => !r.downloaded && r.probe?.available).length,
      docsOnly: stat(STATUS.DOCUMENTATION_ONLY),
      sourcesOnly: stat(STATUS.SOURCE_ONLY),
      tasksRunning: running.size,
      tasksPending: pendingTasks,
      tasksDone: doneTasks,
      tasksFailed: state.history.filter((h) => !h.ok).length,
      modelsExhausted: plans.filter((p) => p.status === "exhausted").length,
      modelsNoPublicFile: plans.filter((p) => p.status === "exhausted" && p.noPublicFile).length,
      modelsAwaitingRecheck: plans.filter((p) => p.status === "exhausted" && p.recheckAt > Date.now()).length,
      providers: ["ddg", "brave", "github"].map((id) => {
        const p = prov(id);
        return { id, ok: p.ok, errors: p.errors, lastError: p.lastError, backoffUntil: p.failUntil > Date.now() ? p.failUntil : 0, needs: providerNeeds(id), configured: id === "ddg" || (id === "brave" ? !!state.settings.braveKey : true), authorized: id === "github" ? !!state.settings.githubToken : undefined };
      }),
      settings: { ...state.settings, githubToken: state.settings.githubToken ? "задан" : "", braveKey: state.settings.braveKey ? "задан" : "" },
    };
  }

  function queue() {
    const plans = Object.values(state.plans);
    const pending = [];
    for (const p of plans) {
      if (pending.length >= 40) break;
      const s = strategiesOf(p).find((x) => !p.done[x.id] && !running.has(`${p.carId}|${x.id}`));
      if (s) pending.push({ carId: p.carId, make: p.make, model: p.model, strategy: s.id, query: s.query, nextAt: p.nextAt[s.id] || 0, attempts: p.attempts[s.id] || 0 });
    }
    const exhausted = plans.filter((p) => p.status === "exhausted").slice(0, 60).map((p) => ({ carId: p.carId, make: p.make, model: p.model, noPublicFile: !!p.noPublicFile, recheckAt: p.recheckAt, round: p.round }));
    return {
      running: [...running.values()],
      pending,
      done: state.history.filter((h) => h.ok).slice(-40).reverse(),
      errors: state.history.filter((h) => !h.ok).slice(-40).reverse(),
      retries: plans.flatMap((p) => Object.entries(p.attempts).filter(([id]) => !p.done[id]).map(([strategy, n]) => ({ carId: p.carId, make: p.make, model: p.model, strategy, attempts: n, nextAt: p.nextAt[strategy] || 0 }))).slice(0, 40),
      exhausted,
      log: state.log.slice(-60).reverse(),
    };
  }

  const view = (r) => ({ key: r.key, carId: r.carId, brand: r.brand, model: r.model, year: r.year, firmwareType: r.firmwareType, firmwareName: r.firmwareName, fileName: r.fileName, fileFormat: r.fileFormat, fileSize: r.fileSize, directUrl: r.directUrl, sourceUrl: r.sourceUrl, sourceDomain: r.sourceDomain, trust: r.trust, softwareVersion: r.softwareVersion, status: r.status, flags: core.extraFlags(r), kind: r.kind, downloaded: r.downloaded, available: !!r.probe?.available, discoveredAt: r.discoveredAt, region: r.region, labels: core.strictLabels(r), publishedSha256: r.publishedSha256 || [], sha256: r.sha256 || null, hashMatched: !!r.hashMatched, progress: collections.progressOf(r.key), policy: r.downloadPolicy || null, lastError: r.lastDownloadError || null, tags: r.lab?.tags || [], readiness: core.readiness(r), purpose: core.purposeRu(r), warranty: core.warrantyClass(r) });

  function list(filters = {}) {
    let rs = results().filter((r) => filters.showExcluded || (!r.excluded && (r.kind !== "file" || core.firmwareNeed(r).keep)));
    if (filters.kind !== "all") rs = rs.filter((r) => (filters.kind === "doc" ? r.kind !== "file" : r.kind === "file"));
    const eq = (a, b) => String(a || "").toLowerCase() === String(b || "").toLowerCase();
    if (filters.make) rs = rs.filter((r) => eq(r.brand, filters.make));
    if (filters.model) rs = rs.filter((r) => String(r.model || "").toLowerCase().includes(String(filters.model).toLowerCase()));
    if (filters.year) rs = rs.filter((r) => String(r.year || "").includes(String(filters.year)));
    if (filters.region) rs = rs.filter((r) => String(r.region || "").toLowerCase().includes(String(filters.region).toLowerCase()));
    if (filters.type) rs = rs.filter((r) => eq(r.firmwareType, filters.type));
    if (filters.version) rs = rs.filter((r) => String(r.softwareVersion || "").toLowerCase().includes(String(filters.version).toLowerCase()));
    if (filters.format) rs = rs.filter((r) => eq(r.fileFormat, filters.format));
    if (filters.status) rs = rs.filter((r) => r.status === filters.status || (r.flags || []).includes(filters.status));
    if (filters.available === true) rs = rs.filter((r) => r.probe?.available && !r.downloaded);
    rs.sort((a, b) => core.readiness(a).rank - core.readiness(b).rank || b.discoveredAt - a.discoveredAt);
    return { total: rs.length, items: rs.slice(0, Number(filters.limit) || 200).map(view) };
  }

  function exportRecords(scope = {}) {
    let rs = results().filter((r) => scope.kind === "all" || r.kind === "file");
    if (scope.make) rs = rs.filter((r) => String(r.brand).toLowerCase() === String(scope.make).toLowerCase());
    if (scope.model) rs = rs.filter((r) => String(r.model || "").toLowerCase().includes(String(scope.model).toLowerCase()));
    return rs.map((r) => ({ ...r, flags: core.extraFlags(r) }));
  }

  function doExport(format, scope) {
    const recs = exportRecords(scope);
    const dir = lib.dirFor("exports");
    const stamp = new Date().toISOString().slice(0, 10);
    const base = `каталог-прошивок${scope?.make ? `-${scope.make}` : ""}${scope?.model ? `-${scope.model}` : ""}-${stamp}`.replace(/[<>:"/\\|?*]+/g, "_");
    let file;
    if (format === "csv") {
      file = path.join(dir, `${base}.csv`);
      fs.writeFileSync(file, exporter.toCsv(recs), "utf8");
    } else if (format === "json") {
      file = path.join(dir, `${base}.json`);
      fs.writeFileSync(file, exporter.toJson(recs), "utf8");
    } else if (format === "xlsx") {
      file = path.join(dir, `${base}.xlsx`);
      fs.writeFileSync(file, exporter.toXlsx(recs));
    } else if (format === "reports") {
      const sub = path.join(dir, `${base}-отчёты`);
      fs.mkdirSync(sub, { recursive: true });
      for (const r of recs.filter((x) => x.kind === "file")) fs.writeFileSync(path.join(sub, `${(r.fileName || r.key).replace(/[<>:"/\\|?*]+/g, "_").slice(0, 80)}.md`), exporter.reportText(r), "utf8");
      file = sub;
    } else return { ok: false, error: "Неизвестный формат" };
    return { ok: true, file, count: recs.length };
  }

  function importRegistry(json) {
    let data;
    try {
      data = typeof json === "string" ? JSON.parse(json) : json;
    } catch {
      return { ok: false, error: "Файл не читается как JSON" };
    }
    const makes = Array.isArray(data) ? data : data && data.makes;
    if (!Array.isArray(makes)) return { ok: false, error: "Ожидается список марок: { makes: [{ make, cars: [{ model, from, to }] }] }" };
    let addedMakes = 0;
    let addedCars = 0;
    for (const m of makes) {
      if (!m || typeof m.make !== "string" || !Array.isArray(m.cars)) continue;
      let target = allMakes().find((x) => x.make === m.make);
      if (!target) {
        target = { make: m.make, origin: m.origin || null, zh: m.zh, group: m.group, platforms: Array.isArray(m.platforms) ? m.platforms : [], cars: [] };
        state.custom.makes.push(target);
        addedMakes++;
      }
      for (const c of m.cars) {
        if (!c || typeof c.model !== "string") continue;
        if (target.cars.some((x) => x.model.toLowerCase() === c.model.toLowerCase())) continue;
        target.cars.push({ id: `custom-${m.make}-${target.cars.length + 1}-${Date.now().toString(36)}`, model: c.model, from: Number(c.from) || 0, to: c.to ? Number(c.to) : null, aliases: Array.isArray(c.aliases) ? c.aliases : [] });
        addedCars++;
      }
    }
    save();
    return { ok: true, addedMakes, addedCars };
  }

  // ───────────── IPC ─────────────
  const H = (name, fn) => ipcMain.handle(`discovery:${name}`, (_e, arg) => fn(arg || {}));

  H("status", () => ({ ok: true, ...dashboard() }));
  H("queue", () => ({ ok: true, ...queue() }));
  H("enroll", ({ scope }) => {
    const n = enrollScope(String(scope || ""));
    if (n === 0 && !state.plans[String(scope)] && !makeInfo(String(scope))) return { ok: false, error: "Марка или модель не найдена в реестре" };
    return { ok: true, added: n, ...dashboard() };
  });
  H("set-enabled", ({ enabled }) => {
    state.enabled = !!enabled;
    if (state.enabled) {
      state.paused = false;
      if (!Object.keys(state.plans).length) enrollScope("china");
    }
    log("info", state.enabled ? "Поиск запущен" : "Поиск остановлен");
    save();
    return { ok: true, ...dashboard() };
  });
  H("pause", ({ paused }) => {
    state.paused = !!paused;
    log("info", state.paused ? "Поиск приостановлен" : "Поиск возобновлён");
    save();
    return { ok: true, ...dashboard() };
  });
  H("retry", ({ carId, strategy, errors }) => {
    let n = 0;
    for (const p of Object.values(state.plans)) {
      if (carId && p.carId !== carId) continue;
      for (const id of Object.keys(p.done)) {
        if ((strategy && id !== strategy) || (!strategy && errors && !p.done[id].failed)) continue;
        delete p.done[id];
        n++;
      }
      for (const id of Object.keys(p.attempts)) if (!strategy || id === strategy) {
        delete p.attempts[id];
        delete p.nextAt[id];
      }
      if (n) p.status = "active";
    }
    for (const id of Object.keys(state.providers)) {
      state.providers[id].failUntil = 0;
      state.providers[id].fails = 0;
    }
    save();
    return { ok: true, retried: n };
  });
  H("list", (f) => ({ ok: true, ...list(f) }));
  H("detail", ({ key }) => {
    const r = state.results[key];
    return r ? { ok: true, record: { ...r, flags: core.extraFlags(r), labels: core.strictLabels(r), readiness: core.readiness(r), purpose: core.purposeRu(r), warranty: core.warrantyClass(r), progress: collections.progressOf(r.key), statusText: core.STATUS_RU[r.status] } } : { ok: false, error: "Запись не найдена" };
  });
  H("download", async ({ key }) => downloadResult(key));
  // файл скачан вручную со страницы источника: выбрать его на диске, программа проверит и разложит
  H("import-local", async ({ key }) => {
    const r = state.results[key];
    if (!r || !r.package) return { ok: false, error: "Запись не найдена" };
    const { dialog, app: eapp } = require("electron");
    const res = await dialog.showOpenDialog(getWin ? getWin() : null, { title: `Выберите скачанный файл ${r.fileName}`, defaultPath: eapp.getPath("downloads"), properties: ["openFile"], filters: [{ name: "Архивы и образы", extensions: ["rar", "zip", "7z", "img", "bin", "iso", "tar", "gz"] }, { name: "Все файлы", extensions: ["*"] }] });
    if (res.canceled || !res.filePaths[0]) return { ok: false, error: "Файл не выбран" };
    return collections.download(r, { localFile: res.filePaths[0] });
  });
  // Прошивки по машинам: заводские и изменённые отдельно, готовые сверху
  H("cars", ({ q } = {}) => {
    const norm = (s) => String(s || "").replace(/\s*\(.*?\)\s*/g, " ").replace(/\s+/g, " ").trim();
    const groups = new Map();
    for (const r of results()) {
      if (r.kind !== "file" || r.excluded || !r.package || !core.firmwareNeed(r).keep) continue;
      if (core.firmwareNeed(r).category === "Программа для прошивки блоков" && !r.downloaded) continue;
      const models = String(r.model || "").split(/;\s*/).map(norm).filter(Boolean);
      for (const m of models.length ? models : ["модель не указана"]) {
        const key = `${r.brand}|${m}`;
        if (!groups.has(key)) groups.set(key, { brand: r.brand, model: m, items: [] });
        groups.get(key).items.push(view(r));
      }
    }
    let cars = [...groups.values()].map((g) => {
      g.items.sort((a, b) => a.readiness.rank - b.readiness.rank);
      const factory = g.items.filter((i) => i.warranty !== "modified");
      const modified = g.items.filter((i) => i.warranty === "modified");
      return { ...g, factory, modified, ready: g.items.filter((i) => i.readiness.level === "ready").length, total: g.items.length };
    });
    if (q) {
      const s = String(q).toLowerCase();
      cars = cars.filter((c) => `${c.brand} ${c.model}`.toLowerCase().includes(s));
    }
    cars.sort((a, b) => (b.ready > 0) - (a.ready > 0) || b.ready - a.ready || a.brand.localeCompare(b.brand));
    return { ok: true, cars: cars.map(({ items, ...c }) => c) };
  });
  H("downloads", () => ({ ok: true, ...downloadsView(), lab: labBusy, freeGb: freeBytes() != null ? Math.round(freeBytes() / 1e8) / 10 : null, reserveGb: RESERVE_GB, archiveRoot: archiveRoot() }));
  // ───────────── архив прошивок на другом диске ─────────────
  // Переносит скачанные прошивки (папки марок, изолированные файлы) в выбранную папку и запоминает её для новых загрузок.
  H("archive-info", () => ({ ok: true, root: state.settings.archiveRoot || quarantineDir(), custom: !!state.settings.archiveRoot }));
  H("move-archive", async ({ target }) => {
    const { dialog } = require("electron");
    let dest = target;
    if (!dest) {
      const r = await dialog.showOpenDialog(getWin ? getWin() : null, { title: "Папка для архива прошивок (например, внешний диск)", properties: ["openDirectory", "createDirectory"] });
      if (r.canceled || !r.filePaths[0]) return { ok: false, error: "Папка не выбрана" };
      dest = path.join(r.filePaths[0], "AutoFlash — архив прошивок");
    }
    const from = state.settings.archiveRoot || quarantineDir();
    if (path.resolve(from) === path.resolve(dest)) return { ok: false, error: "Это та же папка" };
    fs.mkdirSync(dest, { recursive: true });
    if (dlActive.size) return { ok: false, error: "Дождитесь окончания текущих загрузок или очистите очередь" };
    const moved = [];
    const brandDirs = fs.readdirSync(from, { withFileTypes: true }).filter((e) => e.isDirectory() && !/^_autoflash/.test(e.name)).map((e) => e.name);
    for (const n of brandDirs) {
      const src = path.join(from, n);
      const dst = path.join(dest, n);
      try {
        fs.renameSync(src, dst); // тот же диск — мгновенно
      } catch {
        fs.cpSync(src, dst, { recursive: true }); // другой диск — копия, затем удаление исходника
        fs.rmSync(src, { recursive: true, force: true });
      }
      moved.push(n);
    }
    for (const r of Object.values(state.results)) {
      for (const k of ["storedPath", "isolatedPath"]) if (r[k] && path.resolve(r[k]).startsWith(path.resolve(from) + path.sep)) r[k] = path.join(dest, path.relative(from, r[k]));
    }
    state.settings.archiveRoot = dest;
    log("info", `Архив прошивок перенесён: ${dest} (${moved.join(", ")})`);
    save();
    return { ok: true, root: dest, moved };
  });

  // ───────────── мастер установки ─────────────
  const publicPlatform = (p) => p && { id: p.id, name: p.name, fs: p.fs, sizeGb: p.sizeGb || null, engine: p.engine, duration: p.duration, steps: p.steps, checks: p.checks, warranty: p.warranty, source: p.source, layout: p.layout };
  H("platform", async ({ key }) => {
    const r = state.results[key];
    if (!r) return { ok: false, error: "Запись не найдена" };
    return { ok: true, platform: publicPlatform(platforms.detect(r)), warranty: core.warrantyClass(r), drives: await platforms.removableDrives() };
  });
  // Согласие клиента на обновление ПО мультимедиа (текст для печати и подписи)
  H("consent", ({ key, client, car, vin, dealerCar }) => {
    const r = state.results[key];
    if (!r) return { ok: false, error: "Запись не найдена" };
    const p = platforms.detect(r);
    const w = core.warrantyClass(r);
    const now = new Date().toLocaleDateString("ru-RU");
    const lines = [
      "СОГЛАСИЕ НА ОБНОВЛЕНИЕ ПРОГРАММНОГО ОБЕСПЕЧЕНИЯ МУЛЬТИМЕДИЙНОЙ СИСТЕМЫ",
      "",
      `Дата: ${now}`,
      `Владелец: ${client || "________________________________"}`,
      `Автомобиль: ${car || r.brand + " " + r.model}    VIN: ${vin || "_________________"}`,
      `Машина на гарантии у официального дилера: ${dealerCar ? "да" : "нет"}`,
      "",
      `Устанавливаемое ПО: ${r.fileName}`,
      `Платформа: ${p ? p.name : "не определена"}`,
      `Происхождение: ${w === "official" ? "заводская/дилерская версия производителя" : w === "modified" ? "ИЗМЕНЁННАЯ сторонними авторами версия" : "происхождение не установлено"}`,
      `Контрольная сумма SHA-256: ${r.sha256 || "—"}${r.hashMatched ? " (совпала с опубликованной)" : ""}`,
      `Проверка антивирусом: ${r.malware?.verdict === "clean" ? "угроз не найдено" : r.malware?.verdict || "не проводилась"}`,
      "",
      "Владелец уведомлён, что:",
      "1. Обновление затрагивает только мультимедийную систему (головное устройство). Двигатель, коробка, тормоза, подушки безопасности и системы помощи водителю не изменяются.",
      "2. Перед обновлением зафиксирована текущая версия ПО блока; по возможности сделан снимок системы и копии установленных приложений.",
      "3. Во время обновления возможна полная потеря пользовательских настроек и приложений мультимедиа.",
      w === "official"
        ? "4. Устанавливается заводская/дилерская версия той же ветки ПО. Гарантийный дилер может проверить версию ПО блока."
        : "4. Устанавливается изменённая версия ПО. Это может стать основанием для отказа в гарантийном ремонте мультимедийной системы; возврат к заводской версии возможен не всегда.",
      "5. Существует риск неисправности головного устройства при сбое питания или несовместимости блока.",
      "",
      "Владелец согласен на выполнение работ: ____________________ (подпись)",
      "Исполнитель: ____________________ (подпись)",
    ];
    const dir = lib.dirFor("reports");
    const file = path.join(dir, `Согласие_${String(vin || r.brand).replace(/[^\w-]+/g, "_")}_${Date.now().toString(36)}.txt`);
    fs.writeFileSync(file, "﻿" + lines.join("\r\n"), "utf8");
    if (shell && shell.openPath && !SELFTEST) void shell.openPath(file);
    return { ok: true, file };
  });
  let usbBusy = false;
  H("prepare-usb", async ({ key, drive, dealerCar, backupConfirmed }) => {
    const r = state.results[key];
    if (!r || !r.downloaded) return { ok: false, error: "Сначала скачайте и проверьте файл" };
    if (r.malware?.verdict === "malware" && !r.treatment?.cleanedPath) return { ok: false, error: "Файл заражён: использовать нельзя" };
    const p = platforms.detect(r);
    if (!p) return { ok: false, error: "Платформа пакета не определена: мастер для неё ещё не описан" };
    const w = core.warrantyClass(r);
    if (dealerCar && w !== "official") return { ok: false, error: "Машина на гарантии у дилера: разрешены только заводские/дилерские прошивки той же ветки. Эта прошивка изменённая или её происхождение неизвестно." };
    if (!backupConfirmed) return { ok: false, error: p.layout === "pc-folder" ? "Сначала сохраните полный дамп оригинальной прошивки блока и подтвердите это" : "Сначала зафиксируйте текущую версию ПО блока (фото «О системе»/«Version info») и подтвердите это" };
    if (usbBusy) return { ok: false, error: "Флешка уже готовится" };
    usbBusy = true;
    try {
      const res = await platforms.prepareUsb(r, p, drive || "");
      r.usbPrepared = res.ok ? { at: Date.now(), drive, written: res.written, dealerCar: !!dealerCar } : r.usbPrepared;
      log(res.ok ? "info" : "warn", `Флешка ${drive} для ${r.fileName}: ${res.ok ? "готова (" + (res.written || []).join(", ") + ")" : res.error}`);
      save();
      return res;
    } finally {
      usbBusy = false;
    }
  });
  H("enqueue-downloads", (opts) => {
    const added = enqueueDownloads(opts);
    // всё, что поставил пользователь кнопкой, качается даже при выключенной автозагрузке
    const d = dl();
    for (const k of d.queue) if (opts && (opts.keys || []).includes(k)) (d.meta[k] = d.meta[k] || { attempts: 0, nextAt: 0 }).manual = true;
    if (opts && opts.scope) for (const k of d.queue) (d.meta[k] = d.meta[k] || { attempts: 0, nextAt: 0 }).manual = true;
    save();
    return { ok: true, added, ...downloadsView() };
  });
  H("clear-downloads", () => {
    dl().queue = dl().queue.filter((k) => dlActive.has(k));
    save();
    return { ok: true, ...downloadsView() };
  });
  // Сводка по маркам: только реальные числа из каталога и очереди
  const TARGET_BRANDS = ["BYD", "Changan", "Chery", "DongFeng", "Exeed", "FAW", "Foton", "GAC", "Geely", "Great Wall", "Haval", "Hongqi", "JAC", "Jetour", "Kaiyi", "Li", "Lifan", "Omoda", "Tank", "Zeekr"];
  H("brands", () => {
    const rs = results();
    const low = (s) => String(s || "").toLowerCase();
    const plans = Object.values(state.plans);
    const rows = TARGET_BRANDS.map((b) => {
      const mine = rs.filter((r) => low(r.brand) === low(b) || (b === "Li" && /^li( auto)?$/i.test(r.brand || "")));
      const files = mine.filter((r) => r.kind === "file");
      const info = makeInfo(b);
      const bp = plans.filter((p) => p.make === b);
      return {
        brand: b,
        zh: info?.zh || null,
        modelsInRegistry: info ? info.cars.length : 0,
        modelsWithResults: new Set(mine.map((r) => r.model)).size,
        sources: new Set(mine.map((r) => r.sourceDomain).filter(Boolean)).size,
        filesFound: files.length,
        downloaded: files.filter((r) => r.downloaded).length,
        hashMatched: files.filter((r) => r.hashMatched).length,
        archiveValid: files.filter((r) => r.archiveValidation === "valid").length,
        docs: mine.filter((r) => r.kind === "doc").length,
        pending: bp.reduce((a, p) => a + strategiesOf(p).filter((s) => !p.done[s.id]).length, 0),
        exhaustedModels: bp.filter((p) => p.status === "exhausted").length,
      };
    });
    return { ok: true, rows };
  });
  H("sources", () => ({ ok: true, items: Object.values(state.sources).sort((a, b) => b.fileHits - a.fileHits || b.hits - a.hits) }));
  H("export", ({ format, make, model, kind }) => doExport(format, { make, model, kind }));
  H("open-exports", () => shell.openPath(lib.dirFor("exports")).then((r) => r === ""));
  H("registry", () => ({ ok: true, makes: allMakes().map((m) => ({ make: m.make, origin: m.origin, platforms: m.platforms, group: m.group, models: m.cars.length, enrolled: state.enrolled.includes(m.make) })) }));
  H("import-registry", ({ json }) => importRegistry(json));
  H("settings", ({ githubToken, braveKey, autoDownloadOfficial, maxAutoMb, openAtLogin, autoDownload, focusBrands }) => {
    const s = state.settings;
    if (typeof autoDownload === "boolean") s.autoDownload = autoDownload;
    if (Array.isArray(focusBrands)) s.focusBrands = focusBrands.map(String).slice(0, 30);
    if (typeof githubToken === "string") s.githubToken = githubToken.trim().slice(0, 200);
    if (typeof braveKey === "string") s.braveKey = braveKey.trim().slice(0, 200);
    if (typeof autoDownloadOfficial === "boolean") s.autoDownloadOfficial = autoDownloadOfficial;
    if (Number(maxAutoMb) > 0) s.maxAutoMb = Math.min(600, Number(maxAutoMb));
    if (typeof openAtLogin === "boolean") {
      s.openAtLogin = openAtLogin;
      if (!SELFTEST) {
        try {
          app.setLoginItemSettings({ openAtLogin });
        } catch {
          // система не разрешила
        }
      }
    }
    save();
    return { ok: true, ...dashboard() };
  });
  // Только для самопроверки: поставщик с заранее заданными ответами (в работе не используется)
  ipcMain.handle("discovery:test-provider", (_e, { results: list }) => {
    if (!SELFTEST) return false;
    fakeProvider = list ? async (query, id) => ({ ok: true, results: typeof list === "function" ? list(query, id) : list }) : null;
    return true;
  });
  ipcMain.handle("discovery:test-reset", () => {
    if (!SELFTEST) return false;
    const keepSeeded = state.seeded;
    state = fresh();
    state.seeded = false;
    seedKnown();
    state.seeded = keepSeeded || true;
    strategyCache.clear();
    return true;
  });

  startWorker();
  app.on("before-quit", () => {
    if (saveTimer) clearTimeout(saveTimer);
    saveNow();
  });
  return { state: () => state, saveNow, tick };
}

module.exports = { create };
