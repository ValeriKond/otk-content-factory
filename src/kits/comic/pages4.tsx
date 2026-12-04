import React from "react";
import { Img, interpolate, random} from "remotion";
import { kitFile } from "./assets";
import { clamp, display, ease, INK, pop, text } from "./comic";
import { CtaCard, Frame, pixel, Px, Rain } from "./pages";
import { ComicPageProps, HEAD_X, HeroProps } from "./pages2";

/**
 * Страницы роликов про страхование груза (layout "comic"): «strakh» — продающий, «strakh-kak» — инструкция.
 * Интерфейс личного кабинета ОТК (lk.otk.su) перерисован по снятым размерам и цветам: шрифт Manrope,
 * красный #A61919, карточки 1 px #E7E4E6 со скруглением 10. Всё в «css-пикселях» кабинета внутри <Lk z={…}>,
 * поэтому текст остаётся чётким при любом увеличении. Образцы — public/ui/ref/*.jpg, логотипы — public/ui.
 * Поле страницы под панели: y 320…1884, x 36…1044 (сверху плашка рассказчика).
 */

const ui = "Manrope";

const LK = {
  red: "#A61919",
  green: "#1F8A4C",
  ink: "#1C1C1C",
  grey: "#737077",
  line: "#E7E4E6",
  ok: "#2E8B57",
  chipOkBg: "#E8F8EF",
  chipOk: "#027A48",
  side: "#F4F3F5",
};

// ---------- общие куски

/** напечатанная к кадру f часть строки (набор с at, ~2 символа за кадр) */
const typed = (s: string, f: number, at: number, perFrame = 0.6) => s.slice(0, Math.max(0, Math.floor((f - at) * perFrame)));

/** Путь курсора: [кадр, x, y] — между точками плавно и чуть по дуге (как рука, а не линейка). */
function along(f: number, pts: [number, number, number][]): [number, number] {
  if (f <= pts[0][0]) return [pts[0][1], pts[0][2]];
  for (let i = 1; i < pts.length; i++) {
    const [t1, x1, y1] = pts[i];
    const [t0, x0, y0] = pts[i - 1];
    if (f <= t1) {
      const k = ease(f, t0, t1);
      const arc = Math.sin(Math.PI * k) * 0.16;
      return [x0 + (x1 - x0) * k - (y1 - y0) * arc, y0 + (y1 - y0) * k + (x1 - x0) * arc];
    }
  }
  const l = pts[pts.length - 1];
  return [l[1], l[2]];
}

type Key = [number, number];
/** значение по ключам [кадр, значение] с плавными переходами */
function keyed(f: number, keys: Key[]) {
  if (f <= keys[0][0]) return keys[0][1];
  for (let i = 1; i < keys.length; i++) if (f <= keys[i][0]) return keys[i - 1][1] + (keys[i][1] - keys[i - 1][1]) * ease(f, keys[i - 1][0], keys[i][0]);
  return keys[keys.length - 1][1];
}

/** Курсор в координатах кабинета: кольцо на клике. */
const Cursor: React.FC<{ f: number; pts: [number, number, number][]; clicks?: number[]; show?: number }> = ({ f, pts, clicks = [], show = 0 }) => {
  if (f < show) return null;
  const [x, y] = along(f, pts);
  const c = clicks.find((t) => f >= t && f < t + 12);
  const press = clicks.some((t) => f >= t && f < t + 4) ? 0.85 : 1;
  const arrow = (ax: number, ay: number, o: number, key: string) => (
    <svg key={key} width="22" height="26" viewBox="0 0 17 20" style={{ position: "absolute", left: ax - 2, top: ay - 1, opacity: o, transform: `scale(${press})`, transformOrigin: "0 0", filter: o === 1 ? "drop-shadow(1px 2px 1.5px rgba(0,0,0,0.35))" : "none", zIndex: 9 }}>
      <path d="M1 1 L1 16 L5 12 L8 19 L11 17.6 L8 11 L14 11 Z" fill="#fff" stroke="#111" strokeWidth="1.4" strokeLinejoin="round" />
    </svg>
  );
  return (
    <>
      {c !== undefined && (
        <div style={{ position: "absolute", left: x - 16, top: y - 16, width: 32, height: 32, borderRadius: "50%", border: `2.5px solid ${LK.red}`, background: "rgba(166,25,25,0.12)", opacity: 1 - (f - c) / 12, transform: `scale(${0.4 + (f - c) / 8})` }} />
      )}
      {arrow(x, y, 1, "c")}
    </>
  );
};

/** Кусок кабинета в его «css-пикселях»: z — увеличение, (x, y) — сдвиг камеры. */
const Lk: React.FC<{ z: number; x?: number; y?: number; children: React.ReactNode }> = ({ z, x = 0, y = 0, children }) => (
  <div style={{ position: "absolute", left: 0, top: 0, transform: `translate(${x}px, ${y}px) scale(${z})`, transformOrigin: "0 0", fontFamily: ui, color: LK.ink }}>{children}</div>
);

const Card: React.FC<{ x: number; y: number; w: number; h: number; children?: React.ReactNode; glow?: number }> = ({ x, y, w, h, children, glow = 0 }) => (
  <div
    style={{
      position: "absolute",
      left: x,
      top: y,
      width: w,
      height: h,
      background: "#fff",
      border: `1px solid ${LK.line}`,
      borderRadius: 10,
      boxShadow: `0 1px 2px rgba(0,0,0,0.05), 0 0 0 ${glow * 4}px rgba(166,25,25,${0.25 * glow})`,
      overflow: "hidden",
    }}
  >
    {children}
  </div>
);

const T: React.FC<{ x: number; y: number; size?: number; w?: number; weight?: number; color?: string; children: React.ReactNode; style?: React.CSSProperties }> = ({
  x,
  y,
  size = 14,
  w,
  weight = 500,
  color = LK.ink,
  children,
  style,
}) => <div style={{ position: "absolute", left: x, top: y, width: w, fontSize: size, fontWeight: weight, color, lineHeight: 1.43, whiteSpace: w ? "normal" : "nowrap", ...style }}>{children}</div>;

const Chip: React.FC<{ x: number; y: number; ok?: boolean; children: React.ReactNode; k?: number }> = ({ x, y, ok = true, children, k = 1 }) => (
  <div
    style={{
      position: "absolute",
      left: x,
      top: y,
      padding: "2px 8px",
      borderRadius: 999,
      background: ok ? LK.chipOkBg : "#F1F0F2",
      color: ok ? LK.chipOk : LK.grey,
      fontSize: 11,
      fontWeight: 700,
      whiteSpace: "nowrap",
      transform: `scale(${k})`,
      transformOrigin: "0 50%",
    }}
  >
    {children}
  </div>
);

/** Поле ввода: значение, мигающая каретка в фокусе, «₽» справа. */
const Input: React.FC<{ x: number; y: number; w: number; value: string; ph?: string; focus?: boolean; f: number; suffix?: string; filled?: boolean; icon?: boolean }> = ({
  x,
  y,
  w,
  value,
  ph = "",
  focus,
  f,
  suffix,
  filled,
  icon,
}) => (
  <div
    style={{
      position: "absolute",
      left: x,
      top: y,
      width: w,
      height: 40,
      background: "#fff",
      border: `1px solid ${focus ? LK.ink : filled ? LK.ok : LK.line}`,
      boxShadow: focus ? "0 0 0 3px rgba(28,28,28,0.08)" : "none",
      borderRadius: 10,
      padding: "0 12px",
      display: "flex",
      alignItems: "center",
      fontSize: 14,
      fontWeight: 500,
    }}
  >
    <span style={{ color: value ? LK.ink : "#A9A6AC" }}>{value || ph}</span>
    {focus && Math.floor(f / 8) % 2 === 0 && <span style={{ width: 1.5, height: 18, background: LK.ink, marginLeft: 1 }} />}
    {suffix && <span style={{ marginLeft: "auto", color: LK.grey, fontWeight: 400 }}>{suffix}</span>}
    {icon && (
      <svg width="16" height="16" viewBox="0 0 16 16" style={{ marginLeft: "auto" }}>
        <rect x="2" y="3" width="12" height="11" rx="2" fill="none" stroke={LK.grey} strokeWidth="1.3" />
        <path d="M2 6.5 H14 M5 1.5 V4 M11 1.5 V4" stroke={LK.grey} strokeWidth="1.3" />
      </svg>
    )}
  </div>
);

const Radio: React.FC<{ x: number; y: number; on: boolean; label?: React.ReactNode }> = ({ x, y, on, label }) => (
  <div style={{ position: "absolute", left: x, top: y, display: "flex", alignItems: "center", gap: 8, fontSize: 14, fontWeight: 500, whiteSpace: "nowrap" }}>
    <div style={{ width: 16, height: 16, borderRadius: "50%", border: `1.5px solid ${on ? LK.ink : "#9C99A0"}`, display: "flex", alignItems: "center", justifyContent: "center" }}>
      {on && <div style={{ width: 8, height: 8, borderRadius: "50%", background: LK.ink }} />}
    </div>
    {label}
  </div>
);

const Btn: React.FC<{ x: number; y: number; w: number; label: string; green?: boolean; ghost?: boolean; press?: boolean; pulse?: number }> = ({ x, y, w, label, green, ghost, press, pulse = 0 }) => (
  <div
    style={{
      position: "absolute",
      left: x,
      top: y,
      width: w,
      height: 44,
      borderRadius: 14,
      background: ghost ? "#fff" : green ? LK.green : LK.red,
      border: ghost ? `1px solid ${LK.line}` : "none",
      color: ghost ? LK.ink : "#fff",
      fontSize: 14,
      fontWeight: 600,
      display: "flex",
      alignItems: "center",
      justifyContent: "center",
      whiteSpace: "nowrap",
      transform: `scale(${press ? 0.95 : 1 + pulse * 0.04})`,
      boxShadow: pulse ? `0 0 0 ${6 * pulse}px rgba(166,25,25,0.18)` : "none",
    }}
  >
    {label}
  </div>
);

const Logo: React.FC<{ name: "vsk" | "pari"; x: number; y: number; size?: number }> = ({ name, x, y, size = 44 }) => (
  <div style={{ position: "absolute", left: x, top: y, width: size, height: size, borderRadius: 10, border: "1px solid #E8EBF0", background: "#fff", padding: size * 0.14, boxSizing: "border-box" }}>
    <Img src={kitFile(`ui/${name}.png`)} style={{ width: "100%", height: "100%", borderRadius: 6, objectFit: "cover" }} />
  </div>
);

/**
 * Кабинет в мобильной ширине: так текст в вертикальном ролике крупный (×2 — около 28 px).
 * Ширина колонки 460, поля внутри — x 24…436.
 */
const W = 460;
const IW = 412;
/** базовое увеличение (вся карточка в кадре) и потолок наезда — колонка W всегда целиком помещается в панель 1008 */
const Z = 1.85;
const ZMAX = 2.14;
const LX = (1008 - W * Z) / 2;

/** Блок «Страхование груза» (мобильная вёрстка). offers — показ предложений 0…1. */
const InsuranceCard: React.FC<{
  x: number;
  y: number;
  f: number;
  value: string;
  focus?: boolean;
  refr?: boolean;
  offers?: number;
  pick?: "vsk" | "pari";
  added?: boolean;
  press?: boolean;
  pulse?: number;
  glow?: number;
}> = ({ x, y, f, value, focus, refr = false, offers = 0, pick = "vsk", added, press, pulse, glow }) => {
  const prices = refr ? { vsk: 600, pari: 840 } : { vsk: 500, pari: 700 };
  const h = INS_H0 + (INS_H1 - INS_H0) * ease(offers, 0, 1);
  const btnY = offers > 0 ? 470 : 318;
  const label = offers > 0 ? (added ? "✓ Страховка добавлена" : `Добавить страховку за ${prices[pick]} ₽`) : "Получить предложения";
  return (
    <Card x={x} y={y} w={W} h={h} glow={glow}>
      <T x={24} y={24} size={16} weight={600}>
        Страхование груза
      </T>
      <Chip x={186} y={26}>НОВОЕ</Chip>
      <T x={24} y={60} w={IW} weight={400} color={LK.grey}>
        Застрахуйте груз и получите компенсацию при страховом случае. Полис оформляется только после положительной резолюции по проверке.
      </T>
      <T x={24} y={136}>Стоимость груза *</T>
      <Input x={24} y={162} w={IW} value={value} ph="5 000 000" focus={focus} f={f} suffix="₽" />
      <T x={24} y={222}>Условия перевозки *</T>
      <Radio x={24} y={252} on={!refr} label="Без температурного режима" />
      <Radio x={24} y={280} on={refr} label="Рефрижератор" />
      {offers > 0 && (
        <div style={{ opacity: ease(offers, 0, 0.6) }}>
          <T x={24} y={318} size={16} weight={600}>
            Предложения страховых
          </T>
          {(["vsk", "pari"] as const).map((n, i) => (
            <div key={n} style={{ position: "absolute", left: 0, top: 354 + i * 54, transform: `translateY(${(1 - ease(offers, i * 0.2, 0.6 + i * 0.2)) * 16}px)` }}>
              <Radio x={24} y={14} on={pick === n} />
              <Logo name={n} x={50} y={0} />
              <T x={106} y={12} size={15}>
                {n === "vsk" ? "ВСК," : "Пари,"}&nbsp;&nbsp;&nbsp;{prices[n]} ₽
              </T>
            </div>
          ))}
        </div>
      )}
      <Btn x={24} y={btnY} w={IW} label={label} green={added} press={press} pulse={pulse} />
    </Card>
  );
};
const INS_H0 = 386;
const INS_H1 = 538;

/** Шапка мобильного кабинета: меню, логотип, заголовок раздела. */
const MobileBar: React.FC<{ title: string }> = ({ title }) => (
  <div style={{ position: "absolute", left: 0, top: 0, width: W, height: 56, background: "#fff", borderBottom: `1px solid ${LK.line}` }}>
    <div style={{ position: "absolute", left: 18, top: 19, width: 20 }}>
      {[0, 6, 12].map((t) => (
        <div key={t} style={{ position: "absolute", top: t, width: 20, height: 2, background: LK.ink, borderRadius: 1 }} />
      ))}
    </div>
    <Img src={kitFile("ui/otk-logo.png")} style={{ position: "absolute", left: 52, top: 14, width: 112 }} />
    <T x={300} y={16} size={14} weight={600} color={LK.grey} style={{ width: 140, textAlign: "right" }}>
      {title}
    </T>
  </div>
);

/** Поля карточки заявки: [подпись, значение] столбиком. */
const FieldsCard: React.FC<{ x: number; y: number; title: string; rows: [string, string][]; f: number }> = ({ x, y, title, rows, f }) => (
  <Card x={x} y={y} w={W} h={60 + rows.length * 72}>
    <T x={24} y={22} size={16} weight={600}>
      {title}
    </T>
    {rows.map(([l, v], i) => (
      <React.Fragment key={l}>
        <T x={24} y={56 + i * 72} size={13}>
          {l} *
        </T>
        <Input x={24} y={78 + i * 72} w={IW} value={v} f={f} filled />
      </React.Fragment>
    ))}
  </Card>
);

/**
 * Камера «как в Screen Studio»: колонка кабинета всегда целиком по ширине, камера пружиной наезжает
 * и ведёт курсор по высоте. zoom — ключи [кадр, увеличение], ch — высота содержимого.
 * Курсор рисуется внутри, поэтому растёт вместе с интерфейсом.
 */
const Shot: React.FC<{ f: number; pts: [number, number, number][]; clicks?: number[]; show?: number; zoom: Key[]; ch: number; ph?: number; children: React.ReactNode }> = ({
  f,
  pts,
  clicks,
  show = 0,
  zoom,
  ch,
  ph = 1080,
  children,
}) => {
  // цель камеры в кадре i: увеличение по ключам (не больше ZMAX) и высота так, чтобы курсор был в середине, но без пустоты по краям
  const target = (i: number): [number, number] => {
    const z = Math.min(ZMAX, keyed(i, zoom));
    const lo = Math.min(24, ph - ch * z - 24);
    return [z, Math.max(lo, Math.min(24, ph / 2 - along(i, pts)[1] * z))];
  };
  // камера догоняет цель как пружина без перелёта (критическое затухание) — без рывков и дрожи
  const W0 = 0.16;
  let [z, ty] = target(0);
  let vz = 0;
  let vy = 0;
  for (let i = 1; i <= f; i++) {
    const [tz, tt] = target(i);
    vz += W0 * W0 * (tz - z) - 2 * W0 * vz;
    vy += W0 * W0 * (tt - ty) - 2 * W0 * vy;
    z += vz;
    ty += vy;
  }
  return (
    <Lk z={z} x={(1008 - W * z) / 2} y={ty}>
      {children}
      <Cursor f={f} pts={pts} clicks={clicks} show={show} />
    </Lk>
  );
};

/** Нижняя полоса с героем-ведущим: он слева, справа — метка шага/правила. */
const HeroStrip: React.FC<{ f: number; Hero: React.FC<HeroProps>; accent: string; pose?: string; poseAt?: number; badge?: string; sub?: string; y?: number; h?: number }> = ({
  f,
  Hero,
  accent,
  pose,
  poseAt,
  badge,
  sub,
  y = 1440,
  h = 444,
}) => {
  const s = 1.55;
  return (
    <Frame x={36} y={y} w={1008} h={h} bg={accent} tilt={0.6}>
      <div style={{ position: "absolute", inset: 0, backgroundImage: "radial-gradient(circle, rgba(0,0,0,0.13) 4px, transparent 4.6px)", backgroundSize: "24px 24px" }} />
      <div style={{ position: "absolute", left: 230 - HEAD_X * s, top: 26 }}>
        <Hero scale={s} pose={pose} poseAt={poseAt} />
      </div>
      {badge && (
        <div style={{ position: "absolute", left: 470, top: 70, transform: `rotate(-3deg) scale(${pop(f, 4, 10)})`, transformOrigin: "0 50%" }}>
          <div style={{ display: "inline-block", background: "#FFE14D", border: `7px solid ${INK}`, boxShadow: `8px 8px 0 ${INK}`, padding: "10px 26px", fontFamily: display, fontSize: 64, color: INK, whiteSpace: "nowrap" }}>{badge}</div>
          {sub && <div style={{ marginTop: 26, fontFamily: text, fontWeight: 900, fontSize: 40, color: "#fff", textShadow: `4px 4px 0 ${INK}`, width: 500, lineHeight: 1.1 }}>{sub}</div>}
        </div>
      )}
    </Frame>
  );
};

/** Большая подпись-«стикер» поверх интерфейса. */
const Sticker: React.FC<{ x?: number; r?: number; y: number; f: number; at: number; children: React.ReactNode; color?: string; tilt?: number; size?: number }> = ({ x, r, y, f, at, children, color = "#FFE14D", tilt = -4, size = 54 }) =>
  f < at ? null : (
    <div
      style={{
        position: "absolute",
        left: r === undefined ? x : undefined,
        right: r,
        top: y,
        background: color,
        border: `7px solid ${INK}`,
        boxShadow: `8px 8px 0 ${INK}`,
        padding: "8px 22px",
        fontFamily: display,
        fontSize: size,
        color: color === "#FFE14D" || color === "#fff" ? INK : "#fff",
        whiteSpace: "nowrap",
        transform: `rotate(${tilt}deg) scale(${pop(f, at, 10)})`,
        zIndex: 8,
      }}
    >
      {children}
    </div>
  );

// ======================= «strakh» — продающий

// 1. Хук: ночная трасса, фура с дорогим грузом; герой-логист с телефоном
export const SHook: React.FC<ComicPageProps> = ({ f, at, hitF, Hero }) => {
  const tx = interpolate(f, [0, 150], [-820, 260], clamp);
  return (
    <>
      <Frame x={36} y={320} w={1008} h={1080} bg="#0E1530">
        <Px src="bg_night" x={-136} y={-40} s={5} style={{ transformOrigin: "0 0" }} />
        <div style={{ position: "absolute", left: tx, top: 640 + Math.round(Math.sin(f / 3)) * 2 }}>
          <Px src="truck_side" x={0} y={0} s={5} />
        </div>
        <Rain f={f} w={1008} h={1080} n={70} />
        <Sticker r={40} y={300} f={f} at={hitF - 4} tilt={-5} size={60}>
          ГРУЗ: 8 000 000 ₽
        </Sticker>
        {f >= at("проверили") && (
          <div style={{ position: "absolute", left: 60, top: 60, background: "#fff", border: `6px solid ${INK}`, boxShadow: `8px 8px 0 ${INK}`, padding: "12px 20px", fontFamily: text, fontWeight: 900, fontSize: 34, color: "#1E7A47", transform: `scale(${pop(f, at("проверили"), 10)}) rotate(-2deg)` }}>
            ✓ ВОДИТЕЛЬ ПРОВЕРЕН
          </div>
        )}
      </Frame>
      <HeroStrip f={f} Hero={Hero} accent="#2F6FE4" />
    </>
  );
};

// 2. Обычная страховка: бумаги сыплются, телефон «ожидайте», часы крутятся
export const SPaper: React.FC<ComicPageProps> = ({ f, at, hitF, Hero }) => {
  const sheets = Array.from({ length: 9 }, (_, i) => i);
  const tCall = at("звонки");
  return (
    <>
      <Frame x={36} y={320} w={1008} h={1080} bg="#E9E2CF">
        {sheets.map((i) => {
          const t0 = 4 + i * 5;
          const yy = interpolate(f, [t0, t0 + 14], [-500, 380 + (i % 3) * 120 - Math.floor(i / 3) * 40], clamp);
          return (
            <div
              key={i}
              style={{
                position: "absolute",
                left: 70 + (i % 4) * 150 + random(`px${i}`) * 40,
                top: yy,
                width: 300,
                height: 380,
                background: "#FBF8F0",
                border: `6px solid ${INK}`,
                boxShadow: `8px 8px 0 ${INK}`,
                transform: `rotate(${(random(`pr${i}`) - 0.5) * 34}deg)`,
                padding: 22,
                fontFamily: text,
                fontWeight: 900,
                fontSize: 24,
                color: INK,
              }}
            >
              {["АНКЕТА", "ЗАЯВЛЕНИЕ", "ОПИСЬ ГРУЗА"][i % 3]}
              {Array.from({ length: 6 }, (_, k) => (
                <div key={k} style={{ height: 9, background: "#C9C3B4", margin: "18px 0", width: `${55 + random(`pl${i}${k}`) * 40}%` }} />
              ))}
            </div>
          );
        })}
        {f >= tCall && (
          <div style={{ position: "absolute", left: 600, top: 60, width: 340, height: 300, background: INK, borderRadius: 40, padding: 14, transform: `rotate(${6 + Math.sin(f * 1.3) * (f < tCall + 30 ? 3 : 0)}deg) scale(${pop(f, tCall, 9)})` }}>
            <div style={{ width: "100%", height: "100%", background: "#F4F6FA", borderRadius: 28, fontFamily: text, fontWeight: 900, fontSize: 30, color: INK, padding: 22, textAlign: "center" }}>
              📞 Страховая
              <div style={{ fontWeight: 700, fontSize: 24, color: "#666", marginTop: 14 }}>Ожидайте ответа оператора…</div>
              <div style={{ fontFamily: pixel, fontSize: 22, color: "#E8322B", marginTop: 18 }}>{String(Math.floor(f / 30) + 12).padStart(2, "0")}:{String((f * 2) % 60).padStart(2, "0")}</div>
            </div>
          </div>
        )}
        <div style={{ position: "absolute", left: 60, top: 60, width: 230, height: 230, borderRadius: "50%", background: "#fff", border: `8px solid ${INK}`, boxShadow: `8px 8px 0 ${INK}` }}>
          <div style={{ position: "absolute", left: 107, top: 30, width: 10, height: 85, background: INK, transformOrigin: "50% 100%", transform: `rotate(${f * (f >= hitF ? 24 : 6)}deg)` }} />
          <div style={{ position: "absolute", left: 107, top: 55, width: 10, height: 60, background: "#E8322B", transformOrigin: "50% 100%", transform: `rotate(${f * (f >= hitF ? 2 : 0.5)}deg)` }} />
        </div>
        <Sticker x={300} y={880} f={f} at={hitF} color="#E8322B" tilt={-3} size={64}>
          +1 ДЕНЬ
        </Sticker>
      </Frame>
      <HeroStrip f={f} Hero={Hero} accent="#8E8A80" pose="shrug" poseAt={8} />
    </>
  );
};

// 3. Кабинет: форма «Рейс», камера опускается к новому блоку «Страхование груза»
export const SForm: React.FC<ComicPageProps> = ({ f, hitF, Hero }) => {
  const glow = ease(f, hitF, hitF + 8) * (0.6 + 0.4 * Math.sin(f / 4));
  return (
    <>
      <Frame x={36} y={320} w={1008} h={1080} bg="#F6F5F7">
        <Shot f={f} show={99999} pts={[[0, W / 2, 260], [hitF + 6, W / 2, 740]]} zoom={[[0, Z], [hitF, Z], [hitF + 14, 2.25]]} ch={940}>
          <MobileBar title="Рейс" />
          <T x={24} y={70} size={24} weight={700}>
            Рейс
          </T>
          <FieldsCard x={0} y={116} title="Водитель" rows={[["ФИО", "Петров Иван Сергеевич"], ["Телефон", "+7 900 000-00-00"]]} f={f} />
          <FieldsCard x={0} y={336} title="Рейс и маршрут" rows={[["Маршрут", "Воронеж — Москва"], ["Груз", "Мебель, 10 т"]]} f={f} />
          <InsuranceCard x={0} y={556} f={f} value="" glow={glow} />
        </Shot>
        <Sticker r={40} y={60} f={f} at={hitF + 4} tilt={4} size={48}>
          НОВОЕ В ЗАЯВКЕ
        </Sticker>
      </Frame>
      <HeroStrip f={f} Hero={Hero} accent="#E8322B" pose="point" poseAt={hitF - 4} />
    </>
  );
};

// 4. Ввод стоимости → «Получить предложения» → цены ВСК и ПАРИ
export const SOffers: React.FC<ComicPageProps> = ({ f, at, hitF, Hero }) => {
  const tType = at("вводите");
  const tClick = at("жмёте") + 4;
  const tOffers = tClick + 10;
  return (
    <>
      <Frame x={36} y={320} w={1008} h={1080} bg="#F6F5F7">
        <Shot
          f={f}
          show={tType - 12}
          pts={[[tType - 12, 380, 110], [tType, 200, 182], [tClick - 12, 200, 182], [tClick, 230, 340], [tOffers + 26, 230, 340], [tOffers + 44, 300, 470]]}
          clicks={[tType, tClick]}
          zoom={[[0, Z], [tType - 6, Z], [tType + 6, 2.55], [tClick - 14, 2.55], [tClick - 2, 2.2], [tOffers + 8, Z]]}
          ch={INS_H1}
        >
          <InsuranceCard x={0} y={0} f={f} value={typed("1 000 000", f, tType + 6)} focus={f >= tType && f < tClick} offers={interpolate(f, [tOffers, tOffers + 14], [0, 1], clamp)} press={f >= tClick && f < tClick + 4} />
        </Shot>
        <Sticker r={40} y={900} f={f} at={hitF} tilt={4} size={50}>
          2 ЦЕНЫ СРАЗУ
        </Sticker>
      </Frame>
      <HeroStrip f={f} Hero={Hero} accent="#2F6FE4" pose="point" poseAt={tOffers} />
    </>
  );
};

// 5. «Пятьсот рублей за миллион»: наезд на цены, клик «Добавить страховку» → «Страховка добавлена»
export const SPrice: React.FC<ComicPageProps> = ({ f, at, hitF, Hero }) => {
  const tClick = at("клик");
  const added = f >= tClick + 3;
  return (
    <>
      <Frame x={36} y={320} w={1008} h={1080} bg="#F6F5F7">
        <Shot
          f={f}
          show={tClick - 34}
          pts={[[0, 160, 380], [tClick - 34, 380, 600], [tClick, 230, 492]]}
          clicks={[tClick]}
          zoom={[[0, Z], [14, 2.7], [tClick + 8, 2.7], [tClick + 22, 2.15]]}
          ch={INS_H1}
        >
          <InsuranceCard x={0} y={0} f={f} value="1 000 000" offers={1} added={added} press={f >= tClick && f < tClick + 4} pulse={f < tClick ? Math.max(0, Math.sin(f / 5)) : 0} />
        </Shot>
        <Sticker x={120} y={900} f={f} at={added ? tClick + 6 : 99999} color="#2BC46B" tilt={-3} size={52}>
          ✓ ГРУЗ ЗАСТРАХОВАН
        </Sticker>
      </Frame>
      <HeroStrip f={f} Hero={Hero} accent="#2BC46B" pose="thumbs" poseAt={hitF} badge="500 ₽" sub="за каждый миллион" />
    </>
  );
};

/** Ход проверки: статусы по очереди, последний — «Отгрузка разрешена». */
const Progress: React.FC<{ x: number; y: number; f: number; t: number[] }> = ({ x, y, f, t }) => (
  <Card x={x} y={y} w={W} h={196}>
    <T x={24} y={18} size={16} weight={600}>
      Ход проверки
    </T>
    {[
      ["Заявка создана", "29.10.2026, 12:03"],
      ["Принята в работу", "Проверка выполняется"],
      ["Отгрузка разрешена", "29.10.2026, 12:06"],
    ].map(([a, b], i) => {
      const on = f >= t[i];
      const last = i === 2;
      return (
        <div key={a} style={{ position: "absolute", left: 24, top: 56 + i * 44, opacity: on ? 1 : 0.25 }}>
          <div style={{ position: "absolute", left: 0, top: 6, width: 10, height: 10, borderRadius: "50%", background: last && on ? LK.chipOk : LK.ink, transform: `scale(${last && on ? pop(f, t[2], 8) * 1.3 : 1})` }} />
          <T x={20} y={0} size={14} weight={600} color={last && on ? LK.chipOk : LK.ink}>
            {a}
          </T>
          <T x={20} y={19} size={12} weight={400} color={LK.grey}>
            {b}
          </T>
        </div>
      );
    })}
  </Card>
);

// 6. Полис после зелёной резолюции: статусы → «Документы» → письмо на почту
export const STrust: React.FC<ComicPageProps> = ({ f, at, hitF, Hero }) => {
  const tDoc = at("заявку");
  const tMail = at("почту");
  return (
    <>
      <Frame x={36} y={320} w={1008} h={1080} bg="#F6F5F7">
        <Shot f={f} show={99999} pts={[[0, W / 2, 120], [hitF, W / 2, 160], [tDoc, W / 2, 290], [tMail, W / 2, 440]]} zoom={[[0, 2.15], [tMail - 6, 2.15], [tMail + 6, Z]]} ch={528}>
          <Progress x={0} y={0} f={f} t={[4, 14, hitF]} />
          <Card x={0} y={212} w={W} h={150}>
            <T x={24} y={18} size={16} weight={600}>
              Документы
            </T>
            {f >= tDoc && (
              <div style={{ transform: `scale(${pop(f, tDoc, 10)})`, transformOrigin: "24px 80px" }}>
                <div style={{ position: "absolute", left: 24, top: 58, width: IW, height: 60, border: `1px solid ${LK.line}`, borderRadius: 10, display: "flex", alignItems: "center", gap: 12, padding: "0 14px" }}>
                  <div style={{ width: 30, height: 38, background: "#E5322D", borderRadius: 4, color: "#fff", fontSize: 10, fontWeight: 700, display: "flex", alignItems: "flex-end", justifyContent: "center", paddingBottom: 4 }}>PDF</div>
                  <div style={{ fontSize: 15, fontWeight: 600 }}>Полис страхования груза.pdf</div>
                </div>
              </div>
            )}
          </Card>
          {f >= tMail && (
            <div style={{ position: "absolute", left: 0, top: 378, transform: `translateY(${(1 - ease(f, tMail, tMail + 10)) * 40}px)`, opacity: ease(f, tMail, tMail + 6) }}>
              <Card x={0} y={0} w={W} h={150}>
                <T x={24} y={16} size={12} color={LK.grey}>
                  ✉ Входящие · сейчас
                </T>
                <T x={24} y={38} size={18} weight={700}>
                  Ваш полис страхования грузов
                </T>
                <T x={24} y={68} size={13} weight={400} color={LK.grey}>
                  Вы приобрели полис. Груз под защитой.
                </T>
                <div style={{ position: "absolute", left: 24, top: 102, display: "flex", alignItems: "center", gap: 8, fontSize: 13, fontWeight: 600 }}>
                  <div style={{ width: 20, height: 26, background: "#E5322D", borderRadius: 3 }} /> Policy.pdf
                </div>
              </Card>
            </div>
          )}
        </Shot>
      </Frame>
      <HeroStrip f={f} Hero={Hero} accent="#2BC46B" pose="thumbs" poseAt={hitF} badge="✓ ОТК" sub="проверка → полис" />
    </>
  );
};

// 7. Финал продающего: otk.su, герой показывает на кнопку
export const SCta: React.FC<ComicPageProps> = ({ f, hitF, accent, Hero }) => (
  <Frame x={36} y={320} w={1008} h={1564} bg={accent}>
    <div style={{ position: "absolute", left: -600, top: -600, right: -600, bottom: -600, background: "repeating-conic-gradient(rgba(255,255,255,0.25) 0deg 6deg, transparent 6deg 15deg)", transform: `rotate(${f * 0.4}deg)`, opacity: 0.35 }} />
    <div style={{ position: "absolute", left: -60, top: -440 }}>
      <CtaCard f={f} accent={accent} pressAt={hitF} label="ЗАСТРАХОВАТЬ ГРУЗ В ЗАЯВКЕ" />
    </div>
    <div style={{ position: "absolute", left: 504 - HEAD_X * 2.45, top: 1564 - 460 * 2.45 + 50 }}>
      <Hero scale={2.45} pose="point" poseAt={hitF - 6} />
    </div>
  </Frame>
);

// ======================= «strakh-kak» — инструкция

// 1. Привет: заголовок-обложка, герой машет
export const KHello: React.FC<ComicPageProps> = ({ f, at, Hero }) => (
  <>
    <Frame x={36} y={320} w={1008} h={1564} bg="#2F6FE4">
      <div style={{ position: "absolute", inset: 0, backgroundImage: "radial-gradient(circle, rgba(0,0,0,0.13) 4px, transparent 4.6px)", backgroundSize: "24px 24px" }} />
      <div style={{ position: "absolute", left: 50, top: 50, transform: `rotate(-2deg) scale(${pop(f, 4, 12)})`, transformOrigin: "0 0" }}>
        <div style={{ display: "inline-block", background: "#fff", border: `8px solid ${INK}`, boxShadow: `10px 10px 0 ${INK}`, padding: "18px 30px", fontFamily: display, fontSize: 72, color: INK, lineHeight: 1.05 }}>
          СТРАХОВКА
          <br />
          ГРУЗА В ОТК
        </div>
      </div>
      {[
        ["3 ШАГА", at("три")],
        ["3 ПРАВИЛА", at("правила")],
      ].map(([l, t], i) => (
        <Sticker key={l as string} x={i ? undefined : 60} r={i ? 60 : undefined} y={330 + i * 110} f={f} at={t as number} tilt={i ? 4 : -4} size={58}>
          {l}
        </Sticker>
      ))}
      <div style={{ position: "absolute", left: 504 - HEAD_X * 2.45, top: 1564 - 460 * 2.45 + 50 }}>
        <Hero scale={2.45} pose="wave" poseAt={4} />
      </div>
    </Frame>
  </>
);

// 2. Шаг 1: «Создать проверку» → клик по «Рейс»
export const KStep1: React.FC<ComicPageProps> = ({ f, at, hitF, Hero }) => {
  const tClick = hitF;
  const cards = [
    ["Рейс", "Защищает груз от мошенников."],
    ["Сотрудник в штат", "Выявляет негативные факторы в биографии."],
    ["Контрагент-плательщик", "Защищает от неоплаты."],
  ];
  const t0 = at("создаёте") - 6;
  return (
    <>
      <Frame x={36} y={320} w={1008} h={1080} bg="#fff">
        <Shot f={f} show={t0} pts={[[t0, 380, 440], [tClick, 120, 186]]} clicks={[tClick]} zoom={[[0, Z], [tClick - 12, Z], [tClick, 2.45]]} ch={470}>
          <MobileBar title="Новая заявка" />
          <T x={24} y={70} size={22} weight={700}>
            Создать проверку
          </T>
          <T x={24} y={108} size={14} weight={600} color={LK.grey}>
            Типы проверок по методике ОТК
          </T>
          {cards.map(([c, d], i) => {
            const sel = i === 0 && f >= tClick;
            return (
              <div
                key={c}
                style={{
                  position: "absolute",
                  left: 24,
                  top: 140 + i * 104,
                  width: IW,
                  height: 92,
                  border: `${sel ? 2 : 1}px solid ${sel ? LK.ink : LK.line}`,
                  borderRadius: 10,
                  padding: "16px 18px",
                  background: "#fff",
                  boxShadow: sel ? "0 0 0 5px rgba(166,25,25,0.15)" : "none",
                  boxSizing: "border-box",
                }}
              >
                <div style={{ fontSize: 17, fontWeight: 600 }}>{c}</div>
                <div style={{ fontSize: 13, color: LK.grey, marginTop: 6 }}>{d}</div>
              </div>
            );
          })}
        </Shot>
      </Frame>
      <HeroStrip f={f} Hero={Hero} accent="#2F6FE4" pose="point" poseAt={tClick - 4} badge="ШАГ 1" sub="проверка «Рейс»" />
    </>
  );
};

// 3. Шаг 2: стоимость, условия, «Получить предложения»
export const KStep2: React.FC<ComicPageProps> = ({ f, at, hitF, Hero }) => {
  const tType = at("стоимость");
  const tRef = at("рефрижератор");
  const tClick = hitF;
  return (
    <>
      <Frame x={36} y={320} w={1008} h={1080} bg="#F6F5F7">
        <Shot
          f={f}
          show={tType - 12}
          pts={[[tType - 12, 380, 110], [tType, 200, 182], [tRef - 6, 200, 182], [tRef + 4, 40, 288], [tClick - 12, 40, 288], [tClick, 230, 340]]}
          clicks={[tType, tClick]}
          zoom={[[0, Z], [tType - 4, Z], [tType + 6, 2.55], [tRef + 8, 2.55], [tClick - 6, 2.2], [tClick + 20, Z]]}
          ch={INS_H1}
        >
          <InsuranceCard x={0} y={0} f={f} value={typed("1 000 000", f, tType + 4)} focus={f >= tType && f < tRef} press={f >= tClick && f < tClick + 4} offers={interpolate(f, [tClick + 8, tClick + 22], [0, 1], clamp)} />
          {f >= tRef && f < tClick && (
            <div style={{ position: "absolute", left: 150, top: 276, background: LK.ink, color: "#fff", fontSize: 13, fontWeight: 600, padding: "5px 10px", borderRadius: 8, whiteSpace: "nowrap", transform: `scale(${pop(f, tRef, 8)})`, transformOrigin: "0 50%" }}>
              ← если нужен реф
            </div>
          )}
        </Shot>
      </Frame>
      <HeroStrip f={f} Hero={Hero} accent="#2F6FE4" pose="point" poseAt={tType} badge="ШАГ 2" sub="стоимость груза" />
    </>
  );
};

/** Только предложения (без полей) — для страницы с ценами. */
const OffersCard: React.FC<{ x: number; y: number; refr: boolean }> = ({ x, y, refr }) => {
  const prices = refr ? { vsk: 600, pari: 840 } : { vsk: 500, pari: 700 };
  return (
    <Card x={x} y={y} w={W} h={196}>
      <T x={24} y={20} size={16} weight={600}>
        Предложения страховых
      </T>
      <Chip x={250} y={23} ok={!refr}>
        {refr ? "РЕФРИЖЕРАТОР" : "БЕЗ ТЕМП. РЕЖИМА"}
      </Chip>
      {(["vsk", "pari"] as const).map((n, i) => (
        <div key={n} style={{ position: "absolute", left: 0, top: 60 + i * 60 }}>
          <Radio x={24} y={14} on={i === 0} />
          <Logo name={n} x={50} y={0} />
          <T x={106} y={11} size={16}>
            {n === "vsk" ? "ВСК," : "Пари,"}&nbsp;&nbsp;&nbsp;{prices[n]} ₽
          </T>
        </div>
      ))}
    </Card>
  );
};

// 4. Цены: без рефа 500 / 700, с рефом 600 / 840 — переключается на слове «рефом»
export const KPrices: React.FC<ComicPageProps> = ({ f, at, Hero }) => {
  const tRef = at("рефом");
  const tPari = at("пари");
  const refr = f >= tRef && f < tPari;
  const Price: React.FC<{ x: number; y: number; logo: "vsk" | "pari"; big: string; small: string; t: number }> = ({ x, y, logo, big, small, t }) => (
    <div style={{ position: "absolute", left: x, top: y, width: 450, height: 300, background: "#fff", border: `8px solid ${INK}`, boxShadow: `10px 10px 0 ${INK}`, transform: `scale(${pop(f, t, 10)}) rotate(${logo === "vsk" ? -2 : 2}deg)` }}>
      <div style={{ position: "absolute", left: 24, top: 24, width: 96, height: 96 }}>
        <Lk z={96 / 44}>
          <Logo name={logo} x={0} y={0} />
        </Lk>
      </div>
      <div style={{ position: "absolute", left: 140, top: 30, fontFamily: display, fontSize: 44, color: INK }}>{logo === "vsk" ? "ВСК" : "ПАРИ"}</div>
      <div style={{ position: "absolute", left: 140, top: 86, fontFamily: text, fontWeight: 700, fontSize: 26, color: "#555" }}>за 1 млн ₽ груза</div>
      <div style={{ position: "absolute", left: 24, top: 140, fontFamily: display, fontSize: 76, color: "#E8322B" }}>{big}</div>
      <div style={{ position: "absolute", left: 24, top: 236, fontFamily: text, fontWeight: 900, fontSize: 30, color: INK }}>{small}</div>
    </div>
  );
  return (
    <>
      <Frame x={36} y={320} w={1008} h={1080} bg="#F6F5F7">
        <Lk z={Z} x={LX} y={30}>
          <OffersCard x={0} y={0} refr={refr} />
        </Lk>
        <Price x={30} y={500} logo="vsk" big={refr ? "600 ₽" : "500 ₽"} small={refr ? "с рефом" : "с рефом — 600 ₽"} t={at("вск")} />
        <Price x={520} y={520} logo="pari" big="700 ₽" small="минимум 500 ₽" t={tPari} />
      </Frame>
      <HeroStrip f={f} Hero={Hero} accent="#FFB020" pose="three" poseAt={8} />
    </>
  );
};

// 5. Шаг 3: «Добавить страховку» → документы → «Создать»
export const KStep3: React.FC<ComicPageProps> = ({ f, at, hitF, Hero }) => {
  const tAdd = at("добавить") + 4;
  const tDocs = at("документы");
  const tCreate = hitF;
  return (
    <>
      <Frame x={36} y={320} w={1008} h={1080} bg="#F6F5F7">
        <Shot
          f={f}
          show={tAdd - 20}
          pts={[[tAdd - 20, 360, 600], [tAdd, 230, 492], [tDocs - 4, 230, 492], [tDocs + 4, 90, 681], [tDocs + 14, 90, 681], [tCreate, W - 55, 812]]}
          clicks={[tAdd, tDocs + 4, tCreate]}
          zoom={[[0, Z], [tAdd - 6, 2.4], [tAdd + 10, 2.4], [tAdd + 20, Z], [tDocs, 2.3], [tCreate + 10, 2.3]]}
          ch={850}
        >
          <InsuranceCard x={0} y={0} f={f} value="1 000 000" offers={1} added={f >= tAdd + 3} press={f >= tAdd && f < tAdd + 4} />
          <Card x={0} y={554} w={W} h={220}>
            <T x={24} y={22} size={16} weight={600}>
              Документы *
            </T>
            <T x={24} y={52} size={13} weight={400} color={LK.grey} w={IW}>
              Паспорт и ВУ водителя, СТС тягача, СТС прицепа
            </T>
            <div style={{ position: "absolute", left: 24, top: 104, width: IW, height: 90, border: `1px dashed ${LK.line}`, borderRadius: 10, background: "#FAFAFB" }}>
              <Btn x={14} y={23} w={140} label="+ Добавить файл" ghost />
              <T x={168} y={35} size={13} color={f >= tDocs + 8 ? LK.chipOk : LK.grey} weight={f >= tDocs + 8 ? 600 : 400}>
                {f >= tDocs + 8 ? "✓ Загружено: 4 файла" : "Файлы не загружены"}
              </T>
            </div>
          </Card>
          <Btn x={W - 110} y={790} w={110} label="Создать" press={f >= tCreate && f < tCreate + 4} pulse={f >= tDocs + 10 && f < tCreate ? Math.max(0, Math.sin(f / 4)) : 0} />
        </Shot>
      </Frame>
      <HeroStrip f={f} Hero={Hero} accent="#2F6FE4" pose="thumbs" poseAt={tCreate} badge="ШАГ 3" sub="добавить и создать" />
    </>
  );
};

// 6. Правило 1: полис — только после положительной резолюции
export const KRule1: React.FC<ComicPageProps> = ({ f, hitF, Hero }) => {
  const ok = f >= hitF;
  return (
    <>
      <Frame x={36} y={320} w={1008} h={1080} bg="#F6F5F7">
        <Shot f={f} show={99999} pts={[[0, W / 2, 160], [hitF, W / 2, 200]]} zoom={[[0, 2.15]]} ch={330}>
          <Progress x={0} y={0} f={f} t={[2, 8, hitF]} />
          <Card x={0} y={214} w={W} h={110}>
            <Logo name="vsk" x={24} y={33} />
            <T x={84} y={28} size={16} weight={600}>
              Страховой полис
            </T>
            <T x={84} y={54} size={13} weight={500} color={ok ? LK.chipOk : LK.grey}>
              {ok ? "Оформлен — смотрите «Документы»" : "Ждёт резолюцию по проверке…"}
            </T>
            <div style={{ position: "absolute", right: 24, top: 34, fontSize: 30 }}>{ok ? "🔓" : "🔒"}</div>
          </Card>
        </Shot>
        <Sticker x={220} y={860} f={f} at={hitF + 2} color="#2BC46B" tilt={-3} size={52}>
          ЗЕЛЁНАЯ = ПОЛИС
        </Sticker>
      </Frame>
      <HeroStrip f={f} Hero={Hero} accent="#2BC46B" pose="stop" poseAt={6} badge="ПРАВИЛО 1" sub="сначала резолюция" />
    </>
  );
};

// 7. Правило 2: как платить — ВСК с баланса, ПАРИ по счёту
export const KRule2: React.FC<ComicPageProps> = ({ f, at, Hero }) => {
  const Col: React.FC<{ x: number; logo: "vsk" | "pari"; title: string; rows: [string, string][]; t: number; tilt: number }> = ({ x, logo, title, rows, t, tilt }) => (
    <div style={{ position: "absolute", left: x, top: 40, width: 452, height: 980, background: "#fff", border: `8px solid ${INK}`, boxShadow: `10px 10px 0 ${INK}`, transform: `rotate(${tilt}deg) scale(${pop(f, t, 10)})`, padding: 26, fontFamily: text, color: INK }}>
      <div style={{ position: "relative", height: 110 }}>
        <div style={{ position: "absolute", left: 0, top: 0, width: 100, height: 100 }}>
          <Lk z={100 / 44}>
            <Logo name={logo} x={0} y={0} />
          </Lk>
        </div>
        <div style={{ position: "absolute", left: 124, top: 22, fontFamily: display, fontSize: 50 }}>{title}</div>
      </div>
      {rows.map(([icon, r], i) => (
        <div key={r} style={{ display: "flex", gap: 16, marginTop: 40, fontWeight: 900, fontSize: 38, lineHeight: 1.12, opacity: f >= t + 10 + i * 12 ? 1 : 0.12 }}>
          <div style={{ fontSize: 50, flex: "none" }}>{icon}</div>
          {r}
        </div>
      ))}
    </div>
  );
  return (
    <>
      <Frame x={36} y={320} w={1008} h={1080} bg="#E9E2CF">
        <Col x={30} logo="vsk" title="ВСК" t={Math.min(8, at("вск"))} tilt={-1.5} rows={[["💳", "Оплата — с баланса кабинета"], ["📄", "Полис — в «Документах»"], ["✉️", "и на почте"]]} />
        <Col x={516} logo="pari" title="ПАРИ" t={at("пари")} tilt={1.5} rows={[["✉️", "Полис и счёт — на почту"], ["⏱", "в течение часа"], ["🧾", "Счёт оплачиваете сами"]]} />
      </Frame>
      <HeroStrip f={f} Hero={Hero} accent="#FFB020" pose="shrug" poseAt={8} badge="ПРАВИЛО 2" sub="кто и как платит" />
    </>
  );
};

// 8. Правило 3 (ВСК): в поле ТТН — госномер тягача и сегодняшняя дата
export const KRule3: React.FC<ComicPageProps> = ({ f, at, hitF, Hero }) => {
  const tNum = hitF;
  const tDate = at("дату");
  return (
    <>
      <Frame x={36} y={320} w={1008} h={1080} bg="#8A878E">
        <Shot
          f={f}
          show={tNum - 16}
          pts={[[tNum - 16, 380, 420], [tNum, 200, 170], [tDate - 4, 200, 170], [tDate, 200, 256]]}
          clicks={[tNum, tDate]}
          zoom={[[0, Z], [tNum - 4, Z], [tNum + 6, 2.5], [tDate + 24, 2.5]]}
          ch={450}
        >
          <div style={{ position: "absolute", left: 0, top: 0, width: W, height: 440, background: "#fff", borderRadius: 16, boxShadow: "0 20px 60px rgba(0,0,0,0.3)" }}>
            <T x={24} y={20} size={18} weight={700}>
              Оформление полиса ВСК
            </T>
            <T x={W - 36} y={14} size={22} weight={400} color={LK.grey}>
              ×
            </T>
            <Card x={16} y={64} w={W - 32} h={290}>
              <T x={20} y={20} size={16} weight={600}>
                Товарно-транспортный документ
              </T>
              <T x={20} y={60}>Номер документа *</T>
              <Input x={20} y={86} w={W - 72} value={typed("А123ВС 77", f, tNum + 2, 0.5)} ph="Номер ТТН" focus={f >= tNum && f < tDate} f={f} filled={f >= tDate} />
              <T x={20} y={146}>Дата документа *</T>
              <Input x={20} y={172} w={W - 72} value={f >= tDate + 6 ? "29.10.2026" : ""} ph="ДД.ММ.ГГГГ" focus={f >= tDate && f < tDate + 6} f={f} filled={f >= tDate + 6} icon />
              <T x={20} y={220} size={12} weight={400} color={LK.grey}>
                Дата документа должна быть сегодняшней
              </T>
            </Card>
            <Btn x={W - 24 - 112 - 104} y={376} w={96} label="Отмена" ghost />
            <Btn x={W - 24 - 112} y={376} w={112} label="Сохранить" />
          </div>
        </Shot>
        <Sticker r={40} y={60} f={f} at={tNum + 8} tilt={-4} size={52}>
          ГОСНОМЕР ТЯГАЧА
        </Sticker>
        <Sticker r={40} y={940} f={f} at={tDate + 6} color="#fff" tilt={3} size={46}>
          ДАТА = СЕГОДНЯ
        </Sticker>
      </Frame>
      <HeroStrip f={f} Hero={Hero} accent="#E8322B" pose="point" poseAt={tNum} badge="ПРАВИЛО 3" sub="только для ВСК" />
    </>
  );
};

// 9. Забыли? «Проверки» → готовая заявка → та же кнопка «Получить предложения»
export const KLater: React.FC<ComicPageProps> = ({ f, at, hitF, Hero }) => {
  const tList = at("откройте");
  const tRow = at("проверки") + 6;
  const open = f >= tRow + 6;
  const rows = [
    ["Рейс · Воронеж — Москва", "Отгрузка разрешена", true],
    ["Рейс · Казань — Самара", "Проверка в работе", false],
    ["Контрагент-плательщик", "Отгрузка разрешена", true],
    ["Рейс · Тула — Москва", "Отгрузка разрешена", true],
  ] as const;
  return (
    <>
      <Frame x={36} y={320} w={1008} h={1080} bg="#fff">
        <Shot
          f={f}
          show={tList - 10}
          pts={[[tList - 10, 380, 480], [tRow, 200, 150], [tRow + 12, 200, 150], [hitF, 230, 288]]}
          clicks={[tRow, hitF]}
          zoom={[[0, Z], [tRow - 8, 2.3], [tRow + 10, 2.3], [tRow + 22, Z], [hitF - 8, 2.4]]}
          ch={460}
        >
          <MobileBar title="Проверки" />
          {!open ? (
            <>
              <T x={24} y={70} size={22} weight={700}>
                Проверки
              </T>
              {rows.map(([type, res, ok], i) => (
                <div key={i} style={{ position: "absolute", left: 24, top: 116 + i * 72, width: IW, height: 62, border: `1px solid ${LK.line}`, borderRadius: 10, background: i === 0 && f >= tRow - 4 ? "#FBF3F3" : "#fff" }}>
                  <T x={16} y={10} size={14} weight={600}>
                    {type}
                  </T>
                  <T x={16} y={32} size={12} weight={400} color={LK.grey}>
                    {29 - i}.10.2026
                  </T>
                  <div style={{ position: "absolute", right: 12, top: 20, width: 140, height: 22 }}>
                    <Chip x={0} y={0} ok={ok}>
                      {res}
                    </Chip>
                  </div>
                </div>
              ))}
            </>
          ) : (
            <div style={{ position: "absolute", left: 0, top: 0, width: W, transform: `translateX(${(1 - ease(f, tRow + 6, tRow + 14)) * 60}px)`, opacity: ease(f, tRow + 6, tRow + 12) }}>
              <T x={24} y={68} size={13} color={LK.grey}>
                ← Все проверки
              </T>
              <T x={24} y={90} size={20} weight={700}>
                Заявка 261029-120301
              </T>
              <Chip x={24} y={126}>
                Отгрузка разрешена
              </Chip>
              <Card x={0} y={160} w={W} h={190}>
                <T x={24} y={20} size={16} weight={600}>
                  Страхование груза
                </T>
                <T x={24} y={52} size={13} weight={400} color={LK.grey} w={IW}>
                  Резолюция уже есть — полис оформится сразу после выбора страховой.
                </T>
                <Btn x={24} y={106} w={IW} label="Получить предложения" press={f >= hitF && f < hitF + 4} pulse={f < hitF ? Math.max(0, Math.sin(f / 4)) : 0} />
              </Card>
            </div>
          )}
        </Shot>
        <Sticker r={40} y={900} f={f} at={hitF + 2} tilt={-3} size={52}>
          ТА ЖЕ КНОПКА
        </Sticker>
      </Frame>
      <HeroStrip f={f} Hero={Hero} accent="#2F6FE4" pose="point" poseAt={hitF - 4} badge="ЗАБЫЛИ?" sub="добавьте потом" />
    </>
  );
};

// 10. Финал инструкции: поддержка
export const KCta: React.FC<ComicPageProps> = ({ f, hitF, accent, Hero }) => (
  <Frame x={36} y={320} w={1008} h={1564} bg={accent}>
    <div style={{ position: "absolute", left: -600, top: -600, right: -600, bottom: -600, background: "repeating-conic-gradient(rgba(255,255,255,0.25) 0deg 6deg, transparent 6deg 15deg)", transform: `rotate(${f * 0.4}deg)`, opacity: 0.35 }} />
    <div style={{ position: "absolute", left: -60, top: -440 }}>
      <CtaCard f={f} accent={accent} pressAt={hitF} label="ПОДДЕРЖКА: TELEGRAM @OTK5757" />
    </div>
    <div style={{ position: "absolute", left: 504 - HEAD_X * 2.45, top: 1564 - 460 * 2.45 + 50 }}>
      <Hero scale={2.45} pose="wave" poseAt={6} />
    </div>
  </Frame>
);

export const PAGES4: Record<string, React.FC<ComicPageProps>> = {
  shook: SHook,
  spaper: SPaper,
  sform: SForm,
  soffers: SOffers,
  sprice: SPrice,
  strust: STrust,
  scta: SCta,
  khello: KHello,
  kstep1: KStep1,
  kstep2: KStep2,
  kprices: KPrices,
  kstep3: KStep3,
  krule1: KRule1,
  krule2: KRule2,
  krule3: KRule3,
  klater: KLater,
  kcta: KCta,
};
