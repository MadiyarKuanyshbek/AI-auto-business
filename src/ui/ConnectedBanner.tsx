import { router } from "expo-router";
import { useMemo } from "react";
import { Text, View } from "react-native";
import { matchScannedCar } from "../core/cars";
import { connectionKindText } from "../core/background";
import { classifyUrl } from "../core/finder";
import { SHELVES, buildShelves, carLabel } from "../core/shelves";
import { resolveModelYear } from "../core/vin";
import { useBackground } from "../background";
import { useSession } from "../session";
import { useStore } from "../storage/store";
import { desktopBridge } from "../transport/desktop";
import { Badge, Body, Button, Card, Muted, colors } from "./kit";

const TRUST_TONE = { official: "good", store: "accent", community: "warn", filehost: "bad", unknown: "bad" } as const;

/** Над строкой поиска: подключена ли машина и через что, идёт ли поиск файлов, что найдено. */
export function ConnectedBanner() {
  const bridge = desktopBridge();
  const { connection, liveScan, packages, codingPackages } = useSession();
  const store = useStore();
  const bg = useBackground();

  const car = useMemo(() => {
    if (!liveScan) return null;
    const make = liveScan.vinOnline?.make ?? liveScan.vinInfo?.make ?? "";
    return make ? (matchScannedCar(make, liveScan.vinOnline?.model, resolveModelYear(liveScan.vinInfo, liveScan.vinOnline))[0] ?? null) : null;
  }, [liveScan]);

  const shelves = useMemo(() => (car ? buildShelves(car, { packages, codingPackages, appLibrary: [], config: store.data.carConfigs[car.id], ecus: liveScan?.ecus ?? null, fileMarks: store.data.fileMarks }) : null), [car, packages, codingPackages, store.data.carConfigs, store.data.fileMarks, liveScan]);
  const found = car ? (store.data.foundLinks[car.id] ?? []) : [];

  if (connection.status === "idle" || connection.status === "error") {
    return (
      <Card>
        <Body style={{ fontWeight: "800" }}>Машина не подключена</Body>
        <Muted>Подключитесь на вкладке «1. Подключение» (Bluetooth, Wi‑Fi, USB или OBD): тогда файлы для этой машины начнут искаться сами, а результат появится здесь.</Muted>
        {connection.status === "error" ? <Badge tone="bad" text={connection.message} /> : null}
        <Muted>{`Фон: ${bg.activity.text}`}</Muted>
      </Card>
    );
  }
  if (connection.status === "connecting") {
    return (
      <Card>
        <Body style={{ fontWeight: "800" }}>Подключаюсь…</Body>
        <Muted>{connection.label}</Muted>
      </Card>
    );
  }

  const kindText = connectionKindText(connection.kind);
  const norm = (t: string) => t.toLowerCase().replace(/[‐-―-]/g, "");
  const way = norm(connection.label).includes(norm(kindText)) ? connection.label : `${kindText} · ${connection.label}`;
  const via = `${way}${liveScan?.adapter.chip ? ` · адаптер ${liveScan.adapter.chip}` : ""}`;
  const searching = bg.activity.state === "searching";
  return (
    <Card tone="good">
      <View testID="connected-banner" style={{ gap: 6 }}>
        <Body style={{ fontWeight: "800" }}>{car ? `✅ Подключено: ${carLabel(car)}` : "✅ Подключено, определяю машину…"}</Body>
        <Muted>{`Подключение через: ${via}`}</Muted>
        {liveScan?.vin ? <Muted>{`VIN: ${liveScan.vin}`}</Muted> : null}
        <View style={{ flexDirection: "row", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
          <Badge tone={searching ? "accent" : bg.eligible.ok ? "good" : "warn"} text={searching ? "Поиск файлов идёт" : bg.eligible.ok ? "Поиск файлов готов" : "Поиск файлов ждёт"} />
          <Muted>{searching ? bg.activity.text : bg.eligible.ok ? (bg.lastSearchAt ? `последний поиск: ${new Date(bg.lastSearchAt).toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" })}` : "начнётся сам") : bg.eligible.reason}</Muted>
        </View>
        {shelves ? <Muted>{`На полках: ${SHELVES.map((s) => `${s.title.toLowerCase()} ${shelves[s.id].length}`).join(" · ")}`}</Muted> : null}
        {car ? (
          <View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap" }}>
            <Button title="Открыть файлы этой машины" onPress={() => router.push({ pathname: "/files/car", params: { id: car.id } })} />
            {bridge ? <Button title={searching ? "Ищу…" : "Искать сейчас"} kind="ghost" disabled={searching} onPress={() => bg.searchNow(car.id)} /> : null}
          </View>
        ) : null}
      </View>
      {found.length > 0 ? (
        <View style={{ gap: 6, paddingTop: 8, borderTopWidth: 1, borderTopColor: colors.border }}>
          <Body style={{ fontWeight: "700" }}>{`Найдено автоматически: ${found.length}`}</Body>
          {found.slice(0, 4).map((l) => {
            const a = classifyUrl(l.url);
            return (
              <View key={l.url} style={{ gap: 3 }}>
                <Text style={{ color: colors.text, fontWeight: "600" }} numberOfLines={2}>{l.title}</Text>
                <View style={{ flexDirection: "row", gap: 6, flexWrap: "wrap" }}>
                  <Badge tone={TRUST_TONE[a.trust]} text={`${a.host}`} />
                  {l.downloaded ? <Badge tone="good" text="Скачан на проверку" /> : null}
                </View>
              </View>
            );
          })}
          {car ? <Button title="Открыть всё найденное" kind="ghost" onPress={() => router.push({ pathname: "/files/car", params: { id: car.id } })} /> : null}
        </View>
      ) : null}
    </Card>
  );
}
