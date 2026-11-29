import { router } from "expo-router";
import { useMemo, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { carYears, matchScannedCar, searchCars } from "../../../core/cars";
import { resolveModelYear } from "../../../core/vin";
import { useSession } from "../../../session";
import { carLabel } from "../../../core/shelves";
import { useStore } from "../../../storage/store";
import { Body, Button, Card, Field, Muted, Screen, colors } from "../../../ui/kit";

/** Вкладка «Поиск файлов»: одна строка поиска. Пишете марку или модель — сразу видны подходящие машины. */
export default function FilesSearch() {
  const [query, setQuery] = useState("");
  const { fileLog } = useStore().data;
  const { liveScan } = useSession();
  // Подключённая машина (настоящая или демо): подбираем её в каталоге, чтобы не вводить название вручную.
  const connected = useMemo(() => {
    if (!liveScan) return null;
    const make = liveScan.vinOnline?.make ?? liveScan.vinInfo?.make ?? "";
    if (!make) return null;
    return matchScannedCar(make, liveScan.vinOnline?.model, resolveModelYear(liveScan.vinInfo, liveScan.vinOnline))[0] ?? null;
  }, [liveScan]);
  const [showAll, setShowAll] = useState(false);
  const all = useMemo(() => searchCars(query, 400), [query]);
  const found = showAll ? all : all.slice(0, 30);
  const recent = useMemo(() => {
    const seen = new Set<string>();
    const out: { id: string; title: string }[] = [];
    for (const f of fileLog) {
      if (f.carId && !seen.has(f.carId)) {
        seen.add(f.carId);
        out.push({ id: f.carId, title: f.car?.title ?? f.carId });
      }
    }
    return out.slice(0, 5);
  }, [fileLog]);

  return (
    <Screen>
      <Field label="Марка или модель автомобиля" value={query} onChangeText={(t) => { setQuery(t); setShowAll(false); }} placeholder="например: GAC Empow, Chery Tiggo, Golf" autoCapitalize="none" autoFocus testID="files-search" />
      {connected && !query.trim() ? (
        <Pressable testID="connected-car" onPress={() => router.push({ pathname: "/files/car", params: { id: connected.id } })} style={{ backgroundColor: colors.card, borderWidth: 1, borderColor: colors.accent, borderRadius: 12, padding: 14, gap: 2 }}>
          <Muted>Подключённая машина</Muted>
          <Text style={{ color: colors.text, fontWeight: "800", fontSize: 16 }}>{carLabel(connected)}</Text>
        </Pressable>
      ) : null}
      {query.trim() && found.length === 0 ? (
        <Card>
          <Body>Такой машины в списке нет.</Body>
          <Muted>Проверьте написание или введите только марку.</Muted>
        </Card>
      ) : null}
      {query.trim() && all.length > 0 ? <Muted>{all.length > found.length ? `Показано ${found.length} из ${all.length}. Допишите модель, чтобы сузить список.` : `Найдено: ${all.length}`}</Muted> : null}
      {found.map((c) => (
        <Pressable key={c.id} testID={`car-${c.id}`} onPress={() => router.push({ pathname: "/files/car", params: { id: c.id } })} style={{ backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border, borderRadius: 12, padding: 14, gap: 2 }}>
          <Text style={{ color: colors.text, fontWeight: "800", fontSize: 16 }}>{carLabel(c)}</Text>
          <Muted>{`Годы выпуска: ${carYears(c)}`}</Muted>
        </Pressable>
      ))}
      {all.length > found.length ? <Button title={`Показать все (${all.length})`} kind="ghost" onPress={() => setShowAll(true)} /> : null}
      {!query.trim() && recent.length > 0 ? (
        <>
          <Muted>Недавно открывали</Muted>
          {recent.map((r) => (
            <Pressable key={r.id} onPress={() => router.push({ pathname: "/files/car", params: { id: r.id } })} style={{ backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border, borderRadius: 12, padding: 14 }}>
              <Text style={{ color: colors.text, fontWeight: "700" }}>{r.title}</Text>
            </Pressable>
          ))}
        </>
      ) : null}
      <View />
    </Screen>
  );
}
