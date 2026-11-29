import { router } from "expo-router";
import { useMemo, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { ALL_CARS } from "../../../core/cars";
import { carLabel } from "../../../core/shelves";
import type { FileLogEntry } from "../../../storage/model";
import { useStore } from "../../../storage/store";
import { desktopBridge } from "../../../transport/desktop";
import { Badge, Body, Button, Card, H1, H2, Muted, Screen, colors } from "../../../ui/kit";
import { StatusLegend } from "../../../ui/StatusBadge";

const ACTION_TEXT: Record<FileLogEntry["action"], string> = { downloaded: "Скачано в карантин", accepted: "Принято", rejected: "Отклонено", returned: "На доработку", installed: "Установлено", restored: "Возвращено из копии", uninstalled: "Удалено с магнитолы" };
const KIND_TEXT: Record<FileLogEntry["kind"], string> = { firmware: "Прошивка", coding: "Кодирование", apk: "Приложение", headunit: "Обновление магнитолы", other: "Файл" };
const mb = (n: number) => `${(n / 1048576).toFixed(1)} МБ`;
const when = (t: number) => new Date(t).toLocaleString("ru-RU");

/** Журнал файлов (что откуда, для какой машины, что сделано) и оценки источников. */
export default function LogScreen() {
  const bridge = desktopBridge();
  const store = useStore();
  const { fileLog, sourceRatings } = store.data;
  const [tab, setTab] = useState<"log" | "sources">("log");
  const [carFilter, setCarFilter] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const cars = useMemo(() => {
    const ids = [...new Set(fileLog.map((f) => f.carId).filter((x): x is string => !!x))];
    return ids.map((id) => ({ id, title: ALL_CARS.find((c) => c.id === id) ? carLabel(ALL_CARS.find((c) => c.id === id)!) : id }));
  }, [fileLog]);
  const shown = carFilter ? fileLog.filter((f) => f.carId === carFilter) : fileLog;
  const domains = Object.entries(sourceRatings);

  async function exportCsv() {
    if (!bridge) return setMessage("Сохранение в файл работает в настольной программе.");
    const csv = ["Дата;Действие;Тип;Файл;Источник;Машина;VIN;SHA-256;Примечание", ...shown.map((f) => [when(f.at), ACTION_TEXT[f.action], KIND_TEXT[f.kind], f.name, f.source ?? "", f.car?.title ?? "", f.car?.vin ?? "", f.sha256 ?? "", f.note ?? ""].map((x) => `"${String(x).replace(/"/g, '""')}"`).join(";"))].join("\n");
    const file = await bridge.files.saveText(csv, "Журнал файлов", "csv");
    setMessage(file ? `Журнал сохранён: ${file}` : "Сохранение отменено.");
  }

  const pill = (key: "log" | "sources", label: string) => (
    <Pressable key={key} onPress={() => setTab(key)} style={{ flexGrow: 1, paddingVertical: 10, paddingHorizontal: 12, borderRadius: 10, alignItems: "center", backgroundColor: tab === key ? colors.accent : colors.card, borderWidth: 1, borderColor: colors.border }}>
      <Text style={{ color: colors.text, fontWeight: "700" }}>{label}</Text>
    </Pressable>
  );

  return (
    <Screen>
      <H1>Журнал и источники</H1>
      <View style={{ flexDirection: "row", gap: 8 }}>
        {pill("log", `Журнал (${fileLog.length})`)}
        {pill("sources", `Источники (${domains.length})`)}
      </View>
      {message ? <Badge tone="good" text={message} /> : null}
      <StatusLegend />

      {tab === "log" ? (
        <>
          <Muted>Здесь записано всё: что скачано, откуда, для какой машины, что принято, установлено или возвращено. Записи приложение не удаляет.</Muted>
          {cars.length > 0 ? (
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
              <Pressable onPress={() => setCarFilter(null)} style={{ paddingVertical: 7, paddingHorizontal: 12, borderRadius: 999, backgroundColor: carFilter === null ? colors.accent : colors.card, borderWidth: 1, borderColor: colors.border }}>
                <Text style={{ color: colors.text, fontWeight: "700", fontSize: 13 }}>Все машины</Text>
              </Pressable>
              {cars.map((c) => (
                <Pressable key={c.id} onPress={() => setCarFilter(c.id)} style={{ paddingVertical: 7, paddingHorizontal: 12, borderRadius: 999, backgroundColor: carFilter === c.id ? colors.accent : colors.card, borderWidth: 1, borderColor: colors.border }}>
                  <Text style={{ color: colors.text, fontWeight: "700", fontSize: 13 }}>{c.title}</Text>
                </Pressable>
              ))}
            </View>
          ) : null}
          {shown.length > 0 ? <Button title="Сохранить журнал в файл (CSV для Excel)" kind="ghost" onPress={() => void exportCsv()} /> : null}
          {shown.length === 0 ? (
            <Card>
              <Muted>Пока пусто. Записи появятся, когда вы скачаете, примете или установите файл.</Muted>
            </Card>
          ) : null}
          {shown.map((f) => (
            <Card key={f.id}>
              <View style={{ flexDirection: "row", gap: 6, flexWrap: "wrap" }}>
                <Badge tone={f.action === "installed" || f.action === "restored" ? "good" : f.action === "rejected" ? "bad" : "accent"} text={ACTION_TEXT[f.action]} />
                <Badge text={KIND_TEXT[f.kind]} />
              </View>
              <Body style={{ fontWeight: "700" }}>{f.name}</Body>
              <Muted>{`${when(f.at)}${f.car ? ` · для: ${f.car.title}` : ""}`}</Muted>
              {f.source && f.source !== "local" ? <Muted>{`Откуда: ${f.source}`}</Muted> : f.source === "local" ? <Muted>Откуда: файл с компьютера</Muted> : null}
              {f.sha256 ? <Muted>{`SHA-256: ${f.sha256.slice(0, 16)}…${f.size ? ` · ${mb(f.size)}` : ""}`}</Muted> : null}
              {f.note ? <Muted>{f.note}</Muted> : null}
              {f.carId ? <Button title="Открыть страницу машины" kind="ghost" onPress={() => router.push({ pathname: "/files/car", params: { id: f.carId } })} /> : null}
            </Card>
          ))}
        </>
      ) : (
        <>
          <Muted>Приложение запоминает ваши оценки сайтов: надёжные поднимаются в результатах поиска, плохие скрываются. Оценить сайт можно в результатах поиска или при проверке скачанного файла.</Muted>
          {domains.length === 0 ? (
            <Card>
              <Muted>Оценок пока нет.</Muted>
            </Card>
          ) : null}
          {domains.map(([d, r]) => (
            <Card key={d}>
              <View style={{ flexDirection: "row", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                <Badge tone={r === "good" ? "good" : "bad"} text={r === "good" ? "Надёжный" : "Плохой (скрыт из поиска)"} />
                <Body style={{ flex: 1, fontWeight: "600" }}>{d}</Body>
              </View>
              <View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap" }}>
                <View style={{ flexGrow: 1 }}>
                  <Button title={r === "good" ? "Сделать плохим" : "Сделать надёжным"} kind="ghost" onPress={() => store.rateSource(d, r === "good" ? "bad" : "good")} />
                </View>
                <View style={{ flexGrow: 1 }}>
                  <Button title="Снять оценку" kind="ghost" onPress={() => store.rateSource(d, null)} />
                </View>
              </View>
            </Card>
          ))}
        </>
      )}
      <H2>{" "}</H2>
    </Screen>
  );
}
