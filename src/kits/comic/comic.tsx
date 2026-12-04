import React from "react";
import { interpolate, random } from "remotion";
import { Word } from "./Mikhail";

/** Комиксная обвязка: растровый фон, панели, пузырь с субтитрами, «БАМ!», облако смены образа. */

export const display = "Unbounded";
export const text = "Rubik";

export const FPS = 30;
export const INK = "#141014";
export const PAPER = "#FFF6E0";
export const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;

/** Пружинка без физики: 0→1 с перелётом (для «выскакиваний»). */
export function pop(f: number, start: number, len = 10) {
  const x = Math.max(0, Math.min(1, (f - start) / len));
  return 1 - Math.cos(x * Math.PI * 2.2) * Math.pow(1 - x, 2.2);
}

export function ease(f: number, a: number, b: number) {
  const x = Math.max(0, Math.min(1, (f - a) / (b - a)));
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
}

/** Фон страницы: цвет сцены + растровые точки + лучи, медленно вращаются вокруг головы Михаила. */
export const Backdrop: React.FC<{ color: string; frame: number; cx: number; cy: number }> = ({ color, frame, cx, cy }) => (
  <div style={{ position: "absolute", inset: 0, background: color, overflow: "hidden" }}>
    <div
      style={{
        position: "absolute",
        left: cx - 1600,
        top: cy - 1600,
        width: 3200,
        height: 3200,
        background: "repeating-conic-gradient(rgba(255,255,255,0.13) 0deg 7deg, transparent 7deg 18deg)",
        transform: `rotate(${frame * 0.25}deg)`,
      }}
    />
    <div
      style={{
        position: "absolute",
        inset: 0,
        backgroundImage: "radial-gradient(circle, rgba(0,0,0,0.16) 4px, transparent 4.6px)",
        backgroundSize: "26px 26px",
      }}
    />
    {/* вместо mask-image (рендер MP4 в браузере его не поддерживает): у головы точки закрашены цветом фона */}
    <div style={{ position: "absolute", inset: 0, background: `radial-gradient(circle at ${cx}px ${cy}px, ${color} 18%, transparent 70%)` }} />
  </div>
);

/** Панель комикса: толстая рамка, белая кромка, лёгкий наклон. */
export const Panel: React.FC<{
  x: number;
  y: number;
  w: number;
  h: number;
  tilt?: number;
  bg?: string;
  style?: React.CSSProperties;
  children?: React.ReactNode;
}> = ({ x, y, w, h, tilt = 0, bg = PAPER, style, children }) => (
  <div
    style={{
      position: "absolute",
      left: x,
      top: y,
      width: w,
      height: h,
      transform: `rotate(${tilt}deg)`,
      background: "#fff",
      padding: 10,
      boxShadow: `14px 16px 0 ${INK}`,
      border: `8px solid ${INK}`,
      ...style,
    }}
  >
    <div style={{ position: "relative", width: "100%", height: "100%", overflow: "hidden", background: bg, outline: `5px solid ${INK}` }}>
      {children}
    </div>
  </div>
);

/** Плашка-рассказчик «Глава …» — жёлтая, с наклоном. */
export const Chapter: React.FC<{ label: string; f: number }> = ({ label, f }) => {
  const k = pop(f, 2, 9);
  return (
    <div
      style={{
        position: "absolute",
        left: 36,
        top: 26,
        transform: `rotate(-2deg) scale(${k})`,
        transformOrigin: "0 50%",
        background: "#FFE14D",
        border: `6px solid ${INK}`,
        padding: "10px 22px",
        fontFamily: display,
        fontSize: 34,
        color: INK,
        textTransform: "uppercase",
        boxShadow: `6px 6px 0 ${INK}`,
        whiteSpace: "nowrap",
        zIndex: 5,
      }}
    >
      {label}
    </div>
  );
};

/** Делим реплику на куски для пузыря: по знакам препинания и не больше 6 слов. */
export function chunks(words: Word[], raw: string): Word[][] {
  const out: Word[][] = [];
  let cur: Word[] = [];
  const marks = raw.split(/\s+/).filter((t) => /[0-9a-zа-яё]/i.test(t));
  words.forEach((w, i) => {
    cur.push(w);
    const tok = marks[i] ?? "";
    if (/[.!?—:]$/.test(tok) || cur.length >= 6 || (/,$/.test(tok) && cur.length >= 3)) {
      out.push(cur);
      cur = [];
    }
  });
  if (cur.length) out.push(cur);
  return out;
}

/** Пузырь с текстом: сказанные слова — чёрные, ещё не сказанные — бледные, текущее — с плашкой цвета сцены. */
export const Bubble: React.FC<{ words: Word[]; raw: string; t: number; accent: string; hit?: string }> = ({ words, raw, t, accent, hit }) => {
  const parts = chunks(words, raw);
  const idx = parts.findIndex((p, i) => t < (parts[i + 1]?.[0].s ?? Infinity) - 0.02);
  const part = parts[Math.max(0, idx)] ?? [];
  if (!part.length || t < part[0].s - 0.25) return null;
  const since = t - part[0].s + 0.25;
  const k = interpolate(since, [0, 0.12, 0.22], [0.6, 1.06, 1], clamp);
  const marks = raw.split(/\s+/).filter((x) => /[0-9a-zа-яё]/i.test(x));
  const first = words.indexOf(part[0]);
  return (
    <div
      style={{
        position: "absolute",
        left: 60,
        right: 60,
        top: 150,
        display: "flex",
        justifyContent: "center",
        transform: `scale(${k})`,
        zIndex: 6,
      }}
    >
      <div
        style={{
          position: "relative",
          background: "#fff",
          border: `7px solid ${INK}`,
          borderRadius: 60,
          padding: "26px 40px 30px",
          boxShadow: `8px 9px 0 ${INK}`,
          fontFamily: text,
          fontWeight: 900,
          fontSize: 62,
          lineHeight: 1.12,
          color: INK,
          textAlign: "center",
          maxWidth: 900,
        }}
      >
        {part.map((w, i) => {
          const said = t >= w.s;
          const now = t >= w.s && t < w.e + 0.08;
          const isHit = hit && w.w.toLowerCase().startsWith(hit.toLowerCase());
          const shown = marks[first + i] ?? w.w;
          return (
            <span
              key={i}
              style={{
                display: "inline-block",
                margin: "0 8px",
                opacity: said ? 1 : 0.55, // не сказанные — приглушены, но читаемы (≈4:1 на жёлтом)
                color: isHit && said ? accent : INK,
                transform: now ? "translateY(-4px) scale(1.06)" : "none",
                textShadow: isHit && said ? `3px 3px 0 ${INK}` : "none",
              }}
            >
              {shown.toUpperCase()}
            </span>
          );
        })}
        {/* хвостик пузыря — вниз, к Михаилу */}
        <svg width="90" height="80" style={{ position: "absolute", left: "50%", bottom: -74, marginLeft: 40 }}>
          <polygon points="0,0 60,0 18,76" fill="#fff" stroke={INK} strokeWidth="7" strokeLinejoin="round" />
          <rect x="4" y="-8" width="52" height="12" fill="#fff" />
        </svg>
      </div>
    </div>
  );
};

/** «БАМ!» — звезда-взрыв с надписью, выскакивает с поворотом. */
export const Boom: React.FC<{ label: string; f: number; at: number; color: string; x: number; y: number; size?: number }> = ({ label, f, at, color, x, y, size = 1 }) => {
  if (f < at) return null;
  const k = pop(f, at, 9);
  const fade = interpolate(f - at, [30, 40], [1, 0], clamp);
  const n = 14;
  const pts = Array.from({ length: n * 2 }, (_, i) => {
    const r = i % 2 ? 130 + random(`b${label}${i}`) * 30 : 250 + random(`B${label}${i}`) * 50;
    const a = (i / (n * 2)) * Math.PI * 2;
    return `${300 + Math.cos(a) * r * 1.15},${200 + Math.sin(a) * r * 0.75}`;
  }).join(" ");
  return (
    <div
      style={{
        position: "absolute",
        left: x - 300 * size,
        top: y - 200 * size,
        width: 600 * size,
        height: 400 * size,
        transform: `scale(${k}) rotate(${-8 + Math.sin(f / 4) * 2}deg)`,
        opacity: fade,
        zIndex: 8,
      }}
    >
      <svg viewBox="0 0 600 400" width="100%" height="100%" style={{ position: "absolute", inset: 0, overflow: "visible" }}>
        <polygon points={pts} fill={INK} transform="translate(12,14)" />
        <polygon points={pts} fill="#FFE14D" stroke={INK} strokeWidth="8" strokeLinejoin="round" />
      </svg>
      <div
        style={{
          position: "absolute",
          inset: 0,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          fontFamily: display,
          fontSize: (label.length > 6 ? 70 : 96) * size,
          color,
          WebkitTextStroke: `${5 * size}px ${INK}`,
          paintOrder: "stroke",
          textShadow: `${6 * size}px ${6 * size}px 0 ${INK}`,
          whiteSpace: "nowrap",
        }}
      >
        {label}
      </div>
    </div>
  );
};

/** Облако «пуф» при смене образа: пиксельные клубы + искры. */
export const Poof: React.FC<{ f: number; cx: number; cy: number }> = ({ f, cx, cy }) => {
  if (f < 0 || f > 16) return null;
  const k = interpolate(f, [0, 5, 16], [0.2, 1, 1.25], clamp);
  const o = interpolate(f, [0, 2, 10, 16], [0, 1, 1, 0], clamp);
  return (
    <div style={{ position: "absolute", left: 0, top: 0, width: 1080, height: 1920, opacity: o, zIndex: 7, pointerEvents: "none" }}>
      {Array.from({ length: 11 }, (_, i) => {
        const a = (i / 11) * Math.PI * 2 + 0.3;
        const r = 230 * k;
        const s = (170 + random(`poof${i}`) * 120) * k;
        return (
          <div
            key={i}
            style={{
              position: "absolute",
              left: cx + Math.cos(a) * r - s / 2,
              top: cy + Math.sin(a) * r * 1.1 - s / 2,
              width: s,
              height: s,
              borderRadius: "50%",
              background: "#fff",
              border: `7px solid ${INK}`,
            }}
          />
        );
      })}
      <div
        style={{
          position: "absolute",
          left: cx - 260 * k,
          top: cy - 300 * k,
          width: 520 * k,
          height: 600 * k,
          borderRadius: "50%",
          background: "#fff",
        }}
      />
      {Array.from({ length: 8 }, (_, i) => {
        const a = (i / 8) * Math.PI * 2;
        const r = 420 * k;
        return (
          <div
            key={`s${i}`}
            style={{
              position: "absolute",
              left: cx + Math.cos(a) * r - 18,
              top: cy + Math.sin(a) * r - 18,
              width: 36,
              height: 36,
              background: "#FFE14D",
              border: `5px solid ${INK}`,
              transform: `rotate(45deg) scale(${1.4 - k * 0.5})`,
            }}
          />
        );
      })}
    </div>
  );
};

/** Плашка рассказчика (жёлтая, как в комиксах): текст реплики кусками, слова загораются, когда сказаны. */
export const Narration: React.FC<{ words: Word[]; raw: string; t: number; accent: string; hit?: string; x: number; y: number; w: number; h: number }> = ({
  words,
  raw,
  t,
  accent,
  hit,
  x,
  y,
  w,
  h,
}) => {
  const parts = chunks(words, raw);
  const idx = parts.findIndex((p, i) => t < (parts[i + 1]?.[0].s ?? Infinity) - 0.02);
  const part = parts[Math.max(0, idx)] ?? [];
  const marks = raw.split(/\s+/).filter((m) => /[0-9a-zа-яё]/i.test(m));
  const first = words.indexOf(part[0]);
  const since = part.length ? t - part[0].s + 0.2 : 0;
  const k = interpolate(since, [0, 0.1, 0.2], [0.92, 1.03, 1], clamp);
  // длинное слово не должно вылезать из плашки
  const longest = Math.max(...part.map((wd, i) => (marks[first + i] ?? wd.w).length), 1);
  const fs = Math.min(60, Math.floor((w - 70) / (longest * 0.78)));
  return (
    <div
      style={{
        position: "absolute",
        left: x,
        top: y,
        width: w,
        height: h,
        background: "#FFE14D",
        border: `9px solid ${INK}`,
        boxShadow: `12px 14px 0 ${INK}`,
        padding: "30px 32px",
        display: "flex",
        flexWrap: "wrap",
        alignContent: "center",
        fontFamily: text,
        fontWeight: 900,
        fontSize: fs,
        lineHeight: 1.12,
        color: INK,
        transform: `scale(${k})`,
      }}
    >
      {part.length > 0 &&
        t > part[0].s - 0.3 &&
        part.map((wd, i) => {
          const said = t >= wd.s;
          const isHit = hit && wd.w.toLowerCase().replace(/ё/g, "е").startsWith(hit.toLowerCase());
          return (
            <span
              key={i}
              style={{
                marginRight: 18,
                opacity: said ? 1 : 0.55, // не сказанные — приглушены, но читаемы (≈4:1 на жёлтом)
                color: isHit && said ? accent : INK,
                textShadow: isHit && said ? `3px 3px 0 #fff` : "none",
              }}
            >
              {(marks[first + i] ?? wd.w).toUpperCase()}
            </span>
          );
        })}
    </div>
  );
};
