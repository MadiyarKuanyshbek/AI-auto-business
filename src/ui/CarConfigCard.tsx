import { useState } from "react";
import { Pressable, Text, View } from "react-native";
import { DRIVE_LABEL, GEARBOX_LABEL, HEAD_LABEL, REGION_LABEL, TRIM_TEXT, configSummary, isEmptyConfig, type CarConfig } from "../core/carConfig";
import { Button, Card, Field, H2, Muted, colors } from "./kit";

function Chips<T extends string>({ label, value, options, onChange }: { label: string; value: T | undefined; options: Record<T, string>; onChange: (v: T | undefined) => void }) {
  return (
    <View style={{ gap: 6 }}>
      <Muted>{label}</Muted>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
        {(Object.keys(options) as T[]).map((k) => (
          <Pressable key={k} onPress={() => onChange(value === k ? undefined : k)} style={{ paddingVertical: 8, paddingHorizontal: 12, borderRadius: 999, backgroundColor: value === k ? colors.accent : colors.card, borderWidth: 1, borderColor: colors.border }}>
            <Text style={{ color: colors.text, fontWeight: "700", fontSize: 13 }}>{options[k]}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

/** Конфигурация машины: комплектация, двигатель, коробка, привод, магнитола, регион. Хранится для каждой машины. */
export function CarConfigCard({ config, onChange, suggestion }: { config: CarConfig | undefined; onChange: (c: CarConfig | null) => void; suggestion?: Partial<CarConfig> | null }) {
  const [open, setOpen] = useState(false);
  const cfg = config ?? {};
  const set = (patch: Partial<CarConfig>) => onChange({ ...cfg, ...patch });
  return (
    <Card>
      <Pressable testID="config-toggle" onPress={() => setOpen((o) => !o)} style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
        <View style={{ flex: 1 }}>
          <H2>Комплектация и конфигурация</H2>
          <Muted>{configSummary(config)}</Muted>
        </View>
        <Text style={{ color: colors.muted, fontSize: 18 }}>{open ? "▾" : "▸"}</Text>
      </Pressable>
      {open ? (
        <View style={{ gap: 12 }}>
          <Muted>От этого зависит, какие файлы подходят: двигатель и коробка важны для прошивки блоков, комплектация для вида панели, тип магнитолы для приложений и языка.</Muted>
          {suggestion && !isEmptyConfig(suggestion as CarConfig) ? <Button title="Заполнить по подключённой машине" kind="ghost" onPress={() => set(suggestion)} /> : null}
          <Chips label="Комплектация (как выглядят панель и экран)" value={cfg.trim} options={TRIM_TEXT} onChange={(v) => set({ trim: v })} />
          <Field label="Двигатель" value={cfg.engine ?? ""} onChangeText={(t) => set({ engine: t })} placeholder="например: 1.5 Turbo, 2.0 дизель" />
          <Chips label="Коробка передач" value={cfg.gearbox} options={GEARBOX_LABEL} onChange={(v) => set({ gearbox: v })} />
          <Chips label="Привод" value={cfg.drive} options={DRIVE_LABEL} onChange={(v) => set({ drive: v })} />
          <Chips label="Магнитола" value={cfg.head} options={HEAD_LABEL} onChange={(v) => set({ head: v })} />
          <Chips label="Рынок, для которого собрана машина" value={cfg.region} options={REGION_LABEL} onChange={(v) => set({ region: v })} />
          {!isEmptyConfig(config) ? <Button title="Очистить конфигурацию" kind="ghost" onPress={() => onChange(null)} /> : null}
        </View>
      ) : null}
    </Card>
  );
}
