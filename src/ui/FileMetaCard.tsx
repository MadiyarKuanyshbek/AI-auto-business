import { useState } from "react";
import type { FileMeta } from "../storage/model";
import { Button, Card, Field, H2, Muted } from "./kit";

/** Ваши сведения о файле: версия железа и ПО, регион, примечания. Нужны, чтобы файлы не путались и их можно было сравнивать. */
export function FileMetaCard({ meta, onSave }: { meta: FileMeta | undefined; onSave: (m: FileMeta | null) => void }) {
  const [hardware, setHardware] = useState(meta?.hardware ?? "");
  const [version, setVersion] = useState(meta?.version ?? "");
  const [region, setRegion] = useState(meta?.region ?? "");
  const [notes, setNotes] = useState(meta?.notes ?? "");
  const [saved, setSaved] = useState(false);

  return (
    <Card>
      <H2>Сведения о файле</H2>
      <Muted>Заполните то, что знаете: версию железа магнитолы или блока, версию ПО файла, регион и примечания к версии. Эти данные сохраняются и видны в центре проверки.</Muted>
      <Field label="Версия железа (HW)" value={hardware} onChangeText={setHardware} placeholder="например: HW 2.1" />
      <Field label="Версия ПО файла" value={version} onChangeText={setVersion} placeholder="например: 1.4.2" />
      <Field label="Регион" value={region} onChangeText={setRegion} placeholder="Россия, Китай, Европа…" />
      <Field label="Примечания к версии" value={notes} onChangeText={setNotes} multiline placeholder="что изменено, что проверено, на какой машине работает" />
      <Button
        title={saved ? "Сохранено" : "Сохранить сведения"}
        kind="ghost"
        onPress={() => {
          onSave({ hardware, version, region, notes });
          setSaved(true);
          setTimeout(() => setSaved(false), 1500);
        }}
      />
    </Card>
  );
}
