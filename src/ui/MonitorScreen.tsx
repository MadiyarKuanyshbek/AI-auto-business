import { usePathname } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { Pressable, Text, View } from "react-native";
import Svg, { Circle, Defs, G, Line, LinearGradient, Path, Rect, Stop, Text as SvgText } from "react-native-svg";
import type { MonitorApp, MonitorState, PageId } from "../core/monitor";
import { colors } from "./kit";

const W = 1000;
const H = 560;
const PAGE_TITLE: Record<PageId, string> = { home: "Главная", apps: "Приложения", apps2: "Приложения 2", apps3: "Приложения 3", settings: "Настройки" };
const CHUNK: Partial<Record<PageId, number>> = { apps: 0, apps2: 1, apps3: 2 };

type Props = {
  state: MonitorState;
  page: PageId;
  onPage: (p: PageId) => void;
  accent: string;
  brand: string;
  mode: "before" | "after";
  animate?: boolean;
};

/** Экран магнитолы: страницы листаются стрелками, значки открываются. Показывает состояние «до» или «после». */
export function MonitorScreen({ state, page, onPage, accent, brand, mode, animate = true }: Props) {
  const [t, setT] = useState(0);
  const [open, setOpen] = useState<MonitorApp | null>(null);
  const [slide, setSlide] = useState(0);
  const lastPage = useRef(page);
  // Анимация идёт, только пока вкладка открыта: в фоне экран не перерисовывается.
  const visible = usePathname().startsWith("/interface");

  useEffect(() => {
    if (!animate || !visible) return;
    const start = Date.now();
    const id = setInterval(() => setT((Date.now() - start) / 1000), 60);
    return () => clearInterval(id);
  }, [animate, visible]);

  // Лёгкая анимация листания: страница въезжает сбоку.
  useEffect(() => {
    if (lastPage.current === page) return;
    const dir = state.pages.indexOf(page) > state.pages.indexOf(lastPage.current) ? 1 : -1;
    lastPage.current = page;
    setOpen(null);
    if (!animate) return;
    let frame = 0;
    setSlide(dir * 120);
    const id = setInterval(() => {
      frame++;
      setSlide(dir * 120 * Math.max(0, 1 - frame / 7) ** 2);
      if (frame >= 7) clearInterval(id);
    }, 24);
    return () => clearInterval(id);
  }, [page, animate, state.pages]);

  const idx = Math.max(0, state.pages.indexOf(page));
  const go = (d: number) => onPage(state.pages[(idx + d + state.pages.length) % state.pages.length]);
  const pulse = 0.5 + 0.5 * Math.sin(t * 3);
  const chunk = CHUNK[page];
  const pageApps = chunk === undefined ? [] : state.apps.slice(chunk * 8, chunk * 8 + 8);

  const icon = (a: MonitorApp, x: number, y: number) => (
    <G key={a.id}>
      {a.added ? <Rect x={x - 6} y={y - 6} width={112} height={112} rx={30} fill={accent} fillOpacity={0.18 + 0.25 * pulse} /> : null}
      <Rect x={x} y={y} width={100} height={100} rx={26} fill={a.color} fillOpacity={0.92} />
      <SvgText x={x + 50} y={y + 66} fontSize={46} textAnchor="middle">
        {a.glyph}
      </SvgText>
      <SvgText x={x + 50} y={y + 128} fontSize={20} fontWeight="bold" fill="#E8EEF9" textAnchor="middle">
        {a.label.length > 17 ? `${a.label.slice(0, 16)}…` : a.label}
      </SvgText>
      {a.added ? (
        <G>
          <Rect x={x + 56} y={y - 12} width={64} height={26} rx={13} fill={accent} />
          <SvgText x={x + 88} y={y + 6} fontSize={15} fontWeight="bold" fill="#fff" textAnchor="middle">
            новое
          </SvgText>
        </G>
      ) : null}
    </G>
  );

  const grid = (list: MonitorApp[]) =>
    list.map((a, i) => icon(a, 70 + (i % 4) * 222, 100 + Math.floor(i / 4) * 200));

  const content = () => {
    if (page === "home") {
      return (
        <G>
          {/* Навигация */}
          <Rect x={40} y={90} width={540} height={400} rx={24} fill="#16233A" />
          <Path d="M40 380 Q 180 300 290 340 T 580 250" stroke="#2C4A7A" strokeWidth={14} fill="none" />
          <Path d="M120 490 L 250 330 L 420 300 L 520 110" stroke="#3B6FB6" strokeWidth={8} fill="none" strokeDasharray="14 10" />
          <Circle cx={250} cy={330} r={16} fill={accent} />
          <Circle cx={250} cy={330} r={16 + 14 * pulse} fill={accent} fillOpacity={0.25 * (1 - pulse)} />
          <SvgText x={64} y={140} fontSize={30} fontWeight="bold" fill="#E8EEF9">
            {state.home.nav}
          </SvgText>
          {/* Музыка */}
          <Rect x={600} y={90} width={360} height={190} rx={24} fill="#1B2438" />
          <SvgText x={624} y={136} fontSize={26} fontWeight="bold" fill="#E8EEF9">
            {state.home.music}
          </SvgText>
          <Rect x={624} y={170} width={312} height={10} rx={5} fill="#2C3A58" />
          <Rect x={624} y={170} width={120 + 60 * ((t * 0.1) % 1)} height={10} rx={5} fill={accent} />
          <Path d="M650 230 L650 258 L676 244 Z" fill="#E8EEF9" />
          <Rect x={700} y={228} width={10} height={32} rx={3} fill="#E8EEF9" />
          <Rect x={720} y={228} width={10} height={32} rx={3} fill="#E8EEF9" />
          {/* Автомобиль */}
          <Rect x={600} y={300} width={360} height={190} rx={24} fill="#1B2438" />
          <SvgText x={624} y={346} fontSize={26} fontWeight="bold" fill="#E8EEF9">
            {state.home.car}
          </SvgText>
          <Path d="M650 440 L670 400 L760 390 L850 400 L880 440 Z" fill="#33425F" />
          <Circle cx={690} cy={444} r={16} fill="#0B1220" />
          <Circle cx={840} cy={444} r={16} fill="#0B1220" />
        </G>
      );
    }
    if (chunk !== undefined) return <G>{grid(pageApps)}</G>;
    return (
      <G>
        {state.settings.map((r, i) => (
          <G key={r.label}>
            <Rect x={40} y={86 + i * 58} width={920} height={50} rx={14} fill={r.changed ? accent : "#16233A"} fillOpacity={r.changed ? 0.22 : 1} />
            {r.changed ? <Rect x={40} y={86 + i * 58} width={8} height={50} rx={4} fill={accent} /> : null}
            <SvgText x={70} y={119 + i * 58} fontSize={24} fill="#E8EEF9">
              {r.label}
            </SvgText>
            <SvgText x={930} y={119 + i * 58} fontSize={24} fontWeight={r.changed ? "bold" : "normal"} fill={r.changed ? "#FFFFFF" : "#9FB0CC"} textAnchor="end">
              {r.value}
            </SvgText>
          </G>
        ))}
      </G>
    );
  };

  return (
    <View style={{ gap: 8 }}>
      <View style={{ width: "100%", aspectRatio: W / H, borderRadius: 22, overflow: "hidden", backgroundColor: "#05070B", borderWidth: 1, borderColor: "#1B2438" }}>
        <Svg width="100%" height="100%" viewBox={`0 0 ${W} ${H}`} accessibilityLabel={`Экран магнитолы ${brand}: ${mode === "before" ? "до" : "после"}`}>
          <Defs>
            <LinearGradient id="scr" x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor="#0D1626" />
              <Stop offset="1" stopColor="#0A101C" />
            </LinearGradient>
          </Defs>
          <Rect x={0} y={0} width={W} height={H} fill="#05070B" />
          <Rect x={14} y={14} width={W - 28} height={H - 28} rx={22} fill="url(#scr)" />
          {/* строка состояния */}
          <SvgText x={44} y={58} fontSize={24} fontWeight="bold" fill="#E8EEF9">
            {state.home.clock}
          </SvgText>
          <SvgText x={W / 2} y={58} fontSize={20} fill="#6F82A3" textAnchor="middle">
            {`${brand} · ${mode === "before" ? "сейчас" : "после установки"}`}
          </SvgText>
          <SvgText x={W - 44} y={58} fontSize={22} fill="#9FB0CC" textAnchor="end">
            BT  Wi‑Fi  ▂▄▆  🔋
          </SvgText>
          <Line x1={30} y1={70} x2={W - 30} y2={70} stroke="#1B2A44" strokeWidth={2} />
          <G transform={`translate(${slide} 0)`} opacity={1 - Math.min(0.6, Math.abs(slide) / 200)}>
            {content()}
          </G>
          {/* точки страниц */}
          {state.pages.map((p, i) => (
            <Circle key={p} cx={W / 2 + (i - (state.pages.length - 1) / 2) * 26} cy={H - 34} r={i === idx ? 7 : 5} fill={i === idx ? accent : "#33425F"} />
          ))}
          {/* открытое приложение */}
          {open ? (
            <G>
              <Rect x={14} y={14} width={W - 28} height={H - 28} rx={22} fill="#0A101C" />
              <Rect x={40} y={90} width={W - 80} height={400} rx={24} fill="#16233A" />
              <SvgText x={80} y={160} fontSize={70}>
                {open.glyph}
              </SvgText>
              <SvgText x={190} y={140} fontSize={34} fontWeight="bold" fill="#E8EEF9">
                {open.label}
              </SvgText>
              <SvgText x={190} y={180} fontSize={20} fill="#9FB0CC">
                {open.blurb.length > 68 ? `${open.blurb.slice(0, 67)}…` : open.blurb}
              </SvgText>
              {open.kind === "nav" ? (
                <G>
                  <Path d="M80 440 Q 300 300 500 360 T 900 240" stroke="#2C4A7A" strokeWidth={18} fill="none" />
                  <Path d="M120 470 L 360 330 L 620 300 L 880 220" stroke={open.color} strokeWidth={9} fill="none" strokeDasharray="16 12" />
                  <Circle cx={360} cy={330} r={14} fill={accent} />
                </G>
              ) : open.kind === "music" ? (
                <G>
                  <Rect x={80} y={300} width={840} height={12} rx={6} fill="#2C3A58" />
                  <Rect x={80} y={300} width={300 + 120 * ((t * 0.1) % 1)} height={12} rx={6} fill={open.color} />
                  <Path d="M470 360 L470 420 L520 390 Z" fill="#E8EEF9" />
                </G>
              ) : open.kind === "video" ? (
                <G>
                  <Rect x={200} y={230} width={600} height={220} rx={16} fill="#0B1220" />
                  <Path d="M470 300 L470 380 L540 340 Z" fill={open.color} />
                </G>
              ) : (
                <Rect x={80} y={240} width={840} height={200} rx={16} fill="#0B1220" />
              )}
              <SvgText x={W - 60} y={140} fontSize={24} fill="#9FB0CC" textAnchor="end">
                ✕ закрыть
              </SvgText>
            </G>
          ) : null}
        </Svg>
        {!open
          ? pageApps.map((a, i) => (
              <Pressable key={a.id} testID={`monitor-app-${a.id}`} accessibilityLabel={`Открыть: ${a.label}`} onPress={() => setOpen(a)} style={{ position: "absolute", left: `${((70 + (i % 4) * 222 - 6) / W) * 100}%`, top: `${((100 + Math.floor(i / 4) * 200 - 6) / H) * 100}%`, width: `${(112 / W) * 100}%`, height: `${(150 / H) * 100}%` }} />
            ))
          : null}
        {open ? <Pressable testID="monitor-close" accessibilityLabel="Закрыть приложение" onPress={() => setOpen(null)} style={{ position: "absolute", right: "3%", top: "14%", width: "22%", height: "13%" }} /> : null}
        <Pressable testID="monitor-prev" accessibilityLabel="Предыдущая страница экрана" onPress={() => go(-1)} style={{ position: "absolute", left: 6, top: "42%", width: 44, height: 64, borderRadius: 14, backgroundColor: "#000000A0", alignItems: "center", justifyContent: "center" }}>
          <Text style={{ color: "#fff", fontSize: 32, fontWeight: "900" }}>‹</Text>
        </Pressable>
        <Pressable testID="monitor-next" accessibilityLabel="Следующая страница экрана" onPress={() => go(1)} style={{ position: "absolute", right: 6, top: "42%", width: 44, height: 64, borderRadius: 14, backgroundColor: "#000000A0", alignItems: "center", justifyContent: "center" }}>
          <Text style={{ color: "#fff", fontSize: 32, fontWeight: "900" }}>›</Text>
        </Pressable>
      </View>
      <Text style={{ color: colors.muted, fontSize: 12, textAlign: "center" }}>{`Страница ${idx + 1} из ${state.pages.length}: ${PAGE_TITLE[page]}. Листайте стрелками, нажмите на значок, чтобы открыть приложение.`}</Text>
    </View>
  );
}
