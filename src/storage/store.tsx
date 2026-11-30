import { isEmptyConfig, sanitizeConfig, type CarConfig } from "../core/carConfig";
import { MAX_FOUND_PER_CAR, MAX_NOTES, type FoundLink, type Note } from "../core/background";
import type { FileStatus } from "../core/fileStatus";
import type { UserKnowledge } from "../core/knowledge";
import type { SyncState } from "../core/sync";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { VehicleScan } from "../core/scanner";
import { desktopBridge } from "../transport/desktop";
import { parsePackage } from "../core/package";
import { parseCodingPackage } from "../core/coding";
import { EMPTY_DATA, newId, sanitizeData, vehicleTitle, type AppData, type CarMedia, type CodingRecord, type FileLogEntry, type HeadUnitSnapshot, type InstallRecord, type QueueItem, type FileMeta, type SyncConfig, type VehicleSnapshot, type Settings, type VehicleRec } from "./model";

const KEY = "autoflash.v1";
const MAX_SCANS_PER_VEHICLE = 20;
const MAX_SNAPSHOTS_PER_VEHICLE = 30;

type Store = {
  loaded: boolean;
  data: AppData;
  /** Текст ошибки, если данные не удалось сохранить (например, закончилось место). */
  saveError: string | null;
  /** Сохраняет результат сканирования: находит авто по VIN или создаёт карточку. */
  saveScan(scan: VehicleScan): VehicleRec;
  updateSettings(patch: Partial<Settings>): void;
  /** Добавляет пакет прошивки в библиотеку после проверки формата и контрольных сумм. */
  addPackage(json: unknown): { ok: true; title: string } | { ok: false; error: string };
  removePackage(id: string, version: string): void;
  addInstall(rec: InstallRecord): void;
  addMedia(carId: string, media: Omit<CarMedia, "id">): void;
  removeMedia(carId: string, mediaId: string): void;
  enqueue(item: Omit<QueueItem, "id" | "at">): void;
  addCodingRecord(rec: Omit<CodingRecord, "id" | "at">): void;
  /** Запоминает настройки автомобиля при подключении (по VIN). */
  saveSnapshot(vin: string, snap: VehicleSnapshot): void;
  /** Запоминает данные магнитолы. */
  saveHeadUnit(snap: Omit<HeadUnitSnapshot, "id" | "at">): void;
  removeVehicle(id: string): void;
  /** Добавляет запись в журнал файлов (что откуда, для какой машины, что сделано). */
  addFileLog(entry: Omit<FileLogEntry, "id" | "at">): void;
  /** Запоминает оценку источника по домену (хороший или плохой); null снимает оценку. */
  rateSource(domain: string, rating: "good" | "bad" | null): void;
  /** Сохраняет конфигурацию машины каталога; пустая конфигурация удаляет запись. */
  setCarConfig(carId: string, config: CarConfig | null): void;
  /** База знаний: добавить, изменить и удалить свою запись. */
  addKnowledge(entry: Omit<UserKnowledge, "id" | "updatedAt" | "date"> & { date?: string }): string;
  updateKnowledge(id: string, patch: Partial<Omit<UserKnowledge, "id">>): void;
  removeKnowledge(id: string): void;
  /** Ваша отметка статуса файла; null снимает её. */
  setFileMark(key: string, status: FileStatus | null): void;
  /** Ваши сведения о файле (версия железа и ПО, регион, примечания); null удаляет. */
  setFileMeta(key: string, meta: FileMeta | null): void;
  /** Уведомления внутри приложения. */
  addNote(note: Omit<Note, "id" | "at" | "read">): void;
  markNotesRead(): void;
  clearNotes(): void;
  /** Запоминает найденные фоновым поиском ссылки для машины. */
  addFoundLinks(carId: string, links: FoundLink[]): void;
  markFoundDownloaded(carId: string, url: string): void;
  setBg(patch: Partial<AppData["bg"]>): void;
  setSync(patch: Partial<SyncConfig>): void;
  /** Применяет результат слияния с другим компьютером. */
  applySyncState(state: SyncState): void;
  dequeue(id: string): void;
  /** Полная копия данных в виде JSON-текста (для переноса на другой компьютер). */
  exportJson(): string;
  /** Заменяет все данные содержимым копии. Возвращает false, если это не копия AutoFlash. */
  importJson(json: string): boolean;
  resetAll(): void;
};

const Ctx = createContext<Store | null>(null);

export function StoreProvider({ children }: { children: ReactNode }) {
  const [data, setData] = useState<AppData>(EMPTY_DATA);
  const [loaded, setLoaded] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Актуальные данные для функций, которые должны вернуть результат сразу (а не после ререндера).
  const dataRef = useRef<AppData>(EMPTY_DATA);
  useEffect(() => {
    dataRef.current = data;
  }, [data]);

  useEffect(() => {
    AsyncStorage.getItem(KEY)
      .then(async (raw) => {
        if (!raw) return;
        try {
          setData(sanitizeData(JSON.parse(raw)));
        } catch {
          // Данные повреждены: сохраняем копию, прежде чем новые данные её затрут.
          await AsyncStorage.setItem(`${KEY}.corrupt`, raw).catch(() => undefined);
          setSaveError("Сохранённые данные оказались повреждены. Копия сохранена отдельно, приложение начато с чистого листа.");
        }
      })
      .catch(() => undefined)
      .finally(() => setLoaded(true));
  }, []);

  // Сохраняем с задержкой, чтобы пачка изменений не писалась на диск много раз.
  useEffect(() => {
    if (!loaded) return;
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => {
      AsyncStorage.setItem(KEY, JSON.stringify(data))
        .then(() => setSaveError(null))
        .catch(() => setSaveError("Не удалось сохранить данные: возможно, закончилось место. Удалите лишние фото салонов или пакеты."));
    }, 400);
  }, [data, loaded]);

  // Раз в день в настольном приложении пишем копию в «Документы\AutoFlash\5 Копии данных приложения».
  useEffect(() => {
    if (!loaded) return;
    const bridge = desktopBridge();
    const today = new Date().toISOString().slice(0, 10);
    if (!bridge || data.settings.lastBackupDay === today) return;
    if (data.vehicles.length + data.packages.length + data.installs.length === 0) return;
    bridge.backup
      .save(JSON.stringify({ app: "autoflash", version: 1, exportedAt: Date.now(), ...data }, null, 2))
      .then(() => setData((d) => ({ ...d, settings: { ...d.settings, lastBackupDay: today } })))
      .catch(() => undefined);
  }, [loaded, data]);

  const mutate = useCallback((fn: (d: AppData) => AppData) => setData((d) => fn(d)), []);

  const store = useMemo<Store>(
    () => ({
      loaded,
      data,
      saveError,
      saveScan(scan) {
        const d = dataRef.current;
        const existing = scan.vin ? d.vehicles.find((v) => v.vin === scan.vin) : undefined;
        let result: VehicleRec;
        let next: AppData;
        if (existing) {
          result = { ...existing, scans: [...existing.scans, scan].slice(-MAX_SCANS_PER_VEHICLE) };
          next = { ...d, vehicles: d.vehicles.map((v) => (v.id === existing.id ? result : v)) };
        } else {
          result = { id: newId(), vin: scan.vin ?? "", title: vehicleTitle(scan), createdAt: Date.now(), scans: [scan] };
          next = { ...d, vehicles: [result, ...d.vehicles] };
        }
        dataRef.current = next;
        setData(next);
        return result;
      },
      saveSnapshot(vin, snap) {
        mutate((d) => ({
          ...d,
          vehicles: d.vehicles.map((v) => (v.vin === vin ? { ...v, snapshots: [...(v.snapshots ?? []), snap].slice(-MAX_SNAPSHOTS_PER_VEHICLE) } : v)),
        }));
      },
      saveHeadUnit(snap) {
        mutate((d) => ({ ...d, headUnits: [{ id: newId(), at: Date.now(), ...snap }, ...d.headUnits].slice(0, 30) }));
      },
      addFileLog(entry) {
        mutate((d) => ({ ...d, fileLog: [{ id: newId(), at: Date.now(), ...entry }, ...d.fileLog].slice(0, 500) }));
      },
      rateSource(domain, rating) {
        mutate((d) => {
          const next = { ...d.sourceRatings };
          if (rating) next[domain] = rating;
          else delete next[domain];
          return { ...d, sourceRatings: next, stamps: { ...d.stamps, [`rate:${domain}`]: Date.now() } };
        });
      },
      setCarConfig(carId, config) {
        mutate((d) => {
          const next = { ...d.carConfigs };
          const clean = config ? sanitizeConfig(config) : null;
          if (clean && !isEmptyConfig(clean)) next[carId] = clean;
          else delete next[carId];
          return { ...d, carConfigs: next, stamps: { ...d.stamps, [`cfg:${carId}`]: Date.now() } };
        });
      },
      addKnowledge(entry) {
        const id = newId();
        mutate((d) => ({ ...d, knowledge: [{ ...entry, id, date: entry.date ?? new Date().toISOString().slice(0, 10), updatedAt: Date.now() }, ...d.knowledge].slice(0, 2000) }));
        return id;
      },
      updateKnowledge(id, patch) {
        mutate((d) => ({ ...d, knowledge: d.knowledge.map((k) => (k.id === id ? { ...k, ...patch, id, updatedAt: Date.now() } : k)) }));
      },
      removeKnowledge(id) {
        mutate((d) => ({ ...d, knowledge: d.knowledge.map((k) => (k.id === id ? { ...k, deleted: true, updatedAt: Date.now() } : k)) }));
      },
      setFileMark(key, status) {
        mutate((d) => {
          const next = { ...d.fileMarks };
          if (status) next[key] = status;
          else delete next[key];
          return { ...d, fileMarks: next, stamps: { ...d.stamps, [`mark:${key}`]: Date.now() } };
        });
      },
      setFileMeta(key, meta) {
        mutate((d) => {
          const next = { ...d.fileMeta };
          if (meta && (meta.hardware || meta.version || meta.region || meta.notes)) next[key] = meta;
          else delete next[key];
          return { ...d, fileMeta: next };
        });
      },
      addNote(note) {
        mutate((d) => ({ ...d, notes: [{ ...note, id: newId(), at: Date.now(), read: false }, ...d.notes].slice(0, MAX_NOTES) }));
      },
      markNotesRead() {
        mutate((d) => (d.notes.some((n) => !n.read) ? { ...d, notes: d.notes.map((n) => ({ ...n, read: true })) } : d));
      },
      clearNotes() {
        mutate((d) => ({ ...d, notes: [] }));
      },
      addFoundLinks(carId, links) {
        mutate((d) => ({ ...d, foundLinks: { ...d.foundLinks, [carId]: [...links, ...(d.foundLinks[carId] ?? [])].slice(0, MAX_FOUND_PER_CAR) } }));
      },
      markFoundDownloaded(carId, url) {
        mutate((d) => ({ ...d, foundLinks: { ...d.foundLinks, [carId]: (d.foundLinks[carId] ?? []).map((l) => (l.url === url ? { ...l, downloaded: true } : l)) } }));
      },
      setBg(patch) {
        mutate((d) => ({ ...d, bg: { ...d.bg, ...patch } }));
      },
      setSync(patch) {
        mutate((d) => ({ ...d, sync: { ...d.sync, ...patch } }));
      },
      applySyncState(state) {
        mutate((d) => ({ ...d, knowledge: state.knowledge, carConfigs: state.carConfigs, sourceRatings: state.sourceRatings, fileMarks: state.fileMarks, stamps: state.stamps }));
      },
      removeVehicle(id) {
        mutate((d) => ({ ...d, vehicles: d.vehicles.filter((v) => v.id !== id) }));
      },
      addCodingRecord(rec) {
        mutate((d) => ({ ...d, coding: [{ id: newId(), at: Date.now(), ...rec }, ...d.coding].slice(0, 200) }));
      },
      addPackage(json) {
        // Пакет кодирования (настройки блока) хранится в той же библиотеке, что и пакеты прошивки.
        if ((json as { format?: string } | null)?.format === "autoflash-coding") {
          const c = parseCodingPackage(json);
          if (!c.ok) return { ok: false, error: c.error };
          const rest = dataRef.current.packages.filter((p) => (p as { id?: string }).id !== c.pkg.id);
          const next = { ...dataRef.current, packages: [...rest, json] };
          dataRef.current = next;
          setData(next);
          return { ok: true, title: `${c.pkg.title} (кодирование)` };
        }
        const parsed = parsePackage(json);
        if (!parsed.ok) return { ok: false, error: parsed.error };
        const { id, version } = parsed.pkg;
        const rest = dataRef.current.packages.filter((p) => {
          const q = p as { id?: string; version?: string };
          return !(q.id === id && (q.version ?? "") === version);
        });
        const next = { ...dataRef.current, packages: [...rest, json] };
        dataRef.current = next;
        setData(next);
        return { ok: true, title: `${parsed.pkg.title} v${version}` };
      },
      removePackage(id, version) {
        mutate((d) => ({
          ...d,
          packages: d.packages.filter((p) => {
            const q = p as { id?: string; version?: string };
            return !(q.id === id && q.version === version);
          }),
        }));
      },
      addInstall(rec) {
        mutate((d) => ({ ...d, installs: [...d.installs, rec] }));
      },
      addMedia(carId, media) {
        mutate((d) => ({ ...d, media: { ...d.media, [carId]: [...(d.media[carId] ?? []), { id: newId(), ...media }] } }));
      },
      removeMedia(carId, mediaId) {
        mutate((d) => ({ ...d, media: { ...d.media, [carId]: (d.media[carId] ?? []).filter((m) => m.id !== mediaId) } }));
      },
      enqueue(item) {
        mutate((d) => (d.queue.some((q) => q.carId === item.carId && q.fileName === item.fileName) ? d : { ...d, queue: [...d.queue, { id: newId(), at: Date.now(), ...item }] }));
      },
      dequeue(id) {
        mutate((d) => ({ ...d, queue: d.queue.filter((q) => q.id !== id) }));
      },
      updateSettings(patch) {
        mutate((d) => ({ ...d, settings: { ...d.settings, ...patch } }));
      },
      exportJson() {
        // Ключи синхронизации в копии не попадают: копию могут положить в облако.
        const d = dataRef.current;
        return JSON.stringify({ app: "autoflash", version: 1, exportedAt: Date.now(), ...d, settings: { ...d.settings, searchKey: undefined }, sync: { ...d.sync, token: undefined, host: d.sync.host ? { ...d.sync.host, token: "" } : undefined } }, null, 2);
      },
      importJson(json) {
        try {
          const raw = JSON.parse(json) as Record<string, unknown>;
          if (raw?.app !== "autoflash") return false;
          const next = sanitizeData(raw);
          dataRef.current = next;
          setData(next);
          return true;
        } catch {
          return false;
        }
      },
      resetAll() {
        setData(EMPTY_DATA);
      },
    }),
    [data, loaded, saveError, mutate],
  );

  return <Ctx.Provider value={store}>{children}</Ctx.Provider>;
}

export function useStore(): Store {
  const s = useContext(Ctx);
  if (!s) throw new Error("StoreProvider отсутствует");
  return s;
}
