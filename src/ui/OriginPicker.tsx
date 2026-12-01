import { useState } from "react";
import { Pressable, Text, View } from "react-native";
import { groupByOrigin, makeFirmwareStatus, type Origin } from "../core/origin";
import { STATUS_TEXT } from "../core/updateSources";
import { Badge, Body, Card, Muted, colors } from "./kit";

const TONE = { file: "good", portal: "accent", doc: "warn", community: "bad", none: "muted" } as const;
const NONE_TEXT = "Не найдено";

/** Марки по странам: сначала китайские, потом остальные. У каждой марки видно, что найдено по обновлениям. */
export function OriginPicker({ onPickMake }: { onPickMake: (make: string) => void }) {
  const groups = groupByOrigin();
  const [open, setOpen] = useState<Origin | null>("Китай");
  const current = groups.find((g) => g.origin === open);

  return (
    <View testID="origin-picker">
      <Card>
        <Body style={{ fontWeight: "800", fontSize: 17 }}>Марки по странам</Body>
        <Muted>Работаем по порядку: сначала китайские марки (поиск файлов для них идёт первым), потом корейские, японские, немецкие и остальные. Нажмите марку, чтобы открыть её машины.</Muted>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          {groups.map((g) => (
            <Pressable
              key={g.origin}
              testID={`origin-${g.origin}`}
              onPress={() => setOpen(open === g.origin ? null : g.origin)}
              style={{ paddingVertical: 8, paddingHorizontal: 12, borderRadius: 20, borderWidth: 1, borderColor: open === g.origin ? colors.accent : colors.border, backgroundColor: open === g.origin ? colors.accent : "transparent" }}
            >
              <Text style={{ color: colors.text, fontWeight: "700" }}>{`${g.origin} · ${g.makes.length}`}</Text>
            </Pressable>
          ))}
        </View>
        {current ? (
          <View style={{ gap: 6, marginTop: 4 }}>
            <Muted>{`${current.origin}: марок ${current.makes.length}, моделей и поколений ${current.cars}`}</Muted>
            {current.makes.map((m) => {
              const st = makeFirmwareStatus(m.make);
              return (
                <Pressable key={m.make} testID={`origin-make-${m.make}`} onPress={() => onPickMake(m.make)} style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8, paddingVertical: 8, paddingHorizontal: 10, borderRadius: 10, borderWidth: 1, borderColor: colors.border }}>
                  <Text style={{ color: colors.text, fontWeight: "700", flexShrink: 1 }}>{`${m.make} (${m.cars})`}</Text>
                  <Badge tone={TONE[st.status]} text={st.status === "none" ? NONE_TEXT : STATUS_TEXT[st.status].label} />
                </Pressable>
              );
            })}
            <Muted>Справа лучший результат поиска обновлений по марке: найден файл, найден портал, только инструкция или от сообщества. «Не найдено» значит, что источников пока нет.</Muted>
          </View>
        ) : null}
      </Card>
    </View>
  );
}
