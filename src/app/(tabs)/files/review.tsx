import { router } from "expo-router";
import { useEffect, useState } from "react";
import { View } from "react-native";
import { classifyUrl } from "../../../core/finder";
import { deriveStatus, type FileStatus } from "../../../core/fileStatus";
import { carLabel } from "../../../core/shelves";
import { useStore } from "../../../storage/store";
import { desktopBridge, type QuarantineItem } from "../../../transport/desktop";
import { Badge, Body, Button, Card, H1, H2, Muted, Screen } from "../../../ui/kit";
import { fitQuarantineItem, type ItemFit } from "../../../ui/quarantineFit";
import { acceptQuarantine, rejectQuarantine, returnToRework } from "../../../ui/reviewActions";
import { StatusBadge } from "../../../ui/StatusBadge";
import { useReview, type ReviewEntry } from "../../../ui/useReview";

const ACTION_TEXT = { accepted: "Принято", rejected: "Отклонено", returned: "Возвращено на доработку" } as const;
const BLOCKING: FileStatus[] = ["corrupted", "suspicious", "incompatible"];

/** Центр проверки: всё, что ждёт вашего решения, в одном месте. Принять, вернуть на доработку или отклонить. */
export default function ReviewScreen() {
  const bridge = desktopBridge();
  const store = useStore();
  const { fileLog, sourceRatings, fileMarks, headUnits } = store.data;
  const { pending, returned, loaded, reload } = useReview();
  const [fits, setFits] = useState<Record<string, ItemFit>>({});
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [confirmBulk, setConfirmBulk] = useState(false);
  const all = [...pending, ...returned];

  // Совместимость каждого файла с его машиной (нужна для правильного статуса).
  useEffect(() => {
    if (!bridge || all.length === 0) return;
    let alive = true;
    void (async () => {
      const next: Record<string, ItemFit> = {};
      const headAbi = headUnits[0]?.props["ro.product.cpu.abi"];
      for (const { q, car } of all) next[q.id] = await fitQuarantineItem(bridge, q, { make: car?.make ?? "", model: car?.model ?? "", year: car?.from }, headAbi, null);
      if (alive) setFits(next);
    })();
    return () => {
      alive = false;
    };
    // all пересоздаётся каждый рендер; следим за составом очереди
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bridge, all.map((e) => e.q.id).join(",")]);

  const statusOf = (q: QuarantineItem, hasCar: boolean): FileStatus =>
    deriveStatus({ damaged: q.damaged, blocked: q.blocked, defender: q.defender, type: q.type, fitLevel: hasCar ? fits[q.id]?.fit.level : undefined, trust: q.sourceUrl === "local" ? "local" : classifyUrl(q.sourceUrl).trust, rating: q.sourceUrl === "local" ? undefined : sourceRatings[classifyUrl(q.sourceUrl).host], manual: fileMarks[q.sha256], name: q.name, hasWarnings: q.warnings.length > 0 }).status;

  const blocked = pending.filter((e) => ["corrupted", "suspicious"].includes(statusOf(e.q, !!e.car)));

  async function act(fn: () => Promise<{ ok: boolean; text: string }> | { ok: boolean; text: string }) {
    const r = await fn();
    setMessage(r);
    setConfirmBulk(false);
    await reload();
  }

  async function removeBlocked() {
    for (const e of blocked) await rejectQuarantine(bridge!, store, e.q, e.car, "Удалён из карантина как повреждённый или подозрительный");
    setMessage({ ok: true, text: `Удалено файлов: ${blocked.length}.` });
    setConfirmBulk(false);
    await reload();
  }

  if (!bridge) {
    return (
      <Screen>
        <H1>Центр проверки</H1>
        <Card>
          <Muted>Центр проверки работает в настольной программе AutoFlash для Windows.</Muted>
        </Card>
      </Screen>
    );
  }

  const card = (e: ReviewEntry, isReturned: boolean) => {
    const { q, car } = e;
    const status = statusOf(q, !!car);
    const fit = fits[q.id];
    const failed = (q.checks ?? []).filter((c) => !c.ok);
    const acceptable = q.type === "apk" || q.type === "json";
    const canAccept = !BLOCKING.includes(status) && !q.blocked && acceptable;
    return (
      <Card key={q.id}>
        <Body style={{ fontWeight: "800" }}>{q.name}</Body>
        <View style={{ flexDirection: "row", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
          <StatusBadge status={status} />
          <Badge text={car ? carLabel(car) : "без привязки к машине"} />
          {isReturned ? <Badge tone="warn" text="на доработке" /> : null}
        </View>
        <Muted>{`Источник: ${q.sourceUrl === "local" ? "файл с компьютера" : classifyUrl(q.sourceUrl).host} · ${(q.size / 1048576).toFixed(1)} МБ`}</Muted>
        {failed.length ? failed.map((c) => <Muted key={c.text}>{`✖ ${c.text}`}</Muted>) : <Muted>Проверки целостности пройдены.</Muted>}
        {!acceptable && !q.blocked ? <Muted>Принять можно приложения (.apk) и пакеты AutoFlash. Этот тип приложение само не использует: оставьте на доработке или отклоните.</Muted> : null}
        {car && fit ? <Muted>{`Для ${carLabel(car)}: ${fit.fit.text}`}</Muted> : null}
        {q.warnings.slice(0, 2).map((w) => (
          <Muted key={w}>{`• ${w}`}</Muted>
        ))}
        <View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap" }}>
          <View style={{ flexGrow: 1 }}>
            <Button title="Принять" disabled={!canAccept} onPress={() => void act(() => acceptQuarantine(bridge, store, q, car))} />
          </View>
          {!isReturned ? (
            <View style={{ flexGrow: 1 }}>
              <Button title="На доработку" kind="ghost" onPress={() => void act(() => returnToRework(store, q, car))} />
            </View>
          ) : null}
          <View style={{ flexGrow: 1 }}>
            <Button title="Отклонить" kind="ghost" onPress={() => void act(() => rejectQuarantine(bridge, store, q, car))} />
          </View>
        </View>
        {car ? <Button title="Открыть подробно" kind="ghost" onPress={() => router.push({ pathname: "/files/item", params: { car: car.id, item: `q:${q.id}` } })} /> : null}
      </Card>
    );
  };

  const decisions = fileLog.filter((f) => f.action === "accepted" || f.action === "rejected" || f.action === "returned").slice(0, 15);

  return (
    <Screen>
      <H1>Центр проверки</H1>
      <Muted>Сюда попадает всё скачанное и добавленное, пока вы не решите: принять, вернуть на доработку или отклонить. Опасные, повреждённые и неподходящие файлы принять нельзя. Ничего не устанавливается само: принятое сначала лежит в библиотеке.</Muted>
      {message ? <Badge tone={message.ok ? "good" : "bad"} text={message.text} /> : null}

      <H2>{`Ждут решения (${pending.length})`}</H2>
      {!loaded ? <Muted>Читаю список…</Muted> : null}
      {loaded && pending.length === 0 ? (
        <Card>
          <Body style={{ fontWeight: "700" }}>Очередь пуста</Body>
          <Muted>Новые файлы появятся здесь после скачивания (в том числе автоматического фонового поиска) или добавления с компьютера.</Muted>
        </Card>
      ) : null}
      {blocked.length > 0 ? (
        <Card tone="bad">
          <Body style={{ fontWeight: "700" }}>{`Повреждённых и подозрительных: ${blocked.length}`}</Body>
          <Muted>Их принять нельзя. Можно удалить сразу все.</Muted>
          {confirmBulk ? (
            <Button title={`Подтвердить: удалить ${blocked.length} (это нельзя отменить)`} kind="danger" onPress={() => void removeBlocked()} />
          ) : (
            <Button title={`Удалить все опасные и повреждённые (${blocked.length})`} kind="ghost" onPress={() => setConfirmBulk(true)} />
          )}
        </Card>
      ) : null}
      {pending.map((e) => card(e, false))}

      {returned.length > 0 ? (
        <>
          <H2>{`На доработке (${returned.length})`}</H2>
          <Muted>Файлы, которые вы вернули. Они лежат в карантине, пока вы не примете или не отклоните их.</Muted>
          {returned.map((e) => card(e, true))}
        </>
      ) : null}

      <H2>Последние решения</H2>
      {decisions.length === 0 ? <Muted>Решений пока нет.</Muted> : null}
      {decisions.map((f) => (
        <Card key={f.id}>
          <View style={{ flexDirection: "row", gap: 6, flexWrap: "wrap" }}>
            <Badge tone={f.action === "accepted" ? "good" : f.action === "rejected" ? "bad" : "warn"} text={ACTION_TEXT[f.action as keyof typeof ACTION_TEXT]} />
            {f.car ? <Badge text={f.car.title} /> : null}
          </View>
          <Body style={{ fontWeight: "700" }}>{f.name}</Body>
          <Muted>{`${new Date(f.at).toLocaleString("ru-RU")}${f.note ? ` · ${f.note}` : ""}`}</Muted>
        </Card>
      ))}
    </Screen>
  );
}
