import { View } from "react-native";
import { connectionKindText } from "../core/background";
import { carYears, type Car } from "../core/cars";
import { configSummary, type CarConfig } from "../core/carConfig";
import { SHELVES, carLabel, type ShelfId, type ShelfItem } from "../core/shelves";
import type { ScannedEcu } from "../core/scanner";
import type { HeadUnitSnapshot } from "../storage/model";
import { Badge, Body, Card, H1, Muted, Row } from "./kit";

type Props = {
  car: Car;
  config: CarConfig | undefined;
  shelves: Record<ShelfId, ShelfItem[]>;
  connection: { kind: string; label: string } | null;
  vin?: string;
  ecus: ScannedEcu[] | null;
  headUnit?: HeadUnitSnapshot;
  issues: number;
  lastAction?: string;
};

/** Лёгкая единая карточка автомобиля: что это за машина, как подключена, что известно и что на полках. */
export function CarCard({ car, config, shelves, connection, vin, ecus, headUnit, issues, lastAction }: Props) {
  const read = ecus ? ecus.filter((e) => e.ident.softwareNumber || e.ident.softwareVersion).length : 0;
  const head = headUnit ? [headUnit.device, headUnit.props["ro.build.version.release"] ? `Android ${headUnit.props["ro.build.version.release"]}` : null, headUnit.props["ro.product.cpu.abi"]].filter(Boolean).join(" · ") : config?.head ? { android: "Магнитола на Android", factory: "Штатная (закрытая система)", unknown: "Тип не указан" }[config.head] : "Неизвестна: укажите в конфигурации или подключите магнитолу";
  return (
    <Card>
      <H1>{carLabel(car)}</H1>
      <View style={{ flexDirection: "row", gap: 6, flexWrap: "wrap" }}>
        <Badge text={`Годы выпуска: ${carYears(car)}`} />
        {connection ? <Badge tone="good" text={`Подключена: ${connectionKindText(connection.kind)}`} /> : <Badge text="Не подключена" />}
      </View>
      <Row label="Подключение" value={connection ? connection.label : "нет"} />
      {vin ? <Row label="VIN" value={vin} mono /> : null}
      <Row label="Конфигурация" value={configSummary(config)} />
      <Row label="Магнитола" value={head} />
      <Row label="Блоки" value={ecus ? `прочитано ${ecus.length}, номер ПО известен у ${read}` : "подключитесь, чтобы прочитать"} />
      <Row label="Файлы на полках" value={SHELVES.map((s) => `${s.title.toLowerCase()} ${shelves[s.id].length}`).join(" · ")} />
      <Row label="Известные проблемы" value={issues ? `записей: ${issues}` : "нет"} />
      {lastAction ? <Row label="Последнее действие" value={lastAction} /> : null}
      <Muted>Короткая сводка. Подробности ниже на этой странице.</Muted>
    </Card>
  );
}
