import { useEffect, useState } from "react";
import { Card, Muted, Body } from "./kit";

/** Есть ли интернет (по сведениям системы). Обновляется само, когда связь появляется или пропадает. */
export function useOnline(): boolean {
  const read = () => (typeof navigator !== "undefined" && typeof navigator.onLine === "boolean" ? navigator.onLine : true);
  const [online, setOnline] = useState(read);
  useEffect(() => {
    if (typeof window === "undefined" || !window.addEventListener) return;
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    return () => {
      window.removeEventListener("online", on);
      window.removeEventListener("offline", off);
    };
  }, []);
  return online;
}

/** Плашка «нет интернета»: что перестало работать и что работает без сети. */
export function OfflineNote({ here }: { here: "search" | "car" | "item" }) {
  const online = useOnline();
  if (online) return null;
  const lost = { search: "определение модели и двигателя по VIN из интернета", car: "поиск файлов в интернете, скачивание по ссылке и фотографии", item: "фотографии салона и скачивание приложений" }[here];
  return (
    <Card tone="warn">
      <Body style={{ fontWeight: "800" }}>Нет интернета</Body>
      <Muted>{`Сейчас не работает: ${lost}.`}</Muted>
      <Muted>Работает без сети: каталог машин, полки и инструкции, анимация салона, проверка файлов с компьютера, чтение блоков через адаптер и установка из библиотеки. Когда связь появится, страница обновится сама.</Muted>
    </Card>
  );
}
