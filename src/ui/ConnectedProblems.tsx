import { router } from "expo-router";
import { Text, View } from "react-native";
import { knowledgeFor } from "../core/knowledge";
import { matchEcuFiles } from "../core/shelves";
import { useSession } from "../session";
import { useStore } from "../storage/store";
import { Badge, Body, Button, Card, H2, Muted, colors } from "./kit";
import { ConfidenceBadge } from "./KnowledgeSection";
import { useConnectedCar } from "./useCarShelves";

const SEV_ICON = { info: "ℹ️", warn: "⚠️", bad: "⛔" } as const;

/** Самый низ после всех прошивок: проблемные места. Ошибки машины, несовпадения ПО и известные проблемы модели. */
export function ConnectedProblems() {
  const { liveScan, packages, codingPackages } = useSession();
  const store = useStore();
  const car = useConnectedCar();
  if (!liveScan) return null;

  const dtcs = liveScan.dtcs ?? [];
  const mismatches = liveScan.ecus.flatMap((e) =>
    matchEcuFiles(e, packages, codingPackages, store.data.installs.map((r) => ({ ecuTxId: r.ecuTxId, packageId: r.packageId, version: r.version })))
      .filter((m) => m.state === "wrong-software")
      .map((m) => ({ ecu: e.name, ...m })),
  );
  const known = car ? knowledgeFor(car, store.data.knowledge).sort((a, b) => ({ bad: 0, warn: 1, info: 2 }[a.severity] - { bad: 0, warn: 1, info: 2 }[b.severity])) : [];
  const own = liveScan.warnings ?? [];
  const nothing = dtcs.length === 0 && mismatches.length === 0 && own.length === 0 && known.length === 0;

  return (
    <View style={{ gap: 8 }}>
      <H2>Проблемы</H2>
      {nothing ? (
        <Card>
          <Muted>Проблем не найдено.</Muted>
        </Card>
      ) : null}
      {own.length > 0 || dtcs.length > 0 || mismatches.length > 0 ? (
        <Card tone={dtcs.length ? "bad" : "warn"}>
          <Body style={{ fontWeight: "800" }}>Что нашла проверка этой машины</Body>
          {own.map((w) => (
            <Muted key={w}>{`⚠️ ${w}`}</Muted>
          ))}
          {dtcs.length > 0 ? (
            <View style={{ gap: 4 }}>
              <Body style={{ fontWeight: "700" }}>{`Коды ошибок в блоках: ${dtcs.length}`}</Body>
              <View style={{ flexDirection: "row", gap: 6, flexWrap: "wrap" }}>
                {dtcs.slice(0, 12).map((d) => (
                  <Badge key={`${d.code}-${d.kind}`} tone="bad" text={d.code} />
                ))}
              </View>
              <Muted>Подробное описание кодов и график данных есть в разделе «Блоки, библиотека и сохранённые копии».</Muted>
            </View>
          ) : null}
          {mismatches.map((m) => (
            <Muted key={`${m.ecu}-${m.title}`}>{`⛔ ${m.ecu}: пакет «${m.title}» не подходит. ${m.note}`}</Muted>
          ))}
        </Card>
      ) : null}
      {known.length > 0 ? <Muted>Известные проблемы для этой модели (источник и достоверность указаны):</Muted> : null}
      {known.map((k) => (
        <Card key={k.id}>
          <View style={{ flexDirection: "row", gap: 6, alignItems: "center" }}>
            <Text>{SEV_ICON[k.severity]}</Text>
            <Text style={{ color: colors.text, fontWeight: "800", flex: 1 }}>{k.title}</Text>
          </View>
          <ConfidenceBadge c={k.confidence} />
          <Muted>{k.text}</Muted>
          <Muted>{`Источник: ${k.source} · ${k.date}`}</Muted>
        </Card>
      ))}
      {car ? <Button title="Добавить запись о проблеме" kind="ghost" onPress={() => router.push({ pathname: "/files/car", params: { id: car.id } })} /> : null}
    </View>
  );
}
