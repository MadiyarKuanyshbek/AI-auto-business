import type { AppLibraryEntry } from "../core/shelves";
import type { DesktopBridge } from "../transport/desktop";

/** Приложения для полки «Приложения»: встроенный список и то, что вы приняли после проверки. */
export async function loadAppLibrary(bridge: DesktopBridge): Promise<AppLibraryEntry[]> {
  const catalog = (await bridge.apps.list()).map((a) => ({ id: a.id, title: a.title, purpose: a.purpose, size: a.size, downloaded: a.downloaded }));
  const local = (await bridge.apps.listLocal()).map((a) => ({
    id: `local:${a.name}`,
    title: a.name,
    purpose: "Приложение, которое вы приняли после проверки. Установить на магнитолу можно в разделе «Приложения и русификация» (кнопка выбора файла открывает эту папку).",
    size: `${(a.size / 1048576).toFixed(1)} МБ`,
    downloaded: true,
    local: true,
  }));
  return [...catalog, ...local];
}
