import { useEffect, useState } from "react";
import { Image, Pressable, Text, View } from "react-native";
import type { Car } from "../core/cars";
import { useStore } from "../storage/store";
import { desktopBridge, type MediaItem } from "../transport/desktop";
import { Badge, Button, Muted, colors } from "./kit";

export type GalleryItem = (MediaItem & { own?: false }) | { own: true; id: string; title: string; source: string; license: string; author: string; page: string; url: string; via: "own" };

const dataCache = new Map<string, string>();

/** Настоящие изображения экрана: ваши фото, свободные фото и картинки из интернета по вашему ключу. */
export function useMonitorMedia(car: Car, kind: "before" | "after", reloadKey: number) {
  const bridge = desktopBridge();
  const apiKey = useStore().data.settings.searchKey;
  const reqKey = `${car.id}|${kind}|${apiKey ?? ""}|${reloadKey}`;
  const [done, setDone] = useState<{ key: string; loading: boolean; items: GalleryItem[]; braveError: string | null; offline: boolean } | null>(null);
  const state = done && done.key === reqKey ? done : { key: reqKey, loading: true, items: [] as GalleryItem[], braveError: null, offline: false };
  const setState = (v: { loading: boolean; items: GalleryItem[]; braveError: string | null; offline: boolean }) => setDone({ key: reqKey, ...v });

  useEffect(() => {
    if (!bridge) return;
    let alive = true;
    const t = setTimeout(async () => {
      const own = (await bridge.screenPhotos.list(car.id).catch(() => [])).filter((p) => p.kind === kind).map<GalleryItem>((p) => ({ own: true, id: p.id, title: p.name, source: "Ваше фото", license: "снято вами", author: "", page: "", url: "", via: "own" }));
      if (alive) setState({ loading: true, items: own, braveError: null, offline: false });
      const r = await bridge.media.search(car.make, car.model, kind, apiKey).catch(() => null);
      if (!alive) return;
      setState({ loading: false, items: [...own, ...(r?.items ?? [])], braveError: r?.braveError ?? null, offline: !r || !r.ok });
    }, 150);
    return () => {
      alive = false;
      clearTimeout(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bridge, car.id, car.make, car.model, kind, apiKey, reloadKey]);

  return state;
}

function useImageData(carId: string, item: GalleryItem | undefined) {
  const bridge = desktopBridge();
  const [data, setData] = useState<{ key: string; url: string | null; failed: boolean } | null>(null);
  const key = item ? (item.own ? `own:${carId}:${item.id}` : item.url) : "";
  const cachedNow = key ? dataCache.get(key) : undefined;
  useEffect(() => {
    if (!bridge || !item || dataCache.has(key)) return;
    let alive = true;
    void (async () => {
      const r = item.own ? await bridge.screenPhotos.read(carId, item.id).catch(() => ({ ok: false } as const)) : await bridge.media.image(item.url).catch(() => ({ ok: false } as const));
      if (!alive) return;
      const url = "dataUrl" in r && r.ok ? (r.dataUrl ?? null) : null;
      if (url) dataCache.set(key, url);
      setData({ key, url, failed: !url });
    })();
    return () => {
      alive = false;
    };
  }, [bridge, carId, item, key]);
  if (cachedNow) return { key, url: cachedNow, failed: false };
  return data && data.key === key ? data : null;
}

/** Экран магнитолы: настоящее фото в рамке, стрелки листают фото, под экраном источник и права. */
export function MonitorGallery({ car, kind, items, loading, onRemoved }: { car: Car; kind: "before" | "after"; items: GalleryItem[]; loading: boolean; onRemoved: () => void }) {
  const bridge = desktopBridge();
  const [pos, setPos] = useState<{ kind: string; index: number }>({ kind, index: 0 });
  const index = pos.kind === kind ? pos.index : 0;
  const setIndex = (n: number | ((x: number) => number)) => setPos({ kind, index: typeof n === "function" ? n(index) : n });
  const i = items.length ? Math.min(index, items.length - 1) : 0;
  const item = items[i];
  const img = useImageData(car.id, item);
  const go = (d: number) => setIndex((x) => (items.length ? (x + d + items.length) % items.length : 0));

  return (
    <View style={{ gap: 8 }}>
      <View style={{ width: "100%", aspectRatio: 16 / 9, borderRadius: 22, overflow: "hidden", backgroundColor: "#05070B", borderWidth: 6, borderColor: "#0D1220", alignItems: "center", justifyContent: "center" }}>
        {img?.url ? (
          <Image testID="monitor-image" source={{ uri: img.url }} accessibilityLabel={item?.title} style={{ width: "100%", height: "100%" }} resizeMode="contain" />
        ) : (
          <View style={{ padding: 20, gap: 6, alignItems: "center" }}>
            <Text style={{ color: "#9FB0CC", fontWeight: "700", textAlign: "center" }}>{loading && !items.length ? "Ищу настоящие фото экрана…" : !items.length ? "Настоящих фото для этой машины не нашлось" : img?.failed ? "Это фото не загрузилось. Листайте дальше." : "Загружаю фото…"}</Text>
          </View>
        )}
        {items.length > 1 ? (
          <>
            <Pressable testID="monitor-prev" accessibilityLabel="Предыдущее фото" onPress={() => go(-1)} style={{ position: "absolute", left: 8, top: "42%", width: 46, height: 66, borderRadius: 14, backgroundColor: "#000000B0", alignItems: "center", justifyContent: "center" }}>
              <Text style={{ color: "#fff", fontSize: 34, fontWeight: "900" }}>‹</Text>
            </Pressable>
            <Pressable testID="monitor-next" accessibilityLabel="Следующее фото" onPress={() => go(1)} style={{ position: "absolute", right: 8, top: "42%", width: 46, height: 66, borderRadius: 14, backgroundColor: "#000000B0", alignItems: "center", justifyContent: "center" }}>
              <Text style={{ color: "#fff", fontSize: 34, fontWeight: "900" }}>›</Text>
            </Pressable>
          </>
        ) : null}
      </View>
      {items.length ? (
        <>
          <View style={{ flexDirection: "row", justifyContent: "center", gap: 6, alignItems: "center" }}>
            {items.slice(0, 14).map((it, n) => (
              <Pressable key={`${it.own ? it.id : it.url}`} onPress={() => setIndex(n)} style={{ width: n === i ? 14 : 8, height: 8, borderRadius: 4, backgroundColor: n === i ? colors.accent : "#33425F" }} />
            ))}
          </View>
          <Text style={{ color: colors.muted, fontSize: 12, textAlign: "center" }}>{`Фото ${i + 1} из ${items.length}`}</Text>
          {item ? (
            <View style={{ gap: 4 }}>
              <View style={{ flexDirection: "row", gap: 6, flexWrap: "wrap" }}>
                <Badge tone={item.own ? "good" : item.via === "commons" || item.via === "store" ? "accent" : "warn"} text={item.own ? "Ваше фото" : item.via === "commons" ? "Свободное фото (Wikimedia Commons)" : `Из интернета: ${item.source}`} />
              </View>
              <Muted>{`${item.title}${item.own ? "" : `. Источник: ${item.source}. Права: ${item.license}${item.author ? `, автор: ${item.author}` : ""}.`}`}</Muted>
              <View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap" }}>
                {!item.own && item.page && bridge ? (
                  <View style={{ flexGrow: 1 }}>
                    <Button title="Открыть источник" kind="ghost" onPress={() => void bridge.finder.openUrl(item.page)} />
                  </View>
                ) : null}
                {item.own && bridge ? (
                  <View style={{ flexGrow: 1 }}>
                    <Button
                      title="Удалить это фото"
                      kind="ghost"
                      onPress={() =>
                        void bridge.screenPhotos.remove(car.id, item.id).then(() => {
                          dataCache.delete(`own:${car.id}:${item.id}`);
                          setIndex(0);
                          onRemoved();
                        })
                      }
                    />
                  </View>
                ) : null}
              </View>
            </View>
          ) : null}
        </>
      ) : null}
    </View>
  );
}
