import { useState } from "react";
import { Pressable, Text, View } from "react-native";
import type { Car } from "../core/cars";
import { CONFIDENCE_META, knowledgeFor, type Confidence, type KnowledgeEntry, type Severity } from "../core/knowledge";
import { useStore } from "../storage/store";
import { Button, Card, Field, H2, Muted, colors } from "./kit";

const SEV_ICON: Record<Severity, string> = { info: "ℹ️", warn: "⚠️", bad: "⛔" };
const SEV_TEXT: Record<Severity, string> = { info: "Справка", warn: "Осторожно", bad: "Серьёзная проблема" };

function Chip({ label, on, onPress }: { label: string; on: boolean; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={{ paddingVertical: 7, paddingHorizontal: 12, borderRadius: 999, backgroundColor: on ? colors.accent : colors.card, borderWidth: 1, borderColor: colors.border }}>
      <Text style={{ color: colors.text, fontWeight: "700", fontSize: 13 }}>{label}</Text>
    </Pressable>
  );
}

export function ConfidenceBadge({ c }: { c: Confidence }) {
  const m = CONFIDENCE_META[c];
  return (
    <View style={{ alignSelf: "flex-start", borderWidth: 1, borderColor: m.color, backgroundColor: m.color + "22", borderRadius: 999, paddingVertical: 2, paddingHorizontal: 9 }}>
      <Text style={{ color: m.color, fontWeight: "800", fontSize: 12 }}>{m.label}</Text>
    </View>
  );
}

/** База знаний по машине: магнитола и известные проблемы. У каждой записи источник, дата и достоверность. */
export function KnowledgeSection({ car }: { car: Car }) {
  const store = useStore();
  const entries = knowledgeFor(car, store.data.knowledge);
  const [form, setForm] = useState(false);
  const [title, setTitle] = useState("");
  const [text, setText] = useState("");
  const [source, setSource] = useState("");
  const [severity, setSeverity] = useState<Severity>("warn");
  const [confidence, setConfidence] = useState<Confidence>("reported");
  const [error, setError] = useState<string | null>(null);

  function save() {
    if (title.trim().length < 3 || text.trim().length < 3) return setError("Напишите название и описание проблемы.");
    store.addKnowledge({ carId: car.id, title: title.trim(), text: text.trim(), severity, confidence, source: source.trim() || "моя запись" });
    setTitle("");
    setText("");
    setSource("");
    setError(null);
    setForm(false);
  }

  return (
    <View style={{ gap: 8 }}>
      <H2>{`Магнитола и известные проблемы (${entries.length})`}</H2>
      <Muted>Справочные записи приложения помечены «Не проверено». Ваши записи можно менять и удалять. У каждой записи указан источник и дата.</Muted>
      {entries.map((k: KnowledgeEntry) => (
        <Card key={k.id}>
          <View style={{ flexDirection: "row", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
            <Text>{SEV_ICON[k.severity]}</Text>
            <Text style={{ color: colors.text, fontWeight: "800", flex: 1 }}>{k.title}</Text>
          </View>
          <View style={{ flexDirection: "row", gap: 6, flexWrap: "wrap" }}>
            <ConfidenceBadge c={k.confidence} />
            <Muted>{`${SEV_TEXT[k.severity]} · ${k.date}${k.own ? " · ваша запись" : ""}`}</Muted>
          </View>
          <Text style={{ color: colors.text }}>{k.text}</Text>
          <Muted>{`Источник: ${k.source}`}</Muted>
          {k.own ? <Button title="Удалить запись" kind="ghost" onPress={() => store.removeKnowledge(k.id)} /> : null}
        </Card>
      ))}
      {form ? (
        <Card>
          <Field label="Название (что за проблема или сведение)" value={title} onChangeText={setTitle} placeholder="например: не работает камера заднего вида после обновления" />
          <Field label="Описание" value={text} onChangeText={setText} multiline placeholder="что именно, на какой версии, как решили" />
          <Field label="Источник" value={source} onChangeText={setSource} placeholder="форум, дилер, моя проверка на машине…" />
          <Muted>Насколько это надёжно</Muted>
          <View style={{ flexDirection: "row", gap: 6, flexWrap: "wrap" }}>
            {(Object.keys(CONFIDENCE_META) as Confidence[]).map((c) => (
              <Chip key={c} label={CONFIDENCE_META[c].label} on={confidence === c} onPress={() => setConfidence(c)} />
            ))}
          </View>
          <View style={{ flexDirection: "row", gap: 6, flexWrap: "wrap" }}>
            {(Object.keys(SEV_TEXT) as Severity[]).map((s) => (
              <Chip key={s} label={SEV_TEXT[s]} on={severity === s} onPress={() => setSeverity(s)} />
            ))}
          </View>
          {error ? <Muted style={{ color: colors.bad }}>{error}</Muted> : null}
          <Button title="Сохранить запись" onPress={save} />
          <Button title="Отмена" kind="ghost" onPress={() => setForm(false)} />
        </Card>
      ) : (
        <Button title="Добавить запись" kind="ghost" onPress={() => setForm(true)} />
      )}
    </View>
  );
}
