import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import { View } from "react-native";
import { ALL_CARS } from "../../../core/cars";
import { THEMES, profileFor } from "../../../core/interfaces";
import { SHELVES, buildShelves, carLabel, connectedEcusFor, type AppLibraryEntry, type ShelfItem } from "../../../core/shelves";
import { classifyUrl } from "../../../core/finder";
import { MANUAL_STATUSES, STATUS_META, deriveStatus, type FileStatus } from "../../../core/fileStatus";
import { StatusBadge, StatusLegend } from "../../../ui/StatusBadge";
import { useSession } from "../../../session";
import { useStore } from "../../../storage/store";
import { desktopBridge, type QuarantineItem } from "../../../transport/desktop";
import { CabinPreview } from "../../../ui/CabinPreview";
import { CarPhotos } from "../../../ui/CarPhotos";
import { loadAppLibrary } from "../../../ui/appLibrary";
import { fitQuarantineItem, type ItemFit } from "../../../ui/quarantineFit";
import { OfflineNote } from "../../../ui/useOnline";
import { Badge, Body, Button, Card, Empty, H1, H2, Muted, Screen } from "../../../ui/kit";

const STATUS_TONE = { ready: "good", demo: "accent", mockup: "warn", guide: "muted", app: "accent" } as const;
const FIT_TONE = { ok: "good", warn: "warn", bad: "bad", unknown: "muted" } as const;
const DEFENDER_TEXT = { clean: "Антивирус: угроз не найдено", threat: "Антивирус: НАЙДЕНА УГРОЗА", unavailable: "Антивирус недоступен", error: "Антивирус не смог проверить", skipped: "Не проверялся" } as const;
const TYPE_TEXT = { apk: "Приложение Android (.apk)", zip: "Архив (.zip)", pdf: "Документ (.pdf)", json: "Текстовый пакет (json / afpkg)", bin: "Тип не определён (возможно, образ прошивки)", exe: "Программа Windows", elf: "Исполняемый файл" } as const;
const mb = (n: number) => `${(n / 1048576).toFixed(1)} МБ`;

/** Страница одного файла: для чего он, что и как будет выглядеть в машине, куда и как ставится. */
export default function ItemPage() {
  const { car: carId, item: itemId } = useLocalSearchParams<{ car: string; item: string }>();
  const car = ALL_CARS.find((c) => c.id === carId);
  const bridge = desktopBridge();
  const { packages, codingPackages, liveScan } = useSession();
  const store = useStore();
  const config = store.data.carConfigs[carId ?? ""];
  const fileMarks = store.data.fileMarks;
  const [library, setLibrary] = useState<AppLibraryEntry[]>([]);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!bridge) return;
    const t = setTimeout(() => void loadAppLibrary(bridge).then(setLibrary).catch(() => undefined), 100);
    return () => clearTimeout(t);
  }, [bridge]);

  const shelves = useMemo(() => (car ? buildShelves(car, { packages, codingPackages, appLibrary: library, config, ecus: connectedEcusFor(car, liveScan), fileMarks }) : null), [car, packages, codingPackages, library, config, liveScan, fileMarks]);
  const item: ShelfItem | undefined = shelves ? Object.values(shelves).flat().find((i) => i.id === itemId) : undefined;

  if (!car) {
    return (
      <Screen>
        <Empty title="Машина не найдена" hint="Вернитесь назад и выберите машину в списке." />
      </Screen>
    );
  }
  if (itemId?.startsWith("q:")) return <QuarantinePage carId={car.id} qid={itemId.slice(2)} />;
  if (!item) {
    return (
      <Screen>
        <Empty title="Файл не найден" hint="Возможно, список изменился. Вернитесь назад." />
      </Screen>
    );
  }

  const label = carLabel(car);
  const theme = item.themeId ? (THEMES.find((t) => t.id === item.themeId) ?? null) : null;
  const shelfInfo = SHELVES.find((s) => s.id === item.shelf)!;

  async function downloadApp() {
    if (!bridge || !item?.libraryAppId) return;
    setBusy(true);
    setMessage(null);
    const r = await bridge.apps.download(item.libraryAppId);
    setBusy(false);
    setMessage(r.ok ? { ok: true, text: r.verified ? "Скачано и проверено по контрольной сумме. Установка: «Приложения и русификация»." : "Скачано. Контрольной суммы у разработчика нет: проверьте источник." } : { ok: false, text: r.error });
    setLibrary(await loadAppLibrary(bridge));
  }

  return (
    <Screen>
      <OfflineNote here="item" />
      <Muted>{`${shelfInfo.icon} ${shelfInfo.title}`}</Muted>
      <H1>{item.title}</H1>
      <View style={{ flexDirection: "row", gap: 6, flexWrap: "wrap" }}>
        <Badge tone={STATUS_TONE[item.status]} text={item.statusText} />
        {item.fileStatus ? <StatusBadge status={item.fileStatus} /> : null}
      </View>
      {item.fileStatus ? <Muted>{STATUS_META[item.fileStatus].meaning}</Muted> : null}
      {item.markKey && !["incompatible", "corrupted", "suspicious"].includes(item.fileStatus ?? "") ? <MarkRow markKey={item.markKey} current={fileMarks[item.markKey]} onMark={(k, v) => store.setFileMark(k, v)} /> : null}

      <Card>
        <H2>Для чего это</H2>
        <Body>{item.forWhat}</Body>
      </Card>

      <Card>
        <H2>Что изменится в машине</H2>
        {item.inCar.map((t) => (
          <Body key={t}>• {t}</Body>
        ))}
      </Card>

      {theme ? (
        <Card>
          <H2>Как это будет выглядеть</H2>
          <CarPhotos make={car.make} model={car.model} />
          <CabinPreview compare profile={profileFor(car, config?.trim ?? "top")} theme={theme} title={`${label}: ${theme.name}`} />
          <Muted>{item.status === "mockup" ? "Анимация показывает, как изменится вид. Настоящего файла для этой модели пока нет: это показ, а не готовый файл." : "Анимация показывает, как изменится вид после установки."}</Muted>
        </Card>
      ) : null}

      <Card>
        <H2>Куда ставится</H2>
        <Body>{item.target}</Body>
      </Card>

      <Card>
        <H2>Как устанавливать</H2>
        {item.how.map((t, i) => (
          <Body key={t}>{`${i + 1}. ${t}`}</Body>
        ))}
      </Card>

      {item.warnings?.length ? (
        <Card tone="warn">
          <H2>На что обратить внимание</H2>
          {item.warnings.map((t) => (
            <Body key={t}>• {t}</Body>
          ))}
        </Card>
      ) : null}

      <Card>
        <H2>Подходит также</H2>
        {item.fitsAlso.length === 0 ? <Muted>Только для этой машины.</Muted> : item.fitsAlso.map((t) => <Body key={t}>• {t}</Body>)}
      </Card>

      {item.sources?.length ? (
        <Card>
          <H2>Где взять</H2>
          {item.sources.map((s) => (
            <View key={s.url} style={{ gap: 4 }}>
              <Body style={{ fontWeight: "700" }}>{s.title}</Body>
              <Muted>{classifyUrl(s.url).host}</Muted>
              {bridge ? <Button title="Открыть в браузере" kind="ghost" onPress={() => void bridge.finder.openUrl(s.url)} /> : null}
            </View>
          ))}
        </Card>
      ) : null}

      {message ? <Badge tone={message.ok ? "good" : "bad"} text={message.text} /> : null}
      {item.libraryAppId && bridge ? <Button title={busy ? "Скачиваю…" : "Скачать и проверить"} disabled={busy} onPress={() => void downloadApp()} /> : null}
      {item.url && bridge ? <Button title="Открыть страницу приложения" kind="ghost" onPress={() => void bridge.finder.openUrl(item.url!)} /> : null}
      {item.status === "app" ? <Button title="Перейти к установке на магнитолу" kind="ghost" onPress={() => router.push("/cars/apps")} /> : null}
      {item.shelf === "firmware" || item.shelf === "coding" || item.shelf === "interface" ? <Button title="Открыть «Блоки автомобиля»" kind="ghost" onPress={() => router.push("/cars")} /> : null}
      {item.shelf === "language" || item.shelf === "headunit" ? <Button title="Открыть «Приложения и русификация»" kind="ghost" onPress={() => router.push("/cars/apps")} /> : null}
    </Screen>
  );
}

/** Скачанный и проверенный файл: все проверки, подходит ли машине, принять или удалить. */
function QuarantinePage({ carId, qid }: { carId: string; qid: string }) {
  const car = ALL_CARS.find((c) => c.id === carId)!;
  const bridge = desktopBridge();
  const store = useStore();
  const { liveScan } = useSession();
  const [it, setIt] = useState<QuarantineItem | null | undefined>(undefined);
  const [fit, setFit] = useState<ItemFit | null>(null);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const label = carLabel(car);
  const headUnits = store.data.headUnits;
  const headAbi = (headUnits.find((h) => liveScan && h.vin === (liveScan.vin ?? "")) ?? headUnits[0])?.props["ro.product.cpu.abi"];

  useEffect(() => {
    if (!bridge) return;
    const t = setTimeout(
      () =>
        void bridge.finder.list().then(async (l) => {
          const found = l.find((x) => x.id === qid) ?? null;
          setIt(found);
          if (found) setFit(await fitQuarantineItem(bridge, found, { make: car.make, model: car.model, year: car.from }, headAbi, liveScan?.ecus ?? null));
        }),
      100,
    );
    return () => clearTimeout(t);
  }, [bridge, qid, car, headAbi, liveScan]);

  if (!bridge || it === undefined) {
    return (
      <Screen>
        <Muted>Читаю сведения о файле…</Muted>
      </Screen>
    );
  }
  if (it === null) {
    return (
      <Screen>
        {message ? <Badge tone={message.ok ? "good" : "bad"} text={message.text} /> : null}
        <Empty title="Готово" hint="Вернитесь назад к списку: файл больше не в карантине." />
      </Screen>
    );
  }
  const q = it;
  const status = deriveStatus({ damaged: q.damaged, blocked: q.blocked, defender: q.defender, type: q.type, fitLevel: fit?.fit.level, trust: q.sourceUrl === "local" ? "local" : classifyUrl(q.sourceUrl).trust, rating: q.sourceUrl === "local" ? undefined : store.data.sourceRatings[classifyUrl(q.sourceUrl).host], manual: store.data.fileMarks[q.sha256], name: q.name, hasWarnings: q.warnings.length > 0 });
  const shelfNote = fit ? SHELVES.find((s) => s.id === (fit.shelf === "apps" ? "apps" : fit.shelf === "other" ? "firmware" : fit.shelf))?.title : undefined;
  const domain = classifyUrl(q.sourceUrl).host;
  const entry = { name: q.name, source: q.sourceUrl, sha256: q.sha256, size: q.size, car: { title: label, vin: "" }, carId: car.id };

  async function accept() {
    const r = await bridge!.finder.accept(q.id);
    if (!r.ok) return setMessage({ ok: false, text: r.error });
    if (r.kind === "apk") {
      store.addFileLog({ ...entry, kind: "apk", action: "accepted", shelf: "apps", note: "Приложение в библиотеке приложений" });
      if (q.sourceUrl !== "local") store.rateSource(domain, store.data.sourceRatings[domain] ?? "good");
      setMessage({ ok: true, text: `Приложение принято и лежит в библиотеке: ${r.dest}. Установить можно в разделе «Приложения и русификация».` });
      setIt(null);
      return;
    }
    let parsed: unknown = null;
    try {
      parsed = JSON.parse(r.text);
    } catch {
      parsed = null;
    }
    const res = parsed ? store.addPackage(parsed) : ({ ok: false, error: "Файл не читается как пакет AutoFlash" } as const);
    if (res.ok) {
      const coding = (parsed as { format?: string }).format === "autoflash-coding";
      store.addFileLog({ ...entry, kind: coding ? "coding" : "firmware", action: "accepted", shelf: coding ? "coding" : "firmware", note: `Пакет в библиотеке: ${res.title}` });
      await bridge!.finder.remove(q.id);
      setMessage({ ok: true, text: `Пакет принят: ${res.title}. Он появился на нужной полке машины.` });
      setIt(null);
    } else setMessage({ ok: false, text: `Пакет не принят: ${res.error}` });
  }

  async function reject() {
    store.addFileLog({ ...entry, kind: "other", action: "rejected", note: "Удалён из карантина" });
    await bridge!.finder.remove(q.id);
    setIt(null);
    setMessage({ ok: true, text: "Файл удалён." });
  }

  const checks = q.checks ?? [];
  return (
    <Screen>
      <Muted>Скачано для автомобиля</Muted>
      <H1>{`${label}: ${q.name}`}</H1>
      <View style={{ flexDirection: "row", gap: 6, flexWrap: "wrap" }}>
        <StatusBadge status={status.status} />
        {shelfNote && fit?.shelf !== "other" ? <Badge text={`Полка: ${shelfNote}`} /> : null}
      </View>
      <Muted>{`${STATUS_META[status.status].meaning} Причина: ${status.reason}`}</Muted>
      {!['incompatible', 'corrupted', 'suspicious'].includes(status.status) ? <MarkRow markKey={q.sha256} current={store.data.fileMarks[q.sha256]} onMark={(k, v) => store.setFileMark(k, v)} /> : null}
      <StatusLegend />
      {message ? <Badge tone={message.ok ? "good" : "bad"} text={message.text} /> : null}

      <Card>
        <H2>Что проверено</H2>
        {checks.length === 0 ? <Muted>Проверки целостности для этого файла не записаны.</Muted> : null}
        {checks.map((c) => (
          <Body key={c.text}>{`${c.ok ? "✓" : "✖"} ${c.text}`}</Body>
        ))}
        <Body>{`${q.defender === "clean" ? "✓" : q.defender === "threat" ? "✖" : "•"} ${DEFENDER_TEXT[q.defender]}`}</Body>
        <Body>{`• Тип по содержимому: ${TYPE_TEXT[q.type]}, ${mb(q.size)}`}</Body>
        <Muted>{`SHA-256: ${q.sha256}`}</Muted>
        <Muted>{`Источник: ${q.sourceUrl === "local" ? "файл с компьютера" : q.sourceUrl}`}</Muted>
        {q.warnings.map((w) => (
          <Muted key={w}>• {w}</Muted>
        ))}
      </Card>

      {fit ? (
        <Card tone={fit.fit.level === "bad" ? "bad" : fit.fit.level === "ok" ? "good" : "warn"}>
          <H2>{`Подходит ли ${label}`}</H2>
          {fit.about ? <Body>{fit.about}</Body> : null}
          <Badge tone={FIT_TONE[fit.fit.level]} text={fit.fit.level === "ok" ? "Подходит" : fit.fit.level === "bad" ? "Не подходит" : fit.fit.level === "warn" ? "Проверьте" : "Пока неизвестно"} />
          <Muted>{fit.fit.text}</Muted>
        </Card>
      ) : null}

      <Card>
        <H2>Что дальше</H2>
        <Body>{q.blocked ? "Принять этот файл нельзя. Удалите его и скачайте другой." : "Если всё проверено, нажмите «Принять»: приложение добавится в библиотеку приложений, пакет прошивки или кодирования встанет на свою полку. Устанавливается файл потом отдельно, со всеми подтверждениями и сохранением оригинала."}</Body>
        <Button title="Принять" disabled={q.blocked || fit?.fit.level === "bad"} onPress={() => void accept()} />
        {q.sourceUrl !== "local" ? (
          <View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap" }}>
            <View style={{ flexGrow: 1 }}>
              <Button title="👍 Источник надёжный" kind="ghost" onPress={() => store.rateSource(domain, "good")} />
            </View>
            <View style={{ flexGrow: 1 }}>
              <Button title="👎 Источник плохой" kind="ghost" onPress={() => store.rateSource(domain, "bad")} />
            </View>
          </View>
        ) : null}
        <Button title="Удалить файл" kind="ghost" onPress={() => void reject()} />
      </Card>
    </Screen>
  );
}

/** Ваша отметка: «Проверен», «Изменённый», «Не подтверждён». Остальные статусы ставят проверки, их вручную не меняют. */
function MarkRow({ markKey, current, onMark }: { markKey: string; current?: FileStatus; onMark: (key: string, v: FileStatus | null) => void }) {
  return (
    <Card>
      <H2>Ваша отметка</H2>
      <Muted>Если вы сами проверили файл, отметьте его. Опасные, повреждённые и неподходящие файлы отметить нельзя.</Muted>
      <View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap" }}>
        {MANUAL_STATUSES.map((st) => (
          <View key={st} style={{ flexGrow: 1 }}>
            <Button title={`${STATUS_META[st].icon} ${STATUS_META[st].label}`} kind={current === st ? "primary" : "ghost"} onPress={() => onMark(markKey, current === st ? null : st)} />
          </View>
        ))}
      </View>
    </Card>
  );
}
