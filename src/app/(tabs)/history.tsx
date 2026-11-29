import { Card, H1, Muted, Screen } from "../../ui/kit";

/** Пятая вкладка. Пока только заготовка: позже сюда само приложение будет записывать каждую выполненную с машиной работу. */
export default function HistoryTab() {
  return (
    <Screen>
      <H1>История сделанных работ</H1>
      <Card>
        <Muted>Здесь пока ничего нет.</Muted>
      </Card>
    </Screen>
  );
}
