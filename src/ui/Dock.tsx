import { router } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { Pressable, ScrollView, Switch, Text, TextInput, View, useWindowDimensions } from "react-native";
import { useBackground } from "../background";
import { INTERVALS_MIN, type Note, type NoteKind } from "../core/background";
import { logEvent } from "../liveLog";
import { useReview } from "./useReview";
import { useStore } from "../storage/store";
import { desktopBridge } from "../transport/desktop";
import { Badge, Button, Muted, colors } from "./kit";

const ICON: Record<NoteKind, string> = { search: "🔎", found: "📥", download: "⬇️", bluetooth: "📶", connect: "🔌", sync: "🔄", info: "ℹ️", error: "⚠️" };
const when = (t: number) => new Date(t).toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" });
const GREEN = "#22C55E";
const RED = "#EF4444";

type RadioState = { kind: "Bluetooth" | "WiFi"; state: string };
const RADIO_TEXT = { Bluetooth: "Bluetooth", WiFi: "Wi‑Fi" } as const;

/** Bluetooth и Wi‑Fi компьютера: зелёный включён, красный выключен. Нажатие переключает. */
function RadioPills() {
  const bridge = desktopBridge();
  const [radios, setRadios] = useState<RadioState[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<RadioState["kind"] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    if (!bridge) return;
    const r = await bridge.radio.get().catch(() => null);
    if (r && r.ok) {
      setRadios(r.radios);
      setError(null);
    } else setError(r?.error ?? "Не удалось прочитать состояние");
  }, [bridge]);

  useEffect(() => {
    if (!bridge) return;
    const first = setTimeout(() => void refresh(), 500);
    const id = setInterval(() => void refresh(), 8000);
    // Включили или выключили Bluetooth в Windows и вернулись в приложение: состояние обновляется сразу.
    const onFocus = () => void refresh();
    window.addEventListener("focus", onFocus);
    return () => {
      clearTimeout(first);
      clearInterval(id);
      window.removeEventListener("focus", onFocus);
    };
  }, [bridge, refresh]);

  async function toggle(kind: RadioState["kind"], on: boolean) {
    if (!bridge) return;
    setBusy(kind);
    setConfirm(null);
    logEvent(`${RADIO_TEXT[kind]} компьютера: ${on ? "включаю" : "выключаю"}…`);
    const r = await bridge.radio.set(kind, on).catch(() => null);
    setBusy(null);
    if (r && r.ok) {
      setRadios(r.radios);
      setError(null);
    } else setError(r?.error ?? "Не удалось переключить");
  }

  if (!bridge) return null;
  const kinds: RadioState["kind"][] = ["Bluetooth", "WiFi"];
  return (
    <View style={{ gap: 6 }}>
      <View style={{ flexDirection: "row", gap: 8 }}>
        {kinds.map((k) => {
          const r = radios?.find((x) => x.kind === k);
          const known = !!r;
          const on = r?.state === "On";
          const color = !known ? colors.muted : on ? GREEN : RED;
          return (
            <Pressable
              key={k}
              testID={`radio-pill-${k}`}
              accessibilityLabel={`${RADIO_TEXT[k]} компьютера: ${known ? (on ? "включён" : "выключен") : "нет данных"}`}
              disabled={busy !== null || !known}
              onPress={() => (on && k === "WiFi" ? setConfirm(k) : void toggle(k, !on))}
              style={{ flex: 1, flexDirection: "row", alignItems: "center", gap: 7, backgroundColor: color + "22", borderWidth: 1, borderColor: color, borderRadius: 999, paddingVertical: 9, paddingHorizontal: 12, opacity: busy === k ? 0.6 : 1 }}
            >
              <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: color }} />
              <Text style={{ color: colors.text, fontWeight: "700", flex: 1 }}>{RADIO_TEXT[k]}</Text>
              <Text style={{ color, fontWeight: "800", fontSize: 12 }}>{!known ? "нет" : busy === k ? "…" : on ? "вкл" : "выкл"}</Text>
            </Pressable>
          );
        })}
      </View>
      {confirm ? (
        <View style={{ backgroundColor: colors.card, borderWidth: 1, borderColor: RED, borderRadius: 12, padding: 10, gap: 6 }}>
          <Text style={{ color: colors.text, fontWeight: "700" }}>Выключить Wi‑Fi?</Text>
          <Muted>Интернет на этом компьютере пропадёт, поиск файлов остановится.</Muted>
          <View style={{ flexDirection: "row", gap: 8 }}>
            <View style={{ flex: 1 }}>
              <Button title="Выключить" kind="danger" onPress={() => void toggle("WiFi", false)} />
            </View>
            <View style={{ flex: 1 }}>
              <Button title="Отмена" kind="ghost" onPress={() => setConfirm(null)} />
            </View>
          </View>
        </View>
      ) : null}
      {error ? <Muted style={{ color: RED }}>{error}</Muted> : null}
    </View>
  );
}

type Panel = "notes" | "functions" | null;

/** Левый нижний угол: Bluetooth и Wi‑Fi, «Уведомления» (что происходит и что сделано) и «Функции» (все переключатели и действия). */
export function Dock() {
  const store = useStore();
  const bg = useBackground();
  const review = useReview();
  const { width, height } = useWindowDimensions();
  const wide = width >= 820;
  // Панели не должны закрывать меню слева сверху: высота ограничена свободным местом.
  const panelMax = Math.max(240, height - (wide ? 330 : 260));
  const [panel, setPanel] = useState<Panel>(null);
  const { notes, bg: bgSettings } = store.data;
  const unread = notes.filter((n) => !n.read).length;
  const stateColor = { off: colors.muted, waiting: "#EAB308", searching: colors.accent, bluetooth: colors.accent, syncing: colors.accent, idle: GREEN }[bg.activity.state];
  const panelWidth = wide ? 296 : Math.min(340, width - 24);
  const go = (path: string) => {
    setPanel(null);
    router.push(path as never);
  };

  function openNotes() {
    setPanel((p) => {
      if (p !== "notes") setTimeout(() => store.markNotesRead(), 400);
      return p === "notes" ? null : "notes";
    });
  }

  function openNote(n: Note) {
    setPanel(null);
    if (n.carId) router.push({ pathname: "/files/car", params: { id: n.carId } });
    else if (n.target === "connect") router.push("/");
    else if (n.target === "sync") router.push("/files/sync");
    else if (n.target === "review") router.push("/files/review");
  }

  const bottom = wide ? 12 : 72;
  const panelBottom = bottom + 104;

  const pill = (id: string, label: string, active: boolean, onPress: () => void, extra?: React.ReactNode, grow = 1) => (
    <Pressable testID={id} accessibilityLabel={label} onPress={onPress} style={{ flex: grow, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 5, backgroundColor: colors.card, borderWidth: 1, borderColor: active ? colors.accent : colors.border, borderRadius: 999, paddingVertical: 10, paddingHorizontal: 8, minWidth: 0 }}>
      {extra}
    </Pressable>
  );

  return (
    <View pointerEvents="box-none" style={{ position: "absolute", left: 0, right: 0, top: 0, bottom: 0, zIndex: 1000 }}>
      {panel === "notes" ? (
        <View testID="notes-panel" style={{ position: "absolute", left: 12, bottom: panelBottom, width: panelWidth, maxHeight: panelMax, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border, borderRadius: 16, padding: 14, gap: 10 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <Text style={{ color: colors.text, fontWeight: "900", fontSize: 17, flex: 1 }}>Уведомления</Text>
            <Pressable onPress={() => setPanel(null)} accessibilityLabel="Закрыть">
              <Text style={{ color: colors.muted, fontSize: 20 }}>✕</Text>
            </Pressable>
          </View>
          <View style={{ gap: 3, borderWidth: 1, borderColor: stateColor, borderRadius: 12, padding: 10 }}>
            <Text style={{ color: stateColor, fontWeight: "800" }}>Сейчас</Text>
            <Text style={{ color: colors.text }}>{bg.activity.text}</Text>
            <Muted>{bg.net ? `Сеть: Wi‑Fi ${bg.net.wifi ? (bg.net.ssid ? `«${bg.net.ssid}»` : "подключён") : "не подключён"}${bg.net.wired ? ", кабель подключён" : ""}, интернет ${bg.net.internet ? "есть" : "нет"}` : "Проверяю сеть…"}</Muted>
            <Muted>{bg.lastSearchAt ? `Последний поиск файлов: ${when(bg.lastSearchAt)}` : "Поиск файлов ещё не запускался"}</Muted>
            <Muted>{bg.lastBluetoothAt ? `Последний поиск Bluetooth: ${when(bg.lastBluetoothAt)}${bg.bluetoothNames.length ? `, рядом устройств: ${bg.bluetoothNames.length}` : ""}` : "Поиск Bluetooth ещё не запускался"}</Muted>
          </View>
          <View style={{ flexDirection: "row", alignItems: "center" }}>
            <Text style={{ color: colors.text, fontWeight: "800", flex: 1 }}>{`Что произошло (${notes.length})`}</Text>
            {notes.length ? (
              <Pressable onPress={() => store.clearNotes()}>
                <Text style={{ color: colors.muted, fontWeight: "700" }}>Очистить</Text>
              </Pressable>
            ) : null}
          </View>
          <ScrollView style={{ flexGrow: 0 }} contentContainerStyle={{ gap: 10, paddingRight: 10 }}>
            {notes.length === 0 ? <Muted>Пока тихо. Здесь появятся: подключение к машине, начало и итоги поиска файлов, найденные Bluetooth-адаптеры, синхронизация.</Muted> : null}
            {notes.map((n) => (
              <Pressable key={n.id} testID="note" onPress={() => openNote(n)} style={{ gap: 3, borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 8 }}>
                <View style={{ flexDirection: "row", gap: 6, alignItems: "center" }}>
                  <Text>{ICON[n.kind]}</Text>
                  <Text style={{ color: colors.text, fontWeight: "700", flex: 1 }}>{n.title}</Text>
                  {!n.read ? <Badge tone="accent" text="новое" /> : null}
                  <Muted>{when(n.at)}</Muted>
                </View>
                <Muted>{n.text}</Muted>
                {n.carId || n.target ? <Text style={{ color: colors.accent, fontWeight: "700", fontSize: 13 }}>Открыть →</Text> : null}
              </Pressable>
            ))}
          </ScrollView>
        </View>
      ) : null}

      {panel === "functions" ? (
        <View testID="functions-panel" style={{ position: "absolute", left: 12, bottom: panelBottom, width: panelWidth, maxHeight: panelMax, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border, borderRadius: 16, padding: 14, gap: 10 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <Text style={{ color: colors.text, fontWeight: "900", fontSize: 17, flex: 1 }}>Функции</Text>
            <Pressable onPress={() => setPanel(null)} accessibilityLabel="Закрыть">
              <Text style={{ color: colors.muted, fontSize: 20 }}>✕</Text>
            </Pressable>
          </View>
          <ScrollView style={{ flexGrow: 0 }} contentContainerStyle={{ gap: 10, paddingRight: 10 }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
              <View style={{ flex: 1 }}>
                <Text style={{ color: colors.text, fontWeight: "700" }}>Фоновый поиск файлов</Text>
                <Muted>Идёт, пока приложение открыто и есть интернет по Wi‑Fi или сетевому кабелю.</Muted>
              </View>
              <Switch testID="switch-bg-search" value={bgSettings.search} onValueChange={(v) => store.setBg({ search: v })} trackColor={{ true: colors.accent }} />
            </View>
            <View style={{ gap: 6 }}>
              <Muted>Как часто искать (минут)</Muted>
              <View style={{ flexDirection: "row", gap: 6, flexWrap: "wrap" }}>
                {INTERVALS_MIN.map((m) => (
                  <Pressable key={m} testID={`interval-${m}`} onPress={() => store.setBg({ intervalMin: m })} style={{ paddingVertical: 7, paddingHorizontal: 12, borderRadius: 999, backgroundColor: bgSettings.intervalMin === m ? colors.accent : colors.bg, borderWidth: 1, borderColor: colors.border }}>
                    <Text style={{ color: colors.text, fontWeight: "700", fontSize: 13 }}>{m}</Text>
                  </Pressable>
                ))}
              </View>
            </View>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
              <View style={{ flex: 1 }}>
                <Text style={{ color: colors.text, fontWeight: "700" }}>Автоопределение Bluetooth</Text>
                <Muted>Ищет OBD-адаптеры рядом. Сам не подключается.</Muted>
              </View>
              <Switch testID="switch-bg-bluetooth" value={bgSettings.bluetooth} onValueChange={(v) => store.setBg({ bluetooth: v })} trackColor={{ true: colors.accent }} />
            </View>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
              <View style={{ flex: 1 }}>
                <Text style={{ color: colors.text, fontWeight: "700" }}>Определять модель по VIN через интернет</Text>
                <Muted>VIN отправляется в открытую базу NHTSA (США). Выключите, если не хотите.</Muted>
              </View>
              <Switch testID="switch-online-vin" value={store.data.settings.onlineVin !== false} onValueChange={(v) => store.updateSettings({ onlineVin: v })} trackColor={{ true: colors.accent }} />
            </View>
            <View style={{ gap: 4 }}>
              <Muted>Запасной поиск (по желанию): если основной поисковик не отвечает. Бесплатный ключ Brave Search API (до 2000 запросов в месяц) оформляется на сайте brave.com/search/api. Ключ хранится только на этом компьютере.</Muted>
              <TextInput testID="search-key" value={store.data.settings.searchKey ?? ""} onChangeText={(t) => store.updateSettings({ searchKey: t.trim() || undefined })} placeholder="ключ Brave Search API" placeholderTextColor={colors.muted} autoCapitalize="none" secureTextEntry style={{ borderWidth: 1, borderColor: colors.border, borderRadius: 10, padding: 10, color: colors.text, backgroundColor: colors.bg }} />
            </View>
            <Button title="Искать файлы сейчас" kind="ghost" onPress={() => bg.searchNow()} />
            <Button title="Найти Bluetooth-адаптеры сейчас" kind="ghost" onPress={() => bg.scanBluetoothNow()} />
            <Button title={`Центр проверки${review.pending.length ? ` (${review.pending.length})` : ""}`} kind="ghost" onPress={() => go("/files/review")} />
            <Button title="Журнал файлов и оценки источников" kind="ghost" onPress={() => go("/files/log")} />
            <Button title="Синхронизация между компьютерами" kind="ghost" onPress={() => go("/files/sync")} />
          </ScrollView>
        </View>
      ) : null}

      <View pointerEvents="box-none" style={{ position: "absolute", left: 12, bottom, width: wide ? 296 : Math.min(340, width - 24), gap: 8 }}>
        <RadioPills />
        <View style={{ flexDirection: "row", gap: 8 }}>
          {pill("notes-button", "Уведомления", panel === "notes", openNotes, (
            <>
              <Text style={{ fontSize: 15 }}>🔔</Text>
              <Text style={{ color: colors.text, fontWeight: "700", fontSize: 13 }} numberOfLines={1}>Уведомления</Text>
              {unread ? (
                <View style={{ backgroundColor: colors.accent, borderRadius: 999, minWidth: 20, height: 20, alignItems: "center", justifyContent: "center", paddingHorizontal: 5 }}>
                  <Text style={{ color: "#fff", fontWeight: "900", fontSize: 11 }}>{unread}</Text>
                </View>
              ) : null}
              <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: stateColor }} />
            </>
          ), 1.6)}
          {pill("functions-button", "Функции", panel === "functions", () => setPanel((p) => (p === "functions" ? null : "functions")), (
            <>
              <Text style={{ fontSize: 15 }}>⚙️</Text>
              <Text style={{ color: colors.text, fontWeight: "700", fontSize: 13 }} numberOfLines={1}>Функции</Text>
            </>
          ))}
        </View>
      </View>
    </View>
  );
}
