import { useFocusEffect } from "expo-router";
import { useCallback, useMemo, useState } from "react";
import { matchScannedCar, type Car } from "../core/cars";
import { buildShelves, connectedEcusFor, type AppLibraryEntry, type ShelfId, type ShelfItem } from "../core/shelves";
import { resolveModelYear } from "../core/vin";
import { useSession } from "../session";
import { useStore } from "../storage/store";
import { desktopBridge } from "../transport/desktop";
import { loadAppLibrary } from "./appLibrary";

/** Подключённая машина из каталога (по VIN или по модели, которую определил адаптер). */
export function useConnectedCar(): Car | null {
  const { liveScan } = useSession();
  return useMemo(() => {
    if (!liveScan) return null;
    const make = liveScan.vinOnline?.make ?? liveScan.vinInfo?.make ?? "";
    if (!make) return null;
    return matchScannedCar(make, liveScan.vinOnline?.model, resolveModelYear(liveScan.vinInfo, liveScan.vinOnline))[0] ?? null;
  }, [liveScan]);
}

/** Полки файлов для машины: то же, что на странице машины во вкладке поиска, но для подключённой машины. */
export function useCarShelves(car: Car | null): { shelves: Record<ShelfId, ShelfItem[]> | null; items: ShelfItem[] } {
  const bridge = desktopBridge();
  const { packages, codingPackages, liveScan } = useSession();
  const { carConfigs, fileMarks } = useStore().data;
  const [library, setLibrary] = useState<AppLibraryEntry[]>([]);

  useFocusEffect(
    useCallback(() => {
      if (!bridge) return;
      const t = setTimeout(() => void loadAppLibrary(bridge).then(setLibrary).catch(() => undefined), 100);
      return () => clearTimeout(t);
    }, [bridge]),
  );

  const config = car ? carConfigs[car.id] : undefined;
  const ecus = useMemo(() => (car ? connectedEcusFor(car, liveScan) : null), [car, liveScan]);
  const shelves = useMemo(() => (car ? buildShelves(car, { packages, codingPackages, appLibrary: library, config, ecus, fileMarks }) : null), [car, packages, codingPackages, library, config, ecus, fileMarks]);
  const items = useMemo(() => (shelves ? (["firmware", "coding", "interface", "language", "apps", "headunit"] as ShelfId[]).flatMap((s) => shelves[s]) : []), [shelves]);
  return { shelves, items };
}
