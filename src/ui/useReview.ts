import { useFocusEffect } from "expo-router";
import { useCallback, useMemo, useState } from "react";
import { ALL_CARS, type Car } from "../core/cars";
import { useStore } from "../storage/store";
import { desktopBridge, type QuarantineItem } from "../transport/desktop";
import { lastDecision } from "./reviewActions";

export type ReviewEntry = { q: QuarantineItem; car: Car | null; returned: boolean };

/** Очередь центра проверки: файлы в карантине, по которым вы ещё не приняли решение, и файлы, возвращённые на доработку. */
export function useReview() {
  const bridge = desktopBridge();
  const { fileLog } = useStore().data;
  const [items, setItems] = useState<QuarantineItem[]>([]);
  const [loaded, setLoaded] = useState(false);

  const reload = useCallback(async () => {
    if (!bridge) return;
    try {
      setItems(await bridge.finder.list());
    } catch {
      setItems([]);
    }
    setLoaded(true);
  }, [bridge]);

  useFocusEffect(
    useCallback(() => {
      const t = setTimeout(() => void reload(), 100);
      return () => clearTimeout(t);
    }, [reload]),
  );

  const entries = useMemo<ReviewEntry[]>(
    () =>
      items.map((q) => {
        const carId = fileLog.find((f) => f.sha256 === q.sha256 && f.carId)?.carId;
        return { q, car: ALL_CARS.find((c) => c.id === carId) ?? null, returned: lastDecision(fileLog, q.sha256)?.action === "returned" };
      }),
    [items, fileLog],
  );
  const pending = entries.filter((e) => !e.returned);
  const returned = entries.filter((e) => e.returned);
  return { entries, pending, returned, loaded, reload, available: !!bridge };
}
