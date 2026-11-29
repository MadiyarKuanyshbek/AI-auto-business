import { useState } from "react";
import { Pressable, Text, View } from "react-native";
import { useBackground } from "../../../background";
import { useStore } from "../../../storage/store";
import { desktopBridge } from "../../../transport/desktop";
import { Badge, Body, Button, Card, Field, H1, H2, Muted, Screen, colors } from "../../../ui/kit";

/** Синхронизация между компьютерами: через общую папку (OneDrive, Google Drive, Dropbox) или свой сервер. Пока можно оставить выключенной. */
export default function SyncScreen() {
  const bridge = desktopBridge();
  const store = useStore();
  const bg = useBackground();
  const { sync } = store.data;
  const [message, setMessage] = useState<string | null>(null);

  const mode = (m: "off" | "folder" | "server", label: string) => (
    <Pressable key={m} testID={`sync-mode-${m}`} onPress={() => store.setSync({ mode: m })} style={{ flexGrow: 1, paddingVertical: 10, paddingHorizontal: 12, borderRadius: 10, alignItems: "center", backgroundColor: sync.mode === m ? colors.accent : colors.card, borderWidth: 1, borderColor: colors.border }}>
      <Text style={{ color: colors.text, fontWeight: "700" }}>{label}</Text>
    </Pressable>
  );

  async function chooseFolder() {
    if (!bridge) return;
    const folder = await bridge.sync.chooseFolder();
    if (folder) store.setSync({ folder, mode: "folder" });
  }

  async function run() {
    setMessage("Синхронизирую…");
    setMessage(await bg.syncNow());
  }

  if (!bridge) {
    return (
      <Screen>
        <H1>Синхронизация</H1>
        <Card>
          <Muted>Синхронизация работает в настольной программе AutoFlash для Windows.</Muted>
        </Card>
      </Screen>
    );
  }

  return (
    <Screen>
      <H1>Синхронизация между компьютерами</H1>
      <Muted>Нужна, если вы работаете на нескольких компьютерах и хотите, чтобы там были одни и те же заметки и настройки. Пока можно ничего не включать: приложение работает и так.</Muted>

      <Card>
        <H2>Что передаётся</H2>
        <Body>• База знаний: ваши записи о проблемах и магнитолах</Body>
        <Body>• Конфигурации машин (комплектация, двигатель, коробка…)</Body>
        <Body>• Оценки сайтов и ваши отметки статусов файлов</Body>
        <Muted>Сами файлы, прошивки, копии блоков и данные клиентов не передаются. Побеждает более новое изменение, удаление тоже передаётся.</Muted>
      </Card>

      <View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap" }}>
        {mode("off", "Выключена")}
        {mode("folder", "Общая папка")}
        {mode("server", "Свой сервер")}
      </View>

      {sync.mode === "folder" ? (
        <Card>
          <H2>Общая папка</H2>
          <Muted>Выберите папку, которая синхронизируется сама: OneDrive, Google Drive, Dropbox или сетевая папка. В ней появится файл autoflash-sync.json. На другом компьютере выберите ту же папку. Бесплатно и без своего сервера.</Muted>
          <Body>{sync.folder ? `Папка: ${sync.folder}` : "Папка не выбрана"}</Body>
          <Button title={sync.folder ? "Выбрать другую папку" : "Выбрать папку"} kind="ghost" onPress={() => void chooseFolder()} />
        </Card>
      ) : null}

      {sync.mode === "server" ? (
        <Card>
          <H2>Свой сервер</H2>
          <Muted>Бесплатный вариант: небольшой скрипт на Cloudflare Workers (бесплатный тариф). Он лежит в папке server проекта вместе с инструкцией на 5 минут. После установки вставьте сюда адрес и ключ. Только https.</Muted>
          <Field label="Адрес сервера (https)" value={sync.serverUrl ?? ""} onChangeText={(t) => store.setSync({ serverUrl: t.trim() })} placeholder="https://имя.workers.dev/sync" autoCapitalize="none" />
          <Field label="Ключ доступа" value={sync.token ?? ""} onChangeText={(t) => store.setSync({ token: t.trim() })} placeholder="длинный секретный ключ" autoCapitalize="none" secureTextEntry />
          {sync.serverUrl && !sync.serverUrl.startsWith("https://") ? <Badge tone="bad" text="Адрес должен начинаться с https://" /> : null}
        </Card>
      ) : null}

      {sync.mode !== "off" ? (
        <Card>
          <Button title={bg.syncing ? "Синхронизирую…" : "Синхронизировать сейчас"} disabled={bg.syncing} onPress={() => void run()} />
          {message ? <Badge tone={message.includes("не удалась") ? "bad" : "good"} text={message} /> : null}
          <Muted>{sync.lastAt ? `Последний раз: ${new Date(sync.lastAt).toLocaleString("ru-RU")}. ${sync.lastResult ?? ""}` : "Ещё не синхронизировали. Дальше это происходит само каждые 10 минут, пока приложение открыто."}</Muted>
        </Card>
      ) : (
        <Card>
          <Muted>Синхронизация выключена. Данные хранятся только на этом компьютере (и в ежедневной резервной копии).</Muted>
        </Card>
      )}
    </Screen>
  );
}
