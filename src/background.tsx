import { usePathname } from "expo-router";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { ALL_CARS, matchScannedCar, type Car } from "./core/cars";
import { BLUETOOTH_EVERY_MS, NET_EVERY_MS, KIND_TEXT, backgroundEligibility, describeConnection, isHeadUnitName, isObdAdapterName, newLinks, queriesForCar, shouldAutoDownload, type NetStatus } from "./core/background";
import { carLabel } from "./core/shelves";
import { buildSnapshot, mergeSnapshot, parseSnapshot, type SyncState } from "./core/sync";
import { resolveModelYear } from "./core/vin";
import { logEvent } from "./liveLog";
import { useSession } from "./session";
import { newId } from "./storage/model";
import { useStore } from "./storage/store";
import { desktopBridge } from "./transport/desktop";
import { useOnline } from "./ui/useOnline";

export type Activity = { state: "off" | "waiting" | "searching" | "bluetooth" | "syncing" | "idle"; text: string };

type Background = {
  activity: Activity;
  net: NetStatus | null;
  eligible: { ok: boolean; reason: string };
  lastSearchAt: number | null;
  lastBluetoothAt: number | null;
  bluetoothNames: string[];
  searchNow(carId?: string): void;
  scanBluetoothNow(): void;
  syncNow(): Promise<string>;
  syncing: boolean;
};

const Ctx = createContext<Background | null>(null);

export function useBackground(): Background {
  const c = useContext(Ctx);
  if (!c) throw new Error("useBackground вне BackgroundProvider");
  return c;
}

const SHELF_OF = { firmware: "firmware", russify: "language", apps: "apps", headunit: "headunit" } as const;
const LOG_KIND_OF = { firmware: "firmware", russify: "apk", apps: "apk", headunit: "headunit" } as const;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Фоновая работа внутри приложения: поиск файлов по Wi‑Fi, поиск Bluetooth-адаптеров, синхронизация. Всё сообщает в уведомления приложения. */
export function BackgroundProvider({ children }: { children: ReactNode }) {
  const bridge = desktopBridge();
  const store = useStore();
  const { connection, liveScan } = useSession();
  const online = useOnline();
  const [net, setNet] = useState<NetStatus | null>(null);
  const [activity, setActivity] = useState<Activity>({ state: "idle", text: "Ничего не делаю" });
  const [lastSearchAt, setLastSearchAt] = useState<number | null>(null);
  const [lastBluetoothAt, setLastBluetoothAt] = useState<number | null>(null);
  const [bluetoothNames, setBluetoothNames] = useState<string[]>([]);
  const [syncing, setSyncing] = useState(false);

  const dataRef = useRef(store.data);
  const storeRef = useRef(store);
  const connRef = useRef(connection);
  useEffect(() => {
    dataRef.current = store.data;
    storeRef.current = store;
    connRef.current = connection;
  });
  const pathname = usePathname();
  const pathRef = useRef(pathname);
  useEffect(() => {
    pathRef.current = pathname;
  }, [pathname]);
  const runningRef = useRef(false);
  const btSeen = useRef(new Set<string>());
  const waitingNoted = useRef(false);

  const eligible = useMemo(() => backgroundEligibility({ enabled: store.data.bg.search, desktop: !!bridge, net, online }), [store.data.bg.search, bridge, net, online]);
  const eligibleRef = useRef(eligible);
  useEffect(() => {
    eligibleRef.current = eligible;
  }, [eligible]);

  // Подключённая машина из каталога.
  const connectedCar = useMemo<Car | null>(() => {
    if (!liveScan) return null;
    const make = liveScan.vinOnline?.make ?? liveScan.vinInfo?.make ?? "";
    if (!make) return null;
    return matchScannedCar(make, liveScan.vinOnline?.model, resolveModelYear(liveScan.vinInfo, liveScan.vinOnline))[0] ?? null;
  }, [liveScan]);
  const connectedRef = useRef<Car | null>(null);
  useEffect(() => {
    connectedRef.current = connectedCar;
  }, [connectedCar]);

  const note = useCallback((n: Parameters<typeof storeRef.current.addNote>[0]) => storeRef.current.addNote(n), []);

  // ───── Состояние сети ─────
  useEffect(() => {
    if (!bridge) return;
    let alive = true;
    const poll = () => void bridge.net.status().then((s) => alive && setNet(s)).catch(() => alive && setNet({ wifi: false, internet: false }));
    poll();
    const id = setInterval(poll, NET_EVERY_MS);
    // Сеть появилась или пропала, или вы вернулись в приложение: состояние обновляется сразу.
    window.addEventListener("online", poll);
    window.addEventListener("offline", poll);
    window.addEventListener("focus", poll);
    return () => {
      alive = false;
      clearInterval(id);
      window.removeEventListener("online", poll);
      window.removeEventListener("offline", poll);
      window.removeEventListener("focus", poll);
    };
  }, [bridge]);

  // ───── Поиск файлов для машины ─────
  const searchCar = useCallback(
    async (car: Car, budget: { downloads: number }) => {
      if (!bridge) return;
      const st = storeRef.current;
      const label = carLabel(car);
      let foundNew = 0;
      for (const { kind, query } of queriesForCar(car, dataRef.current.carConfigs[car.id])) {
        if (!eligibleRef.current.ok) break;
        setActivity({ state: "searching", text: `Ищу для ${label}: ${KIND_TEXT[kind]}` });
        logEvent(`Фоновый поиск: ${query}`);
        const r = await bridge.finder.search(query, dataRef.current.settings.searchKey).catch(() => ({ ok: false, results: [] as { title: string; url: string; snippet: string }[], error: "ошибка" }));
        if (!r.ok) continue;
        const known = dataRef.current.foundLinks[car.id] ?? [];
        const fresh = newLinks(known, r.results, kind, dataRef.current.sourceRatings);
        for (const link of fresh) {
          if (budget.downloads > 0 && shouldAutoDownload(link.url, dataRef.current.sourceRatings)) {
            budget.downloads--;
            setActivity({ state: "searching", text: `Скачиваю на проверку: ${link.title.slice(0, 50)}` });
            const d = await bridge.finder.download(link.url, { make: car.make, model: car.model, kind: ({ firmware: "firmware", russify: "russify", apps: "apps", headunit: "firmware" } as const)[kind] }).catch(() => null);
            if (d && d.ok) {
              link.downloaded = true;
              st.addFileLog({ kind: LOG_KIND_OF[kind], action: "downloaded", name: d.item.name, source: d.item.sourceUrl, sha256: d.item.sha256, size: d.item.size, car: { title: label, vin: "" }, carId: car.id, shelf: SHELF_OF[kind], note: d.item.blocked ? `Заблокирован проверкой: ${d.item.warnings[0] ?? ""}` : "Скачано автоматически (официальный или надёжный источник)" });
              note({ kind: "download", title: `Скачан файл для ${label}`, text: `${d.item.name}: ${d.item.blocked ? "не принят проверкой" : "проверен и ждёт вашего решения в центре проверки"}.`, target: "review" });
            }
          }
          foundNew++;
        }
        if (fresh.length) st.addFoundLinks(car.id, fresh);
        await sleep(1500);
      }
      if (foundNew) note({ kind: "found", title: `Найдено для ${label}`, text: `Новых ссылок и файлов: ${foundNew}. Откройте страницу машины, чтобы посмотреть.`, carId: car.id });
    },
    [bridge, note],
  );

  const runCycle = useCallback(
    async (reason: string, only?: Car) => {
      if (runningRef.current || !bridge) return;
      if (!eligibleRef.current.ok) {
        setActivity({ state: eligibleRef.current.reason.includes("выключен") ? "off" : "waiting", text: eligibleRef.current.reason });
        return;
      }
      runningRef.current = true;
      const d = dataRef.current;
      const ids = new Set<string>();
      const cars: Car[] = [];
      const add = (c: Car | null | undefined) => {
        if (c && !ids.has(c.id) && cars.length < 3) {
          ids.add(c.id);
          cars.push(c);
        }
      };
      if (only) add(only);
      else {
        add(connectedRef.current);
        for (const id of Object.keys(d.carConfigs)) add(ALL_CARS.find((c) => c.id === id));
        for (const f of d.fileLog) add(ALL_CARS.find((c) => c.id === f.carId));
      }
      if (cars.length === 0) {
        runningRef.current = false;
        setActivity({ state: "idle", text: "Искать пока не для чего: подключите машину или откройте её страницу во вкладке «Поиск файлов»." });
        return;
      }
      note({ kind: "search", title: "Поиск файлов начался", text: `${reason}. Машины: ${cars.map(carLabel).join(", ")}.`, carId: cars[0].id });
      const budget = { downloads: 2 };
      try {
        for (const c of cars) await searchCar(c, budget);
        setLastSearchAt(Date.now());
        setActivity({ state: "idle", text: "Поиск закончен" });
      } finally {
        runningRef.current = false;
      }
    },
    [bridge, note, searchCar],
  );

  const searchNow = useCallback(
    (carId?: string) => {
      const car = carId ? ALL_CARS.find((c) => c.id === carId) : undefined;
      void (async () => {
        if (bridge) {
          const fresh = await bridge.net.status().catch(() => ({ wifi: false, internet: false }));
          setNet(fresh);
          eligibleRef.current = backgroundEligibility({ enabled: dataRef.current.bg.search, desktop: true, net: fresh, online: typeof navigator === "undefined" ? true : navigator.onLine });
        }
        await runCycle("Запущен вами", car);
      })();
    },
    [bridge, runCycle],
  );

  // Поиск, когда появились Wi‑Fi и интернет, и затем по расписанию.
  const wasEligible = useRef(false);
  useEffect(() => {
    if (eligible.ok && !wasEligible.current) {
      const t = setTimeout(() => void runCycle("Wi‑Fi подключён, интернет есть"), 4000);
      wasEligible.current = true;
      return () => clearTimeout(t);
    }
    if (!eligible.ok) {
      wasEligible.current = false;
      if (!runningRef.current) setActivity({ state: store.data.bg.search ? "waiting" : "off", text: eligible.reason });
    }
  }, [eligible, runCycle, store.data.bg.search]);
  useEffect(() => {
    if (!bridge) return;
    const id = setInterval(() => void runCycle("По расписанию"), store.data.bg.intervalMin * 60 * 1000);
    return () => clearInterval(id);
  }, [bridge, runCycle, store.data.bg.intervalMin]);

  // ───── Подключение к машине ─────
  const lastReady = useRef("");
  useEffect(() => {
    if (connection.status !== "ready") {
      lastReady.current = "";
      return;
    }
    const key = `${connection.label}`;
    if (lastReady.current === key) return;
    lastReady.current = key;
    note({ kind: "connect", title: "Подключено к автомобилю", text: `${describeConnection(connection.kind, connection.label)}. Определяю машину и блоки.` });
  }, [connection, note]);
  const lastCarSearch = useRef("");
  useEffect(() => {
    if (!connectedCar || connection.status !== "ready") return;
    const key = `${connectedCar.id}|${liveScan?.vin ?? ""}`;
    if (lastCarSearch.current === key) return;
    lastCarSearch.current = key;
    note({ kind: "connect", title: `Машина определена: ${carLabel(connectedCar)}`, text: `Подключение: ${describeConnection(connection.kind, connection.label)}. ${eligibleRef.current.ok ? "Ищу файлы для неё." : "Поиск файлов начнётся, когда будет Wi‑Fi с интернетом."}`, carId: connectedCar.id });
    if (eligibleRef.current.ok) void runCycle("Машина подключена", connectedCar);
    else if (!waitingNoted.current) waitingNoted.current = true;
  }, [connectedCar, connection, liveScan, note, runCycle]);

  // ───── Автоопределение Bluetooth-адаптеров ─────
  const scanBluetooth = useCallback(
    async (manual: boolean) => {
      if (!bridge) return;
      const c = connRef.current;
      if (c.status === "connecting" || (!manual && c.status === "ready")) return;
      // На вкладке подключения вы можете сами искать Bluetooth: фоновый поиск не мешает ему.
      if (!manual && pathRef.current === "/") return;
      setActivity((a) => (a.state === "searching" ? a : { state: "bluetooth", text: "Ищу Bluetooth-адаптеры рядом" }));
      const r = await bridge.bluetooth.scan().catch(() => ({ ok: false, devices: [] as { id: string; name: string }[], error: "ошибка" }));
      setLastBluetoothAt(Date.now());
      setActivity((a) => (a.state === "bluetooth" ? { state: "idle", text: "Ничего не делаю" } : a));
      if (!r.ok) {
        if (manual) note({ kind: "error", title: "Поиск Bluetooth не удался", text: r.error ?? "Bluetooth недоступен", target: "connect" });
        return;
      }
      setBluetoothNames(r.devices.map((d) => d.name));
      let found = 0;
      let heads = 0;
      for (const dev of r.devices) {
        if (btSeen.current.has(dev.id) && !manual) continue;
        btSeen.current.add(dev.id);
        if (isHeadUnitName(dev.name)) {
          heads++;
          note({ kind: "bluetooth", title: `Рядом, возможно, магнитола «${dev.name}»`, text: "Название похоже на Android-магнитолу. Это догадка по имени: тип магнитолы укажите на странице машины («Комплектация и конфигурация»), от него зависит, как ставятся приложения.", target: "connect" });
        }
        if (isObdAdapterName(dev.name)) {
          found++;
          note({ kind: "bluetooth", title: `Найден Bluetooth-адаптер «${dev.name}»`, text: "Похоже на OBD-адаптер. Откройте «1. Подключение» и нажмите «Найти Bluetooth», чтобы подключиться. Сам я не подключаюсь.", target: "connect" });
        }
      }
      if (manual && found === 0 && heads === 0) note({ kind: "info", title: "Bluetooth-адаптеров рядом нет", text: r.devices.length ? `Рядом устройств: ${r.devices.length}, но среди них нет похожих на OBD-адаптер.` : "Рядом нет Bluetooth-устройств. Включите адаптер (воткните в разъём OBD) и повторите.", target: "connect" });
    },
    [bridge, note],
  );
  const scanBluetoothNow = useCallback(() => void scanBluetooth(true), [scanBluetooth]);
  useEffect(() => {
    if (!bridge || !store.data.bg.bluetooth) return;
    const first = setTimeout(() => void scanBluetooth(false), 6000);
    const id = setInterval(() => void scanBluetooth(false), BLUETOOTH_EVERY_MS);
    return () => {
      clearTimeout(first);
      clearInterval(id);
    };
  }, [bridge, store.data.bg.bluetooth, scanBluetooth]);

  // ───── Сервер синхронизации на этом компьютере: поднимаем при запуске, если был включён ─────
  const hostCfg = store.data.sync.host;
  useEffect(() => {
    if (!bridge || !store.loaded || !hostCfg?.enabled || !hostCfg.token) return;
    void bridge.sync.hostStart(hostCfg.token, hostCfg.port).then((r) => {
      if (!r.ok) note({ kind: "error", title: "Сервер синхронизации не запустился", text: r.error ?? "Не удалось запустить", target: "sync" });
    });
  }, [bridge, store.loaded, hostCfg?.enabled, hostCfg?.token, hostCfg?.port, note]);

  // ───── Синхронизация ─────
  const syncNow = useCallback(async (): Promise<string> => {
    const st = storeRef.current;
    const d = dataRef.current;
    if (!bridge || d.sync.mode === "off") return "Синхронизация выключена.";
    setSyncing(true);
    setActivity({ state: "syncing", text: "Синхронизация" });
    try {
      const device = d.sync.device || newId();
      if (!d.sync.device) st.setSync({ device });
      const local = (): SyncState => ({ knowledge: dataRef.current.knowledge, carConfigs: dataRef.current.carConfigs, sourceRatings: dataRef.current.sourceRatings, fileMarks: dataRef.current.fileMarks, stamps: dataRef.current.stamps });
      let remoteText: string | null = null;
      if (d.sync.mode === "folder") {
        if (!d.sync.folder) return "Не выбрана папка.";
        const r = await bridge.sync.folderRead(d.sync.folder);
        if (!r.ok) throw new Error(r.error ?? "Папка недоступна");
        remoteText = r.text ?? null;
      } else {
        if (!d.sync.serverUrl) return "Не указан адрес сервера.";
        const r = await bridge.sync.server(d.sync.serverUrl, d.sync.token ?? "", "GET");
        if (r.status === 404) remoteText = null;
        else if (!r.ok) throw new Error(r.error ?? `Сервер ответил ${r.status}`);
        else remoteText = r.text ?? null;
      }
      let changes = 0;
      let finalState = local();
      if (remoteText) {
        let parsed: unknown = null;
        try {
          parsed = JSON.parse(remoteText);
        } catch {
          throw new Error("Файл на другой стороне повреждён");
        }
        const snap = parseSnapshot(parsed);
        if (!snap) throw new Error("Файл не от AutoFlash");
        const merged = mergeSnapshot(local(), snap);
        changes = merged.changes;
        finalState = merged.state;
        if (changes > 0) st.applySyncState(merged.state);
      }
      const text = JSON.stringify(buildSnapshot(finalState, device));
      if (d.sync.mode === "folder") {
        const w = await bridge.sync.folderWrite(d.sync.folder!, text);
        if (!w.ok) throw new Error(w.error ?? "Не удалось записать");
      } else {
        const w = await bridge.sync.server(d.sync.serverUrl!, d.sync.token ?? "", "PUT", text);
        if (!w.ok) throw new Error(w.error ?? `Сервер ответил ${w.status}`);
      }
      const msg = changes > 0 ? `Синхронизировано. Получено изменений: ${changes}.` : "Синхронизировано. Новых изменений нет.";
      st.setSync({ lastAt: Date.now(), lastResult: msg });
      if (changes > 0) note({ kind: "sync", title: "Синхронизация", text: msg, target: "sync" });
      return msg;
    } catch (e) {
      const msg = `Синхронизация не удалась: ${e instanceof Error ? e.message : String(e)}`;
      storeRef.current.setSync({ lastResult: msg });
      note({ kind: "error", title: "Синхронизация не удалась", text: msg, target: "sync" });
      return msg;
    } finally {
      setSyncing(false);
      setActivity((a) => (a.state === "syncing" ? { state: "idle", text: "Ничего не делаю" } : a));
    }
  }, [bridge, note]);
  useEffect(() => {
    if (!bridge || store.data.sync.mode === "off") return;
    const id = setInterval(() => void syncNow(), 10 * 60 * 1000);
    return () => clearInterval(id);
  }, [bridge, store.data.sync.mode, syncNow]);

  const value = useMemo<Background>(() => ({ activity, net, eligible, lastSearchAt, lastBluetoothAt, bluetoothNames, searchNow, scanBluetoothNow, syncNow, syncing }), [activity, net, eligible, lastSearchAt, lastBluetoothAt, bluetoothNames, searchNow, scanBluetoothNow, syncNow, syncing]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
