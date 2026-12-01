import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { ALL_CARS } from "../../../core/cars";
import { IDENT_DIDS } from "../../../core/uds";
import { TRUST_TEXT, buildQueries, classifyUrl, extVerdict } from "../../../core/finder";
import { suggestFromVin } from "../../../core/carConfig";
import { SHELVES, buildShelves, carLabel, connectedEcusFor, matchEcuFiles, type AppLibraryEntry, type ShelfId, type ShelfItem } from "../../../core/shelves";
import { logEvent } from "../../../liveLog";
import { useSession } from "../../../session";
import { useStore } from "../../../storage/store";
import { desktopBridge, type QuarantineItem } from "../../../transport/desktop";
import { loadAppLibrary } from "../../../ui/appLibrary";
import { CarCard } from "../../../ui/CarCard";
import { CarConfigCard } from "../../../ui/CarConfigCard";
import { FirmwareRouteCard } from "../../../ui/FirmwareRouteCard";
import { KnowledgeSection } from "../../../ui/KnowledgeSection";
import { StatusBadge, StatusLegend } from "../../../ui/StatusBadge";
import { deriveStatus, type FileStatus } from "../../../core/fileStatus";
import { knowledgeFor } from "../../../core/knowledge";
import { looksLikeFileUrl } from "../../../core/background";
import { fitQuarantineItem, type ItemFit } from "../../../ui/quarantineFit";
import { OfflineNote, useOnline } from "../../../ui/useOnline";
import { Badge, Body, Button, Card, Empty, Field, H2, Muted, Screen, colors } from "../../../ui/kit";

const STATUS_TONE = { ready: "good", demo: "accent", mockup: "warn", guide: "muted", app: "accent" } as const;
const TRUST_TONE = { official: "good", store: "accent", community: "warn", filehost: "bad", unknown: "bad" } as const;
const SEARCH_KIND: Record<ShelfId, "firmware" | "russify" | "apps" | "headunit"> = { firmware: "firmware", coding: "firmware", interface: "firmware", language: "russify", apps: "apps", headunit: "headunit" };
const LOG_KIND = { firmware: "firmware", coding: "coding", interface: "firmware", language: "apk", apps: "apk", headunit: "headunit" } as const;

/** Страница машины: все файлы для неё разложены по полкам, у каждого своё название под эту машину. */
export default function CarFiles() {
  const { id, vin: vinParam } = useLocalSearchParams<{ id: string; vin?: string }>();
  const car = ALL_CARS.find((c) => c.id === id);
  const bridge = desktopBridge();
  const { packages, codingPackages, liveScan, connection } = useSession();
  const store = useStore();
  const { fileLog, sourceRatings, carConfigs, installs, fileMarks, knowledge, foundLinks, headUnits } = store.data;
  const online = useOnline();
  const config = car ? carConfigs[car.id] : undefined;
  const [library, setLibrary] = useState<AppLibraryEntry[]>([]);
  const [quarantine, setQuarantine] = useState<QuarantineItem[]>([]);
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const [findOpen, setFindOpen] = useState(false);
  const [shelf, setShelf] = useState<ShelfId>("firmware");
  const [results, setResults] = useState<{ title: string; url: string; snippet: string }[]>([]);
  const [searching, setSearching] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [directUrl, setDirectUrl] = useState("");
  const [busyUrl, setBusyUrl] = useState<string | null>(null);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const reload = useCallback(async () => {
    if (!bridge) return;
    try {
      setQuarantine(await bridge.finder.list());
      setLibrary(await loadAppLibrary(bridge));
    } catch {
      setMessage({ ok: false, text: "Не удалось прочитать список файлов. Попробуйте открыть страницу ещё раз." });
    }
  }, [bridge]);

  // Список обновляется каждый раз, когда страница снова открыта (например, после принятия файла).
  useFocusEffect(
    useCallback(() => {
      const t = setTimeout(() => void reload(), 100);
      return () => clearTimeout(t);
    }, [reload]),
  );

  // Подключённая машина совпала с этой страницей: показываем, что реально стоит в блоках.
  const connectedEcus = useMemo(() => (car ? connectedEcusFor(car, liveScan) : null), [car, liveScan]);
  const installed = connectedEcus
    ? connectedEcus.map((e) => ({ txId: e.txId, name: e.name, lines: IDENT_DIDS.filter((d) => ["softwareNumber", "softwareVersion", "sparePartNumber", "hardwareNumber", "supplierId"].includes(d.key) && e.ident[d.key]).map((d) => `${d.label}: ${e.ident[d.key]}`), matches: matchEcuFiles(e, packages, codingPackages, installs.map((r) => ({ ecuTxId: r.ecuTxId, packageId: r.packageId, version: r.version }))) }))
    : null;
  const shelves = useMemo(() => (car ? buildShelves(car, { packages, codingPackages, appLibrary: library, config, ecus: connectedEcus, fileMarks }) : null), [car, packages, codingPackages, library, config, connectedEcus, fileMarks]);
  // Файлы из карантина, привязанные к этой машине (по записи в журнале с тем же SHA-256).
  const mine = useMemo(() => {
    if (!car) return [];
    const bound = new Map(fileLog.filter((f) => f.carId === car.id && f.action === "downloaded" && f.sha256).map((f) => [f.sha256!, f.shelf as ShelfId | undefined]));
    return quarantine.filter((q) => bound.has(q.sha256)).map((q) => ({ q, shelf: bound.get(q.sha256) }));
  }, [car, fileLog, quarantine]);
  // Совместимость каждого скачанного файла с этой машиной (нужна для правильного статуса).
  const [fits, setFits] = useState<Record<string, ItemFit>>({});
  useEffect(() => {
    if (!bridge || !car || mine.length === 0) return;
    let alive = true;
    const headAbi = (headUnits.find((h) => liveScan && h.vin === (liveScan.vin ?? "")) ?? headUnits[0])?.props["ro.product.cpu.abi"];
    void (async () => {
      const next: Record<string, ItemFit> = {};
      for (const { q } of mine) next[q.id] = await fitQuarantineItem(bridge, q, { make: car.make, model: car.model, year: car.from }, headAbi, liveScan?.ecus ?? null);
      if (alive) setFits(next);
    })();
    return () => {
      alive = false;
    };
  }, [bridge, car, mine, headUnits, liveScan]);
  const statusOf = (q: QuarantineItem): FileStatus =>
    deriveStatus({ damaged: q.damaged, blocked: q.blocked, defender: q.defender, type: q.type, fitLevel: fits[q.id]?.fit.level, trust: q.sourceUrl === "local" ? "local" : classifyUrl(q.sourceUrl).trust, rating: q.sourceUrl === "local" ? undefined : sourceRatings[classifyUrl(q.sourceUrl).host], manual: fileMarks[q.sha256], name: q.name, hasWarnings: q.warnings.length > 0 }).status;

  // Файлы, лежащие в карантине без привязки к машине (например, скачанные в прошлых версиях).
  const unbound = useMemo(() => {
    const boundAny = new Set(fileLog.filter((f) => f.carId && f.sha256).map((f) => f.sha256!));
    return quarantine.filter((q) => !boundAny.has(q.sha256));
  }, [fileLog, quarantine]);
  const history = useMemo(() => (car ? fileLog.filter((f) => f.carId === car.id && f.action !== "downloaded").slice(0, 8) : []), [car, fileLog]);

  if (!car || !shelves) {
    return (
      <Screen>
        <Empty title="Машина не найдена" hint="Вернитесь назад и выберите машину в списке." />
      </Screen>
    );
  }

  const domainOf = (url: string) => classifyUrl(url).host;
  const rated = (url: string) => sourceRatings[domainOf(url)];
  const rank = (url: string) => {
    const base = { official: 0, store: 1, community: 3, filehost: 4, unknown: 4 }[classifyUrl(url).trust];
    return rated(url) === "good" ? Math.min(base, 1) - 0.5 : base;
  };
  const label = carLabel(car);

  async function search(q: string) {
    if (!bridge) return;
    setSearching(q);
    setError(null);
    setResults([]);
    logEvent(`Поиск файлов: ${q}`);
    const r = await bridge.finder.search(q, store.data.settings.searchKey);
    setSearching(null);
    if (r.ok) setResults(r.results.filter((x) => rated(x.url) !== "bad").sort((a, b) => rank(a.url) - rank(b.url)));
    else setError(r.error ?? "Не удалось выполнить поиск");
  }

  function noteDownloaded(item: QuarantineItem) {
    store.addFileLog({
      kind: LOG_KIND[shelf],
      action: "downloaded",
      name: item.name,
      source: item.sourceUrl,
      sha256: item.sha256,
      size: item.size,
      car: { title: label, vin: "" },
      carId: car!.id,
      shelf,
      note: item.blocked ? `Заблокирован проверкой: ${item.warnings[0] ?? ""}` : "Скачано в карантин для этой машины",
    });
  }

  async function download(url: string) {
    if (!bridge) return;
    setBusyUrl(url);
    setMessage(null);
    logEvent(`Карантин: скачиваю ${url}`);
    const r = await bridge.finder.download(url, car ? { make: car.make, model: car.model, kind: "other" } : undefined);
    setBusyUrl(null);
    if (!r.ok) return setMessage({ ok: false, text: r.error });
    noteDownloaded(r.item);
    setMessage({ ok: !r.item.blocked, text: r.item.blocked ? `Файл ${r.item.name} не принят: ${r.item.warnings[0] ?? "заблокирован проверкой"}` : `Файл ${r.item.name} проверен и лежит в разделе «Скачано и проверено» ниже.` });
    await reload();
  }

  async function addFromDisk() {
    if (!bridge) return;
    setMessage(null);
    const r = await bridge.finder.addFromDisk(car ? { make: car.make, model: car.model, kind: "other" } : undefined);
    if (!r.ok || !r.item) return setMessage({ ok: false, text: r.error ?? "Файл не добавлен" });
    noteDownloaded(r.item);
    setMessage({ ok: !r.item.blocked, text: r.item.blocked ? `Файл ${r.item.name} не принят: ${r.item.warnings[0] ?? "заблокирован проверкой"}` : `Файл ${r.item.name} проверен и добавлен в раздел «Скачано и проверено».` });
    await reload();
  }

  const openItem = (item: string) => router.push({ pathname: "/files/item", params: { car: car.id, item } });

  return (
    <Screen>
      <OfflineNote here="car" />
      <FirmwareRouteCard car={car} vin={(connectedEcus ? liveScan?.vin : undefined) || vinParam || undefined} />
      <CarCard car={car} config={config} shelves={shelves} connection={connectedEcus && connection.status === "ready" ? { kind: connection.kind, label: connection.label } : null} vin={connectedEcus ? liveScan?.vin : undefined} ecus={connectedEcus} headUnit={connectedEcus ? headUnits.find((h) => h.vin === (liveScan?.vin ?? "")) : undefined} issues={knowledgeFor(car, knowledge).length} lastAction={fileLog.find((f) => f.carId === car.id) ? `${fileLog.find((f) => f.carId === car.id)!.name} (${new Date(fileLog.find((f) => f.carId === car.id)!.at).toLocaleDateString("ru-RU")})` : undefined} />
      <Muted>Всё для этой машины разложено по полкам. Нажмите на пункт, чтобы увидеть, для чего он, как будет выглядеть в машине и как ставится.</Muted>

      <CarConfigCard config={config} onChange={(c) => store.setCarConfig(car.id, c)} suggestion={connectedEcus ? suggestFromVin(liveScan?.vinOnline) : null} />

      {installed ? (
        <View style={{ gap: 8 }}>
          <H2>Что стоит сейчас</H2>
          <Muted>{`Прочитано из подключённой машины (VIN ${liveScan?.vin ?? "не определён"}). Это данные самих блоков.`}</Muted>
          {installed.map((e) => (
            <Card key={e.txId}>
              <Body style={{ fontWeight: "700" }}>{e.name}</Body>
              {e.lines.length ? e.lines.map((l) => <Muted key={l}>{l}</Muted>) : <Muted>Блок не отдал номер ПО (защита или блок не поддерживает чтение).</Muted>}
              {e.matches.length ? (
                <View style={{ gap: 4, paddingTop: 6, borderTopWidth: 1, borderTopColor: colors.border }}>
                  <Body style={{ fontWeight: "700" }}>Файлы для этого блока</Body>
                  {e.matches.map((m) => (
                    <View key={m.title} style={{ gap: 2 }}>
                      <Badge tone={m.state === "wrong-software" ? "bad" : m.state === "current" ? "muted" : "good"} text={m.state === "wrong-software" ? "Не подходит" : m.state === "current" ? "Уже стоит" : m.state === "update" ? "Есть обновление" : "Подходит"} />
                      <Muted>{`${m.kind === "coding" ? "Кодирование" : "Прошивка"}: ${m.title}. ${m.note}`}</Muted>
                    </View>
                  ))}
                </View>
              ) : e.lines.length ? <Muted>Для этого блока в библиотеке пакетов ничего нет.</Muted> : null}
            </Card>
          ))}
        </View>
      ) : null}

      {SHELVES.map((s) => {
        const items = shelves[s.id];
        const isOpen = open[s.id] ?? items.length > 0;
        return (
          <View key={s.id} style={{ gap: 8 }}>
            <Pressable testID={`shelf-${s.id}`} onPress={() => setOpen((o) => ({ ...o, [s.id]: !isOpen }))} style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 6 }}>
              <Text style={{ fontSize: 22 }}>{s.icon}</Text>
              <View style={{ flex: 1 }}>
                <H2>{`${s.title} (${items.length})`}</H2>
                <Muted>{s.hint}</Muted>
              </View>
              <Text style={{ color: colors.muted, fontSize: 18 }}>{isOpen ? "▾" : "▸"}</Text>
            </Pressable>
            {isOpen ? (
              items.length === 0 ? (
                <Card>
                  <Muted>Для этой машины на этой полке пока ничего нет. Ниже можно найти файл в интернете или добавить свой.</Muted>
                </Card>
              ) : (
                items.map((it: ShelfItem) => (
                  <Pressable key={it.id} testID={`item-${it.id}`} onPress={() => openItem(it.id)} style={{ backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border, borderRadius: 12, padding: 12, gap: 6 }}>
                    <Body style={{ fontWeight: "700" }}>{it.title}</Body>
                    <View style={{ flexDirection: "row", gap: 6, flexWrap: "wrap" }}>
                      <Badge tone={STATUS_TONE[it.status]} text={it.statusText} />
                      {it.fileStatus ? <StatusBadge status={it.fileStatus} compact /> : null}
                      {it.fitsAlso.length > 0 ? <Badge text={`Подходит и: ${it.fitsAlso.length > 3 ? `${it.fitsAlso.slice(0, 3).join(", ")}…` : it.fitsAlso.join(", ")}`} /> : null}
                    </View>
                  </Pressable>
                ))
              )
            ) : null}
          </View>
        );
      })}

      <StatusLegend />

      {(foundLinks[car.id] ?? []).length > 0 ? (
        <View style={{ gap: 8 }}>
          <H2>{`Найдено автоматически (${(foundLinks[car.id] ?? []).length})`}</H2>
          <Muted>Фоновый поиск нашёл эти ссылки. Файлы с официальных и надёжных сайтов скачиваются на проверку сами, остальное только показано.</Muted>
          {(foundLinks[car.id] ?? []).slice(0, 12).map((l) => {
            const a = classifyUrl(l.url);
            return (
              <Card key={l.url}>
                <Body style={{ fontWeight: "700" }}>{l.title}</Body>
                <View style={{ flexDirection: "row", gap: 6, flexWrap: "wrap" }}>
                  <Badge tone={TRUST_TONE[a.trust]} text={`${a.label} · ${a.host}`} />
                  {l.downloaded ? <Badge tone="good" text="Скачан на проверку" /> : null}
                  <Muted>{new Date(l.at).toLocaleDateString("ru-RU")}</Muted>
                </View>
                {l.snippet ? <Muted>{l.snippet}</Muted> : null}
                {bridge ? <Button title="Открыть в браузере" kind="ghost" onPress={() => void bridge.finder.openUrl(l.url)} /> : null}
                {bridge && !l.downloaded && looksLikeFileUrl(l.url) ? <Button title="Скачать на проверку" kind="ghost" disabled={busyUrl !== null || !online} onPress={() => void download(l.url)} /> : null}
              </Card>
            );
          })}
        </View>
      ) : null}

      <KnowledgeSection car={car} />

      {mine.length > 0 ? (
        <View style={{ gap: 8 }}>
          <H2>{`Скачано и проверено (${mine.length})`}</H2>
          {mine.map(({ q, shelf: sh }) => (
            <Pressable key={q.id} testID={`quarantine-${q.id}`} onPress={() => openItem(`q:${q.id}`)} style={{ backgroundColor: colors.card, borderWidth: 1, borderColor: q.blocked ? colors.bad : colors.border, borderRadius: 12, padding: 12, gap: 6 }}>
              <Body style={{ fontWeight: "700" }}>{`${label}: ${q.name}`}</Body>
              <View style={{ flexDirection: "row", gap: 6, flexWrap: "wrap" }}>
                <StatusBadge status={statusOf(q)} />
                {sh ? <Badge text={SHELVES.find((x) => x.id === sh)?.title ?? sh} /> : null}
              </View>
            </Pressable>
          ))}
        </View>
      ) : null}

      {unbound.length > 0 ? (
        <View style={{ gap: 8 }}>
          <H2>{`Без привязки к машине (${unbound.length})`}</H2>
          <Muted>Эти файлы проверены, но не отнесены ни к одной машине. Привяжите файл к этой машине, чтобы он встал на её полку.</Muted>
          {unbound.map((q) => (
            <Card key={q.id}>
              <Body style={{ fontWeight: "700" }}>{q.name}</Body>
              <Button title={`Привязать к ${label}`} kind="ghost" onPress={() => noteDownloaded(q)} />
            </Card>
          ))}
        </View>
      ) : null}

      {history.length > 0 ? (
        <View style={{ gap: 6 }}>
          <H2>Принято и сделано для этой машины</H2>
          {history.map((h) => (
            <Muted key={h.id}>{`${new Date(h.at).toLocaleDateString("ru-RU")} · ${h.name}${h.note ? `: ${h.note}` : ""}`}</Muted>
          ))}
        </View>
      ) : null}

      {bridge ? (
        <View style={{ gap: 8 }}>
          <Button title={findOpen ? "Скрыть поиск новых файлов" : "Найти новые файлы для этой машины"} kind="ghost" onPress={() => setFindOpen((v) => !v)} />
          {message ? <Badge tone={message.ok ? "good" : "bad"} text={message.text} /> : null}
          {findOpen ? (
            <Card>
              <Muted>Выберите, что ищете. Файл скачается в карантин, будет проверен (целостность, тип, антивирус) и появится выше. Повреждённые и опасные файлы принять нельзя.</Muted>
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
                {SHELVES.map((s) => (
                  <Pressable key={s.id} onPress={() => setShelf(s.id)} style={{ paddingVertical: 8, paddingHorizontal: 12, borderRadius: 999, backgroundColor: shelf === s.id ? colors.accent : colors.card, borderWidth: 1, borderColor: colors.border }}>
                    <Text style={{ color: colors.text, fontWeight: "700", fontSize: 13 }}>{s.title}</Text>
                  </Pressable>
                ))}
              </View>
              {buildQueries(SEARCH_KIND[shelf], { make: car.make, model: [car.model, config?.engine].filter(Boolean).join(" "), year: car.from }).map((q) => (
                <Button key={q} title={searching === q ? "Ищу…" : q} kind="ghost" disabled={searching !== null || !online} onPress={() => void search(q)} />
              ))}
              {error ? <Badge tone="bad" text={error} /> : null}
              {results.map((r) => {
                const a = classifyUrl(r.url);
                const path = (() => {
                  try {
                    return new URL(r.url).pathname;
                  } catch {
                    return "";
                  }
                })();
                const direct = extVerdict(decodeURIComponent(path.split("/").pop() ?? ""));
                const looksLikeFile = /\.\w{2,5}$/.test(path) && direct.ok && !["html", "htm", "php", "aspx"].includes(direct.ext);
                return (
                  <View key={r.url} style={{ gap: 4, paddingTop: 8, borderTopWidth: 1, borderTopColor: colors.border }}>
                    <Body style={{ fontWeight: "700" }}>{r.title || r.url}</Body>
                    <Badge tone={TRUST_TONE[a.trust]} text={`${TRUST_TEXT[a.trust]} · ${a.host}`} />
                    {r.snippet ? <Muted>{r.snippet}</Muted> : null}
                    <Muted>{a.advice}</Muted>
                    <Button title="Открыть в браузере" kind="ghost" onPress={() => void bridge.finder.openUrl(r.url)} />
                    {looksLikeFile ? <Button title={busyUrl === r.url ? "Скачиваю…" : "Скачать на проверку"} kind="ghost" disabled={busyUrl !== null} onPress={() => void download(r.url)} /> : null}
                  </View>
                );
              })}
              <Field label="Или прямая ссылка на файл (https)" value={directUrl} onChangeText={setDirectUrl} placeholder="https://…" autoCapitalize="none" />
              <Button title={busyUrl === directUrl ? "Скачиваю…" : "Скачать в карантин и проверить"} disabled={busyUrl !== null || !directUrl.startsWith("https://")} onPress={() => void download(directUrl)} />
              <Button title="Добавить файл с компьютера" kind="ghost" onPress={() => void addFromDisk()} />
            </Card>
          ) : null}
        </View>
      ) : (
        <Muted>Скачивание и проверка файлов работают в настольной программе AutoFlash для Windows.</Muted>
      )}
    </Screen>
  );
}
