import { router } from "expo-router";
import { useState } from "react";
import { Pressable, ScrollView, Switch, Text, View, useWindowDimensions } from "react-native";
import { type Note, type NoteKind } from "../core/background";
import { useBackground } from "../background";
import { useStore } from "../storage/store";
import { Badge, Button, Muted, colors } from "./kit";

const ICON: Record<NoteKind, string> = { search: "🔎", found: "📥", download: "⬇️", bluetooth: "📶", connect: "🔌", sync: "🔄", info: "ℹ️", error: "⚠️" };
const when = (t: number) => new Date(t).toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" });

/** Кнопка уведомлений слева внизу и панель «что происходит в фоне». Это уведомления внутри приложения, а не Windows. */
export function NotificationCenter() {
  const store = useStore();
  const bg = useBackground();
  const { width } = useWindowDimensions();
  const wide = width >= 820;
  const [open, setOpen] = useState(false);
  const { notes, bg: bgSettings } = store.data;
  const unread = notes.filter((n) => !n.read).length;

  function toggle() {
    setOpen((o) => {
      if (!o) setTimeout(() => store.markNotesRead(), 400);
      return !o;
    });
  }

  function openNote(n: Note) {
    setOpen(false);
    if (n.carId) router.push({ pathname: "/files/car", params: { id: n.carId } });
    else if (n.target === "connect") router.push("/");
    else if (n.target === "sync") router.push("/files/sync");
    else if (n.target === "review") router.push("/files/review");
  }

  const stateColor = { off: colors.muted, waiting: "#EAB308", searching: colors.accent, bluetooth: colors.accent, syncing: colors.accent, idle: colors.good }[bg.activity.state];

  return (
    <View pointerEvents="box-none" style={{ position: "absolute", left: 0, right: 0, top: 0, bottom: 0, zIndex: 1000 }}>
      {open ? (
        <View testID="notes-panel" style={{ position: "absolute", left: 12, bottom: wide ? 66 : 128, width: Math.min(340, width - 24), maxHeight: "78%", backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border, borderRadius: 16, padding: 14, gap: 10 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <Text style={{ color: colors.text, fontWeight: "900", fontSize: 17, flex: 1 }}>Что происходит в фоне</Text>
            <Pressable onPress={() => setOpen(false)}>
              <Text style={{ color: colors.muted, fontSize: 20 }}>✕</Text>
            </Pressable>
          </View>
          <ScrollView style={{ flexGrow: 0 }} contentContainerStyle={{ gap: 10, paddingRight: 12 }}>
            <View style={{ gap: 4, borderWidth: 1, borderColor: stateColor, borderRadius: 12, padding: 10 }}>
              <Text style={{ color: stateColor, fontWeight: "800" }}>Сейчас</Text>
              <Text style={{ color: colors.text }}>{bg.activity.text}</Text>
              <Muted>{bg.net ? `Сеть: Wi‑Fi ${bg.net.wifi ? (bg.net.ssid ? `«${bg.net.ssid}»` : "подключён") : "не подключён"}, интернет ${bg.net.internet ? "есть" : "нет"}` : "Проверяю сеть…"}</Muted>
              <Muted>{bg.lastSearchAt ? `Последний поиск файлов: ${when(bg.lastSearchAt)}` : "Поиск файлов ещё не запускался"}</Muted>
              <Muted>{bg.lastBluetoothAt ? `Последний поиск Bluetooth: ${when(bg.lastBluetoothAt)}${bg.bluetoothNames.length ? `, рядом устройств: ${bg.bluetoothNames.length}` : ""}` : "Поиск Bluetooth ещё не запускался"}</Muted>
            </View>

            <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
              <View style={{ flex: 1 }}>
                <Text style={{ color: colors.text, fontWeight: "700" }}>Фоновый поиск файлов</Text>
                <Muted>Идёт, пока приложение открыто и компьютер подключён к Wi‑Fi с интернетом.</Muted>
              </View>
              <Switch testID="switch-bg-search" value={bgSettings.search} onValueChange={(v) => store.setBg({ search: v })} trackColor={{ true: colors.accent }} />
            </View>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
              <View style={{ flex: 1 }}>
                <Text style={{ color: colors.text, fontWeight: "700" }}>Автоопределение Bluetooth</Text>
                <Muted>Ищет OBD-адаптеры рядом и сообщает здесь. Сам не подключается.</Muted>
              </View>
              <Switch testID="switch-bg-bluetooth" value={bgSettings.bluetooth} onValueChange={(v) => store.setBg({ bluetooth: v })} trackColor={{ true: colors.accent }} />
            </View>
            <Button title="Искать файлы сейчас" kind="ghost" onPress={() => bg.searchNow()} />
            <Button title="Найти Bluetooth-адаптеры сейчас" kind="ghost" onPress={() => bg.scanBluetoothNow()} />
            <Button
              title="Синхронизация между компьютерами"
              kind="ghost"
              onPress={() => {
                setOpen(false);
                router.push("/files/sync");
              }}
            />

            <View style={{ flexDirection: "row", alignItems: "center" }}>
              <Text style={{ color: colors.text, fontWeight: "800", flex: 1 }}>{`Уведомления (${notes.length})`}</Text>
              {notes.length ? (
                <Pressable onPress={() => store.clearNotes()}>
                  <Text style={{ color: colors.muted, fontWeight: "700" }}>Очистить</Text>
                </Pressable>
              ) : null}
            </View>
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
      <Pressable testID="notes-button" accessibilityLabel="Уведомления и фон" onPress={toggle} style={{ position: "absolute", left: 12, bottom: wide ? 12 : 72, flexDirection: "row", alignItems: "center", gap: 8, backgroundColor: colors.card, borderWidth: 1, borderColor: unread ? colors.accent : colors.border, borderRadius: 999, paddingVertical: 10, paddingHorizontal: 16 }}>
        <Text style={{ fontSize: 18 }}>🔔</Text>
        <Text style={{ color: colors.text, fontWeight: "700" }}>Уведомления</Text>
        {unread ? (
          <View style={{ backgroundColor: colors.accent, borderRadius: 999, minWidth: 22, height: 22, alignItems: "center", justifyContent: "center", paddingHorizontal: 6 }}>
            <Text style={{ color: "#fff", fontWeight: "900", fontSize: 12 }}>{unread}</Text>
          </View>
        ) : null}
        <View style={{ width: 9, height: 9, borderRadius: 5, backgroundColor: stateColor }} />
      </Pressable>
    </View>
  );
}
