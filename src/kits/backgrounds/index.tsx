import React from "react";
import { AbsoluteFill, interpolate, random, useCurrentFrame, useVideoConfig } from "remotion";

/**
 * Фоны стилей: по 3 анимированных фона на каждый стартовый стиль (как миры в пиксель-наборе).
 * Палитра ОТК: бордовый #951817 + ЧБ. tone: light (по умолчанию) | dark. Все размеры — от кадра,
 * работают и в 9:16, и в 16:9. Фон — нижний слой сцены: <Bg.Ma.Sun /> первым ребёнком AbsoluteFill.
 */

type Tone = "light" | "dark";
type BgProps = { tone?: Tone; accent?: string; seed?: string };

const ACC = "#951817";
const C = (tone: Tone = "light") =>
  tone === "dark"
    ? { bg: "#141414", ink: "#F4F1EA", soft: "rgba(244,241,234,0.10)", mid: "rgba(244,241,234,0.22)", paper: "#1C1B1A" }
    : { bg: "#F6F4EF", ink: "#1A1A1A", soft: "rgba(26,26,26,0.07)", mid: "rgba(26,26,26,0.16)", paper: "#FFFFFF" };

function useFrame() {
  const f = useCurrentFrame();
  const { width: W, height: H, fps } = useVideoConfig();
  const u = Math.min(W, H) / 1080; // единица: 1 px при 1080 по короткой стороне
  return { f, W, H, u, fps };
}
const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;
const easeOut = (x: number) => 1 - Math.pow(1 - Math.max(0, Math.min(1, x)), 3);

/** Тонкая бумажная фактура: волокна (детерминированные), без фильтров — рендерится и в MP4. */
const Fibers: React.FC<{ n?: number; color: string; seed: string }> = ({ n = 70, color, seed }) => {
  const { W, H, u } = useFrame();
  return (
    <svg width={W} height={H} style={{ position: "absolute", inset: 0 }}>
      {Array.from({ length: n }, (_, i) => {
        const x = random(`${seed}x${i}`) * W;
        const y = random(`${seed}y${i}`) * H;
        const len = (20 + random(`${seed}l${i}`) * 90) * u;
        const a = random(`${seed}a${i}`) * Math.PI;
        return (
          <path
            key={i}
            d={`M${x} ${y} q ${Math.cos(a) * len * 0.5 + 6 * u} ${Math.sin(a) * len * 0.5 - 6 * u} ${Math.cos(a) * len} ${Math.sin(a) * len}`}
            stroke={color}
            strokeWidth={(0.6 + random(`${seed}w${i}`)) * u}
            fill="none"
          />
        );
      })}
    </svg>
  );
};

/* ============================== Японский минимализм ============================== */

/** Бордовое солнце «растекается тушью» на бумаге васи; медленно дрейфует. */
const MaSun: React.FC<BgProps & { x?: number; y?: number; r?: number }> = ({ tone, accent = ACC, x = 0.68, y = 0.3, r = 0.2, seed = "ma" }) => {
  const { f, W, H, u } = useFrame();
  const c = C(tone);
  const grow = easeOut(f / 40);
  const R = r * Math.min(W, H) * (0.85 + 0.15 * grow);
  const cx = x * W + Math.sin(f / 90) * 6 * u;
  const cy = y * H + Math.cos(f / 110) * 4 * u;
  return (
    <AbsoluteFill data-qa-ignore style={{ background: c.bg }}>
      <Fibers color={c.soft} seed={seed} />
      <svg width={W} height={H} style={{ position: "absolute", inset: 0 }}>
        {Array.from({ length: 7 }, (_, i) => (
          <circle
            key={i}
            cx={cx + (random(`${seed}sx${i}`) - 0.5) * 6 * u}
            cy={cy + (random(`${seed}sy${i}`) - 0.5) * 6 * u}
            r={R * (1 + i * 0.012) * grow}
            fill={accent}
            opacity={i === 0 ? 0.95 : 0.07}
          />
        ))}
        <line x1={W * 0.08} x2={W * 0.08} y1={H * 0.1} y2={H * 0.1 + H * 0.5 * easeOut((f - 10) / 50)} stroke={c.mid} strokeWidth={1.5 * u} />
      </svg>
    </AbsoluteFill>
  );
};

/** Волны сэйгайха полосой внизу: тонкие дуги, медленно плывут. */
const MaWaves: React.FC<BgProps & { band?: number }> = ({ tone, accent = ACC, band = 0.34, seed = "mw" }) => {
  const { f, W, H, u } = useFrame();
  const c = C(tone);
  const s = 120 * u;
  const top = H * (1 - band);
  const rows = Math.ceil((H * band) / (s / 2)) + 2;
  const cols = Math.ceil(W / s) + 2;
  const shift = (f * 0.4 * u) % s;
  const reveal = easeOut(f / 45);
  return (
    <AbsoluteFill data-qa-ignore style={{ background: c.bg }}>
      <Fibers color={c.soft} seed={seed} />
      <svg width={W} height={H} style={{ position: "absolute", inset: 0 }}>
        <defs>
          <clipPath id={`${seed}clip`}>
            <rect x={0} y={top + H * band * (1 - reveal)} width={W} height={H} />
          </clipPath>
        </defs>
        <g clipPath={`url(#${seed}clip)`}>
          {Array.from({ length: rows }, (_, r) =>
            Array.from({ length: cols }, (_, k) => {
              const cx = k * s - shift + (r % 2 ? s / 2 : 0) - s;
              const cy = top + r * (s / 4);
              return [0.5, 0.38, 0.26, 0.14].map((m, j) => (
                <circle key={`${r}-${k}-${j}`} cx={cx} cy={cy} r={s * m} fill={j === 0 ? c.bg : "none"} stroke={r === rows - 3 && k === 3 && j === 0 ? accent : c.ink} strokeOpacity={r === rows - 3 && k === 3 && j === 0 ? 1 : 0.32} strokeWidth={2 * u} />
              ));
            }),
          )}
        </g>
        <line x1={0} x2={W} y1={top} y2={top} stroke={c.ink} strokeWidth={1 * u} opacity={0.5 * reveal} />
      </svg>
    </AbsoluteFill>
  );
};

/** Энсо — круг кистью рисует себя; рядом вертикальная волосяная линия. */
const MaEnso: React.FC<BgProps & { x?: number; y?: number; r?: number }> = ({ tone, accent = ACC, x = 0.5, y = 0.42, r = 0.3, seed = "me" }) => {
  const { f, W, H, u } = useFrame();
  const c = C(tone);
  const R = r * Math.min(W, H);
  const L = 2 * Math.PI * R;
  const k = easeOut(f / 50) * 0.92;
  return (
    <AbsoluteFill data-qa-ignore style={{ background: c.bg }}>
      <Fibers color={c.soft} seed={seed} />
      <svg width={W} height={H} style={{ position: "absolute", inset: 0 }}>
        {[0, 1, 2, 3].map((i) => (
          <circle
            key={i}
            cx={x * W + i * 1.5 * u}
            cy={y * H - i * u}
            r={R - i * 7 * u}
            fill="none"
            stroke={i === 3 ? accent : c.ink}
            strokeWidth={(i === 0 ? 26 : 10 - i * 2) * u}
            strokeLinecap="round"
            strokeDasharray={`${L * k} ${L}`}
            transform={`rotate(${-70 + i * 4} ${x * W} ${y * H})`}
            opacity={i === 0 ? 0.88 : 0.35}
          />
        ))}
      </svg>
    </AbsoluteFill>
  );
};

/* ============================== Манга ============================== */

/** Линии скорости из краёв к точке фокуса, мерцают через кадр. */
const MangaSpeed: React.FC<BgProps & { cx?: number; cy?: number }> = ({ tone, cx = 0.5, cy = 0.45, seed = "ms" }) => {
  const { f, W, H } = useFrame();
  const c = C(tone);
  const k = Math.floor(f / 2);
  const X = cx * W;
  const Y = cy * H;
  const R = Math.hypot(W, H);
  const n = 110;
  return (
    <AbsoluteFill data-qa-ignore style={{ background: tone === "dark" ? c.bg : "#FFFFFF" }}>
      <svg width={W} height={H} style={{ position: "absolute", inset: 0 }}>
        {Array.from({ length: n }, (_, i) => {
          const a = (i / n) * Math.PI * 2 + random(`${seed}a${i}${k % 3}`) * 0.03;
          const inner = R * (0.22 + random(`${seed}i${i}${k}`) * 0.18);
          const w = 0.004 + random(`${seed}w${i}`) * 0.012;
          const p = (r: number, d: number) => `${X + Math.cos(a + d) * r},${Y + Math.sin(a + d) * r}`;
          return <polygon key={i} points={`${p(inner, 0)} ${p(R, -w)} ${p(R, w)}`} fill={c.ink} opacity={0.85} />;
        })}
      </svg>
    </AbsoluteFill>
  );
};

/** Скринтон: растровый градиент по диагонали + бордовая полоса-удар. */
const MangaTone: React.FC<BgProps> = ({ tone, accent = ACC }) => {
  const { f, W, H, u } = useFrame();
  const c = C(tone);
  const dot = 26 * u;
  const off = (f * 0.3 * u) % dot;
  const slash = easeOut((f - 8) / 10);
  return (
    <AbsoluteFill data-qa-ignore style={{ background: tone === "dark" ? c.bg : "#FFFFFF", overflow: "hidden" }}>
      <div
        style={{
          position: "absolute",
          inset: -dot,
          backgroundImage: `radial-gradient(circle, ${c.ink} ${dot * 0.22}px, transparent ${dot * 0.24}px)`,
          backgroundSize: `${dot}px ${dot}px`,
          backgroundPosition: `${off}px ${off}px`,
        }}
      />
      <div style={{ position: "absolute", inset: 0, background: `linear-gradient(135deg, transparent 0%, ${tone === "dark" ? c.bg : "#FFFFFF"}99 40%, ${tone === "dark" ? c.bg : "#FFFFFF"} 70%)` }} />
      <div
        style={{
          position: "absolute",
          left: -W * 0.1,
          top: H * 0.62,
          width: W * 1.2 * slash,
          height: 46 * u,
          background: accent,
          transform: "rotate(-8deg)",
          boxShadow: `0 ${10 * u}px 0 ${c.ink}`,
        }}
      />
    </AbsoluteFill>
  );
};

/** Взрыв-звезда за центром кадра, медленно вращается. */
const MangaBurst: React.FC<BgProps & { cx?: number; cy?: number }> = ({ tone, accent = ACC, cx = 0.5, cy = 0.42, seed = "mb" }) => {
  const { f, W, H, u } = useFrame();
  const c = C(tone);
  const k = easeOut(f / 12);
  const R = Math.min(W, H) * 0.62 * (0.7 + 0.3 * k);
  const n = 18;
  const pts = (scale: number) =>
    Array.from({ length: n * 2 }, (_, i) => {
      const a = (i / (n * 2)) * Math.PI * 2 + f / 240;
      const r = (i % 2 ? 0.62 : 1) * R * scale * (0.9 + random(`${seed}${i}`) * 0.2);
      return `${cx * W + Math.cos(a) * r},${cy * H + Math.sin(a) * r}`;
    }).join(" ");
  return (
    <AbsoluteFill data-qa-ignore style={{ background: tone === "dark" ? c.bg : "#FFFFFF" }}>
      <svg width={W} height={H} style={{ position: "absolute", inset: 0 }}>
        <polygon points={pts(1)} fill={c.ink} />
        <polygon points={pts(0.9)} fill={tone === "dark" ? c.bg : "#FFFFFF"} stroke={accent} strokeWidth={8 * u} />
      </svg>
    </AbsoluteFill>
  );
};

/* ============================== Ризограф ============================== */

/** Зерно ризографа + два цветовых слоя со сбитой приводкой (бордовый и чёрный), multiply. */
const RisoGrain: React.FC<BgProps> = ({ tone, accent = ACC, seed = "rg" }) => {
  const { f, W, H, u } = useFrame();
  const c = C(tone);
  const jitter = Math.floor(f / 6);
  const dx = (random(`${seed}dx${jitter}`) - 0.5) * 8 * u;
  const dy = (random(`${seed}dy${jitter}`) - 0.5) * 8 * u;
  return (
    <AbsoluteFill data-qa-ignore style={{ background: tone === "dark" ? "#1B1918" : "#F3EFE6", overflow: "hidden" }}>
      <svg width={W} height={H} style={{ position: "absolute", inset: 0, mixBlendMode: tone === "dark" ? "screen" : "multiply" }}>
        <circle cx={W * 0.72 + dx} cy={H * 0.28 + dy} r={Math.min(W, H) * 0.34} fill={accent} opacity={0.85} />
        <rect x={-W * 0.1} y={H * 0.58} width={W * 0.75} height={H * 0.2} fill={accent} opacity={0.7} transform={`rotate(-6 ${W / 2} ${H / 2})`} />
        <circle cx={W * 0.72 - dx} cy={H * 0.28 - dy} r={Math.min(W, H) * 0.34} fill="none" stroke={c.ink} strokeWidth={10 * u} opacity={0.6} />
        {Array.from({ length: 900 }, (_, i) => (
          <rect key={i} x={random(`${seed}gx${i}`) * W} y={random(`${seed}gy${i}`) * H} width={2 * u} height={2 * u} fill={c.ink} opacity={0.18} />
        ))}
      </svg>
    </AbsoluteFill>
  );
};

/** Крупный растр: точки бордовым растут к пятну, второй прогон чёрным со сдвигом приводки (SVG — рендерится в MP4). */
const RisoHalftone: React.FC<BgProps> = ({ tone, accent = ACC }) => {
  const { f, W, H, u } = useFrame();
  const c = C(tone);
  const d = 34 * u;
  const drift = (f * 0.25 * u) % d;
  const dots = (cx: number, cy: number, reach: number, color: string, ox: number, op: number, key: string) => {
    const out: React.ReactNode[] = [];
    for (let y = -d; y < H + d; y += d) {
      for (let x = -d; x < W + d; x += d) {
        const px = x + drift + ox;
        const py = y + ox;
        const k = 1 - Math.hypot(px - cx * W, py - cy * H) / (reach * Math.max(W, H));
        if (k <= 0.02) continue;
        out.push(<circle key={`${key}${x}_${y}`} cx={px} cy={py} r={d * 0.46 * Math.min(1, k * 1.3)} fill={color} opacity={op} />);
      }
    }
    return out;
  };
  return (
    <AbsoluteFill data-qa-ignore style={{ background: tone === "dark" ? "#1B1918" : "#F3EFE6", overflow: "hidden" }}>
      <svg width={W} height={H} style={{ position: "absolute", inset: 0 }}>
        {dots(0.72, 0.28, 0.6, accent, 0, 0.9, "a")}
        {dots(0.22, 0.82, 0.5, c.ink, d * 0.5, 0.55, "b")}
      </svg>
    </AbsoluteFill>
  );
};

/** Наложенные формы (печать в два прогона): медленно плывут, перекрытия темнеют. */
const RisoShapes: React.FC<BgProps> = ({ tone, accent = ACC, seed = "rs" }) => {
  const { f, W, H, u } = useFrame();
  const c = C(tone);
  return (
    <AbsoluteFill data-qa-ignore style={{ background: tone === "dark" ? "#1B1918" : "#F3EFE6", overflow: "hidden" }}>
      <svg width={W} height={H} style={{ position: "absolute", inset: 0, mixBlendMode: tone === "dark" ? "screen" : "multiply" }}>
        {Array.from({ length: 6 }, (_, i) => {
          const x = random(`${seed}x${i}`) * W + Math.sin(f / 70 + i) * 20 * u;
          const y = random(`${seed}y${i}`) * H + Math.cos(f / 80 + i) * 20 * u;
          const s = (180 + random(`${seed}s${i}`) * 260) * u;
          const col = i % 2 ? accent : c.ink;
          const op = i % 2 ? 0.75 : 0.28;
          return i % 3 === 0 ? (
            <rect key={i} x={x - s / 2} y={y - s / 2} width={s} height={s * 0.6} fill={col} opacity={op} transform={`rotate(${random(`${seed}r${i}`) * 40 - 20} ${x} ${y})`} />
          ) : (
            <circle key={i} cx={x} cy={y} r={s / 2} fill={col} opacity={op} />
          );
        })}
        {Array.from({ length: 700 }, (_, i) => (
          <rect key={`g${i}`} x={random(`${seed}gx${i}`) * W} y={random(`${seed}gy${i}`) * H} width={2 * u} height={2 * u} fill={c.ink} opacity={0.15} />
        ))}
      </svg>
    </AbsoluteFill>
  );
};

/* ============================== Швейцарский стиль ============================== */

/** Модульная сетка: волосяные линии прорисовываются, одна ячейка заливается бордовым. */
const SwissGrid: React.FC<BgProps & { cols?: number; fill?: [number, number] }> = ({ tone, accent = ACC, cols = 6, fill = [4, 1] }) => {
  const { f, W, H, u } = useFrame();
  const c = C(tone);
  const m = 60 * u;
  const cw = (W - m * 2) / cols;
  const rows = Math.round((H - m * 2) / cw);
  const ch = (H - m * 2) / rows;
  return (
    <AbsoluteFill data-qa-ignore style={{ background: tone === "dark" ? c.bg : "#FFFFFF" }}>
      <svg width={W} height={H} style={{ position: "absolute", inset: 0 }}>
        <rect x={m + fill[0] * cw} y={m + fill[1] * ch} width={cw * interpolate(f, [10, 26], [0, 1], clamp)} height={ch} fill={accent} />
        {Array.from({ length: cols + 1 }, (_, i) => (
          <line key={`v${i}`} x1={m + i * cw} x2={m + i * cw} y1={m} y2={m + (H - 2 * m) * easeOut((f - i * 2) / 30)} stroke={c.mid} strokeWidth={1.2 * u} />
        ))}
        {Array.from({ length: rows + 1 }, (_, i) => (
          <line key={`h${i}`} y1={m + i * ch} y2={m + i * ch} x1={m} x2={m + (W - 2 * m) * easeOut((f - i * 2) / 30)} stroke={c.mid} strokeWidth={1.2 * u} />
        ))}
      </svg>
    </AbsoluteFill>
  );
};

/** Толстые плашки въезжают по сетке: асимметричный ритм. */
const SwissBars: React.FC<BgProps> = ({ tone, accent = ACC }) => {
  const { f, W, H, u } = useFrame();
  const c = C(tone);
  const bars = [
    { y: 0.12, w: 0.62, h: 0.018, col: c.ink, d: 0 },
    { y: 0.18, w: 0.34, h: 0.06, col: accent, d: 4 },
    { y: 0.71, w: 0.88, h: 0.012, col: c.ink, d: 8 },
    { y: 0.86, w: 0.48, h: 0.03, col: c.ink, d: 12 },
  ];
  return (
    <AbsoluteFill data-qa-ignore style={{ background: tone === "dark" ? c.bg : "#FFFFFF" }}>
      {bars.map((b, i) => (
        <div
          key={i}
          style={{ position: "absolute", left: 60 * u, top: b.y * H, height: b.h * H, width: (W - 120 * u) * b.w * easeOut((f - b.d) / 18), background: b.col }}
        />
      ))}
      <div style={{ position: "absolute", right: 60 * u, top: 0.18 * H, width: 1.5 * u, height: H * 0.5 * easeOut((f - 6) / 30), background: c.mid }} />
    </AbsoluteFill>
  );
};

/** Геометрия: большой круг и четверть-круг на сетке, медленный поворот. */
const SwissCircle: React.FC<BgProps> = ({ tone, accent = ACC }) => {
  const { f, W, H, u } = useFrame();
  const c = C(tone);
  const R = Math.min(W, H) * 0.42;
  const k = easeOut(f / 24);
  return (
    <AbsoluteFill data-qa-ignore style={{ background: tone === "dark" ? c.bg : "#FFFFFF", overflow: "hidden" }}>
      <svg width={W} height={H} style={{ position: "absolute", inset: 0 }}>
        <circle cx={W * 0.78} cy={H * 0.2} r={R * k} fill={accent} />
        <path d={`M ${W * 0.08} ${H} L ${W * 0.08} ${H - R * 1.2 * k} A ${R * 1.2 * k} ${R * 1.2 * k} 0 0 1 ${W * 0.08 + R * 1.2 * k} ${H} Z`} fill={c.ink} transform={`rotate(${f * 0.05} ${W * 0.08} ${H})`} />
        <line x1={0} x2={W} y1={H * 0.5} y2={H * 0.5} stroke={c.mid} strokeWidth={1.2 * u} />
      </svg>
    </AbsoluteFill>
  );
};

/* ============================== Необрутализм ============================== */

/** Крупная шахматка с толстыми линиями и карточками с жёсткой тенью. */
const BrutalChecker: React.FC<BgProps> = ({ tone, accent = ACC }) => {
  const { f, W, H, u } = useFrame();
  const c = C(tone);
  const s = 150 * u;
  const off = (f * 0.6 * u) % (s * 2);
  return (
    <AbsoluteFill data-qa-ignore style={{ background: tone === "dark" ? c.bg : "#FFFFFF", overflow: "hidden" }}>
      <div
        style={{
          position: "absolute",
          inset: -s * 2,
          backgroundImage: `conic-gradient(${c.soft} 25%, transparent 0 50%, ${c.soft} 0 75%, transparent 0)`,
          backgroundSize: `${s * 2}px ${s * 2}px`,
          transform: `translate(${off}px, ${off * 0.5}px)`,
        }}
      />
      {[
        { x: 0.06, y: 0.08, w: 0.3, h: 0.07, col: accent, r: -4, d: 0 },
        { x: 0.62, y: 0.82, w: 0.32, h: 0.09, col: c.paper, r: 3, d: 6 },
      ].map((b, i) => (
        <div
          key={i}
          style={{
            position: "absolute",
            left: b.x * W,
            top: b.y * H,
            width: b.w * W,
            height: b.h * H,
            background: b.col,
            border: `${6 * u}px solid ${c.ink}`,
            boxShadow: `${14 * u}px ${14 * u}px 0 ${c.ink}`,
            transform: `rotate(${b.r}deg) scale(${easeOut((f - b.d) / 10)})`,
          }}
        />
      ))}
    </AbsoluteFill>
  );
};

/** Диагональные полосы бордовый/фон, едут. */
const BrutalStripes: React.FC<BgProps> = ({ tone, accent = ACC }) => {
  const { f, u } = useFrame();
  const c = C(tone);
  const s = 90 * u;
  return (
    <AbsoluteFill data-qa-ignore style={{ background: tone === "dark" ? c.bg : "#FFFFFF", overflow: "hidden" }}>
      <div
        style={{
          position: "absolute",
          inset: "-30%",
          backgroundImage: `repeating-linear-gradient(-35deg, ${accent} 0 ${s * 0.35}px, transparent ${s * 0.35}px ${s}px)`,
          transform: `translateX(${(f * 1.2 * u) % (s * 1.22)}px)`,
          opacity: 0.12,
        }}
      />
      <div style={{ position: "absolute", inset: 30 * u, border: `${8 * u}px solid ${c.ink}` }} />
    </AbsoluteFill>
  );
};

/** Бегущие ленты-тикеры с текстом в толстой рамке (сверху и снизу). */
const BrutalTicker: React.FC<BgProps & { text?: string }> = ({ tone, accent = ACC, text = "ПРОВЕРЬ ПЕРЕВОЗЧИКА ★ ОТК ★" }) => {
  const { f, W, H, u } = useFrame();
  const c = C(tone);
  const band = (y: number, dir: number, bg: string, fg: string, rot: number) => (
    <div
      style={{
        position: "absolute",
        left: -W * 0.1,
        width: W * 1.2,
        top: y,
        height: 96 * u,
        background: bg,
        border: `${6 * u}px solid ${c.ink}`,
        transform: `rotate(${rot}deg)`,
        overflow: "hidden",
        display: "flex",
        alignItems: "center",
      }}
    >
      <div
        style={{
          whiteSpace: "nowrap",
          fontFamily: "'Onest Variable', sans-serif",
          fontWeight: 900,
          fontSize: 54 * u,
          color: fg,
          transform: `translateX(${dir * ((f * 4 * u) % (W * 0.8)) - W * 0.4}px)`,
        }}
      >
        {Array(8).fill(text).join("  ")}
      </div>
    </div>
  );
  return (
    <AbsoluteFill data-qa-ignore style={{ background: tone === "dark" ? c.bg : "#FFFFFF", overflow: "hidden" }}>
      {band(H * 0.04, -1, accent, "#FFFFFF", -3)}
      {band(H - 150 * u, 1, c.paper, c.ink, 2)}
    </AbsoluteFill>
  );
};

/* ============================== Кинетическая типографика ============================== */

/** Стена из огромных контурных слов, ряды едут в разные стороны. */
const KineticWall: React.FC<BgProps & { word?: string }> = ({ tone, accent = ACC, word = "ПРОВЕРКА" }) => {
  const { f, W, H, u } = useFrame();
  const c = C(tone);
  const size = 210 * u;
  const rows = Math.ceil(H / (size * 0.95)) + 1;
  return (
    <AbsoluteFill data-qa-ignore style={{ background: tone === "dark" ? c.bg : "#FFFFFF", overflow: "hidden" }}>
      {Array.from({ length: rows }, (_, r) => (
        <div
          key={r}
          style={{
            position: "absolute",
            top: r * size * 0.95 - size * 0.2,
            left: 0,
            whiteSpace: "nowrap",
            fontFamily: "'Onest Variable', sans-serif",
            fontWeight: 900,
            fontSize: size,
            lineHeight: 1,
            color: r === Math.floor(rows / 2) ? accent : "transparent",
            WebkitTextStroke: r === Math.floor(rows / 2) ? "none" : `${2 * u}px ${c.mid}`,
            opacity: r === Math.floor(rows / 2) ? 0.14 : 1,
            transform: `translateX(${(r % 2 ? 1 : -1) * ((f * (1.5 + (r % 3) * 0.6) * u) % (W * 0.9)) - W * 0.45}px)`,
          }}
        >
          {Array(6).fill(word).join(" ")}
        </div>
      ))}
    </AbsoluteFill>
  );
};

/** Пульсирующие концентрические кольца из точки — ритм под речь. */
const KineticRings: React.FC<BgProps & { cx?: number; cy?: number }> = ({ tone, accent = ACC, cx = 0.5, cy = 0.5 }) => {
  const { f, W, H, u } = useFrame();
  const c = C(tone);
  const R = Math.hypot(W, H) * 0.6;
  return (
    <AbsoluteFill data-qa-ignore style={{ background: tone === "dark" ? c.bg : "#FFFFFF" }}>
      <svg width={W} height={H} style={{ position: "absolute", inset: 0 }}>
        {Array.from({ length: 9 }, (_, i) => {
          const p = ((f / 90 + i / 9) % 1);
          return <circle key={i} cx={cx * W} cy={cy * H} r={p * R} fill="none" stroke={i === 0 ? accent : c.ink} strokeWidth={(i === 0 ? 10 : 2) * u} opacity={(1 - p) * (i === 0 ? 0.6 : 0.35)} />;
        })}
      </svg>
    </AbsoluteFill>
  );
};

/** Вертикальные полосы разной ширины «дышат» — как эквалайзер из типографских линеек. */
const KineticBars: React.FC<BgProps & { seed?: string }> = ({ tone, accent = ACC, seed = "kb" }) => {
  const { f, W, H, u } = useFrame();
  const c = C(tone);
  const n = 14;
  return (
    <AbsoluteFill data-qa-ignore style={{ background: tone === "dark" ? c.bg : "#FFFFFF", overflow: "hidden" }}>
      {Array.from({ length: n }, (_, i) => {
        const w = (8 + random(`${seed}w${i}`) * 40) * u;
        const h = H * (0.15 + 0.25 * (0.5 + 0.5 * Math.sin(f / 9 + i * 1.3)));
        return <div key={i} style={{ position: "absolute", left: (i + 0.5) * (W / n) - w / 2, bottom: 0, width: w, height: h, background: i === 5 ? accent : c.mid }} />;
      })}
    </AbsoluteFill>
  );
};

/* ============================== Бумажный коллаж ============================== */

function torn(x: number, y: number, w: number, h: number, seed: string, step: number) {
  const pts: string[] = [];
  const edge = (x0: number, y0: number, x1: number, y1: number, k: string) => {
    const n = Math.max(2, Math.round(Math.hypot(x1 - x0, y1 - y0) / step));
    for (let i = 0; i < n; i++) {
      const t = i / n;
      const j = (random(`${seed}${k}${i}`) - 0.5) * step * 0.8;
      const nx = -(y1 - y0);
      const ny = x1 - x0;
      const nl = Math.hypot(nx, ny) || 1;
      pts.push(`${x0 + (x1 - x0) * t + (nx / nl) * j},${y0 + (y1 - y0) * t + (ny / nl) * j}`);
    }
  };
  edge(x, y, x + w, y, "t");
  edge(x + w, y, x + w, y + h, "r");
  edge(x + w, y + h, x, y + h, "b");
  edge(x, y + h, x, y, "l");
  return pts.join(" ");
}

/** Слои рваной бумаги с тенью, слегка покачиваются. */
const CollagePaper: React.FC<BgProps> = ({ tone, accent = ACC, seed = "cp" }) => {
  const { f, W, H, u } = useFrame();
  const c = C(tone);
  const sheets = [
    { x: -0.05, y: 0.05, w: 0.7, h: 0.32, col: c.paper, r: -5 },
    { x: 0.45, y: 0.3, w: 0.62, h: 0.28, col: accent, r: 4 },
    { x: 0.02, y: 0.62, w: 0.8, h: 0.3, col: tone === "dark" ? "#2A2724" : "#E9E2D3", r: -2 },
  ];
  return (
    <AbsoluteFill data-qa-ignore style={{ background: tone === "dark" ? "#191715" : "#D9D0BF", overflow: "hidden" }}>
      <Fibers color={c.soft} seed={seed} n={90} />
      <svg width={W} height={H} style={{ position: "absolute", inset: 0 }}>
        {sheets.map((s, i) => {
          const rot = s.r + Math.sin(f / 50 + i) * 0.6;
          const k = easeOut((f - i * 5) / 14);
          const poly = torn(s.x * W, s.y * H, s.w * W, s.h * H, `${seed}${i}`, 28 * u);
          return (
            <g key={i} transform={`rotate(${rot} ${W / 2} ${H / 2}) translate(0 ${(1 - k) * 60 * u})`} opacity={k}>
              <polygon points={poly} fill="rgba(0,0,0,0.25)" transform={`translate(${8 * u} ${10 * u})`} />
              <polygon points={poly} fill={s.col} />
            </g>
          );
        })}
      </svg>
    </AbsoluteFill>
  );
};

/** Полоски скотча по углам и бумажная фактура. */
const CollageTape: React.FC<BgProps> = ({ tone, seed = "ct" }) => {
  const { f, W, H, u } = useFrame();
  const c = C(tone);
  const tape = (x: number, y: number, r: number, i: number) => (
    <div
      key={i}
      style={{
        position: "absolute",
        left: x,
        top: y,
        width: 260 * u,
        height: 70 * u,
        background: "rgba(235,225,200,0.75)",
        boxShadow: "0 2px 6px rgba(0,0,0,0.15)",
        transform: `rotate(${r}deg) scale(${easeOut((f - i * 4) / 10)})`,
        clipPath: "polygon(0 8%, 4% 0, 8% 10%, 12% 0, 88% 0, 92% 10%, 96% 0, 100% 8%, 100% 92%, 96% 100%, 92% 90%, 88% 100%, 12% 100%, 8% 90%, 4% 100%, 0 92%)",
      }}
    />
  );
  return (
    <AbsoluteFill data-qa-ignore style={{ background: tone === "dark" ? "#1C1A18" : "#EFE9DD" }}>
      <Fibers color={c.soft} seed={seed} n={110} />
      <div style={{ position: "absolute", left: W * 0.08, top: H * 0.1, right: W * 0.08, bottom: H * 0.1, background: c.paper, boxShadow: `0 ${12 * u}px ${30 * u}px rgba(0,0,0,0.18)`, transform: "rotate(-1.5deg)" }} />
      {tape(W * 0.02, H * 0.08, -32, 0)}
      {tape(W - 270 * u, H * 0.08, 28, 1)}
      {tape(W * 0.02, H * 0.88, 30, 2)}
      {tape(W - 270 * u, H * 0.88, -26, 3)}
    </AbsoluteFill>
  );
};

/** Вырезки: бордовый круг, растровая «фото»-заплатка и каракуля маркером, рисующаяся сама. */
const CollageCutouts: React.FC<BgProps> = ({ tone, accent = ACC, seed = "cc" }) => {
  const { f, W, H, u } = useFrame();
  const c = C(tone);
  const L = 3000 * u;
  const d = 18 * u;
  return (
    <AbsoluteFill data-qa-ignore style={{ background: tone === "dark" ? "#1C1A18" : "#EFE9DD", overflow: "hidden" }}>
      <Fibers color={c.soft} seed={seed} n={90} />
      <svg width={W} height={H} style={{ position: "absolute", inset: 0 }}>
        <polygon points={torn(W * 0.55, H * 0.06, W * 0.4, W * 0.4, `${seed}c`, 22 * u)} fill={accent} transform={`rotate(${Math.sin(f / 60) * 2} ${W * 0.75} ${H * 0.2})`} />
        <path
          d={`M ${W * 0.1} ${H * 0.8} C ${W * 0.3} ${H * 0.7}, ${W * 0.2} ${H * 0.95}, ${W * 0.45} ${H * 0.85} S ${W * 0.7} ${H * 0.7}, ${W * 0.9} ${H * 0.82}`}
          fill="none"
          stroke={c.ink}
          strokeWidth={10 * u}
          strokeLinecap="round"
          strokeDasharray={`${L * easeOut((f - 8) / 40)} ${L}`}
        />
      </svg>
      <div
        style={{
          position: "absolute",
          left: W * 0.06,
          top: H * 0.36,
          width: W * 0.38,
          height: H * 0.22,
          background: tone === "dark" ? "#2A2724" : "#FFFFFF",
          backgroundImage: `radial-gradient(circle, ${c.ink} ${d * 0.28}px, transparent ${d * 0.3}px)`,
          backgroundSize: `${d}px ${d}px`,
          transform: "rotate(-4deg)",
          boxShadow: `${8 * u}px ${10 * u}px 0 rgba(0,0,0,0.2)`,
          clipPath: "polygon(2% 4%, 98% 0, 100% 96%, 0 100%)",
          opacity: 0.85,
        }}
      />
    </AbsoluteFill>
  );
};

/* ============================== Чертёж ============================== */

/** Инженерная сетка: мелкая + крупная, прорисовывается. */
const BlueprintGrid: React.FC<BgProps> = ({ tone, accent = ACC }) => {
  const { f, W, H, u } = useFrame();
  const c = C(tone);
  const s = 36 * u;
  const k = easeOut(f / 30);
  return (
    <AbsoluteFill data-qa-ignore style={{ background: tone === "dark" ? "#121416" : "#F7F8F9", overflow: "hidden" }}>
      <div
        style={{
          position: "absolute",
          inset: 0,
          backgroundImage: `linear-gradient(${c.soft} 1px, transparent 1px), linear-gradient(90deg, ${c.soft} 1px, transparent 1px), linear-gradient(${c.mid} 1.5px, transparent 1.5px), linear-gradient(90deg, ${c.mid} 1.5px, transparent 1.5px)`,
          backgroundSize: `${s}px ${s}px, ${s}px ${s}px, ${s * 5}px ${s * 5}px, ${s * 5}px ${s * 5}px`,
          clipPath: `inset(0 ${100 - k * 100}% 0 0)`,
        }}
      />
      <div style={{ position: "absolute", right: 40 * u, bottom: 40 * u, border: `${2 * u}px solid ${c.ink}`, padding: `${10 * u}px ${16 * u}px`, fontFamily: "'JetBrains Mono', monospace", fontSize: 20 * u, color: c.ink, opacity: k }}>
        ОТК · ЛИСТ 1 · <span style={{ color: accent }}>М 1:1</span>
      </div>
    </AbsoluteFill>
  );
};

/** Размерные линии со стрелками и числами, рисуются по очереди. */
const BlueprintMeasure: React.FC<BgProps> = ({ tone, accent = ACC }) => {
  const { f, W, H, u } = useFrame();
  const c = C(tone);
  const dims = [
    { x1: 0.08, y1: 0.1, x2: 0.92, y2: 0.1, t: "1080", d: 0 },
    { x1: 0.94, y1: 0.14, x2: 0.94, y2: 0.86, t: "1920", d: 8 },
    { x1: 0.15, y1: 0.9, x2: 0.6, y2: 0.9, t: "3 МИН", d: 16 },
  ];
  return (
    <AbsoluteFill data-qa-ignore style={{ background: tone === "dark" ? "#121416" : "#F7F8F9" }}>
      <div style={{ position: "absolute", inset: 0, backgroundImage: `linear-gradient(${c.soft} 1px, transparent 1px), linear-gradient(90deg, ${c.soft} 1px, transparent 1px)`, backgroundSize: `${36 * u}px ${36 * u}px` }} />
      <svg width={W} height={H} style={{ position: "absolute", inset: 0 }}>
        <defs>
          <marker id="bpA" viewBox="0 0 10 10" refX="5" refY="5" markerWidth={6} markerHeight={6} orient="auto-start-reverse">
            <path d="M0 0 L10 5 L0 10 z" fill={c.ink} />
          </marker>
        </defs>
        {dims.map((d, i) => {
          const k = easeOut((f - d.d) / 20);
          const x2 = d.x1 * W + (d.x2 - d.x1) * W * k;
          const y2 = d.y1 * H + (d.y2 - d.y1) * H * k;
          return (
            <g key={i}>
              <line x1={d.x1 * W} y1={d.y1 * H} x2={x2} y2={y2} stroke={c.ink} strokeWidth={1.6 * u} markerStart="url(#bpA)" markerEnd={k > 0.98 ? "url(#bpA)" : undefined} />
              <text x={(d.x1 * W + x2) / 2} y={(d.y1 * H + y2) / 2 - 12 * u} fill={i === 2 ? accent : c.ink} fontSize={24 * u} fontFamily="'JetBrains Mono', monospace" textAnchor="middle" opacity={k}>
                {d.t}
              </text>
            </g>
          );
        })}
      </svg>
    </AbsoluteFill>
  );
};

/** Дуги циркуля и перекрестья центра — построение рисуется на глазах. */
const BlueprintCompass: React.FC<BgProps & { cx?: number; cy?: number }> = ({ tone, accent = ACC, cx = 0.5, cy = 0.45 }) => {
  const { f, W, H, u } = useFrame();
  const c = C(tone);
  const X = cx * W;
  const Y = cy * H;
  const R = Math.min(W, H) * 0.36;
  return (
    <AbsoluteFill data-qa-ignore style={{ background: tone === "dark" ? "#121416" : "#F7F8F9" }}>
      <div style={{ position: "absolute", inset: 0, backgroundImage: `linear-gradient(${c.soft} 1px, transparent 1px), linear-gradient(90deg, ${c.soft} 1px, transparent 1px)`, backgroundSize: `${36 * u}px ${36 * u}px` }} />
      <svg width={W} height={H} style={{ position: "absolute", inset: 0 }}>
        {[1, 0.72, 0.44].map((m, i) => {
          const L = 2 * Math.PI * R * m;
          return <circle key={i} cx={X} cy={Y} r={R * m} fill="none" stroke={i === 0 ? accent : c.ink} strokeWidth={(i === 0 ? 3 : 1.5) * u} strokeDasharray={`${L * easeOut((f - i * 8) / 30)} ${L}`} transform={`rotate(-90 ${X} ${Y})`} opacity={0.75} />;
        })}
        <line x1={X - R * 1.15} x2={X + R * 1.15} y1={Y} y2={Y} stroke={c.ink} strokeWidth={1 * u} strokeDasharray={`${14 * u} ${8 * u}`} opacity={0.6} />
        <line y1={Y - R * 1.15} y2={Y + R * 1.15} x1={X} x2={X} stroke={c.ink} strokeWidth={1 * u} strokeDasharray={`${14 * u} ${8 * u}`} opacity={0.6} />
        <line x1={X} y1={Y} x2={X + Math.cos(f / 30) * R} y2={Y + Math.sin(f / 30) * R} stroke={accent} strokeWidth={2 * u} />
      </svg>
    </AbsoluteFill>
  );
};

/* ============================== Досье ============================== */

/** Картонная папка с вкладкой, скрепкой и штампом. */
const DossierFolder: React.FC<BgProps & { stamp?: string }> = ({ tone, accent = ACC, stamp = "ПРОВЕРЕНО", seed = "df" }) => {
  const { f, W, H, u } = useFrame();
  const c = C(tone);
  const k = easeOut((f - 14) / 8);
  return (
    <AbsoluteFill data-qa-ignore style={{ background: tone === "dark" ? "#141312" : "#2B2926" }}>
      <div style={{ position: "absolute", left: W * 0.05, top: H * 0.07, width: W * 0.3, height: H * 0.05, background: tone === "dark" ? "#3A352E" : "#D8CBB0", borderRadius: `${14 * u}px ${14 * u}px 0 0` }} />
      <div style={{ position: "absolute", left: W * 0.05, right: W * 0.05, top: H * 0.115, bottom: H * 0.05, background: tone === "dark" ? "#3A352E" : "#D8CBB0", borderRadius: 8 * u }} />
      <div style={{ position: "absolute", left: W * 0.09, right: W * 0.08, top: H * 0.14, bottom: H * 0.07, background: tone === "dark" ? "#24221F" : "#FBF8F1", transform: "rotate(0.8deg)", boxShadow: "0 4px 18px rgba(0,0,0,0.25)" }}>
        <Fibers color={c.soft} seed={seed} n={40} />
      </div>
      <div style={{ position: "absolute", left: W * 0.14, top: H * 0.12, width: 40 * u, height: 130 * u, border: `${6 * u}px solid #9A9A9A`, borderRadius: 20 * u }} />
      <div
        style={{
          position: "absolute",
          right: W * 0.1,
          bottom: H * 0.1,
          padding: `${10 * u}px ${24 * u}px`,
          border: `${6 * u}px solid ${accent}`,
          color: accent,
          fontFamily: "'Onest Variable', sans-serif",
          fontWeight: 900,
          fontSize: 54 * u,
          letterSpacing: 4 * u,
          transform: `rotate(-12deg) scale(${1.6 - 0.6 * k})`,
          opacity: 0.75 * k,
        }}
      >
        {stamp}
      </div>
    </AbsoluteFill>
  );
};

/** Доска улик: карточки на булавках, бордовые нити протягиваются между ними. */
const DossierBoard: React.FC<BgProps> = ({ tone, accent = ACC, seed = "db" }) => {
  const { f, W, H, u } = useFrame();
  const c = C(tone);
  const pins = [
    [0.18, 0.14], [0.74, 0.1], [0.5, 0.36], [0.16, 0.6], [0.82, 0.56], [0.42, 0.84],
  ] as const;
  const links = [[0, 2], [1, 2], [2, 3], [2, 4], [3, 5], [4, 5]];
  return (
    <AbsoluteFill data-qa-ignore style={{ background: tone === "dark" ? "#1A1714" : "#3B342C" }}>
      <div style={{ position: "absolute", inset: 0, backgroundImage: "radial-gradient(circle, rgba(255,255,255,0.05) 2px, transparent 2.5px)", backgroundSize: `${14 * u}px ${14 * u}px` }} />
      {pins.map(([x, y], i) => (
        <div
          key={i}
          style={{
            position: "absolute",
            left: x * W - 90 * u,
            top: y * H - 20 * u,
            width: 180 * u,
            height: 120 * u,
            background: "#F4F1EA",
            transform: `rotate(${(random(`${seed}r${i}`) - 0.5) * 10}deg) scale(${easeOut((f - i * 3) / 10)})`,
            boxShadow: "0 6px 14px rgba(0,0,0,0.35)",
            padding: 14 * u,
          }}
        >
          {[0.8, 0.6, 0.7].map((w, j) => (
            <div key={j} style={{ height: 8 * u, width: `${w * 100}%`, background: c.mid.replace("244,241,234", "26,26,26"), marginTop: j ? 10 * u : 22 * u }} />
          ))}
        </div>
      ))}
      <svg width={W} height={H} style={{ position: "absolute", inset: 0 }}>
        {links.map(([a, b], i) => {
          const k = easeOut((f - 16 - i * 5) / 14);
          const [x1, y1] = [pins[a][0] * W, pins[a][1] * H];
          const [x2, y2] = [pins[b][0] * W, pins[b][1] * H];
          return <line key={i} x1={x1} y1={y1} x2={x1 + (x2 - x1) * k} y2={y1 + (y2 - y1) * k} stroke={accent} strokeWidth={4 * u} />;
        })}
        {pins.map(([x, y], i) => (
          <circle key={i} cx={x * W} cy={y * H} r={11 * u} fill={accent} stroke="#1A1A1A" strokeWidth={2 * u} />
        ))}
      </svg>
    </AbsoluteFill>
  );
};

/** Машинописный лист: строки печатаются, часть закрыта чёрными плашками цензуры. */
const DossierTyped: React.FC<BgProps & { seed?: string }> = ({ tone, accent = ACC, seed = "dt" }) => {
  const { f, W, H, u } = useFrame();
  const c = C(tone);
  const lh = 46 * u;
  const n = Math.floor((H * 0.8) / lh);
  return (
    <AbsoluteFill data-qa-ignore style={{ background: tone === "dark" ? "#1C1B19" : "#FBF8F1" }}>
      <Fibers color={c.soft} seed={seed} n={50} />
      <div style={{ position: "absolute", left: W * 0.08, top: H * 0.06, fontFamily: "'JetBrains Mono', monospace", fontSize: 22 * u, color: accent, letterSpacing: 3 * u }}>
        ДЕЛО № {String(Math.floor(random(seed) * 9000 + 1000))} · ДСП
      </div>
      {Array.from({ length: n }, (_, i) => {
        const w = 0.45 + random(`${seed}w${i}`) * 0.4;
        const redacted = random(`${seed}r${i}`) > 0.72;
        const k = interpolate(f, [i * 2, i * 2 + 10], [0, 1], clamp);
        return (
          <div
            key={i}
            style={{
              position: "absolute",
              left: W * 0.08,
              top: H * 0.12 + i * lh,
              width: W * 0.84 * w * k,
              height: redacted ? 26 * u : 6 * u,
              marginTop: redacted ? 0 : 10 * u,
              background: redacted ? c.ink : c.mid,
            }}
          />
        );
      })}
    </AbsoluteFill>
  );
};

/* ============================== экспорт ============================== */

export const Bg = {
  Ma: { Sun: MaSun, Waves: MaWaves, Enso: MaEnso },
  Manga: { Speed: MangaSpeed, Tone: MangaTone, Burst: MangaBurst },
  Riso: { Grain: RisoGrain, Halftone: RisoHalftone, Shapes: RisoShapes },
  Swiss: { Grid: SwissGrid, Bars: SwissBars, Circle: SwissCircle },
  Brutal: { Checker: BrutalChecker, Stripes: BrutalStripes, Ticker: BrutalTicker },
  Kinetic: { Wall: KineticWall, Rings: KineticRings, Bars: KineticBars },
  Collage: { Paper: CollagePaper, Tape: CollageTape, Cutouts: CollageCutouts },
  Blueprint: { Grid: BlueprintGrid, Measure: BlueprintMeasure, Compass: BlueprintCompass },
  Dossier: { Folder: DossierFolder, Board: DossierBoard, Typed: DossierTyped },
};

export type BgSet = keyof typeof Bg;
