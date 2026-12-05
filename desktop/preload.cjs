const { contextBridge, ipcRenderer } = require("electron");

// Узкий и явный мост между интерфейсом и системой: только то, что нужно приложению.
const dataListeners = new Set();
const closeListeners = new Set();
ipcRenderer.on("tcp:data", (_e, msg) => dataListeners.forEach((l) => l(msg.id, msg.text)));
ipcRenderer.on("tcp:close", (_e, msg) => closeListeners.forEach((l) => l(msg.id)));

contextBridge.exposeInMainWorld("autoflash", {
  desktop: true,
  platform: process.platform,
  tcp: {
    connect: (host, port) => ipcRenderer.invoke("tcp:connect", { host, port }),
    write: (id, text) => ipcRenderer.invoke("tcp:write", { id, text }),
    close: (id) => ipcRenderer.send("tcp:close", { id }),
    onData: (cb) => {
      dataListeners.add(cb);
      return () => dataListeners.delete(cb);
    },
    onClose: (cb) => {
      closeListeners.add(cb);
      return () => closeListeners.delete(cb);
    },
  },
  backup: {
    save: (json, name) => ipcRenderer.invoke("backup:save", { json, name }),
    openFolder: () => ipcRenderer.invoke("backup:open-folder"),
    saveAs: (json) => ipcRenderer.invoke("backup:save-as", { json }),
    load: () => ipcRenderer.invoke("backup:load"),
    getMirror: () => ipcRenderer.invoke("backup:get-mirror"),
    chooseMirror: () => ipcRenderer.invoke("backup:choose-mirror"),
    clearMirror: () => ipcRenderer.invoke("backup:clear-mirror"),
  },
  files: {
    savePdf: (html, name) => ipcRenderer.invoke("pdf:save", { html, name }),
    reveal: (file) => ipcRenderer.invoke("file:reveal", { file }),
    exportLog: (text) => ipcRenderer.invoke("log:export", { text }),
    saveText: (text, name, ext) => ipcRenderer.invoke("file:save-text", { text, name, ext }),
  },
  radio: {
    get: () => ipcRenderer.invoke("radio:get"),
    getRealForTest: () => ipcRenderer.invoke("radio:get-real-for-test"),
    set: (kind, on) => ipcRenderer.invoke("radio:set", { kind, on }),
  },
  apps: {
    list: () => ipcRenderer.invoke("apps:list"),
    listLocal: () => ipcRenderer.invoke("apps:list-local"),
    download: (id) => ipcRenderer.invoke("apps:download", { id }),
    choose: (file) => ipcRenderer.invoke("apps:choose", { file }),
    openFolder: () => ipcRenderer.invoke("apps:open-folder"),
  },
  finder: {
    search: (query, apiKey) => ipcRenderer.invoke("web:search", { query, apiKey }),
    openUrl: (url) => ipcRenderer.invoke("web:open", { url }),
    download: (url, car) => ipcRenderer.invoke("quarantine:download", { url, car }),
    list: () => ipcRenderer.invoke("quarantine:list"),
    remove: (id) => ipcRenderer.invoke("quarantine:delete", { id }),
    readText: (id) => ipcRenderer.invoke("quarantine:read-text", { id }),
    accept: (id) => ipcRenderer.invoke("quarantine:accept", { id }),
    setPickForTest: (file) => ipcRenderer.invoke("quarantine:set-pick-for-test", file),
    setSearchForTest: (mode) => ipcRenderer.invoke("web:set-search-for-test", mode),
    addFromDisk: (car) => ipcRenderer.invoke("quarantine:add-from-disk", { car }),
    addLocalForTest: (file) => ipcRenderer.invoke("quarantine:add-local-for-test", { file }),
  },
  discovery: {
    status: () => ipcRenderer.invoke("discovery:status"),
    queue: () => ipcRenderer.invoke("discovery:queue"),
    enroll: (scope) => ipcRenderer.invoke("discovery:enroll", { scope }),
    setEnabled: (enabled) => ipcRenderer.invoke("discovery:set-enabled", { enabled }),
    pause: (paused) => ipcRenderer.invoke("discovery:pause", { paused }),
    retry: (opts) => ipcRenderer.invoke("discovery:retry", opts),
    list: (filters) => ipcRenderer.invoke("discovery:list", filters),
    detail: (key) => ipcRenderer.invoke("discovery:detail", { key }),
    download: (key) => ipcRenderer.invoke("discovery:download", { key }),
    sources: () => ipcRenderer.invoke("discovery:sources"),
    brands: () => ipcRenderer.invoke("discovery:brands"),
    cars: (q) => ipcRenderer.invoke("discovery:cars", { q }),
    platform: (key) => ipcRenderer.invoke("discovery:platform", { key }),
    archiveInfo: () => ipcRenderer.invoke("discovery:archive-info"),
    consent: (opts) => ipcRenderer.invoke("discovery:consent", opts),
    importLocal: (key) => ipcRenderer.invoke("discovery:import-local", { key }),
    moveArchive: () => ipcRenderer.invoke("discovery:move-archive", {}),
    prepareUsb: (opts) => ipcRenderer.invoke("discovery:prepare-usb", opts),
    downloads: () => ipcRenderer.invoke("discovery:downloads"),
    enqueueDownloads: (opts) => ipcRenderer.invoke("discovery:enqueue-downloads", opts),
    clearDownloads: () => ipcRenderer.invoke("discovery:clear-downloads"),
    export: (opts) => ipcRenderer.invoke("discovery:export", opts),
    openExports: () => ipcRenderer.invoke("discovery:open-exports"),
    registry: () => ipcRenderer.invoke("discovery:registry"),
    importRegistry: (json) => ipcRenderer.invoke("discovery:import-registry", { json }),
    settings: (s) => ipcRenderer.invoke("discovery:settings", s),
    testProvider: (results) => ipcRenderer.invoke("discovery:test-provider", { results }),
    testReset: () => ipcRenderer.invoke("discovery:test-reset"),
  },
  clipboard: { write: (text) => ipcRenderer.invoke("clipboard:write", { text }) },
  library: {
    catalog: (make) => ipcRenderer.invoke("library:catalog", { make }),
    fetchOfficial: (make, maxMb) => ipcRenderer.invoke("library:fetch-official", { make, maxMb }),
    list: () => ipcRenderer.invoke("library:list"),
    open: (make, model) => ipcRenderer.invoke("library:open", { make, model }),
    onProgress: (cb) => {
      const h = (_e, p) => cb(p);
      ipcRenderer.on("library:progress", h);
      return () => ipcRenderer.removeListener("library:progress", h);
    },
  },
  media: {
    search: (make, model, kind, apiKey) => ipcRenderer.invoke("media:search", { make, model, kind, apiKey }),
    image: (url) => ipcRenderer.invoke("media:image", { url }),
    setTest: (mode) => ipcRenderer.invoke("media:set-test", mode),
  },
  screenPhotos: {
    add: (carId, kind) => ipcRenderer.invoke("screenphoto:add", { carId, kind }),
    list: (carId) => ipcRenderer.invoke("screenphoto:list", { carId }),
    read: (carId, id) => ipcRenderer.invoke("screenphoto:read", { carId, id }),
    remove: (carId, id) => ipcRenderer.invoke("screenphoto:remove", { carId, id }),
    setPickForTest: (file) => ipcRenderer.invoke("screenphoto:set-pick-for-test", file),
  },
  photos: { find: (make, model, topic) => ipcRenderer.invoke("photos:find", { make, model, topic }) },
  fwbackup: {
    save: (data) => ipcRenderer.invoke("fwbackup:save", data),
    list: (vin) => ipcRenderer.invoke("fwbackup:list", { vin }),
    read: (id, vin) => ipcRenderer.invoke("fwbackup:read", { id, vin }),
    openFolder: (vin) => ipcRenderer.invoke("fwbackup:open-folder", { vin }),
  },
  update: {
    check: () => ipcRenderer.invoke("update:check"),
    open: (url) => ipcRenderer.invoke("update:open", { url }),
  },
  j2534: { list: () => ipcRenderer.invoke("j2534:list") },
  usb: {
    drives: () => ipcRenderer.invoke("usb:drives"),
    pickFile: () => ipcRenderer.invoke("usb:pick-file"),
    copy: (letter) => ipcRenderer.invoke("usb:copy", { letter }),
    setFileForTest: (file) => ipcRenderer.invoke("usb:set-file-for-test", file),
  },
  bluetooth: {
    sendFile: (file) => ipcRenderer.invoke("bluetooth:send-file", { file }),
    openSettings: () => ipcRenderer.invoke("bluetooth:open-settings"),
    scan: () => ipcRenderer.invoke("bluetooth:scan"),
    setScanForTest: (list) => ipcRenderer.invoke("bluetooth:set-scan-for-test", list),
  },
  net: { scan: () => ipcRenderer.invoke("net:scan"), status: () => ipcRenderer.invoke("net:status"), setStatusForTest: (st) => ipcRenderer.invoke("net:set-status-for-test", st) },
  sync: {
    chooseFolder: () => ipcRenderer.invoke("sync:choose-folder"),
    setFolderForTest: (folder) => ipcRenderer.invoke("sync:set-folder-for-test", folder),
    folderRead: (folder) => ipcRenderer.invoke("sync:folder-read", { folder }),
    folderWrite: (folder, text) => ipcRenderer.invoke("sync:folder-write", { folder, text }),
    server: (url, token, method, body) => ipcRenderer.invoke("sync:server", { url, token, method, body }),
    hostStart: (token, port) => ipcRenderer.invoke("sync:host-start", { token, port }),
    hostStop: () => ipcRenderer.invoke("sync:host-stop"),
    hostStatus: () => ipcRenderer.invoke("sync:host-status"),
  },
  adb: {
    run: (args) => ipcRenderer.invoke("adb:run", args),
    pickApk: () => ipcRenderer.invoke("adb:pick-apk"),
    snapshot: (opts) => ipcRenderer.invoke("adb:snapshot", opts),
    restoreApps: (opts) => ipcRenderer.invoke("adb:restore-apps", opts),
    setApkForTest: (file) => ipcRenderer.invoke("adb:set-apk-for-test", file),
  },
  chooser: {
    onList: (cb) => {
      const handler = (_e, payload) => cb(payload);
      ipcRenderer.on("chooser:list", handler);
      return () => ipcRenderer.removeListener("chooser:list", handler);
    },
    pick: (kind, id) => ipcRenderer.send("chooser:pick", { kind, id }),
  },
});
