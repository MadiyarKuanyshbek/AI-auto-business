// Страны происхождения марок каталога: чтобы работать по порядку (сначала китайские, потом корейские, японские и так далее).
import { ALL_CARS } from "./cars";
import { UPDATE_SOURCES, type SourceStatus } from "./updateSources";

export type Origin = "Китай" | "Корея" | "Япония" | "Германия" | "США" | "Франция" | "Италия" | "Великобритания" | "Россия" | "Швеция" | "Чехия" | "Испания" | "Узбекистан";

/** Порядок работы: китайские первыми, остальные по очереди. */
export const ORIGIN_ORDER: Origin[] = ["Китай", "Корея", "Япония", "Германия", "США", "Франция", "Италия", "Великобритания", "Россия", "Швеция", "Чехия", "Испания", "Узбекистан"];

export const ORIGIN_OF: Record<string, Origin> = {
  BYD: "Китай", Changan: "Китай", Chery: "Китай", DongFeng: "Китай", Exeed: "Китай", FAW: "Китай", Foton: "Китай", GAC: "Китай", Geely: "Китай",
  "Great Wall": "Китай", Haval: "Китай", Hongqi: "Китай", JAC: "Китай", Jetour: "Китай", Kaiyi: "Китай", Li: "Китай", Lifan: "Китай", Omoda: "Китай", Tank: "Китай", Zeekr: "Китай",
  Daewoo: "Корея", Genesis: "Корея", Hyundai: "Корея", Kia: "Корея", SsangYong: "Корея",
  Honda: "Япония", Infiniti: "Япония", Isuzu: "Япония", Lexus: "Япония", Mazda: "Япония", Mitsubishi: "Япония", Nissan: "Япония", Subaru: "Япония", Suzuki: "Япония", Toyota: "Япония",
  Audi: "Германия", BMW: "Германия", "Mercedes-Benz": "Германия", Opel: "Германия", Porsche: "Германия", Smart: "Германия", Volkswagen: "Германия",
  Cadillac: "США", Chevrolet: "США", Chrysler: "США", Dodge: "США", Ford: "США", Jeep: "США", Tesla: "США",
  Citroen: "Франция", Peugeot: "Франция", Renault: "Франция",
  "Alfa Romeo": "Италия", Ferrari: "Италия", Fiat: "Италия", Lamborghini: "Италия", Maserati: "Италия",
  "Aston Martin": "Великобритания", Bentley: "Великобритания", Jaguar: "Великобритания", "Land Rover": "Великобритания", Mini: "Великобритания", "Rolls-Royce": "Великобритания",
  Lada: "Россия", UAZ: "Россия", GAZ: "Россия",
  Volvo: "Швеция", Skoda: "Чехия", SEAT: "Испания", Cupra: "Испания", Ravon: "Узбекистан",
};

export const originOf = (make: string): Origin | undefined => ORIGIN_OF[make];

export type OriginGroup = { origin: Origin; makes: { make: string; cars: number }[]; cars: number };

/** Марки каталога, сгруппированные по странам в нужном порядке. Марка без страны попадёт в конец с пометкой в тестах. */
export function groupByOrigin(): OriginGroup[] {
  const counts = new Map<string, number>();
  for (const c of ALL_CARS) counts.set(c.make, (counts.get(c.make) ?? 0) + 1);
  return ORIGIN_ORDER.map((origin) => {
    const makes = [...counts.entries()].filter(([m]) => ORIGIN_OF[m] === origin).map(([make, cars]) => ({ make, cars })).sort((a, b) => a.make.localeCompare(b.make));
    return { origin, makes, cars: makes.reduce((a, m) => a + m.cars, 0) };
  }).filter((g) => g.makes.length > 0);
}

const RANK: SourceStatus[] = ["file", "portal", "doc", "community"];

/** Что найдено по обновлениям для марки: лучший из статусов источников или «не найдено». */
export function makeFirmwareStatus(make: string): { status: SourceStatus | "none"; sources: number } {
  const key = make.toLowerCase();
  const names = (s: { make: string }) => {
    const base = s.make.split("(")[0].toLowerCase();
    const tokens = base.split(/[/,]/).map((x) => x.trim()).filter(Boolean);
    if (/great wall/i.test(s.make)) tokens.push("haval", "tank");
    return tokens;
  };
  const list = UPDATE_SOURCES.filter((s) => names(s).includes(key));
  for (const st of RANK) if (list.some((s) => s.status === st)) return { status: st, sources: list.length };
  return { status: "none", sources: 0 };
}
