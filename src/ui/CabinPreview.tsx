import { usePathname } from "expo-router";
import { useEffect, useState } from "react";
import { Pressable, Text, View } from "react-native";
import Svg, { Circle, Defs, G, Line, LinearGradient, Path, Polygon, RadialGradient, Rect, Stop, Text as SvgText } from "react-native-svg";
import type { DisplayProfile, InterfaceTheme } from "../core/interfaces";
import { colors } from "./kit";

/** Стандартное оформление: так экраны выглядят до установки интерфейсного файла. */
export const STOCK_PALETTE = { bg: "#0B1018", panel: "#131B27", accent: "#5B8DEF", text: "#E8EEF9", muted: "#5F6F89" };

type Palette = typeof STOCK_PALETTE;

const polar = (cx: number, cy: number, r: number, deg: number) => ({ x: cx + r * Math.cos((deg * Math.PI) / 180), y: cy + r * Math.sin((deg * Math.PI) / 180) });
const arc = (cx: number, cy: number, r: number, a0: number, a1: number) => {
  const s = polar(cx, cy, r, a0);
  const e = polar(cx, cy, r, a1);
  return `M ${s.x.toFixed(1)} ${s.y.toFixed(1)} A ${r} ${r} 0 ${Math.abs(a1 - a0) > 180 ? 1 : 0} 1 ${e.x.toFixed(1)} ${e.y.toFixed(1)}`;
};

/** Время анимации в секундах. При animate=false кадр неподвижен (для тестов и экономии). */
function useClock(animate: boolean) {
  const [t, setT] = useState(0);
  // Идёт, только пока открыта страница с превью.
  const visible = usePathname().startsWith("/files/item");
  useEffect(() => {
    if (!animate || !visible) return;
    const start = Date.now();
    const id = setInterval(() => setT((Date.now() - start) / 1000), 40);
    return () => clearInterval(id);
  }, [animate, visible]);
  return t;
}

/** Плавные «ездовые» значения: скорость и обороты меняются сами. */
const drive = (t: number) => ({ speed: 0.5 + 0.18 * Math.sin(t * 0.7), rpm: 0.3 + 0.1 * Math.sin(t * 0.7 + 0.6) + 0.03 * Math.sin(t * 3) });

function Gauge({ cx, cy, r, fraction, p, redZone }: { cx: number; cy: number; r: number; fraction: number; p: Palette; redZone?: boolean }) {
  return (
    <G>
      <Path d={arc(cx, cy, r, 135, 405)} stroke={p.muted} strokeOpacity={0.35} strokeWidth={7} fill="none" strokeLinecap="round" />
      <Path d={arc(cx, cy, r, 135, 135 + 270 * fraction)} stroke={p.accent} strokeOpacity={0.25} strokeWidth={12} fill="none" strokeLinecap="round" />
      <Path d={arc(cx, cy, r, 135, 135 + 270 * fraction)} stroke={p.accent} strokeWidth={6} fill="none" strokeLinecap="round" />
      {redZone ? <Path d={arc(cx, cy, r, 360, 405)} stroke="#FF3B30" strokeWidth={6} fill="none" strokeLinecap="round" /> : null}
    </G>
  );
}

function Analog({ cx, cy, r, value, p, label }: { cx: number; cy: number; r: number; value: number; p: Palette; label: string }) {
  const ticks = Array.from({ length: 21 }, (_, i) => 135 + (270 * i) / 20);
  const tip = polar(cx, cy, r - 8, 135 + 270 * value);
  const tail = polar(cx, cy, 9, 135 + 270 * value + 180);
  return (
    <G>
      <Circle cx={cx} cy={cy} r={r} fill="url(#gaugeFace)" stroke={p.muted} strokeOpacity={0.6} strokeWidth={2.5} />
      <Circle cx={cx} cy={cy} r={r - 3} fill={p.panel} fillOpacity={0.55} />
      {ticks.map((a, i) => {
        const major = i % 2 === 0;
        const a1 = polar(cx, cy, r - 4, a);
        const a2 = polar(cx, cy, r - (major ? 12 : 8), a);
        return <Line key={i} x1={a1.x} y1={a1.y} x2={a2.x} y2={a2.y} stroke={i > 17 ? "#FF3B30" : p.text} strokeOpacity={0.85} strokeWidth={major ? 1.8 : 1} />;
      })}
      <Line x1={tail.x} y1={tail.y} x2={tip.x} y2={tip.y} stroke="#000" strokeOpacity={0.35} strokeWidth={4.5} strokeLinecap="round" />
      <Line x1={tail.x} y1={tail.y} x2={tip.x} y2={tip.y} stroke={p.accent} strokeWidth={2.6} strokeLinecap="round" />
      <Circle cx={cx} cy={cy} r={4.5} fill={p.accent} />
      <Circle cx={cx} cy={cy} r={1.8} fill="#0B1018" />
      <SvgText x={cx} y={cy + r * 0.58} fontSize={8} fill={p.muted} textAnchor="middle">
        {label}
      </SvgText>
    </G>
  );
}

/** Цифровая приборная панель в оформлении выбранной темы. */
function DigitalCluster({ x, y, w, h, theme, p, t }: { x: number; y: number; w: number; h: number; theme: InterfaceTheme | null; p: Palette; t: number }) {
  const cx = x + w / 2;
  const cy = y + h / 2;
  const style = theme?.target === "cluster" ? theme.gauge : "arc";
  const sport = theme?.id === "sport" || theme?.id === "carbon";
  const d = drive(t);
  const kmh = Math.round(40 + d.speed * 90);
  return (
    <G>
      <Rect x={x} y={y} width={w} height={h} rx={10} fill={p.bg} stroke={p.muted} strokeOpacity={0.5} strokeWidth={1.5} />
      {theme?.id === "carbon" ? Array.from({ length: 12 }, (_, i) => <Line key={i} x1={x + 8 + i * 19} y1={y + 4} x2={x + 8 + i * 19} y2={y + h - 4} stroke="#1F1F26" strokeWidth={6} />) : null}
      {style === "arc" ? (
        <G>
          <Gauge cx={x + 52} cy={cy + 4} r={36} fraction={d.speed} p={p} />
          <Gauge cx={x + w - 52} cy={cy + 4} r={36} fraction={d.rpm + 0.1} p={p} redZone={sport} />
          <SvgText x={cx} y={cy + 8} fontSize={sport ? 34 : 28} fontWeight="bold" fill={p.text} textAnchor="middle">
            {kmh}
          </SvgText>
          <SvgText x={cx} y={cy + 24} fontSize={9} fill={p.muted} textAnchor="middle">
            км/ч
          </SvgText>
          {sport ? <Rect x={cx - 30} y={y + 8} width={60} height={6} rx={3} fill={p.accent} /> : null}
        </G>
      ) : null}
      {style === "bar" ? (
        <G>
          {Array.from({ length: 24 }, (_, i) => {
            const on = i < Math.round(8 + d.rpm * 28);
            return <Rect key={i} x={x + 14 + i * ((w - 28) / 24)} y={y + 10} width={(w - 28) / 24 - 2} height={10} rx={1.5} fill={i < 9 ? "#34D399" : i < 20 ? p.accent : "#FF3B30"} opacity={on ? 1 : 0.18} />;
          })}
          <SvgText x={cx} y={cy + 14} fontSize={38} fontWeight="bold" fill={p.text} textAnchor="middle">
            {kmh}
          </SvgText>
          <SvgText x={x + 28} y={y + h - 12} fontSize={9} fill={p.muted}>
            90°C масло
          </SvgText>
          <SvgText x={x + w - 28} y={y + h - 12} fontSize={9} fill={p.muted} textAnchor="end">
            1.2 бар
          </SvgText>
        </G>
      ) : null}
      {style === "minimal" ? (
        <G>
          <SvgText x={cx} y={cy + 12} fontSize={40} fontWeight="bold" fill={p.text} textAnchor="middle">
            {kmh}
          </SvgText>
          <SvgText x={cx} y={cy + 28} fontSize={9} fill={p.muted} textAnchor="middle">
            км/ч · D
          </SvgText>
        </G>
      ) : null}
      {style === "analog" ? (
        <G>
          <Analog cx={x + 58} cy={cy} r={38} value={d.speed} p={p} label="км/ч" />
          <Analog cx={x + w - 58} cy={cy} r={38} value={d.rpm} p={p} label="об/мин" />
          <SvgText x={cx} y={cy + 4} fontSize={11} fill={p.text} textAnchor="middle">
            {(11.5 + d.speed * 2).toFixed(1)} л/100
          </SvgText>
          <SvgText x={cx} y={cy + 18} fontSize={8} fill={p.muted} textAnchor="middle">
            бортовой компьютер
          </SvgText>
        </G>
      ) : null}
      {style === "map" ? (
        <G>
          <Gauge cx={x + 26} cy={cy} r={20} fraction={d.speed} p={p} />
          <Gauge cx={x + w - 26} cy={cy} r={20} fraction={d.rpm + 0.1} p={p} />
          <Rect x={x + 54} y={y + 8} width={w - 108} height={h - 16} rx={6} fill={p.panel} />
          <Path d={`M ${x + 70} ${y + h - 14} L ${x + 100} ${cy + 6} L ${cx} ${cy + 6} L ${cx + 30} ${y + 18} L ${x + w - 70} ${y + 18}`} stroke={p.accent} strokeWidth={3} fill="none" strokeLinejoin="round" strokeDasharray="10 6" strokeDashoffset={-(t * 14) % 16} />
          <Polygon points={`${cx - 6},${cy + 16} ${cx},${cy + 2} ${cx + 6},${cy + 16}`} fill={p.text} />
          <SvgText x={x + w - 64} y={y + h - 14} fontSize={9} fill={p.text} textAnchor="end">
            поворот через {Math.max(50, 300 - Math.round((t * 20) % 250))} м
          </SvgText>
        </G>
      ) : null}
      {/* блик стекла */}
      <Polygon points={`${x + 4},${y + 4} ${x + w * 0.55},${y + 4} ${x + w * 0.35},${y + h - 4} ${x + 4},${y + h - 4}`} fill="#FFFFFF" fillOpacity={0.035} />
    </G>
  );
}

function CenterScreen({ x, y, w, h, theme, p, t }: { x: number; y: number; w: number; h: number; theme: InterfaceTheme | null; p: Palette; t: number }) {
  const welcome = theme?.id === "welcome";
  const accent = welcome ? theme!.palette.accent : STOCK_PALETTE.accent;
  const bg = welcome ? theme!.palette.bg : p.bg;
  const pulse = (t % 2.4) / 2.4;
  return (
    <G>
      <Rect x={x - 3} y={y - 3} width={w + 6} height={h + 6} rx={10} fill="#05070B" />
      <Rect x={x} y={y} width={w} height={h} rx={8} fill={bg} stroke={p.muted} strokeOpacity={0.5} strokeWidth={1.5} />
      {welcome ? (
        <G>
          <Circle cx={x + w / 2} cy={y + h / 2 - 8} r={Math.min(w, h) * (0.2 + 0.25 * pulse)} stroke={accent} strokeOpacity={1 - pulse} strokeWidth={2} fill="none" />
          <Circle cx={x + w / 2} cy={y + h / 2 - 8} r={Math.min(w, h) * 0.2} stroke={accent} strokeWidth={3} fill="none" />
          <Circle cx={x + w / 2} cy={y + h / 2 - 8} r={Math.min(w, h) * (0.1 + 0.03 * Math.sin(t * 3))} fill={accent} fillOpacity={0.55} />
          <SvgText x={x + w / 2} y={y + h - 14} fontSize={10} fill={theme!.palette.text} textAnchor="middle">
            Добро пожаловать
          </SvgText>
        </G>
      ) : (
        <G>
          <Rect x={x + 8} y={y + 8} width={w - 16} height={14} rx={4} fill={accent} fillOpacity={0.9} />
          <SvgText x={x + 14} y={y + 18} fontSize={8} fill="#fff">
            {`${String(12 + Math.floor(t / 60) % 12).padStart(2, "0")}:${String(Math.floor(t) % 60).padStart(2, "0")}`}
          </SvgText>
          {Array.from({ length: 6 }, (_, i) => (
            <G key={i}>
              <Rect x={x + 10 + (i % 3) * ((w - 20) / 3)} y={y + 30 + Math.floor(i / 3) * ((h - 40) / 2)} width={(w - 20) / 3 - 6} height={(h - 40) / 2 - 6} rx={5} fill={p.panel} />
              <Circle cx={x + 10 + (i % 3) * ((w - 20) / 3) + ((w - 20) / 3 - 6) / 2} cy={y + 30 + Math.floor(i / 3) * ((h - 40) / 2) + ((h - 40) / 2 - 6) / 2} r={Math.min(w, h) * 0.06} fill={accent} fillOpacity={0.35 + 0.35 * (Math.floor(t / 1.2) % 6 === i ? 1 : 0)} />
            </G>
          ))}
        </G>
      )}
      <Polygon points={`${x + 3},${y + 3} ${x + w * 0.5},${y + 3} ${x + w * 0.3},${y + h - 3} ${x + 3},${y + h - 3}`} fill="#FFFFFF" fillOpacity={0.03} />
    </G>
  );
}

type Props = {
  profile: DisplayProfile;
  /** Выбранная тема; null — стандартное оформление. */
  theme: InterfaceTheme | null;
  title?: string;
  /** Анимация включена по умолчанию. */
  animate?: boolean;
  /** Показывать переключатель «Сейчас / После установки» (сам переключается). Иначе рисуется ровно выбранная тема. */
  compare?: boolean;
};

/** Одна сцена: салон с экранами. */
function Scene({ profile, theme, title, t }: { profile: DisplayProfile; theme: InterfaceTheme | null; title?: string; t: number }) {
  const clusterTheme = theme?.target === "cluster" ? theme : null;
  const clusterPalette = clusterTheme ? clusterTheme.palette : STOCK_PALETTE;
  const hudTheme = theme?.id === "hud" ? theme : null;
  const hudColor = (hudTheme ?? { palette: { accent: "#4ADE80" } }).palette.accent;
  const ambientColor = theme?.id === "ambient" ? theme.palette.accent : "#3B82F6";
  const ambientPulse = theme?.id === "ambient" ? 0.55 + 0.45 * Math.sin(t * 2) : 1;
  const centerW = profile.center === "large" ? 250 : profile.center === "small" ? 150 : 0;
  const centerH = profile.center === "large" ? 120 : profile.center === "small" ? 82 : 0;
  const d = drive(t);
  const kmh = Math.round(40 + d.speed * 90);
  const hybridPalette = clusterTheme && ["classic", "eco", "minimal", "night"].includes(clusterTheme.id) ? clusterPalette : STOCK_PALETTE;
  const roadShift = (t * 26) % 24;

  return (
    <Svg width="100%" height="100%" viewBox="0 0 800 440" accessibilityLabel={title ?? "Салон автомобиля"}>
      <Defs>
        <LinearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor="#3A4F73" />
          <Stop offset="0.55" stopColor="#C58B6B" />
          <Stop offset="1" stopColor="#2A2F3D" />
        </LinearGradient>
        <LinearGradient id="dash" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor="#262F3F" />
          <Stop offset="0.12" stopColor="#1A212E" />
          <Stop offset="1" stopColor="#0A0D13" />
        </LinearGradient>
        <LinearGradient id="wheel" x1="0" y1="0" x2="1" y2="1">
          <Stop offset="0" stopColor="#3A4558" />
          <Stop offset="1" stopColor="#10141C" />
        </LinearGradient>
        <RadialGradient id="gaugeFace" cx="0.5" cy="0.4" r="0.7">
          <Stop offset="0" stopColor="#1B2536" />
          <Stop offset="1" stopColor="#090C12" />
        </RadialGradient>
        <RadialGradient id="glow" cx="0.5" cy="0.5" r="0.5">
          <Stop offset="0" stopColor={ambientColor} stopOpacity={0.5 * ambientPulse} />
          <Stop offset="1" stopColor={ambientColor} stopOpacity={0} />
        </RadialGradient>
      </Defs>
      {/* лобовое стекло: небо, город, дорога */}
      <Rect x={0} y={0} width={800} height={205} fill="url(#sky)" />
      <Path d="M0 150 L60 138 L90 148 L130 120 L170 146 L230 132 L290 150 L350 126 L420 148 L490 128 L560 150 L640 124 L700 146 L760 130 L800 146 L800 175 L0 175 Z" fill="#1B2232" />
      <Polygon points="0,205 330,170 470,170 800,205" fill="#2A303C" />
      <Polygon points="395,170 405,170 440,205 360,205" fill="#343B49" />
      {Array.from({ length: 5 }, (_, i) => {
        const k = ((i * 24 + roadShift) % 120) / 120;
        const yy = 170 + 35 * k * k;
        return <Rect key={i} x={400 - 1 - 3 * k} y={yy} width={2 + 6 * k} height={2 + 8 * k} fill="#D9DEE8" fillOpacity={0.75} />;
      })}
      {/* торпедо */}
      <Path d="M0 190 Q 400 160 800 190 L 800 440 L 0 440 Z" fill="url(#dash)" />
      <Path d="M0 190 Q 400 160 800 190" stroke="#3B4659" strokeWidth={2} fill="none" strokeOpacity={0.7} />
      <Path d="M20 214 Q 400 186 780 214" stroke="#4A5670" strokeWidth={1} strokeDasharray="5 4" fill="none" strokeOpacity={0.5} />
      {profile.ambient ? <Rect x={0} y={250} width={800} height={90} fill="url(#glow)" /> : null}
      {profile.ambient ? <Path d="M 30 300 Q 400 268 770 300" stroke={ambientColor} strokeWidth={14} fill="none" strokeOpacity={0.18 * ambientPulse} /> : null}
      {profile.ambient ? <Path d="M 30 300 Q 400 268 770 300" stroke={ambientColor} strokeWidth={4} fill="none" strokeOpacity={0.95 * (0.6 + 0.4 * ambientPulse)} /> : null}

      {/* проекция на стекло */}
      {profile.hud ? (
        <G opacity={0.85 + 0.15 * Math.sin(t * 2)}>
          <Rect x={150} y={138} width={150} height={44} rx={8} fill={hudColor} fillOpacity={0.12} />
          <SvgText x={205} y={170} fontSize={26} fontWeight="bold" fill={hudColor} textAnchor="middle">
            {kmh}
          </SvgText>
          <SvgText x={252} y={170} fontSize={10} fill={hudColor}>
            км/ч
          </SvgText>
          <Polygon points="272,150 282,166 262,166" fill={hudColor} />
        </G>
      ) : null}

      {/* приборная панель */}
      {profile.cluster === "digital" ? <DigitalCluster x={95} y={206} w={250} h={92} theme={clusterTheme} p={clusterPalette} t={t} /> : null}
      {profile.cluster === "hybrid" ? (
        <G>
          <Rect x={95} y={206} width={250} height={92} rx={10} fill={STOCK_PALETTE.bg} stroke={STOCK_PALETTE.muted} strokeOpacity={0.5} strokeWidth={1.5} />
          <Analog cx={150} cy={252} r={36} value={d.speed} p={hybridPalette} label="км/ч" />
          <Analog cx={290} cy={252} r={36} value={d.rpm} p={hybridPalette} label="об/мин" />
          <Rect x={188} y={226} width={64} height={52} rx={5} fill={clusterPalette.panel} />
          <SvgText x={220} y={256} fontSize={11} fill={clusterPalette.text} textAnchor="middle">
            {(11.5 + d.speed * 2).toFixed(1)} л
          </SvgText>
        </G>
      ) : null}
      {profile.cluster === "analog" ? (
        <G>
          <Rect x={95} y={206} width={250} height={92} rx={10} fill={STOCK_PALETTE.bg} stroke={STOCK_PALETTE.muted} strokeOpacity={0.5} strokeWidth={1.5} />
          <Analog cx={155} cy={252} r={38} value={d.speed} p={STOCK_PALETTE} label="км/ч" />
          <Analog cx={285} cy={252} r={38} value={d.rpm} p={STOCK_PALETTE} label="об/мин" />
        </G>
      ) : null}

      {/* руль */}
      <Circle cx={220} cy={394} r={76} stroke="#030406" strokeWidth={18} fill="none" />
      <Circle cx={220} cy={394} r={76} stroke="url(#wheel)" strokeWidth={13} fill="none" />
      <Path d="M150 394 L290 394" stroke="url(#wheel)" strokeWidth={14} strokeLinecap="round" />
      <Path d="M220 394 L220 440" stroke="url(#wheel)" strokeWidth={16} />
      <Circle cx={220} cy={394} r={22} fill="#2B3547" stroke="#455268" strokeWidth={1.5} />
      <Circle cx={220} cy={394} r={8} fill="#8FA0BF" fillOpacity={0.6} />

      {/* центральный экран / магнитола */}
      {profile.center !== "none" ? (
        <CenterScreen x={430} y={208} w={centerW} h={centerH} theme={theme} p={STOCK_PALETTE} t={t} />
      ) : (
        <G>
          <Rect x={440} y={218} width={120} height={36} rx={6} fill="#10151F" stroke="#2A3345" />
          <Circle cx={462} cy={236} r={9} fill="#1A2230" />
          <Circle cx={538} cy={236} r={9} fill="#1A2230" />
        </G>
      )}
      {/* воздуховоды, тоннель, рычаг */}
      {[215, 240].map((yy) => (
        <G key={yy}>
          <Rect x={690} y={yy} width={60} height={14} rx={7} fill="#0A0D13" />
          {Array.from({ length: 5 }, (_, i) => (
            <Line key={i} x1={700 + i * 11} y1={yy + 2} x2={700 + i * 11} y2={yy + 12} stroke="#262F3F" strokeWidth={1.5} />
          ))}
        </G>
      ))}
      <Rect x={470} y={370} width={90} height={50} rx={10} fill="#0A0D13" stroke="#1C2433" />
      <Circle cx={515} cy={394} r={12} fill="#232C3C" />
      <Circle cx={512} cy={391} r={4} fill="#5B6A85" fillOpacity={0.6} />
      {title ? (
        <SvgText x={20} y={28} fontSize={14} fontWeight="bold" fill="#FFFFFF" fillOpacity={0.85}>
          {title}
        </SvgText>
      ) : null}
    </Svg>
  );
}

/** Салон автомобиля с анимацией. Если выбрана тема, можно переключать «Сейчас» и «После установки» (сам переключается, пока вы не нажмёте). */
export function CabinPreview({ profile, theme, title, animate = true, compare = false }: Props) {
  const t = useClock(animate);
  const [manual, setManual] = useState<"before" | "after" | null>(null);
  const auto: "before" | "after" = Math.floor(t / 4) % 2 === 0 ? "after" : "before";
  const mode = !theme ? "before" : !compare ? "after" : (manual ?? (animate ? auto : "after"));
  const shown = mode === "after" ? theme : null;

  return (
    <View style={{ gap: 8 }}>
      <View style={{ width: "100%", aspectRatio: 800 / 440, borderRadius: 14, overflow: "hidden", backgroundColor: "#0B0F16" }}>
        <Scene profile={profile} theme={shown} title={title} t={t} />
      </View>
      {theme && compare ? (
        <View style={{ flexDirection: "row", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
          {(["before", "after"] as const).map((m) => (
            <Pressable key={m} onPress={() => setManual(m)} style={{ paddingVertical: 8, paddingHorizontal: 14, borderRadius: 999, backgroundColor: mode === m ? colors.accent : colors.card, borderWidth: 1, borderColor: colors.border }}>
              <Text style={{ color: colors.text, fontWeight: "700", fontSize: 13 }}>{m === "before" ? "Сейчас" : "После установки"}</Text>
            </Pressable>
          ))}
          {manual === null && animate ? <Text style={{ color: colors.muted, fontSize: 12 }}>меняется само, нажмите, чтобы зафиксировать</Text> : null}
        </View>
      ) : null}
    </View>
  );
}
