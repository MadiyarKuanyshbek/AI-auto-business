import { router } from "expo-router";
import { useState } from "react";
import { View } from "react-native";
import type { Car } from "../core/cars";
import { carYears } from "../core/cars";
import { buildRoutes, dealerRequestCn, dealerRequestRu, isChinese, type RequestData } from "../core/firmwareRoute";
import { originOf } from "../core/origin";
import { desktopBridge } from "../transport/desktop";
import { Badge, Body, Button, Card, Field, H2, Muted } from "./kit";

const TRUST_TONE = { official: "good", dealer: "accent", community: "warn" } as const;
const TRUST_TEXT = { official: "Официальный путь", dealer: "Через дилера или поддержку", community: "Сообщество, без гарантий" } as const;

async function copy(text: string): Promise<boolean> {
  try {
    const bridge = desktopBridge();
    if (bridge) return await bridge.clipboard.write(text);
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

/** Как получить файл прошивки для этой машины: данные для порталов, маршруты по порядку, готовые запросы дилеру. */
export function FirmwareRouteCard({ car, vin }: { car: Car; vin?: string }) {
  const bridge = desktopBridge();
  const [version, setVersion] = useState("");
  const [copied, setCopied] = useState<string | null>(null);
  const routes = buildRoutes(car);
  const data: RequestData = { vin, car, headUnitVersion: version, market: originOf(car.make) === "Китай" ? "уточните (Россия, Китай, Европа)" : undefined };
  const origin = originOf(car.make);

  async function doCopy(key: string, text: string) {
    const ok = await copy(text);
    setCopied(ok ? key : `${key}-fail`);
    setTimeout(() => setCopied(null), 2500);
  }

  return (
    <View testID="firmware-route">
      <Card>
        <H2>Как получить прошивку для этой машины</H2>
        <Muted>{`${car.make} ${car.model} · ${carYears(car)}${origin ? ` · ${origin}` : ""}${vin ? ` · VIN ${vin}` : ""}`}</Muted>
        {!vin ? <Muted>VIN не указан: подключите машину адаптером или введите VIN на вкладке «Поиск файлов». Многие порталы и дилеры ищут файл именно по VIN.</Muted> : null}
        <Field label="Версия мультимедиа (из «Настройки → О системе», по желанию)" value={version} onChangeText={setVersion} placeholder="например: 2.09 или T3L.2.0.5" autoCapitalize="none" testID="route-version" />

        {routes.map((r, i) => (
          <View key={`${r.kind}-${i}`} style={{ gap: 4, paddingVertical: 6 }}>
            <View style={{ flexDirection: "row", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
              <Body style={{ fontWeight: "800" }}>{`${i + 1}. ${r.title}`}</Body>
              <Badge tone={TRUST_TONE[r.trust]} text={TRUST_TEXT[r.trust]} />
            </View>
            <Muted>{r.how}</Muted>
            <Muted>{`Нужно: ${r.need.join("; ")}`}</Muted>
            {bridge ? r.links.map((l) => <Button key={l.url} title={l.title.length > 70 ? `${l.title.slice(0, 68)}…` : l.title} kind="ghost" onPress={() => void bridge.finder.openUrl(l.url)} />) : null}
          </View>
        ))}

        <Body style={{ fontWeight: "800", marginTop: 4 }}>Запрос дилеру или поддержке</Body>
        <View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap" }}>
          <View style={{ flexGrow: 1 }}>
            <Button testID="route-copy-ru" title={copied === "ru" ? "Скопировано" : "Скопировать запрос (русский)"} kind="ghost" onPress={() => void doCopy("ru", dealerRequestRu(data))} />
          </View>
          {isChinese(car.make) ? (
            <View style={{ flexGrow: 1 }}>
              <Button testID="route-copy-cn" title={copied === "cn" ? "Скопировано" : "Скопировать запрос (китайский)"} kind="ghost" onPress={() => void doCopy("cn", dealerRequestCn(data))} />
            </View>
          ) : null}
          {vin ? (
            <View style={{ flexGrow: 1 }}>
              <Button testID="route-copy-vin" title={copied === "vin" ? "VIN скопирован" : "Скопировать VIN"} kind="ghost" onPress={() => void doCopy("vin", vin)} />
            </View>
          ) : null}
        </View>
        {copied?.endsWith("-fail") ? <Muted>Не удалось скопировать: выделите текст запроса вручную.</Muted> : null}

        <Body style={{ fontWeight: "800", marginTop: 4 }}>Когда файл получен</Body>
        <Muted>1. Нажмите «Добавить файл с компьютера» ниже: он попадёт на проверку и в папку этой машины.</Muted>
        <Muted>2. «Центр проверки» покажет тип файла, антивирус, целостность и подходит ли он машине.</Muted>
        <Muted>3. Перед записью приложение сохраняет оригинал блока.</Muted>
        <Muted>4. Записывайте только на стоящей машине с заряженной батареей.</Muted>
        <Button title="Открыть Центр проверки" kind="ghost" onPress={() => router.push("/files/review")} />
      </Card>
    </View>
  );
}
