import { parseCodingPackage } from "../core/coding";
import { fitApk, fitCoding, fitFirmware, type CarRef, type Fit } from "../core/fit";
import { parsePackage } from "../core/package";
import type { VehicleScan } from "../core/scanner";
import type { DesktopBridge, QuarantineItem } from "../transport/desktop";

export type ItemFit = { fit: Fit; about?: string; shelf: "firmware" | "coding" | "apps" | "other" };

/** Подходит ли файл из карантина выбранной машине (и что это за файл по содержимому). */
export async function fitQuarantineItem(bridge: DesktopBridge, it: QuarantineItem, car: CarRef, headAbi: string | undefined, ecus: VehicleScan["ecus"] | null): Promise<ItemFit> {
  if (it.type === "apk") return { fit: fitApk(it.abis ?? [], headAbi), about: it.abis?.length ? `Собрано под: ${it.abis.join(", ")}` : "Своих библиотек нет", shelf: "apps" };
  if (it.type === "json") {
    const text = await bridge.finder.readText(it.id);
    let raw: unknown = null;
    try {
      raw = text ? JSON.parse(text) : null;
    } catch {
      raw = null;
    }
    const fw = raw ? parsePackage(raw) : null;
    const cod = raw ? parseCodingPackage(raw) : null;
    if (fw?.ok) return { fit: fitFirmware(fw.pkg, car), about: `Пакет прошивки «${fw.pkg.title}» v${fw.pkg.version}`, shelf: "firmware" };
    if (cod?.ok) return { fit: fitCoding(cod.pkg, ecus, car), about: `Пакет кодирования «${cod.pkg.title}»`, shelf: "coding" };
    return { fit: { level: "bad", text: "Файл не читается как пакет AutoFlash (прошивки или кодирования): принять его нельзя." }, shelf: "other" };
  }
  return { fit: { level: "warn", text: "Содержимое приложение понять не может: напрямую ни ставить, ни записывать его нельзя. Нужен пакет формата AutoFlash." }, shelf: "other" };
}
