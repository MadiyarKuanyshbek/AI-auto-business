import { useEffect, useState } from "react";
import { Pressable, Switch, Text, View } from "react-native";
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
  const [hostInfo, setHostInfo] = useState<{ running: boolean; port?: number; addresses?: string[] } | null>(null);
  const [hostError, setHostError] = useState<string | null>(null);
  const [showKey, setShowKey] = useState(false);

  useEffect(() => {
    if (!bridge) return;
    const t = setTimeout(() => void bridge.sync.hostStatus().then(setHostInfo), 150);
    return () => clearTimeout(t);
  }, [bridge, sync.host?.enabled]);

  const makeToken = () => Array.from(crypto.getRandomValues(new Uint8Array(18)), (b) => b.toString(16).padStart(2, "0")).join("");

  async function toggleHost(on: boolean) {
    if (!bridge) return;
    setHostError(null);
    if (!on) {
      await bridge.sync.hostStop();
      store.setSync({ host: { enabled: false, token: sync.host?.token ?? makeToken(), port: sync.host?.port ?? 47600 } });
      setHostInfo({ running: false });
      return;
    }
    const token = sync.host?.token || makeToken();
    const port = sync.host?.port ?? 47600;
    const r = await bridge.sync.hostStart(token, port);
    if (!r.ok) return setHostError(r.error ?? "Не удалось запустить сервер");
    store.setSync({ host: { enabled: true, token, port } });
    setHostInfo({ running: true, port: r.port, addresses: r.addresses });
  }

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
        <>
          <Card>
            <H2>Сервер на этом компьютере (свой, бесплатный)</H2>
            <Muted>Самый простой свой сервер: один компьютер в мастерской становится сервером, остальные подключаются к нему по адресу и ключу в той же сети. Ничего не нужно покупать и регистрировать. Работает, пока этот компьютер и приложение включены.</Muted>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
              <View style={{ flex: 1 }}>
                <Body style={{ fontWeight: "700" }}>Включить сервер на этом компьютере</Body>
                <Muted>При первом включении Windows спросит разрешение для сети: нажмите «Разрешить» (только частные сети).</Muted>
              </View>
              <Switch testID="switch-host" value={!!sync.host?.enabled && !!hostInfo?.running} onValueChange={(v) => void toggleHost(v)} trackColor={{ true: colors.accent }} />
            </View>
            {hostError ? <Badge tone="bad" text={hostError} /> : null}
            {hostInfo?.running ? (
              <View style={{ gap: 6 }}>
                <Badge tone="good" text="Сервер работает" />
                <Body style={{ fontWeight: "700" }}>Адрес для других компьютеров:</Body>
                {(hostInfo.addresses?.length ? hostInfo.addresses : ["адрес этого компьютера"]).map((a) => (
                  <Body key={a} style={{ fontFamily: "monospace" }}>{`http://${a}:${hostInfo.port}/sync`}</Body>
                ))}
                <Body style={{ fontWeight: "700" }}>Ключ доступа:</Body>
                <Body style={{ fontFamily: "monospace" }}>{showKey ? sync.host?.token : "••••••••••••••••••••••••"}</Body>
                <View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap" }}>
                  <View style={{ flexGrow: 1 }}>
                    <Button title={showKey ? "Скрыть ключ" : "Показать ключ"} kind="ghost" onPress={() => setShowKey((v) => !v)} />
                  </View>
                  <View style={{ flexGrow: 1 }}>
                    <Button
                      title="Подключить этот же компьютер"
                      kind="ghost"
                      onPress={() => store.setSync({ serverUrl: `http://127.0.0.1:${hostInfo.port}/sync`, token: sync.host?.token })}
                    />
                  </View>
                </View>
                <Muted>На других компьютерах: «Синхронизация» → «Свой сервер» → вставьте адрес и ключ.</Muted>
              </View>
            ) : null}
          </Card>
          <Card>
            <H2>Подключиться к серверу</H2>
            <Muted>Адрес сервера другого компьютера (http://192.168…:47600/sync) или облачного сервера (https). Из интернета принимается только https, по обычному http только адреса вашей сети.</Muted>
            <Field label="Адрес сервера" value={sync.serverUrl ?? ""} onChangeText={(t) => store.setSync({ serverUrl: t.trim() })} placeholder="http://192.168.1.20:47600/sync" autoCapitalize="none" />
            <Field label="Ключ доступа" value={sync.token ?? ""} onChangeText={(t) => store.setSync({ token: t.trim() })} placeholder="длинный секретный ключ" autoCapitalize="none" secureTextEntry />
            {sync.serverUrl && !/^https:\/\//.test(sync.serverUrl) && !/^http:\/\/(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(sync.serverUrl) ? <Badge tone="bad" text="Адрес должен начинаться с https:// или быть адресом в вашей сети (http://192.168…)" /> : null}
            <Muted>Облачный вариант (Cloudflare, бесплатно) описан в server/README.md.</Muted>
          </Card>
        </>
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
