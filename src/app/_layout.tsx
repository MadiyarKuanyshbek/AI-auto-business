import { Stack, type ErrorBoundaryProps } from "expo-router";
import { useEffect } from "react";
import { Pressable, Text, View } from "react-native";
import { logEvent } from "../liveLog";
import { SessionProvider, useSession } from "../session";
import { StoreProvider, useStore } from "../storage/store";
import { StatusBar } from "expo-status-bar";
import { BackgroundProvider } from "../background";
import { DesktopChooser } from "../ui/DesktopChooser";
import { Dock } from "../ui/Dock";
import { colors } from "../ui/kit";

/** Показывает, какая операция сейчас держит адаптер: остальные ждут своей очереди. */
function AdapterBusyBar() {
  const { busy } = useSession();
  if (!busy) return null;
  // Плавающая подсказка в углу: не сдвигает содержимое и меню, не перехватывает нажатия.
  return (
    <View pointerEvents="none" style={{ position: "absolute", right: 16, bottom: 12, maxWidth: 460, zIndex: 50, backgroundColor: "#1E3A5F", borderRadius: 10, paddingVertical: 8, paddingHorizontal: 12, borderWidth: 1, borderColor: "#2F5C93" }}>
      <Text style={{ color: "#CFE3FF", fontSize: 12 }}>Адаптер занят: {busy}. Остальные операции с автомобилем подождут окончания.</Text>
    </View>
  );
}

/** Полоса сверху, если данные не удаётся сохранить: иначе пользователь потеряет их молча. */
function SaveBanner() {
  const { saveError } = useStore();
  if (!saveError) return null;
  return (
    <View style={{ backgroundColor: "#7F1D1D", padding: 10 }}>
      <Text style={{ color: "#fff", fontWeight: "700", textAlign: "center" }}>{saveError}</Text>
    </View>
  );
}

export default function RootLayout() {
  // Необработанные ошибки не пропадают молча: они попадают в журнал событий на первой вкладке.
  useEffect(() => {
    if (typeof window === "undefined" || !window.addEventListener) return;
    const onRejection = (e: PromiseRejectionEvent) => logEvent(`Ошибка: ${e.reason instanceof Error ? e.reason.message : String(e.reason)}`);
    window.addEventListener("unhandledrejection", onRejection);
    return () => window.removeEventListener("unhandledrejection", onRejection);
  }, []);
  return (
    <StoreProvider>
      <SessionProvider>
        <StatusBar style="light" />
        <SaveBanner />
        <DesktopChooser />
        <BackgroundProvider>
        <View style={{ flex: 1 }}>
        <Stack
          screenOptions={{
            headerStyle: { backgroundColor: colors.bg },
            headerTintColor: colors.text,
            contentStyle: { backgroundColor: colors.bg },
          }}
        >
          <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        </Stack>
        <Dock />
        <AdapterBusyBar />
        </View>
        </BackgroundProvider>
      </SessionProvider>
    </StoreProvider>
  );
}

/** Если экран упал с ошибкой, показываем понятное сообщение и кнопку повтора вместо белого окна. */
export function ErrorBoundary({ error, retry }: ErrorBoundaryProps) {
  return (
    <View style={{ flex: 1, backgroundColor: colors.bg, alignItems: "center", justifyContent: "center", padding: 24, gap: 12 }}>
      <Text style={{ color: colors.text, fontSize: 20, fontWeight: "800" }}>Что-то пошло не так</Text>
      <Text style={{ color: colors.muted, textAlign: "center" }}>Данные сохранены. Нажмите «Повторить»; если ошибка остаётся, перезапустите приложение.</Text>
      <Text style={{ color: colors.muted, fontSize: 12, textAlign: "center" }}>{error.message}</Text>
      <Pressable onPress={retry} style={{ backgroundColor: colors.accent, paddingVertical: 12, paddingHorizontal: 24, borderRadius: 10 }}>
        <Text style={{ color: "#fff", fontWeight: "800" }}>Повторить</Text>
      </Pressable>
    </View>
  );
}
