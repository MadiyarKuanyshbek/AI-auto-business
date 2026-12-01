// Собирает desktop/registry.json для поискового движка (главный процесс не читает TypeScript).
import { writeFileSync } from "node:fs";
import { ALL_CARS } from "../src/core/cars";
import { COMMUNITY, FILEHOSTS, OFFICIAL, STORES } from "../src/core/finder";
import { ORIGIN_OF } from "../src/core/origin";
import { MAKE_INFO } from "../src/core/registryData";
import { UPDATE_SOURCES } from "../src/core/updateSources";

const makes = [...new Set(ALL_CARS.map((c) => c.make))].map((make) => ({
  make,
  origin: ORIGIN_OF[make] ?? null,
  ...(MAKE_INFO[make] ?? { platforms: [] }),
  cars: ALL_CARS.filter((c) => c.make === make).map((c) => ({ id: c.id, model: c.model, from: c.from, to: c.to, aliases: c.aliases })),
}));
const out = { version: 1, makes, trust: { official: OFFICIAL, stores: STORES, community: COMMUNITY, filehosts: FILEHOSTS }, updateSources: UPDATE_SOURCES };
writeFileSync("desktop/registry.json", JSON.stringify(out), "utf8");
console.log("марок", makes.length, "моделей", ALL_CARS.length, "источников", UPDATE_SOURCES.length);
