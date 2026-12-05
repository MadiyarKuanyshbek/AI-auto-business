import { router } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { carYears, matchScannedCar, searchCars } from "../../../core/cars";
import { cleanVin, looksLikeVin, decodeVinOffline, decodeVinOnline, resolveModelYear, type VinOnline } from "../../../core/vin";
import { useSession } from "../../../session";
import { carLabel } from "../../../core/shelves";
import { useStore } from "../../../storage/store";
import { ConnectedBanner } from "../../../ui/ConnectedBanner";
import { LibraryCard } from "../../../ui/LibraryCard";
import { OriginPicker } from "../../../ui/OriginPicker";
import { UpdateSourcesCard } from "../../../ui/UpdateSourcesCard";
import { OfflineNote, useOnline } from "../../../ui/useOnline";
import { useReview } from "../../../ui/useReview";
import { Badge, Body, Button, Card, Field, Muted, Screen, colors } from "../../../ui/kit";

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
  const { settings } = useStore().data;
  // VIN вместо названия: 17 знаков распознаются как номер кузова.
  const vin = cleanVin(query);
  const isVin = looksLikeVin(query);
  const vinInfo = useMemo(() => (isVin ? decodeVinOffline(vin) : null), [isVin, vin]);
  const [vinOnline, setVinOnline] = useState<{ vin: string; data: VinOnline | null } | null>(null);
  useEffect(() => {
    if (!isVin || settings.onlineVin === false) return;
    let alive = true;
    const t = setTimeout(() => void decodeVinOnline(vin).then((d) => alive && setVinOnline({ vin, data: d })), 400);
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [isVin, vin, settings.onlineVin]);
  const online = vinOnline && vinOnline.vin === vin ? vinOnline.data : null;
  const vinYear = vinInfo ? resolveModelYear(vinInfo, online) : undefined;
  const vinCars = useMemo(() => {
    const makes = online?.make ? [online.make] : (vinInfo?.candidates ?? []);
    const seen = new Set<string>();
    const out: ReturnType<typeof matchScannedCar> = [];
    for (const m of makes) for (const c of matchScannedCar(m, online?.model, vinYear)) if (!seen.has(c.id) && (c.make.toLowerCase().includes(m.toLowerCase().split(" ")[0]) || m.toLowerCase().includes(c.make.toLowerCase()))) { seen.add(c.id); out.push(c); }
    return out.slice(0, 60);
  }, [vinInfo, online, vinYear]);
  const isOnline = useOnline();
  const review = useReview();
  const all = useMemo(() => (isVin ? [] : searchCars(query, 400)), [query, isVin]);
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
      <ConnectedBanner />
      <OfflineNote here="search" />
      <Field label="Марка или модель автомобиля" value={query} onChangeText={(t) => { setQuery(t); setShowAll(false); }} placeholder="название машины (GAC Empow, Golf) или VIN" autoCapitalize="none" autoFocus testID="files-search" />
      {connected && !query.trim() ? (
        <Pressable testID="connected-car" onPress={() => router.push({ pathname: "/files/car", params: { id: connected.id } })} style={{ backgroundColor: colors.card, borderWidth: 1, borderColor: colors.accent, borderRadius: 12, padding: 14, gap: 2 }}>
          <Muted>Подключённая машина</Muted>
          <Text style={{ color: colors.text, fontWeight: "800", fontSize: 16 }}>{carLabel(connected)}</Text>
        </Pressable>
      ) : null}
      {query.trim() && !isVin && found.length === 0 ? (
        <Card>
          <Body>Такой машины в списке нет.</Body>
          <Muted>Проверьте написание или введите только марку.</Muted>
        </Card>
      ) : null}
      {isVin && vinInfo ? (
        <>
          <Card tone={vinInfo.valid ? "good" : "warn"}>
            <Body style={{ fontWeight: "800" }}>{vinInfo.valid ? "VIN распознан" : "VIN введён с ошибкой"}</Body>
            {vinInfo.problem ? <Badge tone="warn" text={vinInfo.problem} /> : null}
            <Muted>{[`VIN: ${vin}`, vinInfo.make ? `Марка: ${online?.make ?? vinInfo.make}` : `Код изготовителя ${vin.slice(0, 3)} не найден в таблице: введите название машины${vinInfo.country ? ` (страна: ${vinInfo.country})` : ""}`, online?.model ? `Модель: ${online.model}` : null, vinYear ? `Модельный год: ${vinYear}` : null, vinInfo.region ? `Регион: ${vinInfo.region}` : null, online?.engine || online?.displacementL ? `Двигатель: ${[online?.engine, online?.displacementL ? `${online.displacementL} л` : null, online?.fuel].filter(Boolean).join(", ")}` : null, online?.transmission ? `Коробка: ${online.transmission}` : null, online?.drive ? `Привод: ${online.drive}` : null, online?.plantCountry ? `Страна сборки: ${online.plantCountry}` : null].filter(Boolean).join(" · ")}</Muted>
            {vinInfo.country ? <Muted>{`Страна изготовителя: ${vinInfo.country}.${vinInfo.country === "Китай" ? " Код изготовителя показывает завод, а не точную модель: модель выберите из списка ниже." : ""}`}</Muted> : null}
            {!isOnline ? <Muted>Нет интернета: двигатель, коробка и модель не запрошены. Марка и год определены без сети.</Muted> : null}
            {settings.onlineVin === false ? <Muted>Подробности (двигатель, коробка) не запрашивались: определение по VIN через интернет выключено в настройках.</Muted> : !online ? <Muted>Подробности из интернета пока не получены (нет связи или сервис не знает эту машину).</Muted> : null}
          </Card>
          <Card>
            <Body style={{ fontWeight: "700" }}>Какая прошивка стоит сейчас?</Body>
            <Muted>По одному VIN этого узнать нельзя: номера ПО записаны внутри блоков. Подключите адаптер на вкладке «1. Подключение»: приложение прочитает номер и версию ПО каждого блока и покажет их на странице машины в разделе «Что стоит сейчас».</Muted>
            <Muted>Что можно установить, видно на странице машины по полкам.</Muted>
          </Card>
          {vinCars.length ? <Muted>Подходящие машины в каталоге:</Muted> : null}
          {vinCars.map((c) => (
            <Pressable key={c.id} testID={`car-${c.id}`} onPress={() => router.push({ pathname: "/files/car", params: isVin ? { id: c.id, vin } : { id: c.id } })} style={{ backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border, borderRadius: 12, padding: 14, gap: 2 }}>
              <Text style={{ color: colors.text, fontWeight: "800", fontSize: 16 }}>{carLabel(c)}</Text>
              <Muted>{`Годы выпуска: ${carYears(c)}`}</Muted>
            </Pressable>
          ))}
        </>
      ) : null}
      {query.trim() && all.length > 0 ? <Muted>{all.length > found.length ? `Показано ${found.length} из ${all.length}. Допишите модель, чтобы сузить список.` : `Найдено: ${all.length}`}</Muted> : null}
      {found.map((c) => (
        <Pressable key={c.id} testID={`car-${c.id}`} onPress={() => router.push({ pathname: "/files/car", params: { id: c.id } })} style={{ backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border, borderRadius: 12, padding: 14, gap: 2 }}>
          <Text style={{ color: colors.text, fontWeight: "800", fontSize: 16 }}>{carLabel(c)}</Text>
          <Muted>{`Годы выпуска: ${carYears(c)}`}</Muted>
        </Pressable>
      ))}
      {!query.trim() && review.available ? (
        <Pressable testID="review-center" onPress={() => router.push("/files/review")} style={{ backgroundColor: colors.card, borderWidth: 1, borderColor: review.pending.length ? colors.accent : colors.border, borderRadius: 12, padding: 14, flexDirection: "row", alignItems: "center", gap: 10 }}>
          <Text style={{ fontSize: 22 }}>🛡️</Text>
          <View style={{ flex: 1 }}>
            <Text style={{ color: colors.text, fontWeight: "800", fontSize: 16 }}>{`Центр проверки${review.pending.length ? ` (${review.pending.length})` : ""}`}</Text>
            <Muted>{review.pending.length ? "Есть файлы, которые ждут вашего решения" : "Всё проверено: файлов, ждущих решения, нет"}</Muted>
          </View>
        </Pressable>
      ) : null}
      {!query.trim() ? <Button title="Журнал файлов и оценки источников" kind="ghost" onPress={() => router.push("/files/log")} /> : null}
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
      {!query.trim() ? <Pressable testID="ready-firmware-link" onPress={() => router.push({ pathname: "/files/discovery", params: { tab: "cars" } })} style={{ backgroundColor: colors.card, borderWidth: 2, borderColor: colors.good, borderRadius: 12, padding: 14, flexDirection: "row", alignItems: "center", gap: 10 }}>
          <Text style={{ fontSize: 22 }}>✅</Text>
          <View style={{ flex: 1 }}>
            <Text style={{ color: colors.good, fontWeight: "800", fontSize: 16 }}>Готовые прошивки по машинам</Text>
            <Muted>Для каждой машины: заводские и изменённые прошивки, что в них внутри и установка с той же страницы</Muted>
          </View>
        </Pressable> : null}
      {!query.trim() ? <Pressable testID="discovery-link" onPress={() => router.push("/files/discovery")} style={{ backgroundColor: colors.card, borderWidth: 1, borderColor: colors.accent, borderRadius: 12, padding: 14, flexDirection: "row", alignItems: "center", gap: 10 }}>
          <Text style={{ fontSize: 22 }}>🛰️</Text>
          <View style={{ flex: 1 }}>
            <Text style={{ color: colors.text, fontWeight: "800", fontSize: 16 }}>Firmware Discovery</Text>
            <Muted>Постоянный поиск файлов по всем маркам: очередь, каталог найденного, источники, экспорт</Muted>
          </View>
        </Pressable> : null}
      {!query.trim() ? <OriginPicker onPickMake={(m) => { setQuery(m); setShowAll(false); }} /> : null}
      {!query.trim() ? <LibraryCard /> : null}
      {!query.trim() ? <UpdateSourcesCard /> : null}
      <View />
    </Screen>
  );
}
