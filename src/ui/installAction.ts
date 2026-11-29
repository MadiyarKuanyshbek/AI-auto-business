import { codingFitsEcu, type CodingPackage } from "../core/coding";
import { ecuMatchesPackage } from "../core/install";
import type { ScannedEcu } from "../core/scanner";
import type { ShelfItem } from "../core/shelves";

export type InstallAction = { title: string; route: string | { pathname: string; params: Record<string, string> } };

/** Что нажать, чтобы поставить этот файл в подключённую машину: установка, кодирование или переход к приложениям магнитолы. */
export function installActionFor(it: ShelfItem, packages: { pkg: { id: string; version: string; target: { txId?: string; softwareNumbers: string[] } } }[], codingPackages: CodingPackage[], ecus: ScannedEcu[] | null | undefined): InstallAction | null {
  if (it.packageId && (it.shelf === "firmware" || it.shelf === "interface") && ecus) {
    const pkg = packages.find((p) => p.pkg.id === it.packageId)?.pkg;
    const ecu = pkg ? ecus.find((e) => ecuMatchesPackage(e, pkg as never)) : undefined;
    if (pkg && ecu) return { title: "Установить", route: { pathname: "/cars/install", params: { pkg: pkg.id, version: pkg.version, ecu: ecu.txId } } };
  }
  if (it.codingId && ecus) {
    const c = codingPackages.find((p) => p.id === it.codingId);
    const ecu = c ? ecus.find((e) => codingFitsEcu(c, e)) : undefined;
    if (c && ecu) return { title: "Изменить настройки", route: { pathname: "/cars/coding", params: { pkg: c.id, ecu: ecu.txId } } };
  }
  if (it.shelf === "language") return { title: "Русификация магнитолы", route: { pathname: "/cars/task", params: { kind: "russify" } } };
  if (it.shelf === "apps") return { title: "Установка приложений", route: "/cars/apps" };
  if (it.shelf === "headunit") return { title: "Обновление магнитолы", route: { pathname: "/cars/task", params: { kind: "apps" } } };
  return null;
}
