import { Stack } from "expo-router";
import { colors } from "../../../ui/kit";

export default function FilesLayout() {
  return (
    <Stack
      screenOptions={{
        headerStyle: { backgroundColor: colors.bg },
        headerTintColor: colors.text,
        contentStyle: { backgroundColor: colors.bg },
        headerBackTitle: "Назад",
      }}
    >
      <Stack.Screen name="index" options={{ title: "Поиск файлов" }} />
      <Stack.Screen name="car" options={{ title: "Файлы для автомобиля" }} />
      <Stack.Screen name="log" options={{ title: "Журнал и источники" }} />
      <Stack.Screen name="review" options={{ title: "Центр проверки" }} />
      <Stack.Screen name="sync" options={{ title: "Синхронизация" }} />
      <Stack.Screen name="discovery" options={{ title: "Firmware Discovery" }} />
      <Stack.Screen name="item" options={{ title: "Что это за файл" }} />
    </Stack>
  );
}
