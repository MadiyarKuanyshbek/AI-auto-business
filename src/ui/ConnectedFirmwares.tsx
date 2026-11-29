import { router } from "expo-router";
import { View } from "react-native";
import { SHELVES, carLabel, type ShelfItem } from "../core/shelves";
import { installActionFor } from "./installAction";
import { useSession } from "../session";
import { Badge, Body, Button, Card, H2, Muted } from "./kit";
import { StatusBadge } from "./StatusBadge";
import { useCarShelves, useConnectedCar } from "./useCarShelves";

const STATUS_TONE = { ready: "good", demo: "accent", mockup: "warn", guide: "muted", app: "accent" } as const;

/** После подключения: прошивки и файлы для этой машины, каждая отдельно: для чего, от чего, что изменится и что нажать. */
export function ConnectedFirmwares() {
  const { liveScan, packages, codingPackages } = useSession();
  const car = useConnectedCar();
  const { items, shelves } = useCarShelves(car);

  if (!liveScan) return null;
  if (!car || !shelves) {
    return (
      <Card>
        <H2>Прошивки и файлы</H2>
        <Muted>Эту машину не удалось найти в каталоге. Откройте вкладку «Поиск файлов» и выберите её вручную: там тоже всё разложено по полкам.</Muted>
      </Card>
    );
  }

  const primary = (it: ShelfItem) => {
    const act = installActionFor(it, packages, codingPackages, liveScan!.ecus);
    return act ? { title: act.title, run: () => router.push(act.route as never) } : null;
  };

  return (
    <View style={{ gap: 10 }}>
      <H2>Прошивки и файлы для этой машины</H2>
      <Muted>{`${carLabel(car)}. Каждая позиция отдельно: для чего она и от чего помогает.`}</Muted>
      {SHELVES.map((s) => {
        const list = shelves[s.id];
        if (s.id === "firmware" && list.length === 0) {
          return (
            <Card key={s.id}>
              <Body style={{ fontWeight: "800" }}>{`${s.icon} ${s.title}`}</Body>
              <Muted>Для блоков этой машины в библиотеке пока нет пакетов. Добавьте файл на вкладке «Поиск файлов»: после проверки он появится здесь.</Muted>
              <Button title="Открыть файлы этой машины" kind="ghost" onPress={() => router.push({ pathname: "/files/car", params: { id: car.id } })} />
            </Card>
          );
        }
        if (list.length === 0) return null;
        return (
          <View key={s.id} style={{ gap: 8 }}>
            <Muted>{`${s.icon} ${s.title}`}</Muted>
            {list.map((it) => {
              const act = primary(it);
              return (
                <Card key={it.id}>
                  <Body style={{ fontWeight: "800" }}>{it.title.replace(`${carLabel(car)}: `, "")}</Body>
                  <View style={{ flexDirection: "row", gap: 6, flexWrap: "wrap" }}>
                    <Badge tone={STATUS_TONE[it.status]} text={it.statusText} />
                    {it.fileStatus ? <StatusBadge status={it.fileStatus} compact /> : null}
                  </View>
                  <Body>{`Для чего: ${it.forWhat}`}</Body>
                  <Muted>{`От чего: ${it.solves ?? ""}`}</Muted>
                  <Muted>{`Что изменится: ${it.inCar[0] ?? "—"}`}</Muted>
                  <View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap" }}>
                    {act ? (
                      <View style={{ flexGrow: 1 }}>
                        <Button title={act.title} onPress={act.run} />
                      </View>
                    ) : null}
                    <View style={{ flexGrow: 1 }}>
                      <Button title="Подробнее" kind="ghost" onPress={() => router.push({ pathname: "/files/item", params: { car: car.id, item: it.id } })} />
                    </View>
                  </View>
                </Card>
              );
            })}
          </View>
        );
      })}
    </View>
  );
}
