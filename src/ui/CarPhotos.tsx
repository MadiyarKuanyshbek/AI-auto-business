import { useEffect, useState } from "react";
import { Image, Pressable, View } from "react-native";
import { desktopBridge } from "../transport/desktop";
import { Badge, Button, Muted, colors } from "./kit";

type Photo = { url: string; title: string; author: string; license: string; kind?: "interior" | "exterior"; page: string };

/** Настоящие фотографии салона этой модели из Wikimedia Commons (свободные лицензии, указан автор). */
export function CarPhotos({ make, model, topic }: { make: string; model: string; topic?: "screen" | "interior" }) {
  const bridge = desktopBridge();
  const [state, setState] = useState<{ status: "loading" | "ok" | "none" | "offline"; photos: Photo[] }>({ status: "loading", photos: [] });
  const [index, setIndex] = useState(0);

  useEffect(() => {
    if (!bridge) return;
    let alive = true;
    const t = setTimeout(() => {
      bridge.photos
        .find(make, model, topic)
        .then((r) => alive && setState({ status: !r.ok ? "offline" : r.photos.length ? "ok" : "none", photos: r.photos }))
        .catch(() => alive && setState({ status: "offline", photos: [] }));
    }, 100);
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [bridge, make, model, topic]);

  if (!bridge) return null;
  if (state.status === "loading") return <Muted>Ищу фотографии салона…</Muted>;
  if (state.status !== "ok") {
    return <Muted>{state.status === "offline" ? "Фотографии не загрузились: нет интернета." : "Свободных фотографий этой модели в открытой базе не нашлось."}</Muted>;
  }
  const p = state.photos[Math.min(index, state.photos.length - 1)];
  return (
    <View style={{ gap: 8 }}>
      <Badge tone={p.kind === "exterior" ? "warn" : "good"} text={p.kind === "exterior" ? "Фото автомобиля (салона этой модели в свободной базе нет)" : "Фото салона"} />
      <View style={{ width: "100%", aspectRatio: 16 / 10, borderRadius: 14, overflow: "hidden", backgroundColor: "#0B0F16" }}>
        <Image source={{ uri: p.url }} accessibilityLabel={p.title} style={{ width: "100%", height: "100%" }} resizeMode="cover" />
      </View>
      {state.photos.length > 1 ? (
        <View style={{ flexDirection: "row", gap: 8 }}>
          {state.photos.map((x, i) => (
            <Pressable key={x.url} onPress={() => setIndex(i)} style={{ opacity: i === index ? 1 : 0.55, borderWidth: 2, borderColor: i === index ? colors.accent : "transparent", borderRadius: 8, overflow: "hidden" }}>
              <Image source={{ uri: x.url }} accessibilityLabel={x.title} style={{ width: 72, height: 46 }} resizeMode="cover" />
            </Pressable>
          ))}
        </View>
      ) : null}
      <Muted>{`${p.title}. Автор: ${p.author}. Лицензия: ${p.license}. Источник: Wikimedia Commons.`}</Muted>
      {p.page ? <Button title="Открыть страницу фото" kind="ghost" onPress={() => void bridge.finder.openUrl(p.page)} /> : null}
      <Muted>{topic === "screen" ? "Фото из открытой базы: штатный салон и экран этой модели. Что изменится после установки, показано на экране выше." : p.kind === "exterior" ? "Это внешний вид модели: фото салона не нашлось. Что изменит файл, показано в анимации ниже." : "Фото показывает серийный салон этой модели. Что изменит файл, показано в анимации ниже."}</Muted>
    </View>
  );
}
