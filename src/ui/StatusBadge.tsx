import { useState } from "react";
import { Pressable, Text, View } from "react-native";
import { STATUS_META, STATUS_ORDER, type FileStatus } from "../core/fileStatus";
import { Card, Muted, colors } from "./kit";

/** Статус файла: свой цвет, значок и слово. Везде одинаково. */
export function StatusBadge({ status, compact }: { status: FileStatus; compact?: boolean }) {
  const m = STATUS_META[status];
  return (
    <View testID={`status-${status}`} style={{ flexDirection: "row", alignItems: "center", gap: 5, alignSelf: "flex-start", borderWidth: 1, borderColor: m.color, backgroundColor: m.color + "22", borderRadius: 999, paddingVertical: 3, paddingHorizontal: 10 }}>
      <Text style={{ color: m.color, fontWeight: "900", fontSize: 13 }}>{m.icon}</Text>
      <Text style={{ color: m.color, fontWeight: "800", fontSize: 12 }}>{compact ? m.label : `${m.label} · ${m.english}`}</Text>
    </View>
  );
}

/** Расшифровка всех цветов. Раскрывается по нажатию. */
export function StatusLegend() {
  const [open, setOpen] = useState(false);
  return (
    <Card>
      <Pressable testID="status-legend" onPress={() => setOpen((o) => !o)} style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
        <View style={{ flex: 1 }}>
          <Text style={{ color: colors.text, fontWeight: "800", fontSize: 15 }}>Что означают цвета статусов</Text>
          <Muted>Один цвет и одно слово у файла везде в приложении.</Muted>
        </View>
        <Text style={{ color: colors.muted, fontSize: 18 }}>{open ? "▾" : "▸"}</Text>
      </Pressable>
      {open ? (
        <View style={{ gap: 10 }}>
          {STATUS_ORDER.map((s) => (
            <View key={s} style={{ gap: 3 }}>
              <StatusBadge status={s} />
              <Muted>{STATUS_META[s].meaning}</Muted>
            </View>
          ))}
        </View>
      ) : null}
    </Card>
  );
}
