import { useCallback, useEffect, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { STATUS_RU, STATUS_TONE } from "../core/discoveryStatus";
import { useStore } from "../storage/store";
import { desktopBridge, type DiscoveryFilters, type DiscoveryItem, type DiscoveryQueue, type DiscoveryRecord, type DiscoverySource, type DiscoveryBrandRow, type DiscoveryCar, type DiscoveryDownloads, type DiscoveryPlatformInfo, type DiscoveryStatus } from "../transport/desktop";
import { Badge, Body, Button, Card, Field, H2, Muted, Screen, colors } from "./kit";

type Tab = "dash" | "cars" | "queue" | "catalog" | "sources" | "export";
const TABS: { id: Tab; label: string }[] = [
  { id: "dash", label: "Панель" },
  { id: "cars", label: "Машины" },
  { id: "queue", label: "Очередь" },
  { id: "catalog", label: "Каталог" },
  { id: "sources", label: "Источники" },
  { id: "export", label: "Экспорт" },
];

const when = (t: number) => (t ? new Date(t).toLocaleString("ru-RU", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : "—");
const LABEL_TONE: Record<string, "good" | "warn" | "bad" | "muted"> = { BINARY_DOWNLOADED: "good", HASH_MATCHED: "good", ARCHIVE_VALID: "good", METADATA_EXTRACTED: "good", FILE_LINK_FOUND: "warn", SOURCE_ONLY: "muted", DOCUMENTATION_ONLY: "muted", INCOMPATIBLE: "bad", COMPATIBILITY_UNKNOWN: "warn", COMPATIBILITY_CONFIRMED: "good", HASH_CALCULATED: "good", OFFICIAL_SOURCE: "good", COMMUNITY_SOURCE: "muted", CORRUPTED: "bad", DUPLICATE: "muted", DISCOVERED: "muted", MALWARE_SCAN_CLEAN: "good", MALWARE_ISOLATED: "bad", MALWARE_ISOLATED_CLEANED_COPY: "warn", SUSPICIOUS_CONTENT: "warn", MALWARE_NOT_SCANNED: "warn" };
const READY_COLOR: Record<string, string> = { ready: "#22C55E", checking: "#EAB308", link: "#64748B", problem: "#EF4444" };
const READY_TONE: Record<string, "good" | "warn" | "bad" | "muted"> = { ready: "good", checking: "warn", link: "muted", problem: "bad" };
const size = (n: number | null) => (n ? (n >= 1e9 ? `${(n / 1e9).toFixed(2)} ГБ` : n >= 1e6 ? `${(n / 1e6).toFixed(1)} МБ` : `${Math.max(1, Math.round(n / 1e3))} КБ`) : "размер неизвестен");

function Stat({ label, value, tone }: { label: string; value: number | string; tone?: string }) {
  return (
    <View style={{ minWidth: 150, flexGrow: 1, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border, borderRadius: 12, padding: 12 }}>
      <Text style={{ color: tone ?? colors.text, fontSize: 24, fontWeight: "900" }}>{value}</Text>
      <Muted>{label}</Muted>
    </View>
  );
}

/** Firmware Discovery: панель, очередь, каталог найденных файлов, источники и экспорт. Поиск идёт в фоне, независимо от этого окна. */
export function DiscoveryPanel({ initialTab }: { initialTab?: string } = {}) {
  const bridge = desktopBridge();
  const store = useStore();
  const [tab, setTab] = useState<Tab>((["dash", "cars", "queue", "catalog", "sources", "export"].includes(String(initialTab)) ? initialTab : "dash") as Tab);
  const [cars, setCars] = useState<DiscoveryCar[]>([]);
  const [carQ, setCarQ] = useState("");
  const [carOpen, setCarOpen] = useState<string | null>(null);
  const [moreFilters, setMoreFilters] = useState(false);
  const [st, setSt] = useState<DiscoveryStatus | null>(null);
  const [queue, setQueue] = useState<DiscoveryQueue | null>(null);
  const [items, setItems] = useState<{ total: number; items: DiscoveryItem[] } | null>(null);
  const [sources, setSources] = useState<DiscoverySource[]>([]);
  const [brands, setBrands] = useState<DiscoveryBrandRow[]>([]);
  const [dls, setDls] = useState<DiscoveryDownloads | null>(null);
  const [wiz, setWiz] = useState<DiscoveryPlatformInfo | null>(null);
  const [drive, setDrive] = useState("");
  const [dealerCar, setDealerCar] = useState(true);
  const [backupOk, setBackupOk] = useState(false);
  const [filters, setFilters] = useState<DiscoveryFilters>({ kind: "file" });
  const [open, setOpen] = useState<DiscoveryRecord | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [scope, setScope] = useState("");
  const [gh, setGh] = useState("");
  const [exportMake, setExportMake] = useState("");
  const [importText, setImportText] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [now, setNow] = useState(0);

  const refresh = useCallback(async () => {
    if (!bridge) return;
    setNow(Date.now());
    setSt(await bridge.discovery.status());
    if (tab === "dash") {
      setBrands((await bridge.discovery.brands()).rows);
      setDls(await bridge.discovery.downloads());
    }
    if (tab === "cars") setCars((await bridge.discovery.cars(carQ)).cars);
    if (tab === "queue") setQueue(await bridge.discovery.queue());
    if (tab === "catalog") setItems(await bridge.discovery.list(filters));
    if (tab === "sources") setSources((await bridge.discovery.sources()).items);
  }, [bridge, tab, filters, carQ]);

  useEffect(() => {
    const first = setTimeout(() => void refresh(), 0);
    const t = setInterval(() => void refresh(), 5000);
    return () => {
      clearTimeout(first);
      clearInterval(t);
    };
  }, [refresh]);

  // Ключ Brave из «Функций» передаётся поисковому движку (в базе движка он хранится отдельно).
  useEffect(() => {
    if (bridge && store.data.settings.searchKey) void bridge.discovery.settings({ braveKey: store.data.settings.searchKey });
  }, [bridge, store.data.settings.searchKey]);

  if (!bridge) {
    return (
      <Screen>
        <Card>
          <Muted>Firmware Discovery работает в настольной программе AutoFlash для Windows.</Muted>
        </Card>
      </Screen>
    );
  }

  const act = async (name: string, fn: () => Promise<void>) => {
    setBusy(name);
    setMsg(null);
    try {
      await fn();
    } finally {
      setBusy(null);
      void refresh();
    }
  };
  const setF = (patch: Partial<DiscoveryFilters>) => setFilters((f) => ({ ...f, ...patch }));

  const showDetail = async (key: string) => {
    const r = await bridge.discovery.detail(key);
    setOpen(r.ok && r.record ? r.record : null);
    setWiz(null);
    // показать карточку сразу (она ниже списка)
    setTimeout(() => {
      if (typeof document !== "undefined") document.getElementById("disc-detail")?.scrollIntoView({ behavior: "smooth", block: "start" });
    }, 150);
    setBackupOk(false);
    if (r.ok && r.record?.downloaded) {
      const w = await bridge.discovery.platform(key);
      if (w.ok) {
        setWiz(w);
        if (w.drives[0]) setDrive(w.drives[0].letter);
      }
    }
  };

  return (
    <Screen>
      <View testID="discovery-root" style={{ gap: 12 }}>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          {TABS.map((x) => (
            <Pressable key={x.id} testID={`disc-tab-${x.id}`} onPress={() => setTab(x.id)} style={{ paddingVertical: 8, paddingHorizontal: 14, borderRadius: 20, borderWidth: 1, borderColor: tab === x.id ? colors.accent : colors.border, backgroundColor: tab === x.id ? colors.accent : "transparent" }}>
              <Text style={{ color: colors.text, fontWeight: "700" }}>{x.label}</Text>
            </Pressable>
          ))}
        </View>
        {msg ? <Badge tone={msg.ok ? "good" : "bad"} text={msg.text} /> : null}

        {tab === "dash" && st ? (
          <>
            <Card>
              <H2>Загрузки прошивок</H2>
              <Muted>Очередь сохраняется: после закрытия программы или выключения компьютера загрузка продолжится с места обрыва. Скачиваются только бесплатные публичные файлы; платные сторонние прошивки остаются ссылками.</Muted>
              <Muted>{`В очереди: ${dls?.queued ?? 0} · качается сейчас: ${dls?.active.length ?? 0} · не удалось: ${dls?.failed.length ?? 0}`}</Muted>
              {dls?.lab ? <Muted>{`Лаборатория разбирает: ${dls.lab.fileName} (${dls.lab.stage})`}</Muted> : null}
              {(dls?.active ?? []).map((a) => <Muted key={a.key}>{`↓ ${a.brand ?? ""} ${a.fileName ?? ""}: ${a.progress ? (a.progress.stage === "analyze" ? "анализ" : a.progress.stage === "test" ? "проверка архива" : a.progress.stage === "antivirus" ? "проверка антивирусом" : a.progress.stage === "extract" ? "сборка томов" : `${a.progress.total ? Math.round((a.progress.done / a.progress.total) * 100) : 0}%`) : "подготовка"}`}</Muted>)}
              {(dls?.waiting ?? []).slice(0, 8).map((w) => <Muted key={w.key}>{`· ${w.brand ?? ""} ${w.fileName ?? ""} (${size(w.size ?? null)})${w.lastError ? ` — повтор: ${w.lastError}` : ""}`}</Muted>)}
              <View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap" }}>
                <View style={{ flexGrow: 1 }}>
                  <Button testID="disc-dl-free" title="Скачать все бесплатные прошивки из каталога" loading={busy === "dlq"} onPress={() => void act("dlq", async () => {
                    const r = await bridge.discovery.enqueueDownloads({ scope: "free" });
                    setMsg({ ok: true, text: `В очередь добавлено файлов: ${r.added}. Загрузка идёт в фоне.` });
                  })} />
                </View>
                <View style={{ flexGrow: 1 }}>
                  <Button testID="disc-move-archive" title="Перенести архив прошивок на другой диск" kind="ghost" loading={busy === "arch"} onPress={() => void act("arch", async () => {
                    const r = await bridge.discovery.moveArchive();
                    setMsg(r.ok ? { ok: true, text: `Архив перенесён в ${r.root}: ${(r.moved ?? []).join(", ")}` } : { ok: false, text: r.error ?? "Не удалось перенести" });
                  })} />
                </View>
                {dls?.queued ? (
                  <View style={{ flexGrow: 1 }}>
                    <Button title="Очистить очередь (текущие загрузки докачаются)" kind="ghost" onPress={() => void act("dlc", async () => void (await bridge.discovery.clearDownloads()))} />
                  </View>
                ) : null}
              </View>
            </Card>
            <Card>
              <H2>Марки: что найдено и скачано</H2>
              <Muted>Реальные числа из каталога. «SHA-256 совпал» — собственная контрольная сумма совпала с независимо опубликованной. Совместимость с машиной не подтверждается автоматически.</Muted>
              <View testID="disc-brands" style={{ gap: 2 }}>
                <View style={{ flexDirection: "row", gap: 6 }}>
                  {["Марка", "Моделей", "Источников", "Файлов", "Скачано", "SHA-256 совпал", "Архив цел", "Задач в очереди"].map((h, i) => <Text key={h} style={{ flex: i === 0 ? 2 : 1, color: colors.muted, fontWeight: "700", fontSize: 12 }}>{h}</Text>)}
                </View>
                {brands.map((b) => (
                  <View key={b.brand} style={{ flexDirection: "row", gap: 6, paddingVertical: 4, borderTopWidth: 1, borderColor: colors.border }}>
                    <Text style={{ flex: 2, color: colors.text, fontWeight: "700" }}>{`${b.brand}${b.zh ? ` ${b.zh}` : ""}`}</Text>
                    {[b.modelsInRegistry, b.sources, b.filesFound, b.downloaded, b.hashMatched, b.archiveValid, b.pending].map((v, i) => <Text key={i} style={{ flex: 1, color: i >= 3 && i <= 5 && v > 0 ? colors.good ?? colors.text : colors.text }}>{String(v)}</Text>)}
                  </View>
                ))}
              </View>
            </Card>
            <Card>
              <H2>Поиск прошивок</H2>
              <Muted>Поиск идёт в фоне постоянно: неудачные запросы повторяются с задержкой, исчерпанные модели перепроверяются через 7, 14 и 30 дней. После перезапуска программы очередь продолжается. «Не найдено» означает только то, что публичного файла пока не нашли, а не что его нигде нет.</Muted>
              <View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
                <Badge tone={st.enabled && !st.paused ? "good" : "warn"} text={!st.enabled ? "Остановлен" : st.paused ? "На паузе" : st.tasksRunning ? "Идёт поиск" : "Ожидает задач"} />
                <Badge tone={st.online ? "good" : "bad"} text={st.online ? "Интернет есть" : "Нет интернета"} />
              </View>
              <View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap" }}>
                {!st.enabled ? (
                  <View style={{ flexGrow: 1 }}>
                    <Button testID="disc-start" title="Запустить поиск (сначала китайские марки)" loading={busy === "start"} onPress={() => void act("start", async () => void (await bridge.discovery.setEnabled(true)))} />
                  </View>
                ) : (
                  <>
                    <View style={{ flexGrow: 1 }}>
                      <Button testID="disc-pause" title={st.paused ? "Возобновить" : "Пауза"} kind="ghost" onPress={() => void act("pause", async () => void (await bridge.discovery.pause(!st.paused)))} />
                    </View>
                    <View style={{ flexGrow: 1 }}>
                      <Button testID="disc-stop" title="Остановить" kind="ghost" onPress={() => void act("stop", async () => void (await bridge.discovery.setEnabled(false)))} />
                    </View>
                  </>
                )}
              </View>
            </Card>

            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
              <Stat label="Марок в реестре" value={st.makesInRegistry} />
              <Stat label="Моделей в реестре" value={st.modelsInRegistry} />
              <Stat label="Моделей в поиске" value={st.modelsEnrolled} />
              <Stat label="Файлов найдено" value={st.filesFound} />
              <Stat label="Файлов скачано" value={st.filesDownloaded} />
              <Stat label="Проверено (SHA-256)" value={st.filesVerified} tone={colors.good} />
              <Stat label="Ждут вашей проверки" value={st.filesAwaiting} tone={colors.warn} />
              <Stat label="Задач выполняется" value={st.tasksRunning} />
              <Stat label="Задач в очереди" value={st.tasksPending} />
              <Stat label="Ждут повторного поиска" value={st.modelsAwaitingRecheck} />
              <Stat label="Только инструкции" value={st.docsOnly} />
              <Stat label="Только источники" value={st.sourcesOnly} />
            </View>

            <Card>
              <H2>Что искать</H2>
              <Muted>Марки добавляются в очередь целиком (все модели) или по названию.</Muted>
              <View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap" }}>
                <View style={{ flexGrow: 1 }}>
                  <Button testID="disc-enroll-china" title="Все китайские марки" kind="ghost" onPress={() => void act("china", async () => setMsg({ ok: true, text: `Добавлено моделей: ${(await bridge.discovery.enroll("china")).added ?? 0}` }))} />
                </View>
                <View style={{ flexGrow: 1 }}>
                  <Button testID="disc-enroll-all" title="Все марки каталога" kind="ghost" onPress={() => void act("all", async () => setMsg({ ok: true, text: `Добавлено моделей: ${(await bridge.discovery.enroll("all")).added ?? 0}` }))} />
                </View>
              </View>
              <Field label="Марка или модель (например GAC или Hyundai)" value={scope} onChangeText={setScope} autoCapitalize="none" testID="disc-scope" />
              <Button testID="disc-enroll-one" title="Добавить в поиск" kind="ghost" disabled={!scope.trim()} onPress={() => void act("one", async () => {
                const r = await bridge.discovery.enroll(scope.trim());
                setMsg(r.ok ? { ok: true, text: `Добавлено моделей: ${r.added ?? 0}` } : { ok: false, text: r.error ?? "Не найдено" });
                setScope("");
              })} />
            </Card>

            <Card>
              <H2>Поставщики поиска</H2>
              {st.providers.map((p) => (
                <View key={p.id} style={{ gap: 2, paddingVertical: 4 }}>
                  <View style={{ flexDirection: "row", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                    <Body style={{ fontWeight: "700" }}>{p.id === "ddg" ? "DuckDuckGo (веб-поиск)" : p.id === "brave" ? "Brave Search API" : "GitHub (репозитории и релизы)"}</Body>
                    <Badge tone={p.needs ? "warn" : p.backoffUntil ? "bad" : "good"} text={p.needs ? "не подключён" : p.backoffUntil ? "пауза после ошибки" : "работает"} />
                  </View>
                  <Muted>{`Успешных запросов: ${p.ok}, ошибок: ${p.errors}${p.needs ? `. ${p.needs}: добавьте в «Функции» → Запасной поиск` : ""}${p.id === "github" && !p.authorized ? ". Без токена лимит GitHub мал (10 запросов в минуту)" : ""}${p.lastError ? `. Последняя ошибка: ${p.lastError}` : ""}`}</Muted>
                </View>
              ))}
              <Field label="GitHub token (необязательно, повышает лимит)" value={gh} onChangeText={setGh} autoCapitalize="none" secureTextEntry testID="disc-gh" />
              <Button title="Сохранить токен" kind="ghost" disabled={!gh.trim()} onPress={() => void act("gh", async () => {
                await bridge.discovery.settings({ githubToken: gh });
                setGh("");
                setMsg({ ok: true, text: "Токен сохранён" });
              })} />
              <Muted>Поиск соблюдает robots.txt и лимиты частоты, не обходит CAPTCHA, авторизацию и платный доступ.</Muted>
            </Card>

            <Card>
              <H2>Настройки</H2>
              <Button testID="disc-autodl" title={st.settings.autoDownloadOfficial ? `Автоскачивание из официальных источников: включено (до ${st.settings.maxAutoMb} МБ)` : "Автоскачивание из официальных источников: выключено"} kind="ghost" onPress={() => void act("autodl", async () => void (await bridge.discovery.settings({ autoDownloadOfficial: !st.settings.autoDownloadOfficial })))} />
              <Button testID="disc-autostart" title={st.settings.openAtLogin ? "Запускать AutoFlash при входе в Windows: включено" : "Запускать AutoFlash при входе в Windows: выключено"} kind="ghost" onPress={() => void act("login", async () => void (await bridge.discovery.settings({ openAtLogin: !st.settings.openAtLogin })))} />
              <Muted>Файлы из сообществ, форумов и файлообменников сами не скачиваются: вы решаете в каталоге кнопкой «Скачать и проверить». Всё скачанное попадает в «Центр проверки». Запись в автомобиль не выполняется.</Muted>
            </Card>
          </>
        ) : null}

        {tab === "queue" && queue ? (
          <>
            <Card>
              <H2>{`Выполняется (${queue.running.length})`}</H2>
              {queue.running.length ? queue.running.map((r) => <Muted key={`${r.carId}${r.strategy}`}>{`${r.make} ${r.model} · ${r.strategy} · ${r.provider}: «${r.query}»`}</Muted>) : <Muted>Сейчас задач нет.</Muted>}
              <View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap" }}>
                <View style={{ flexGrow: 1 }}>
                  <Button testID="disc-queue-pause" title={st?.paused ? "Возобновить" : "Пауза"} kind="ghost" onPress={() => void act("pause", async () => void (await bridge.discovery.pause(!st?.paused)))} />
                </View>
                <View style={{ flexGrow: 1 }}>
                  <Button testID="disc-retry-errors" title="Повторить ошибочные" kind="ghost" onPress={() => void act("retry", async () => setMsg({ ok: true, text: `Поставлено на повтор: ${(await bridge.discovery.retry({ errors: true })).retried}` }))} />
                </View>
              </View>
            </Card>
            <Card>
              <H2>{`Ожидают (${st?.tasksPending ?? 0}), ближайшие`}</H2>
              {queue.pending.slice(0, 15).map((r) => <Muted key={`${r.carId}${r.strategy}`}>{`${r.make} ${r.model} · ${r.strategy}${r.attempts ? ` · повторов: ${r.attempts}` : ""}${r.nextAt > now ? ` · не раньше ${when(r.nextAt)}` : ""}`}</Muted>)}
              {!queue.pending.length ? <Muted>Очередь пуста: добавьте марки на вкладке «Панель».</Muted> : null}
            </Card>
            <Card>
              <H2>{`Повторные попытки (${queue.retries.length})`}</H2>
              {queue.retries.slice(0, 10).map((r) => <Muted key={`${r.carId}${r.strategy}`}>{`${r.make} ${r.model} · ${r.strategy}: попыток ${r.attempts}, следующая ${when(r.nextAt)}`}</Muted>)}
              {!queue.retries.length ? <Muted>Нет.</Muted> : null}
            </Card>
            <Card>
              <H2>{`Ошибки (${queue.errors.length})`}</H2>
              {queue.errors.slice(0, 10).map((r, i) => <Muted key={i}>{`${when(r.at)} · ${r.make} ${r.model} · ${r.strategy} · ${r.provider}: ${r.error}`}</Muted>)}
              {!queue.errors.length ? <Muted>Нет.</Muted> : null}
            </Card>
            <Card>
              <H2>{`Завершённые (последние ${queue.done.length})`}</H2>
              {queue.done.slice(0, 15).map((r, i) => <Muted key={i}>{`${when(r.at)} · ${r.make} ${r.model} · ${r.strategy}: найдено ${r.found ?? 0} из ${r.total ?? 0}`}</Muted>)}
              {!queue.done.length ? <Muted>Пока нет.</Muted> : null}
            </Card>
            <Card>
              <H2>{`Стратегии исчерпаны (${queue.exhausted.length})`}</H2>
              <Muted>Эти модели не удаляются: они проверяются повторно по расписанию.</Muted>
              {queue.exhausted.slice(0, 15).map((r) => (
                <View key={r.carId} style={{ flexDirection: "row", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                  <Muted>{`${r.make} ${r.model}`}</Muted>
                  <Badge tone={r.noPublicFile ? "muted" : "good"} text={r.noPublicFile ? "NO_PUBLIC_FILE_FOUND" : "есть кандидаты"} />
                  <Muted>{`повтор ${when(r.recheckAt)}`}</Muted>
                  <Button title="Повторить сейчас" kind="ghost" onPress={() => void act("r", async () => void (await bridge.discovery.retry({ carId: r.carId })))} />
                </View>
              ))}
            </Card>
            <Card>
              <H2>Журнал стратегий</H2>
              {queue.log.slice(0, 25).map((l, i) => <Muted key={i}>{`${when(l.at)} ${l.text}`}</Muted>)}
            </Card>
          </>
        ) : null}

        {tab === "catalog" || tab === "cars" ? (
          <>
            {tab === "cars" ? (
              <Card>
                <H2>Прошивки по машинам</H2>
                <Muted>Зелёным — готовые прошивки (скачаны, контрольная сумма и архив в порядке, вирусов нет, содержимое разобрано). Жёлтым — ещё проверяются, серым — пока только ссылка, красным — проблема. Нажмите на машину, затем на прошивку: откроется что внутри и мастер установки.</Muted>
                <Field label="Поиск машины (марка или модель)" value={carQ} onChangeText={setCarQ} autoCapitalize="none" testID="disc-car-search" />
              </Card>
            ) : null}
            {tab === "cars" ? cars.map((c) => {
              const id = `${c.brand}|${c.model}`;
              const isOpen = carOpen === id;
              const row = (r: DiscoveryItem) => (
                <Pressable key={r.key} testID="disc-car-item" onPress={() => void showDetail(r.key)} style={{ borderLeftWidth: 5, borderLeftColor: READY_COLOR[r.readiness?.level ?? "link"], backgroundColor: colors.cardAlt ?? colors.card, borderRadius: 10, padding: 10, gap: 3 }}>
                  <View style={{ flexDirection: "row", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
                    <Badge tone={READY_TONE[r.readiness?.level ?? "link"]} text={r.readiness?.label ?? "—"} />
                    <Text style={{ color: colors.text, fontWeight: "800" }}>{r.purpose}</Text>
                  </View>
                  <Muted>{`${r.fileName}${r.softwareVersion ? ` · версия ${r.softwareVersion}` : ""} · ${size(r.fileSize)}`}</Muted>
                  {r.tags?.length ? <Muted>{r.tags.filter((t) => /CarPlay|Android Auto|HiCar|установщик|Яндекс/.test(t)).join(" · ")}</Muted> : null}
                </Pressable>
              );
              return (
                <View key={id} style={{ backgroundColor: colors.card, borderWidth: 1, borderColor: c.ready ? READY_COLOR.ready : colors.border, borderRadius: 12, padding: 12, gap: 8 }}>
                  <Pressable testID="disc-car" onPress={() => setCarOpen(isOpen ? null : id)} style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
                    <Text style={{ fontSize: 20 }}>🚗</Text>
                    <View style={{ flex: 1 }}>
                      <Text style={{ color: colors.text, fontWeight: "800", fontSize: 16 }}>{`${c.brand} ${c.model}`}</Text>
                      <Muted>{`Готовых: ${c.ready} из ${c.total} · заводских ${c.factory.length}, изменённых ${c.modified.length}`}</Muted>
                    </View>
                    <Badge tone={c.ready ? "good" : "muted"} text={c.ready ? "Есть готовые" : "Пока не готово"} />
                  </Pressable>
                  {isOpen ? (
                    <View style={{ gap: 8 }}>
                      <Body style={{ fontWeight: "800" }}>Заводские (стандартные) прошивки</Body>
                      {c.factory.length ? c.factory.map(row) : <Muted>Нет</Muted>}
                      <Body style={{ fontWeight: "800" }}>Изменённые прошивки (не для машин на гарантии)</Body>
                      {c.modified.length ? c.modified.map(row) : <Muted>Нет</Muted>}
                    </View>
                  ) : null}
                </View>
              );
            }) : null}
            {tab === "catalog" ? (
            <Card>
              <H2>Каталог найденного</H2>
              <View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap" }}>
                {([["file", "Только файлы"], ["doc", "Инструкции и источники"], ["all", "Всё"]] as const).map(([k, label]) => (
                  <Pressable key={k} testID={`disc-kind-${k}`} onPress={() => setF({ kind: k })} style={{ paddingVertical: 6, paddingHorizontal: 12, borderRadius: 16, borderWidth: 1, borderColor: filters.kind === k ? colors.accent : colors.border, backgroundColor: filters.kind === k ? colors.accent : "transparent" }}>
                    <Text style={{ color: colors.text, fontWeight: "700" }}>{label}</Text>
                  </Pressable>
                ))}
              </View>
              <Field label="Марка" value={filters.make ?? ""} onChangeText={(v) => setF({ make: v })} autoCapitalize="none" testID="disc-f-make" />
              <Field label="Модель" value={filters.model ?? ""} onChangeText={(v) => setF({ model: v })} autoCapitalize="none" />
              <Button testID="disc-more-filters" title={moreFilters ? "Скрыть остальные фильтры" : "Ещё фильтры: год, регион, тип, версия, формат, статус"} kind="ghost" onPress={() => setMoreFilters((v) => !v)} />
              {moreFilters ? (
                <>
              <Field label="Год" value={filters.year ?? ""} onChangeText={(v) => setF({ year: v })} />
              <Field label="Регион" value={filters.region ?? ""} onChangeText={(v) => setF({ region: v })} autoCapitalize="none" />
              <Field label="Тип (например Head Unit / IVI OS, Maps)" value={filters.type ?? ""} onChangeText={(v) => setF({ type: v })} autoCapitalize="none" />
              <Field label="Версия" value={filters.version ?? ""} onChangeText={(v) => setF({ version: v })} autoCapitalize="none" />
              <Field label="Формат (zip, apk, bin…)" value={filters.format ?? ""} onChangeText={(v) => setF({ format: v })} autoCapitalize="none" />
              <Field label="Статус (например DOWNLOAD_AVAILABLE, METADATA_VERIFIED)" value={filters.status ?? ""} onChangeText={(v) => setF({ status: v })} autoCapitalize="none" />
                </>
              ) : null}
              <Button title={filters.available ? "Показаны только доступные для загрузки" : "Только доступные для загрузки"} kind="ghost" onPress={() => setF({ available: !filters.available })} />
              <Muted>{`Найдено записей: ${items?.total ?? 0}. Сверху готовые прошивки, затем проверяемые, ссылки и проблемные.`}</Muted>
            </Card>
            ) : null}
            {tab === "catalog" ? items?.items.map((r) => (
              <Pressable key={r.key} testID="disc-row" onPress={() => void showDetail(r.key)} style={{ backgroundColor: colors.card, borderWidth: 1, borderLeftWidth: 5, borderLeftColor: READY_COLOR[r.readiness?.level ?? "link"], borderColor: open?.key === r.key ? colors.accent : colors.border, borderRadius: 12, padding: 12, gap: 4 }}>
                <View style={{ flexDirection: "row", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
                  <Badge tone={READY_TONE[r.readiness?.level ?? "link"]} text={r.readiness?.label ?? "—"} />
                  <Body style={{ fontWeight: "800" }}>{r.fileName || r.firmwareName}</Body>
                </View>
                {r.purpose ? <Muted>{`${r.purpose}${r.warranty === "modified" ? " · изменённая" : r.warranty === "official" ? " · заводская" : ""}`}</Muted> : null}
                <Muted>{`${r.brand} ${r.model}${r.year ? ` · ${r.year}` : ""} · ${r.firmwareType}${r.softwareVersion ? ` · версия ${r.softwareVersion}` : ""} · ${size(r.fileSize)}`}</Muted>
                <View style={{ flexDirection: "row", gap: 6, flexWrap: "wrap" }}>
                  <Badge tone={STATUS_TONE[r.status] ?? "muted"} text={STATUS_RU[r.status] ?? r.status} />
                  {r.flags.filter((f) => f !== r.status).map((f) => <Badge key={f} tone={STATUS_TONE[f] ?? "muted"} text={STATUS_RU[f] ?? f} />)}
                </View>
                <View style={{ flexDirection: "row", gap: 6, flexWrap: "wrap" }}>
                  {(r.labels ?? []).map((l) => <Badge key={l} tone={LABEL_TONE[l] ?? "muted"} text={l} />)}
                </View>
                {r.tags?.length ? (
                  <View style={{ flexDirection: "row", gap: 6, flexWrap: "wrap" }}>
                    {r.tags.map((t) => <Badge key={t} tone={/Нет CarPlay|vbmeta/.test(t) ? "warn" : /Есть|test-keys/.test(t) ? "good" : "muted"} text={t} />)}
                  </View>
                ) : null}
                {r.progress ? <Muted>{`Загрузка: ${r.progress.stage === "analyze" ? "анализ" : r.progress.stage === "extract" ? "сборка томов" : "скачивание"} ${r.progress.total ? Math.round((r.progress.done / r.progress.total) * 100) : 0}%`}</Muted> : null}
                {r.policy === "paid" ? <Muted>Платная сторонняя прошивка: только ссылка, программа её не скачивает.</Muted> : null}
                {r.lastError ? <Muted>{`Последняя ошибка: ${r.lastError}`}</Muted> : null}
                <Muted>{`Источник: ${r.sourceDomain}`}</Muted>
              </Pressable>
            )) : null}
            {open ? (
              <Card>
                <View nativeID="disc-detail" />
                <H2>Карточка файла</H2>
                <Body style={{ fontWeight: "800" }}>{(open.fileName as string) || open.firmwareName}</Body>
                <Badge tone={STATUS_TONE[open.status] ?? "muted"} text={`${open.status}: ${open.statusText ?? ""}`} />
                <Muted>{`Страница источника: ${open.sourceUrl}`}</Muted>
                <Muted>{`Прямая ссылка: ${open.directUrl ?? "нет"}`}</Muted>
                <Muted>{`Размер: ${size(open.fileSize)} · формат: ${open.fileFormat ?? "—"} · версия: ${open.softwareVersion ?? "не определена"}`}</Muted>
                <Muted>{`SHA-256 (вычислен программой): ${(open.sha256 as string | null) ?? "файл не скачан"}`}</Muted>
                <Muted>{`SHA-256 (опубликован независимо): ${((open.publishedSha256 as string[] | undefined) ?? []).join(", ") || "нет"}${open.hashMatched ? " · СОВПАЛ" : ((open.publishedSha256 as string[] | undefined) ?? []).length && open.downloaded ? " · НЕ СОВПАЛ" : ""}`}</Muted>
                <Muted>{`Метки: ${(open.labels ?? []).join(", ")}`}</Muted>
                {open.readiness ? <Badge tone={READY_TONE[open.readiness.level]} text={`${open.readiness.label}${open.purpose ? ` · ${open.purpose}` : ""}`} /> : null}
                {(() => {
                  const listing = ((open.report as { archive?: { listing?: string[]; entries?: number } } | null)?.archive?.listing ?? []).filter((x) => !/[\\/]$/.test(x));
                  return listing.length ? (
                    <View testID="disc-files-inside" style={{ gap: 2 }}>
                      <Body style={{ fontWeight: "700" }}>{`Файлы внутри (${listing.length}${listing.length >= 400 ? "+" : ""}): что будет записано в блок`}</Body>
                      {listing.slice(0, 40).map((x) => <Text key={x} style={{ color: colors.muted, fontFamily: "monospace", fontSize: 12 }}>{x}</Text>)}
                      {listing.length > 40 ? <Muted>{`…и ещё ${listing.length - 40}`}</Muted> : null}
                    </View>
                  ) : null;
                })()}
                {open.lab ? (() => {
                  const lab = open.lab as { summary: Record<string, unknown>; tags: string[]; apps: string[]; partitions: { name: string; size: number }[] | null; images: { name: string; type: string; files: number; apps: number }[]; notes: string[] };
                  const s = lab.summary;
                  return (
                    <View testID="disc-lab" style={{ gap: 4, paddingTop: 6 }}>
                      <Body style={{ fontWeight: "800" }}>Паспорт прошивки (лаборатория)</Body>
                      <Muted>{`Android ${s.android ?? "?"} · поставщик ГУ: ${s.supplier ?? "не указан"} · модель: ${s.model ?? "—"} · платформа: ${s.platform ?? "—"}`}</Muted>
                      <Muted>{`Сборка: ${s.buildId ?? "—"} · тип: ${s.buildType ?? "—"} · подпись: ${s.signing ?? "—"}`}</Muted>
                      <Muted>{`Разделы: ${lab.partitions ? lab.partitions.map((x) => x.name).join(", ") : lab.images.map((i) => i.name).join(", ")}`}</Muted>
                      <Muted>{`Системных приложений: ${lab.apps.length}: ${lab.apps.slice(0, 60).join(", ")}${lab.apps.length > 60 ? "…" : ""}`}</Muted>
                      <View style={{ flexDirection: "row", gap: 6, flexWrap: "wrap" }}>{lab.tags.map((t) => <Badge key={t} tone={/Нет CarPlay|vbmeta/.test(t) ? "warn" : /Есть|test-keys/.test(t) ? "good" : "muted"} text={t} />)}</View>
                      {lab.notes.length ? <Muted>{lab.notes.join("; ")}</Muted> : null}
                    </View>
                  );
                })() : null}
                <Muted>{`Платформа: ${(open.platform as string | null) ?? "не указана"} · чипсет: ${(open.chipset as string | null) ?? "не определён"} · модель магнитолы: ${(open.headUnitModel as string | null) ?? "не определена"}`}</Muted>
                <Muted>{`Подпись: ${(open.signatureStatus as string | null) ?? "не проверялась"} · архив: ${(open.archiveValidation as string | null) ?? "не проверялся"}`}</Muted>
                <Muted>{`Совместимость: ${open.flags.includes("COMPATIBILITY_CONFIRMED") ? "подтверждена документально" : "неизвестна (открывшийся архив не значит, что файл подходит машине)"}`}</Muted>
                {open.report ? <Muted>{`Анализ: ${(open.report as { formatLabel?: string }).formatLabel}; записей в архиве: ${(open.report as { archive?: { entries?: number } }).archive?.entries ?? 0}; предупреждения: ${((open.report as { warnings?: string[] }).warnings ?? []).join("; ") || "нет"}; проблемы: ${((open.report as { archive?: { problems?: string[] } }).archive?.problems ?? []).join("; ") || "нет"}`}</Muted> : null}
                <Body style={{ fontWeight: "700" }}>История проверок</Body>
                {open.searchHistory.slice(-6).map((h, i) => <Muted key={i}>{`${when(h.at)} · ${h.provider} · ${h.strategy}: ${h.query}`}</Muted>)}
                <View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap" }}>
                  {open.directUrl && !open.downloaded && open.policy !== "paid" && (open.probe as { available?: boolean } | null)?.available ? (
                    <View style={{ flexGrow: 1 }}>
                      <Button testID="disc-download" title="Скачать и проверить" loading={busy === "dl"} onPress={() => void act("dl", async () => {
                        const r = await bridge.discovery.download(open.key);
                        setMsg(r.ok ? { ok: true, text: `Файл скачан и проверен: ${STATUS_RU[r.status ?? ""] ?? r.status}. Он также в «Центре проверки».` } : { ok: false, text: r.error ?? "Не удалось скачать" });
                        await showDetail(open.key);
                      })} />
                    </View>
                  ) : null}
                  <View style={{ flexGrow: 1 }}>
                    <Button title="Открыть источник" kind="ghost" onPress={() => void bridge.finder.openUrl(open.sourceUrl)} />
                  </View>
                  {!open.downloaded && (open.package as { type?: string } | undefined)?.type ? (
                    <View style={{ flexGrow: 1 }}>
                      {(open.package as { type?: string }).type === "manual" ? <Button title="Открыть страницу скачивания" kind="ghost" onPress={() => void bridge.finder.openUrl(open.directUrl ?? open.sourceUrl)} /> : null}
                      <Button testID="disc-import-local" title="Добавить скачанный файл (проверка как при загрузке)" kind="ghost" loading={busy === "imp"} onPress={() => void act("imp", async () => {
                        const r = await bridge.discovery.importLocal(open.key);
                        setMsg(r.ok ? { ok: true, text: "Файл добавлен и проверен" } : { ok: false, text: r.error ?? "Не удалось" });
                        await showDetail(open.key);
                      })} />
                    </View>
                  ) : null}
                </View>
                {wiz?.platform ? (
                  <View testID="disc-wizard" style={{ gap: 6, paddingTop: 8, borderTopWidth: 1, borderColor: colors.border }}>
                    <Body style={{ fontWeight: "800" }}>Мастер установки</Body>
                    <Muted>{wiz.platform.name}</Muted>
                    <Badge tone={wiz.warranty === "official" ? "good" : wiz.warranty === "modified" ? "bad" : "warn"} text={wiz.warranty === "official" ? "Заводская/дилерская прошивка: допустима для машин на гарантии" : wiz.warranty === "modified" ? "Изменённая прошивка: не для машин на гарантии" : "Происхождение не установлено: не для машин на гарантии"} />
                    <Muted>{`Флешка: ${wiz.platform.fs.join(" или ")}${wiz.platform.sizeGb ? `, ${wiz.platform.sizeGb[0]}–${wiz.platform.sizeGb[1]} ГБ` : ""} · машина: ${wiz.platform.engine} · время: ${wiz.platform.duration}`}</Muted>
                    {wiz.platform.steps.map((s, i) => <Muted key={i}>{`${i + 1}. ${s}`}</Muted>)}
                    <Body style={{ fontWeight: "700" }}>Проверить до установки</Body>
                    {wiz.platform.checks.map((s, i) => <Muted key={i}>{`• ${s}`}</Muted>)}
                    <Muted>{`Гарантия: ${wiz.platform.warranty}`}</Muted>
                    <Muted>{`Источник инструкции: ${wiz.platform.source}`}</Muted>
                    <Body style={{ fontWeight: "700" }}>Подготовить флешку</Body>
                    {wiz.drives.length ? (
                      <View style={{ flexDirection: "row", gap: 6, flexWrap: "wrap" }}>
                        {wiz.drives.map((d) => (
                          <Pressable key={d.letter} testID={`disc-drive-${d.letter}`} onPress={() => setDrive(d.letter)} style={{ paddingVertical: 6, paddingHorizontal: 10, borderRadius: 10, borderWidth: 1, borderColor: drive === d.letter ? colors.accent : colors.border }}>
                            <Text style={{ color: colors.text }}>{`${d.letter} ${d.label || ""} · ${d.fs} · ${(d.size / 1e9).toFixed(0)} ГБ (свободно ${(d.free / 1e9).toFixed(1)})`}</Text>
                          </Pressable>
                        ))}
                      </View>
                    ) : <Muted>Флешка не найдена: вставьте её и откройте карточку заново.</Muted>}
                    <Pressable testID="disc-dealer" onPress={() => setDealerCar((v) => !v)}><Text style={{ color: colors.text }}>{`${dealerCar ? "☑" : "☐"} Машина на гарантии у дилера (разрешить только заводские прошивки)`}</Text></Pressable>
                    <Pressable testID="disc-backup-ok" onPress={() => setBackupOk((v) => !v)}><Text style={{ color: colors.text }}>{`${backupOk ? "☑" : "☐"} Текущая версия ПО блока записана/сфотографирована (для возврата к ней)`}</Text></Pressable>
                    <Button testID="disc-consent" title="Сформировать согласие клиента (для печати)" kind="ghost" onPress={() => void act("consent", async () => {
                      const r = await bridge.discovery.consent({ key: open.key, dealerCar });
                      setMsg(r.ok ? { ok: true, text: `Согласие сохранено: ${r.file}` } : { ok: false, text: r.error ?? "Не удалось" });
                    })} />
                    <Button testID="disc-prepare-usb" title={wiz.platform.layout === "pc-folder" ? "Подготовить папку для SP Flash Tool" : "Подготовить флешку"} disabled={!drive && wiz.platform.layout !== "pc-folder"} loading={busy === "usb"} onPress={() => void act("usb", async () => {
                      const r = await bridge.discovery.prepareUsb({ key: open.key, drive, dealerCar, backupConfirmed: backupOk });
                      setMsg(r.ok && (r as { folder?: string }).folder ? { ok: true, text: `Папка готова: ${(r as { folder?: string }).folder}. В SP Flash Tool выберите scatter-файл из неё, снимите галку preloader, режим Download Only.` } : r.ok ? { ok: true, text: `Флешка ${drive} готова: ${(r.written ?? []).join(", ")}. Дальше — по шагам мастера в машине.` } : { ok: false, text: r.error ?? "Не удалось подготовить флешку" });
                    })} />
                  </View>
                ) : open.downloaded ? <Muted>Мастер установки для этого вида пакета пока не описан.</Muted> : null}
              </Card>
            ) : null}
          </>
        ) : null}

        {tab === "sources" ? (
          <Card>
            <H2>{`Источники (${sources.length})`}</H2>
            <Muted>Домены, на которых что-то нашли. Продуктивные источники (где нашлись файлы) используются для поиска по другим моделям. Доступность проверяется раз в сутки.</Muted>
            {sources.map((s) => (
              <View key={s.domain} style={{ gap: 2, paddingVertical: 6 }}>
                <View style={{ flexDirection: "row", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                  <Body style={{ fontWeight: "700" }}>{s.domain}</Body>
                  <Badge tone={s.type === "official" || s.type === "store" ? "good" : s.type === "community" ? "warn" : s.type === "filehost" ? "bad" : "muted"} text={s.type === "official" ? "официальный" : s.type === "store" ? "магазин" : s.type === "community" ? "сообщество" : s.type === "filehost" ? "файлообменник" : "неизвестный"} />
                </View>
                <Muted>{`Упоминаний: ${s.hits} · файлов: ${s.fileHits} · инструкций: ${s.docHits} · страниц: ${s.pageHits} · проверок доступности: ${s.checks.ok} успешных, ${s.checks.fail} неуспешных, последняя ${when(s.checks.lastChecked)}${s.checks.lastStatus !== null ? ` (код ${s.checks.lastStatus})` : ""}`}</Muted>
              </View>
            ))}
          </Card>
        ) : null}

        {tab === "export" ? (
          <>
            <Card>
              <H2>Экспорт каталога</H2>
              <Muted>Файлы сохраняются в «Документы\AutoFlash\9 Выгрузки каталога прошивок». Можно выгрузить всё или одну марку.</Muted>
              <Field label="Марка (пусто: весь каталог)" value={exportMake} onChangeText={setExportMake} autoCapitalize="none" testID="disc-export-make" />
              <View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap" }}>
                {(["csv", "json", "xlsx", "reports"] as const).map((f) => (
                  <View key={f} style={{ flexGrow: 1 }}>
                    <Button testID={`disc-export-${f}`} title={f === "reports" ? "Отчёты проверки" : f.toUpperCase()} kind="ghost" loading={busy === f} onPress={() => void act(f, async () => {
                      const r = await bridge.discovery.export({ format: f, make: exportMake.trim() || undefined, kind: "file" });
                      setMsg(r.ok ? { ok: true, text: `Сохранено записей: ${r.count}. ${r.file}` } : { ok: false, text: r.error ?? "Не удалось" });
                    })} />
                  </View>
                ))}
              </View>
              <Button title="Открыть папку выгрузок" kind="ghost" onPress={() => void bridge.discovery.openExports()} />
            </Card>
            <Card>
              <H2>Импорт моделей в реестр</H2>
              <Muted>Вставьте JSON вида {"{ \"makes\": [{ \"make\": \"Новая Марка\", \"zh\": \"名称\", \"cars\": [{ \"model\": \"01\", \"from\": 2018 }] }] }"}: новые марки и модели появятся в реестре и смогут быть добавлены в поиск.</Muted>
              <Field label="JSON реестра" value={importText} onChangeText={setImportText} autoCapitalize="none" multiline testID="disc-import-text" />
              <Button testID="disc-import" title="Импортировать" kind="ghost" disabled={!importText.trim()} onPress={() => void act("imp", async () => {
                const r = await bridge.discovery.importRegistry(importText);
                setMsg(r.ok ? { ok: true, text: `Добавлено марок: ${r.addedMakes}, моделей: ${r.addedCars}` } : { ok: false, text: r.error ?? "Не удалось" });
                if (r.ok) setImportText("");
              })} />
            </Card>
          </>
        ) : null}
      </View>
    </Screen>
  );
}
