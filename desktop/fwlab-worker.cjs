// Отдельный процесс для лаборатории: тяжёлый разбор прошивок (распаковка разделов, чтение образов) не блокирует
// окно программы. Запускается через child_process.fork; получает путь к файлу, возвращает паспорт.
"use strict";
const fwlab = require("./fwlab.cjs");

process.on("message", async (msg) => {
  if (!msg || msg.type !== "analyze") return;
  try {
    const p = await fwlab.analyze(msg.file, { onStage: (s) => process.send({ type: "stage", stage: s }) });
    process.send({ type: "done", passport: p });
  } catch (e) {
    process.send({ type: "error", error: e instanceof Error ? e.message : String(e) });
  }
});
