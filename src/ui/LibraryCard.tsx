import { useEffect, useState } from "react";
import { View } from "react-native";
import { desktopBridge } from "../transport/desktop";
import { Badge, Body, Button, Card, Muted } from "./kit";

const mb = (n: number) => (n >= 1e9 ? `${(n / 1e9).toFixed(1)} ГБ` : `${Math.max(1, Math.round(n / 1e6))} МБ`);

/** Библиотека файлов по машинам: официальные руководства и описания мультимедиа с сайтов производителей, разложенные по папкам. */
export function LibraryCard() {
  const bridge = desktopBridge();
  const [info, setInfo] = useState<{ total: number; have: number; bytes: number } | null>(null);
  const [tree, setTree] = useState<{ make: string; models: { model: string; files: number; bytes: number }[] }[]>([]);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number; text: string } | null>(null);
  const [result, setResult] = useState<{ ok: boolean; text: string; failed: string[] } | null>(null);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    if (!bridge) return;
    let alive = true;
    void Promise.all([bridge.library.catalog(), bridge.library.list()]).then(([c, l]) => {
      if (!alive) return;
      setInfo(c);
      setTree(l);
    });
    return () => {
      alive = false;
    };
  }, [bridge, tick]);

  useEffect(() => (bridge ? bridge.library.onProgress(setProgress) : undefined), [bridge]);

  if (!bridge) return null;
  const files = tree.reduce((a, m) => a + m.models.reduce((b, x) => b + x.files, 0), 0);

  async function fetchAll() {
    if (!bridge) return;
    setBusy(true);
    setResult(null);
    const r = await bridge.library.fetchOfficial(undefined, 60).catch(() => null);
    setBusy(false);
    setProgress(null);
    setTick((x) => x + 1);
    if (!r || !r.ok) return setResult({ ok: false, text: r?.error ?? "Не удалось скачать", failed: [] });
    setResult({ ok: r.failed.length === 0, text: `Скачано файлов: ${r.downloaded} (${mb(r.bytes)}), уже были: ${r.skipped}${r.failed.length ? `, не удалось: ${r.failed.length}` : ""}.`, failed: r.failed });
  }

  return (
    <View testID="library-card">
    <Card>
      <Body style={{ fontWeight: "800", fontSize: 17 }}>Библиотека файлов по машинам</Body>
      <Muted>Папка «Документы\AutoFlash\1 Файлы по машинам»: Марка → Модель → Вид файла. В папке каждой машины лежит «О ЧЁМ ЭТИ ФАЙЛЫ.txt» простыми словами.</Muted>
      <Muted>
        Публичных файлов прошивок производители не выкладывают: обновления идут по воздуху (OTA) или через дилера. Поэтому здесь официальные файлы с сайтов производителей: руководства и описание мультимедиа (меню, язык, обновление) Haval, Geely, Chery, Jaecoo. Прошивки и кодирование, которые вы скачиваете на странице машины, тоже сразу попадают в её папку.
      </Muted>
      {info ? <Muted>{`В списке официальных файлов: ${info.total} (всего ${mb(info.bytes)}); в библиотеке сейчас файлов: ${files}. Скачиваются файлы до 60 МБ, остальные тяжёлые (Chery, Atlas) открываются со страницы производителя.`}</Muted> : null}
      <View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap" }}>
        <View style={{ flexGrow: 1 }}>
          <Button testID="library-fetch" title={busy ? "Скачиваю…" : "Скачать официальные файлы"} onPress={() => void fetchAll()} loading={busy} />
        </View>
        <View style={{ flexGrow: 1 }}>
          <Button testID="library-open" title="Открыть папку библиотеки" kind="ghost" onPress={() => void bridge.library.open()} />
        </View>
      </View>
      {busy && progress ? <Muted>{`${progress.done} из ${progress.total}: ${progress.text}`}</Muted> : null}
      {result ? <Badge tone={result.ok ? "good" : "warn"} text={result.text} /> : null}
      {result?.failed.slice(0, 5).map((f) => <Muted key={f}>{`• ${f}`}</Muted>)}
      {tree.length ? (
        <View style={{ gap: 4 }}>
          {tree.map((m) => (
            <Muted key={m.make}>{`${m.make}: ${m.models.map((x) => `${x.model} (${x.files})`).join(", ")}`}</Muted>
          ))}
        </View>
      ) : null}
    </Card>
    </View>
  );
}
