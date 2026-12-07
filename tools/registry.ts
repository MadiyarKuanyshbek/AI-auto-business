// Собирает desktop/registry.json для поискового движка (главный процесс не читает TypeScript).
import { writeFileSync } from "node:fs";
import { ALL_CARS } from "../src/core/cars";
import { COMMUNITY, FILEHOSTS, OFFICIAL, STORES } from "../src/core/finder";
import { ORIGIN_OF } from "../src/core/origin";
import { MAKE_INFO } from "../src/core/registryData";
import { EXTRA_CHINA, EXTRA_MODELS_KZ, KZ_PRIORITY } from "../src/core/registryExtra";
import { UPDATE_SOURCES } from "../src/core/updateSources";

const makes = [...new Set(ALL_CARS.map((c) => c.make))].map((make) => ({
  make,
  origin: ORIGIN_OF[make] ?? null,
  ...(MAKE_INFO[make] ?? { platforms: [] }),
  cars: ALL_CARS.filter((c) => c.make === make).map((c) => ({ id: c.id, model: c.model, from: c.from, to: c.to, aliases: c.aliases })),
}));
// Китайские марки и модели, которых нет в базе диагностики: только для поиска прошивок.
const have = new Set(makes.map((m) => m.make.toLowerCase()));
for (const [make, e] of Object.entries(EXTRA_CHINA)) {
  if (have.has(make.toLowerCase())) continue;
  const slug = make.toLowerCase().replace(/[^a-z0-9]+/g, "-");
  makes.push({
    make,
    origin: "Китай",
    ...{ platforms: e.platforms ?? [], zh: e.zh },
    cars: e.models.map((model) => ({ id: `x-${slug}-${model.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`, model, from: undefined, to: undefined, aliases: undefined })),
  } as unknown as (typeof makes)[number]);
}
// Недостающие модели казахстанского рынка для уже существующих марок
const normName = (s: string) => s.toLowerCase().replace(/[^a-z0-9а-я]+/g, "");
for (const [make, models] of Object.entries(EXTRA_MODELS_KZ)) {
  const m = makes.find((x) => x.make.toLowerCase() === make.toLowerCase());
  if (!m) continue;
  const have = new Set(m.cars.map((c) => normName(c.model)));
  const slug = make.toLowerCase().replace(/[^a-z0-9]+/g, "-");
  for (const model of models) {
    if (have.has(normName(model))) continue;
    have.add(normName(model));
    m.cars.push({ id: `kz-${slug}-${model.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`, model, from: undefined, to: undefined, aliases: undefined } as unknown as (typeof m.cars)[number]);
  }
}
const out = { version: 1, kzPriority: KZ_PRIORITY, makes, trust: { official: OFFICIAL, stores: STORES, community: COMMUNITY, filehosts: FILEHOSTS }, updateSources: UPDATE_SOURCES };
writeFileSync("desktop/registry.json", JSON.stringify(out), "utf8");
console.log("марок", makes.length, "моделей", ALL_CARS.length, "источников", UPDATE_SOURCES.length);
