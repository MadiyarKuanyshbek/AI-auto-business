import { useEffect, useMemo, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { ALL_CARS, carYears, searchCars, type Car } from "../../core/cars";
import { configSummary } from "../../core/carConfig";
import { buildMonitor, type PageId } from "../../core/monitor";
import { carLabel } from "../../core/shelves";
import { useStore } from "../../storage/store";
import { Badge, Body, Button, Card, Field, H1, H2, Muted, Screen, colors } from "../../ui/kit";
import { CarPhotos } from "../../ui/CarPhotos";
import { MonitorScreen } from "../../ui/MonitorScreen";
import { useConnectedCar } from "../../ui/useCarShelves";

const DEFAULT_CAR = ALL_CARS.find((c) => c.make === "Changan" && c.model === "CS55 Plus") ?? ALL_CARS[0];
// Выбранная машина запоминается, пока приложение открыто (при переходе между вкладками не сбрасывается).
let rememberedCarId: string | null = null;

/** Вкладка «Экран магнитолы»: что на экране сейчас и что будет после установки. Стрелками листаются страницы экрана. */
export default function MonitorTab() {
  const store = useStore();
  const connected = useConnectedCar();
  const [carId, setCarId] = useState<string | null>(rememberedCarId);
  const [query, setQuery] = useState("");
  const [mode, setMode] = useState<"before" | "after">("before");
  const [page, setPage] = useState<PageId>("home");

  // Пока вы не выбрали машину сами, показываем подключённую.
  const car: Car = (carId ? ALL_CARS.find((c) => c.id === carId) : null) ?? connected ?? DEFAULT_CAR;
  const config = store.data.carConfigs[car.id];
  const model = useMemo(() => buildMonitor(car, config), [car, config]);
  const state = mode === "before" ? model.before : model.after;
  const shownPage = state.pages.includes(page) ? page : state.pages[0];
  const found = useMemo(() => (query.trim() ? searchCars(query, 6) : []), [query]);

  useEffect(() => {
    rememberedCarId = carId;
  }, [carId]);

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

      <MonitorScreen state={state} page={shownPage} onPage={setPage} accent={model.accent} brand={car.make} mode={mode} />

      <View style={{ flexDirection: "row", gap: 10 }}>
        {(["before", "after"] as const).map((m) => (
          <Pressable key={m} testID={`monitor-${m}`} onPress={() => setMode(m)} style={{ flex: 1, paddingVertical: 14, borderRadius: 12, alignItems: "center", backgroundColor: mode === m ? colors.accent : colors.card, borderWidth: 1, borderColor: mode === m ? colors.accent : colors.border }}>
            <Text style={{ color: colors.text, fontWeight: "900", fontSize: 16 }}>{m === "before" ? "До" : "После"}</Text>
          </Pressable>
        ))}
      </View>

      <Card>
        <H2>{mode === "before" ? "Что на экране сейчас" : "Что изменится после установки"}</H2>
        {mode === "before" ? (
          <>
            <Body>{`Язык системы: ${model.before.language}`}</Body>
            <Muted>{`Приложения на экране: ${model.before.apps.map((a) => a.label).join(", ")}.`}</Muted>
          </>
        ) : null}
        {list("➕ Добавится", model.changes.added, "#22C55E", "Ничего не добавляется")}
        {list("✎ Изменится", model.changes.changed, "#06B6D4")}
        {list("➖ Уберётся", model.changes.removed, "#F97316", "Ничего не убирается: заводские приложения остаются")}
        {list("✔ Не изменится", model.changes.unchanged, "#94A3B8")}
        {model.changes.note ? <Badge tone="warn" text={model.changes.note} /> : null}
        <Muted>Это макет: так выглядит система по данным о машине. Точный вид зависит от версии системы магнитолы.</Muted>
        <Muted>{`Конфигурация: ${configSummary(config)}`}</Muted>
      </Card>

      <H2>Как выглядит штатный экран и салон (фото)</H2>
      <CarPhotos make={car.make} model={car.model} topic="screen" />

      <H2>Выбрать машину</H2>
      <Field label="Найти другую машину (марка или модель)" value={query} onChangeText={setQuery} placeholder="например: Changan CS55 Plus, Haval, Golf" autoCapitalize="none" />
      {found.map((c) => (
        <Pressable
          key={c.id}
          testID={`monitor-car-${c.id}`}
          onPress={() => {
            setCarId(c.id);
            setQuery("");
            setPage("home");
          }}
          style={{ backgroundColor: colors.card, borderWidth: 1, borderColor: c.id === car.id ? colors.accent : colors.border, borderRadius: 12, padding: 12 }}
        >
          <Text style={{ color: colors.text, fontWeight: "800" }}>{carLabel(c)}</Text>
          <Muted>{`Годы выпуска: ${carYears(c)}`}</Muted>
        </Pressable>
      ))}
      {query.trim() && found.length === 0 ? <Muted>Такой машины нет в списке.</Muted> : null}
      {connected && connected.id !== car.id ? <Button title={`Показать подключённую: ${carLabel(connected)}`} kind="ghost" onPress={() => setCarId(connected.id)} /> : null}
    </Screen>
  );
}
