import { useLocalSearchParams } from "expo-router";
import { DiscoveryPanel } from "../../../ui/DiscoveryPanel";

/** Firmware Discovery: прошивки по машинам, постоянный поиск, каталог найденных файлов, источники и экспорт. */
export default function DiscoveryScreen() {
  const { tab } = useLocalSearchParams<{ tab?: string }>();
  return <DiscoveryPanel initialTab={tab} />;
}
