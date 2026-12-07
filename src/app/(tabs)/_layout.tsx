import { Tabs, router } from "expo-router";
import { Text, useWindowDimensions } from "react-native";
import { colors } from "../../ui/kit";

const icon = (glyph: string) =>
  function TabIcon({ focused }: { focused: boolean }) {
    return <Text style={{ fontSize: 20, opacity: focused ? 1 : 0.55 }}>{glyph}</Text>;
  };

/** Пункты меню по порядку рабочего процесса мастера: подключился → увидел авто и данные → доработки → заказы. */
/** hasStack — у раздела свой вложенный стек (детали с кнопкой «Назад»), заголовок рисует он сам. */
const SCREENS = [
  { name: "index", title: "Подключение и прошивки", step: 1, glyph: "🔌" },
  { name: "interface", title: "Экран магнитолы", step: 2, glyph: "🖥️" },
  { name: "files", title: "Поиск файлов", step: 3, glyph: "🔎", hasStack: true },
  { name: "history", title: "История работ", step: 4, glyph: "📋" },
] as const;

export default function TabsLayout() {
  const { width } = useWindowDimensions();
  // На компьютере и планшете меню слева вертикально; на телефоне — снизу.
  const wide = width >= 820;

  return (
    <Tabs
      screenOptions={{
        headerStyle: { backgroundColor: colors.bg },
        headerTintColor: colors.text,
        sceneStyle: { backgroundColor: colors.bg },
        animation: "none",
        tabBarPosition: wide ? "left" : "bottom",
        tabBarVariant: wide ? "material" : undefined,
        tabBarLabelPosition: wide ? "beside-icon" : undefined,
        tabBarStyle: wide
          ? { backgroundColor: colors.card, borderRightColor: colors.border, borderRightWidth: 1, width: 320, minWidth: 320, maxWidth: 320 }
          : { backgroundColor: colors.card, borderTopColor: colors.border },
        tabBarItemStyle: wide ? { justifyContent: "flex-start", paddingHorizontal: 8, height: 46 } : undefined,
        tabBarLabelStyle: wide ? { fontSize: 14, fontWeight: "600", marginLeft: 4 } : undefined,
        tabBarActiveTintColor: colors.accent,
        tabBarInactiveTintColor: colors.muted,
        tabBarActiveBackgroundColor: wide ? colors.cardAlt : undefined,
      }}
    >
      {/* Раздел «Блоки, библиотека и сохранённые копии»: открывается из первой вкладки, в меню его нет. */}
      <Tabs.Screen name="cars" options={{ tabBarButton: () => null, tabBarItemStyle: { display: "none", height: 0, width: 0, padding: 0, margin: 0 }, headerShown: false }} />
      {SCREENS.map((s) => (
        <Tabs.Screen
          key={s.name}
          name={s.name}
          options={{
            title: s.title,
            headerShown: !("hasStack" in s),
            tabBarLabel: wide ? `${s.step}. ${s.title}` : s.title,
            tabBarIcon: icon(s.glyph),
          }}
          // Вкладка со вложенными экранами открывается с начала (поиск), а не там, где остановились раньше.
          listeners={"hasStack" in s ? { tabPress: () => { setTimeout(() => router.dismissTo("/files"), 0); } } : undefined}
        />
      ))}
    </Tabs>
  );
}
