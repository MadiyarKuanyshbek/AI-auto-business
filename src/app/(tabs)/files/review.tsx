import { router } from "expo-router";
import { useEffect, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { classifyUrl } from "../../../core/finder";
import { deriveStatus, type FileStatus } from "../../../core/fileStatus";
import { carLabel } from "../../../core/shelves";
import { useStore } from "../../../storage/store";
import { desktopBridge, type QuarantineItem } from "../../../transport/desktop";
import { Badge, Body, Button, Card, Field, H1, H2, Muted, Screen, colors } from "../../../ui/kit";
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
  const [filter, setFilter] = useState<"all" | "danger" | "fits" | "unbound">("all");
  const [sort, setSort] = useState<"date" | "status" | "name">("date");
  const [comments, setComments] = useState<Record<string, string>>({});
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

  const RANK: Record<FileStatus, number> = { suspicious: 0, corrupted: 1, incompatible: 2, unverified: 3, modified: 4, verified: 5, official: 6 };
  const visible = (list: ReviewEntry[]) =>
    list
      .filter((e) => {
        const st = statusOf(e.q, !!e.car);
        if (filter === "danger") return ["corrupted", "suspicious", "incompatible"].includes(st);
        if (filter === "fits") return ["official", "verified", "modified"].includes(st);
        if (filter === "unbound") return !e.car;
        return true;
      })
      .sort((a, b) => (sort === "name" ? a.q.name.localeCompare(b.q.name) : sort === "status" ? RANK[statusOf(a.q, !!a.car)] - RANK[statusOf(b.q, !!b.car)] : b.q.at - a.q.at));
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
    const meta = store.data.fileMeta[q.sha256];
    const comment = comments[q.id] ?? "";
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
        {meta ? <Muted>{[meta.version ? `версия ${meta.version}` : null, meta.hardware ? `железо ${meta.hardware}` : null, meta.region ? `регион ${meta.region}` : null].filter(Boolean).join(" · ") || ""}</Muted> : null}
        {meta?.notes ? <Muted>{`Примечание: ${meta.notes}`}</Muted> : null}
        {failed.length ? failed.map((c) => <Muted key={c.text}>{`✖ ${c.text}`}</Muted>) : <Muted>Проверки целостности пройдены.</Muted>}
        {!acceptable && !q.blocked ? <Muted>Принять можно приложения (.apk) и пакеты AutoFlash. Этот тип приложение само не использует: оставьте на доработке или отклоните.</Muted> : null}
        {car && fit ? <Muted>{`Для ${carLabel(car)}: ${fit.fit.text}`}</Muted> : null}
        {q.warnings.slice(0, 2).map((w) => (
          <Muted key={w}>{`• ${w}`}</Muted>
        ))}
        <Field label="Комментарий к решению" value={comment} onChangeText={(t) => setComments((c) => ({ ...c, [q.id]: t }))} placeholder="необязательно: запишется в журнал" />
        <View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap" }}>
          <View style={{ flexGrow: 1 }}>
            <Button title="Принять" disabled={!canAccept} onPress={() => void act(async () => { const r = await acceptQuarantine(bridge, store, q, car); if (comment.trim()) store.addFileLog({ kind: "other", action: "accepted", name: q.name, sha256: q.sha256, carId: car?.id, car: car ? { title: carLabel(car), vin: "" } : undefined, note: `Комментарий: ${comment.trim()}` }); return r; })} />
          </View>
          {!isReturned ? (
            <View style={{ flexGrow: 1 }}>
              <Button title="На доработку" kind="ghost" onPress={() => void act(() => returnToRework(store, q, car, comment.trim() || undefined))} />
            </View>
          ) : null}
          <View style={{ flexGrow: 1 }}>
            <Button title="Отклонить" kind="ghost" onPress={() => void act(() => rejectQuarantine(bridge, store, q, car, comment.trim() ? `Удалён из карантина. Комментарий: ${comment.trim()}` : undefined))} />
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
      {pending.length > 1 ? (
        <View style={{ gap: 6 }}>
          <View style={{ flexDirection: "row", gap: 6, flexWrap: "wrap" }}>
            {([["all", "Все"], ["danger", "Опасные и неподходящие"], ["fits", "Подходящие"], ["unbound", "Без машины"]] as const).map(([k, l]) => (
              <Pressable key={k} testID={`review-filter-${k}`} onPress={() => setFilter(k)} style={{ paddingVertical: 7, paddingHorizontal: 12, borderRadius: 999, backgroundColor: filter === k ? colors.accent : colors.card, borderWidth: 1, borderColor: colors.border }}>
                <Text style={{ color: colors.text, fontWeight: "700", fontSize: 13 }}>{l}</Text>
              </Pressable>
            ))}
          </View>
          <View style={{ flexDirection: "row", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
            <Muted>Порядок:</Muted>
            {([["date", "по дате"], ["status", "по статусу"], ["name", "по имени"]] as const).map(([k, l]) => (
              <Pressable key={k} testID={`review-sort-${k}`} onPress={() => setSort(k)} style={{ paddingVertical: 6, paddingHorizontal: 11, borderRadius: 999, backgroundColor: sort === k ? colors.accent : colors.card, borderWidth: 1, borderColor: colors.border }}>
                <Text style={{ color: colors.text, fontWeight: "700", fontSize: 12 }}>{l}</Text>
              </Pressable>
            ))}
          </View>
        </View>
      ) : null}
      {visible(pending).map((e) => card(e, false))}
      {pending.length > 0 && visible(pending).length === 0 ? <Muted>По этому фильтру файлов нет.</Muted> : null}

      {returned.length > 0 ? (
        <>
          <H2>{`На доработке (${returned.length})`}</H2>
          <Muted>Файлы, которые вы вернули. Они лежат в карантине, пока вы не примете или не отклоните их.</Muted>
          {visible(returned).map((e) => card(e, true))}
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
