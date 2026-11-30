import { useState } from "react";
import { View } from "react-native";
import { STATUS_TEXT, UPDATE_SOURCES, groupSources, type SourceStatus } from "../core/updateSources";
import { desktopBridge } from "../transport/desktop";
import { Badge, Body, Button, Card, Muted } from "./kit";

const TONE: Record<SourceStatus, "good" | "accent" | "warn" | "bad"> = { file: "good", portal: "accent", doc: "warn", community: "bad" };

/** Что реально найдено по обновлениям ПО: файл, портал, только инструкция или сообщество. Инструкцию не выдаём за прошивку. */
export function UpdateSourcesCard() {
  const bridge = desktopBridge();
  const [open, setOpen] = useState(false);
  const groups = groupSources();
  const counts = groups.map((g) => `${STATUS_TEXT[g.status].label}: ${g.items.length}`).join(" · ");

  return (
    <View testID="update-sources">
      <Card>
        <Body style={{ fontWeight: "800", fontSize: 17 }}>Что найдено по обновлениям ПО</Body>
        <Muted>{`Источников проверено вручную: ${UPDATE_SOURCES.length}. ${counts}.`}</Muted>
        <Muted>Файлы прошивок китайских машин (Haval, Geely, Chery, Changan, BYD) производители публично не выкладывают: они приходят по воздуху или у дилера. Здесь честно разделено, где есть файл, где портал, а где только инструкция.</Muted>
        <Button testID="update-sources-toggle" title={open ? "Скрыть список" : "Показать все источники"} kind="ghost" onPress={() => setOpen((v) => !v)} />
        {open
          ? groups.map((g) => (
              <View key={g.status} style={{ gap: 8, marginTop: 6 }}>
                <Badge tone={TONE[g.status]} text={`${STATUS_TEXT[g.status].label} (${g.items.length})`} />
                <Muted>{STATUS_TEXT[g.status].meaning}</Muted>
                {g.items.map((s) => (
                  <View key={s.url} style={{ gap: 3, paddingVertical: 6 }}>
                    <Body style={{ fontWeight: "700" }}>{s.title}</Body>
                    <Muted>{`${s.make} · ${s.models} · ${s.region}`}</Muted>
                    <Muted>{`Что: ${s.what}${s.size ? ` · ${s.size}` : ""}`}</Muted>
                    <Muted>{s.note}</Muted>
                    {bridge ? <Button title="Открыть в браузере" kind="ghost" onPress={() => void bridge.finder.openUrl(s.url)} /> : null}
                  </View>
                ))}
              </View>
            ))
          : null}
      </Card>
    </View>
  );
}
