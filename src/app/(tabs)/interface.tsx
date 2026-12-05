import { useEffect, useMemo, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { ALL_CARS, carYears, searchCars, type Car } from "../../core/cars";
import { configSummary } from "../../core/carConfig";
import { buildMonitor } from "../../core/monitor";
import { carLabel } from "../../core/shelves";
import { useStore } from "../../storage/store";
import { desktopBridge, type DiscoveryItem } from "../../transport/desktop";
import { Badge, Body, Button, Card, Field, H1, H2, Muted, Screen, colors } from "../../ui/kit";
import { MonitorGallery, useMonitorMedia } from "../../ui/MonitorGallery";
import { useConnectedCar } from "../../ui/useCarShelves";

const DEFAULT_CAR = ALL_CARS.find((c) => c.make === "Changan" && c.model === "CS55 Plus") ?? ALL_CARS[0];
// Выбранная машина запоминается, пока приложение открыто (при переходе между вкладками не сбрасывается).
let rememberedCarId: string | null = null;

/** Вкладка «Экран магнитолы»: настоящие фото экрана до и после. Стрелками листаются фото. */
export default function MonitorTab() {
  const store = useStore();
  const bridge = desktopBridge();
  const connected = useConnectedCar();
  const [carId, setCarId] = useState<string | null>(rememberedCarId);
  const [query, setQuery] = useState("");
  const [mode, setMode] = useState<"before" | "after">("before");
  const [reload, setReload] = useState(0);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  // Пока вы не выбрали машину сами, показываем подключённую.
  const car: Car = (carId ? ALL_CARS.find((c) => c.id === carId) : null) ?? connected ?? DEFAULT_CAR;
  const config = store.data.carConfigs[car.id];
  const model = useMemo(() => buildMonitor(car, config), [car, config]);
  const media = useMonitorMedia(car, mode, reload);
  const found = useMemo(() => (query.trim() ? searchCars(query, 6) : []), [query]);
  const hasKey = !!store.data.settings.searchKey;
  const [fw, setFw] = useState<DiscoveryItem[]>([]);
  // Готовые и проверяемые прошивки из каталога для выбранной машины (что они дают на экране)
  useEffect(() => {
    let alive = true;
    if (!bridge?.discovery?.cars) return;
    void bridge.discovery.cars(car.make).then((r) => {
      if (!alive) return;
      const want = car.model.toLowerCase().replace(/s+/g, "");
      const items = (r.cars ?? []).filter((c) => c.model.toLowerCase().replace(/s+/g, "").includes(want) || want.includes(c.model.toLowerCase().replace(/s+/g, "")));
      setFw(items.flatMap((c) => [...c.factory, ...c.modified]).filter((x) => x.readiness?.level === "ready" || x.readiness?.level === "checking").slice(0, 8));
    });
    return () => {
      alive = false;
    };
  }, [bridge, car.make, car.model]);

  useEffect(() => {
    rememberedCarId = carId;
  }, [carId]);

  async function addOwn() {
    if (!bridge) return;
    const r = await bridge.screenPhotos.add(car.id, mode);
    setMessage(r.ok ? { ok: true, text: `Фото добавлено: ${mode === "before" ? "до" : "после"}.` } : { ok: false, text: r.error ?? "Не удалось добавить" });
    if (r.ok) setReload((x) => x + 1);
  }

  const list = (title: string, items: string[], tone: string, empty?: string) => (
    <View style={{ gap: 4 }}>
      <Text style={{ color: tone, fontWeight: "800" }}>{title}</Text>
      {items.length === 0 ? <Muted>{empty ?? "—"}</Muted> : items.map((t) => <Body key={t}>{`• ${t}`}</Body>)}
    </View>
  );

  return (
    <Screen>
      <H1>Экран магнитолы</H1>
      <Muted>{`${carLabel(car)} · ${carYears(car)}${connected && connected.id === car.id ? " · подключена" : ""}`}</Muted>
      <Field label="Поиск машины (марка или модель)" testID="monitor-search" value={query} onChangeText={setQuery} placeholder="например: Changan CS55 Plus, Haval, Golf" autoCapitalize="none" />
      {found.map((c) => (
        <Pressable
          key={c.id}
          testID={`monitor-car-${c.id}`}
          onPress={() => {
            setCarId(c.id);
            setQuery("");
          }}
          style={{ backgroundColor: colors.card, borderWidth: 1, borderColor: c.id === car.id ? colors.accent : colors.border, borderRadius: 12, padding: 12 }}
        >
          <Text style={{ color: colors.text, fontWeight: "800" }}>{carLabel(c)}</Text>
          <Muted>{`Годы выпуска: ${carYears(c)}`}</Muted>
        </Pressable>
      ))}
      {query.trim() && found.length === 0 ? <Muted>Такой машины нет в списке.</Muted> : null}
      {connected && connected.id !== car.id ? <Button title={`Показать подключённую: ${carLabel(connected)}`} kind="ghost" onPress={() => setCarId(connected.id)} /> : null}

      {fw.length ? (
        <Card>
          <H2>Готовые прошивки для этой машины: что появится на экране</H2>
          {fw.map((x) => (
            <View key={x.key} style={{ gap: 2, borderLeftWidth: 4, borderLeftColor: x.readiness?.level === "ready" ? "#22C55E" : "#EAB308", paddingLeft: 8 }}>
              <Text style={{ color: colors.text, fontWeight: "800" }}>{`${x.purpose ?? "Прошивка"}${x.warranty === "modified" ? " (изменённая)" : x.warranty === "official" ? " (заводская)" : ""}`}</Text>
              <Muted>{`${x.fileName}${x.softwareVersion ? ` · версия ${x.softwareVersion}` : ""} · ${x.readiness?.label ?? ""}`}</Muted>
              {x.tags?.length ? <Muted>{x.tags.filter((t) => /CarPlay|Android Auto|HiCar|CarLife|установщик|Яндекс|браузер|русск/i.test(t)).join(" · ")}</Muted> : null}
            </View>
          ))}
        </Card>
      ) : null}

      {bridge ? (
        <MonitorGallery car={car} kind={mode} items={media.items} loading={media.loading} onRemoved={() => setReload((x) => x + 1)} />
      ) : (
        <Card>
          <Muted>Настоящие фото экрана загружаются в настольной программе AutoFlash для Windows.</Muted>
        </Card>
      )}

      <View style={{ flexDirection: "row", gap: 10 }}>
        {(["before", "after"] as const).map((m) => (
          <Pressable key={m} testID={`monitor-${m}`} onPress={() => setMode(m)} style={{ flex: 1, paddingVertical: 14, borderRadius: 12, alignItems: "center", backgroundColor: mode === m ? colors.accent : colors.card, borderWidth: 1, borderColor: mode === m ? colors.accent : colors.border }}>
            <Text style={{ color: colors.text, fontWeight: "900", fontSize: 16 }}>{m === "before" ? "До" : "После"}</Text>
          </Pressable>
        ))}
      </View>
      {bridge ? <Button title={mode === "before" ? "Добавить своё фото экрана «До»" : "Добавить своё фото экрана «После»"} kind="ghost" onPress={() => void addOwn()} /> : null}
      {message ? <Badge tone={message.ok ? "good" : "bad"} text={message.text} /> : null}

      <Card>
        <H2>{mode === "before" ? "Что показано: экран сейчас" : "Что показано: как это выглядит после"}</H2>
        {mode === "before" ? (
          <Muted>Настоящие фото штатного экрана и салона этой модели: ваши собственные, свободные из Wikimedia Commons и картинки из интернета.</Muted>
        ) : (
          <Muted>Настоящие скриншоты приложений, которые ставятся на магнитолу (VLC и другие), и фото экранов на русском языке. Вашу конкретную магнитолу после работы лучше показывать своим фото: снимите экран и добавьте кнопкой выше.</Muted>
        )}
        {!hasKey ? <Badge tone="warn" text="Картинки из интернета (экраны магнитол, Яндекс Навигатор, 2ГИС) ищутся по вашему бесплатному ключу: «Функции» → Запасной поиск" /> : null}
        {media.braveError && media.braveError !== "no-key" ? <Badge tone="bad" text={media.braveError} /> : null}
        {media.offline ? <Badge tone="warn" text="Нет интернета: показаны только ваши фото и то, что уже скачано" /> : null}
      </Card>

      <Card>
        <H2>Что изменится на экране после установки</H2>
        {list("+ Добавится", model.changes.added, "#22C55E", "Ничего не добавляется")}
        {list("✎ Изменится", model.changes.changed, "#06B6D4")}
        {list("− Уберётся", model.changes.removed, "#F97316", "Ничего не убирается: заводские приложения остаются")}
        {list("✔ Не изменится", model.changes.unchanged, "#94A3B8")}
        {model.changes.note ? <Badge tone="warn" text={model.changes.note} /> : null}
        <Muted>{`Конфигурация: ${configSummary(config)}`}</Muted>
      </Card>

    </Screen>
  );
}
