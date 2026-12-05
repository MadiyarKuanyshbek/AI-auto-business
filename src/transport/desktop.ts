// Мост настольного приложения (desktop/preload.cjs). В браузере и на телефоне его нет.
export type MediaItem = { url: string; title: string; source: string; license: string; author: string; page: string; via: "commons" | "brave" | "store" };
export type DiscoveryStatus = {
  ok: boolean; enabled: boolean; paused: boolean; online: boolean; makesInRegistry: number; modelsInRegistry: number; makesEnrolled: number; modelsEnrolled: number;
  filesFound: number; filesDownloaded: number; filesVerified: number; filesAwaiting: number; docsOnly: number; sourcesOnly: number; tasksRunning: number; tasksPending: number; tasksDone: number; tasksFailed: number;
  modelsExhausted: number; modelsNoPublicFile: number; modelsAwaitingRecheck: number;
  providers: { id: string; ok: number; errors: number; lastError: string | null; backoffUntil: number; needs: string | null; configured: boolean; authorized?: boolean }[];
  settings: { githubToken: string; braveKey: string; autoDownloadOfficial: boolean; maxAutoMb: number; openAtLogin: boolean };
};
export type DiscoveryQueue = {
  ok: boolean;
  running: { carId: string; make: string; model: string; strategy: string; query: string; provider: string; startedAt: number }[];
  pending: { carId: string; make: string; model: string; strategy: string; query: string; nextAt: number; attempts: number }[];
  done: { at: number; make: string; model: string; strategy: string; provider: string; found?: number; total?: number }[];
  errors: { at: number; make: string; model: string; strategy: string; provider: string; error?: string; attempt?: number }[];
  retries: { carId: string; make: string; model: string; strategy: string; attempts: number; nextAt: number }[];
  exhausted: { carId: string; make: string; model: string; noPublicFile: boolean; recheckAt: number; round: number }[];
  log: { at: number; level: string; text: string }[];
};
export type DiscoveryFilters = { kind?: "file" | "all" | "doc"; make?: string; model?: string; year?: string; region?: string; type?: string; version?: string; format?: string; status?: string; available?: boolean; limit?: number };
export type DiscoveryItem = {
  key: string; carId: string | null; brand: string; model: string; year: string | null; firmwareType: string; firmwareName: string; fileName: string | null; fileFormat: string | null; fileSize: number | null;
  directUrl: string | null; sourceUrl: string; sourceDomain: string; trust: string; softwareVersion: string | null; status: string; flags: string[]; kind: string; downloaded: boolean; available: boolean; discoveredAt: number; region: string | null;
  labels?: string[]; publishedSha256?: string[]; sha256?: string | null; hashMatched?: boolean; progress?: { stage: string; done: number; total: number } | null; policy?: string | null; lastError?: string | null; tags?: string[];
  readiness?: { level: "ready" | "checking" | "link" | "problem"; label: string; rank: number }; purpose?: string; warranty?: "official" | "modified" | "unknown";
};
export type DiscoveryCar = { brand: string; model: string; factory: DiscoveryItem[]; modified: DiscoveryItem[]; ready: number; total: number };
export type DiscoveryRecord = DiscoveryItem & Record<string, unknown> & { statusText?: string; searchHistory: { at: number; provider: string; strategy: string; query: string }[]; report: Record<string, unknown> | null };
export type DiscoveryBrandRow = { brand: string; zh: string | null; modelsInRegistry: number; modelsWithResults: number; sources: number; filesFound: number; downloaded: number; hashMatched: number; archiveValid: number; docs: number; pending: number; exhaustedModels: number };
export type DiscoveryDownloads = { ok: boolean; queued: number; active: { key: string; fileName?: string; brand?: string; progress: { stage: string; done: number; total: number } | null }[]; waiting: { key: string; fileName?: string; brand?: string; size?: number; attempts: number; lastError: string | null }[]; failed: { key: string; fileName?: string; lastError?: string }[]; lab?: { key: string; fileName: string; stage: string; startedAt: number } | null };
export type DiscoveryPlatformInfo = { ok: boolean; error?: string; warranty: "official" | "modified" | "unknown"; drives: { letter: string; fs: string; label: string; size: number; free: number }[]; platform: { id: string; name: string; fs: string[]; sizeGb: number[] | null; engine: string; duration: string; steps: string[]; checks: string[]; warranty: string; source: string; layout: string } | null };
export type DiscoverySource = { domain: string; type: string; firstSeen: number; lastSeen: number; hits: number; fileHits: number; docHits: number; pageHits: number; checks: { ok: number; fail: number; lastChecked: number; lastStatus: number | null } };
export type ChooserKind = "bluetooth" | "serial";
export type ChooserDevice = { id: string; name: string };
export type FirmwareBackupMeta = { id: string; vin: string; ecuName: string; txId: string; software: string; pkgId: string; pkgVersion: string; at: number; size: number; sha256: string; file: string };
export type QuarantineItem = {
  id: string;
  name: string;
  sourceUrl: string;
  at: number;
  size: number;
  sha256: string;
  type: "apk" | "zip" | "pdf" | "json" | "bin" | "exe" | "elf";
  defender: "clean" | "threat" | "unavailable" | "error" | "skipped";
  warnings: string[];
  /** Для APK: процессоры, под которые собрано приложение (пусто: нет своих библиотек). */
  abis: string[];
  /** Результаты проверок целостности (ok=false: файл повреждён). */
  checks?: { ok: boolean; text: string }[];
  damaged?: boolean;
  blocked: boolean;
  /** Такой файл уже лежал в карантине: новая копия не создавалась. */
  duplicate?: boolean;
};

export type DesktopBridge = {
  desktop: true;
  platform: string;
  tcp: {
    connect(host: string, port: number): Promise<number>;
    write(id: number, text: string): Promise<void>;
    close(id: number): void;
    onData(cb: (id: number, text: string) => void): () => void;
    onClose(cb: (id: number) => void): () => void;
  };
  backup: {
    save(json: string, name?: string): Promise<string>;
    openFolder(): Promise<string>;
    saveAs(json: string): Promise<string | null>;
    load(): Promise<string | null>;
    getMirror(): Promise<string | null>;
    chooseMirror(): Promise<string | null>;
    clearMirror(): Promise<boolean>;
  };
  files: {
    savePdf(html: string, name: string): Promise<string>;
    reveal(file: string): Promise<boolean>;
    exportLog(text: string): Promise<string>;
    saveText(text: string, name: string, ext: "csv" | "txt" | "json"): Promise<string>;
  };
  radio: {
    get(): Promise<{ ok: boolean; radios: { kind: "Bluetooth" | "WiFi"; state: string }[]; error?: string }>;
    set(kind: "Bluetooth" | "WiFi", on: boolean): Promise<{ ok: boolean; radios: { kind: "Bluetooth" | "WiFi"; state: string }[]; error?: string }>;
  };
  apps: {
    list(): Promise<{ id: string; title: string; purpose: string; size: string; hasChecksum: boolean; downloaded: boolean; file: string | null }[]>;
    listLocal(): Promise<{ name: string; size: number }[]>;
    download(id: string): Promise<{ ok: true; file: string; sha256: string; verified: boolean } | { ok: false; error: string }>;
    choose(file: string): Promise<string | null>;
    openFolder(): Promise<string>;
  };
  finder: {
    search(query: string, apiKey?: string): Promise<{ ok: boolean; results: { title: string; url: string; snippet: string }[]; error?: string }>;
    openUrl(url: string): Promise<boolean>;
    download(url: string, car?: { make: string; model: string; kind?: "firmware" | "coding" | "russify" | "apps" | "other"; title?: string }): Promise<{ ok: true; item: QuarantineItem } | { ok: false; error: string }>;
    list(): Promise<QuarantineItem[]>;
    remove(id: string): Promise<boolean>;
    readText(id: string): Promise<string | null>;
    accept(id: string): Promise<{ ok: true; kind: "apk"; dest: string } | { ok: true; kind: "package"; text: string; id: string } | { ok: false; error: string }>;
    setPickForTest(file: string): Promise<boolean>;
    setSearchForTest(mode: "fail-primary" | "fake-api" | null): Promise<boolean>;
    addFromDisk(car?: { make: string; model: string; kind?: "firmware" | "coding" | "russify" | "apps" | "other"; title?: string }): Promise<{ ok: boolean; item?: QuarantineItem; error?: string }>;
    addLocalForTest(file: string): Promise<{ ok: boolean; item?: QuarantineItem; error?: string }>;
  };
  media: {
    search(make: string, model: string, kind: "before" | "after", apiKey?: string): Promise<{ ok: boolean; items: MediaItem[]; braveError?: string | null; error?: string }>;
    image(url: string): Promise<{ ok: boolean; dataUrl?: string; cached?: boolean; error?: string }>;
    setTest(mode: "fake" | null): Promise<boolean>;
  };
  screenPhotos: {
    add(carId: string, kind: "before" | "after"): Promise<{ ok: boolean; id?: string; error?: string }>;
    list(carId: string): Promise<{ id: string; kind: "before" | "after"; at: number; name: string }[]>;
    read(carId: string, id: string): Promise<{ ok: boolean; dataUrl?: string }>;
    remove(carId: string, id: string): Promise<boolean>;
    setPickForTest(file: string): Promise<boolean>;
  };
  clipboard: { write(text: string): Promise<boolean> };
  discovery: {
    status(): Promise<DiscoveryStatus>;
    queue(): Promise<DiscoveryQueue>;
    enroll(scope: string): Promise<{ ok: boolean; added?: number; error?: string }>;
    setEnabled(enabled: boolean): Promise<DiscoveryStatus>;
    pause(paused: boolean): Promise<DiscoveryStatus>;
    retry(opts: { carId?: string; strategy?: string; errors?: boolean }): Promise<{ ok: boolean; retried: number }>;
    list(filters: DiscoveryFilters): Promise<{ ok: boolean; total: number; items: DiscoveryItem[] }>;
    detail(key: string): Promise<{ ok: boolean; error?: string; record?: DiscoveryRecord }>;
    download(key: string): Promise<{ ok: boolean; error?: string; status?: string }>;
    sources(): Promise<{ ok: boolean; items: DiscoverySource[] }>;
    brands(): Promise<{ ok: boolean; rows: DiscoveryBrandRow[] }>;
    cars(q?: string): Promise<{ ok: boolean; cars: DiscoveryCar[] }>;
    platform(key: string): Promise<DiscoveryPlatformInfo>;
    archiveInfo(): Promise<{ ok: boolean; root: string; custom: boolean }>;
    importLocal(key: string): Promise<{ ok: boolean; error?: string; status?: string }>;
    consent(opts: { key: string; client?: string; car?: string; vin?: string; dealerCar?: boolean }): Promise<{ ok: boolean; error?: string; file?: string }>;
    moveArchive(): Promise<{ ok: boolean; error?: string; root?: string; moved?: string[] }>;
    prepareUsb(opts: { key: string; drive: string; dealerCar: boolean; backupConfirmed: boolean }): Promise<{ ok: boolean; error?: string; written?: string[] }>;
    downloads(): Promise<DiscoveryDownloads>;
    enqueueDownloads(opts: { scope?: "free"; keys?: string[]; brand?: string; includeAllByd?: boolean }): Promise<DiscoveryDownloads & { added: number }>;
    clearDownloads(): Promise<DiscoveryDownloads>;
    export(opts: { format: "csv" | "json" | "xlsx" | "reports"; make?: string; model?: string; kind?: "all" | "file" }): Promise<{ ok: boolean; file?: string; count?: number; error?: string }>;
    openExports(): Promise<boolean>;
    registry(): Promise<{ ok: boolean; makes: { make: string; origin: string | null; platforms: string[]; group?: string; models: number; enrolled: boolean }[] }>;
    importRegistry(json: string): Promise<{ ok: boolean; addedMakes?: number; addedCars?: number; error?: string }>;
    settings(s: { githubToken?: string; braveKey?: string; autoDownloadOfficial?: boolean; maxAutoMb?: number; openAtLogin?: boolean }): Promise<DiscoveryStatus>;
    testProvider(results: unknown): Promise<boolean>;
    testReset(): Promise<boolean>;
  };
  library: {
    catalog(make?: string): Promise<{ total: number; have: number; bytes: number; makes: string[] }>;
    fetchOfficial(make?: string, maxMb?: number): Promise<{ ok: boolean; error?: string; total: number; downloaded: number; skipped: number; failed: string[]; bytes: number }>;
    list(): Promise<{ make: string; models: { model: string; files: number; bytes: number }[] }[]>;
    open(make?: string, model?: string): Promise<boolean>;
    onProgress(cb: (p: { done: number; total: number; text: string }) => void): () => void;
  };
  photos: { find(make: string, model: string, topic?: "screen" | "interior"): Promise<{ ok: boolean; photos: { url: string; title: string; author: string; license: string; kind?: "interior" | "exterior"; page: string }[]; error?: string }> };
  fwbackup: {
    save(data: { vin: string; ecuName: string; txId: string; software: string; pkgId: string; pkgVersion: string; dataBase64: string }): Promise<FirmwareBackupMeta>;
    list(vin?: string): Promise<FirmwareBackupMeta[]>;
    read(id: string, vin: string): Promise<{ ok: true; meta: FirmwareBackupMeta; dataBase64: string } | { ok: false; error: string }>;
    openFolder(vin: string): Promise<string>;
  };
  update: {
    check(): Promise<{ ok: boolean; current: string; latest?: string | null; newer?: boolean; url?: string; downloadUrl?: string | null; notes?: string; error?: string }>;
    open(url: string): Promise<boolean>;
  };
  j2534: { list(): Promise<{ name: string; vendor: string }[]> };
  usb: {
    drives(): Promise<{ letter: string; label: string; fileSystem: string; size: number; free: number }[]>;
    pickFile(): Promise<{ name: string; size: number } | null>;
    copy(letter: string): Promise<{ ok: true; dest: string; sha256: string } | { ok: false; error: string }>;
    setFileForTest(file: string): Promise<boolean>;
  };
  bluetooth: {
    sendFile(file: string): Promise<{ ok: boolean; error?: string }>;
    openSettings(): Promise<void>;
    scan(): Promise<{ ok: boolean; devices: { id: string; name: string }[]; error?: string }>;
    setScanForTest(list: string[] | null): Promise<boolean>;
  };
  net: {
    scan(): Promise<{ ip: string; port: number }[]>;
    status(): Promise<{ wifi: boolean; ssid?: string; wired?: boolean; internet: boolean }>;
    setStatusForTest(st: { wifi: boolean; ssid?: string; wired?: boolean; internet: boolean } | null): Promise<boolean>;
  };
  sync: {
    chooseFolder(): Promise<string | null>;
    setFolderForTest(folder: string): Promise<boolean>;
    folderRead(folder: string): Promise<{ ok: boolean; text?: string | null; error?: string }>;
    folderWrite(folder: string, text: string): Promise<{ ok: boolean; error?: string }>;
    server(url: string, token: string, method: "GET" | "PUT", body?: string): Promise<{ ok: boolean; status: number; text?: string; error?: string }>;
    hostStart(token: string, port: number): Promise<{ ok: boolean; port?: number; addresses?: string[]; error?: string }>;
    hostStop(): Promise<boolean>;
    hostStatus(): Promise<{ running: boolean; port?: number; addresses?: string[] }>;
  };
  adb: {
    run(args: { op: "version" | "devices" | "connect" | "disconnect" | "packages" | "install" | "uninstall" | "reboot" | "locale" | "settings" | "props"; serial?: string; address?: string; pkg?: string }): Promise<{ ok: boolean; out: string }>;
    pickApk(): Promise<string | null>;
    setApkForTest(file: string): Promise<boolean>;
    restoreApps(opts: { serial: string; vin?: string }): Promise<{ ok: boolean; error?: string; from?: string; installed?: string[]; failed?: string[] }>;
    snapshot(opts: { serial: string; vin?: string; withApps?: boolean }): Promise<{ ok: boolean; error?: string; file?: string; summary?: Record<string, string | null>; features?: Record<string, string[]>; packages?: number; userApps?: string[]; pulled?: string[] }>;
  };
  chooser: {
    onList(cb: (payload: { kind: ChooserKind; devices: ChooserDevice[] }) => void): () => void;
    pick(kind: ChooserKind, id: string | null): void;
  };
};

export function desktopBridge(): DesktopBridge | null {
  if (typeof window === "undefined") return null;
  const b = (window as unknown as { autoflash?: DesktopBridge }).autoflash;
  return b?.desktop ? b : null;
}
