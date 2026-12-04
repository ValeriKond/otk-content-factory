import React from "react";
import { interpolate, random } from "remotion";
import { clamp, display, ease, INK, pop, text } from "./comic";
import { Cam, CtaCard, Frame, Glow, pixel, PixText, Px, Rain } from "./pages";
import { ComicPageProps, HEAD_X } from "./pages2";

/**
 * Страницы истории «Чужой голос» (по реальному кейсу ОТК, mood "noir"): ночь, лампа, туман, незнакомец без лица.
 * Сверху плашка рассказчика (Promo), поле под панели: y 320…1884, x 36…1044. Поверх всей страницы Promo кладёт
 * <NoirFx/> — зерно плёнки, виньетку и мерцание.
 */

const RED = "#C8323A";
const GREEN = "#2BC46B";

/** Зерно плёнки, виньетка и редкие «провалы» света — общий слой нуара. */
export const NoirFx: React.FC<{ f: number; seed: string }> = ({ f, seed }) => {
  const g = Math.floor(f / 2);
  const dip = random(`dip${seed}${Math.floor(f / 3)}`) < 0.04 ? 0.18 : 0;
  return (
    <>
      <svg width="1080" height="1920" style={{ position: "absolute", inset: 0, opacity: 0.13, mixBlendMode: "overlay", pointerEvents: "none", zIndex: 20 }}>
        <filter id={`grain${seed}`}>
          <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed={g % 97} />
          <feColorMatrix type="saturate" values="0" />
        </filter>
        <rect width="1080" height="1920" filter={`url(#grain${seed})`} />
      </svg>
      <div style={{ position: "absolute", inset: 0, background: "radial-gradient(ellipse at 50% 55%, transparent 55%, rgba(0,0,0,0.55) 100%)", zIndex: 20, pointerEvents: "none" }} />
      <div style={{ position: "absolute", inset: 0, background: "#000", opacity: dip, zIndex: 20, pointerEvents: "none" }} />
    </>
  );
};

/** Мерцание лампы: в основном ровный свет, изредка короткое «моргание». */
const flicker = (f: number, seed: string) => {
  const r = random(`fl${seed}${Math.floor(f / 2)}`);
  return r < 0.06 ? 0.45 : r < 0.12 ? 0.2 : 0;
};

/** Плывущий туман: два слоя полупрозрачных полос с разной скоростью. */
const Fog: React.FC<{ f: number; w: number; h: number; y: number; o?: number }> = ({ f, w, h, y, o = 0.5 }) => (
  <>
    {[0, 1].map((k) => (
      <div
        key={k}
        style={{
          position: "absolute",
          left: -w,
          top: y + k * 60,
          width: w * 3,
          height: h,
          opacity: o * (k ? 0.7 : 1),
          transform: `translateX(${((f * (k ? 1.4 : 0.8)) % w) - w * 0.2}px)`,
          background: `repeating-linear-gradient(90deg, rgba(120,135,170,0) 0px, rgba(120,135,170,0.35) ${180 + k * 60}px, rgba(120,135,170,0) ${420 + k * 90}px)`,
          filter: "blur(18px)",
        }}
      />
    ))}
  </>
);

/** Звуковая волна звонка: зелёная ровная — свой, красная рваная — чужой. */
const Wave: React.FC<{ f: number; n: number; color: string; h: number; jag?: number; seed: string; live?: boolean }> = ({ f, n, color, h, jag = 0, seed, live = true }) => (
  <div style={{ display: "flex", gap: 6, alignItems: "center", height: h }}>
    {Array.from({ length: n }, (_, i) => {
      const base = Math.abs(Math.sin(f / 3 + i * 0.7)) * (0.4 + random(`${seed}${i}`) * 0.6);
      const glitch = jag ? (random(`${seed}g${i}${Math.floor(f / 2)}`) > 0.7 ? jag : 0) : 0;
      const v = live ? Math.min(1, base + glitch) : 0.06;
      return <div key={i} style={{ flex: 1, height: 8 + v * (h - 8), background: color, transform: glitch ? `translateY(${(random(`${seed}t${i}${f}`) - 0.5) * 20}px)` : "none" }} />;
    })}
  </div>
);

/** Текст с «раздвоением» — красный и голубой каналы расходятся, когда glitch > 0. */
const Glitch: React.FC<{ children: React.ReactNode; glitch: number; style: React.CSSProperties }> = ({ children, glitch, style }) => (
  <div style={{ position: "absolute", ...style }}>
    {glitch > 0 && <div style={{ position: "absolute", left: -glitch, top: 0, color: "#3FD8FF", opacity: 0.8 }}>{children}</div>}
    {glitch > 0 && <div style={{ position: "absolute", left: glitch, top: 0, color: "#FF3B5C", opacity: 0.8 }}>{children}</div>}
    <div style={{ position: "relative" }}>{children}</div>
  </div>
);

const Stamp: React.FC<{ f: number; at: number; label: string; color: string; size?: number; rot?: number; style?: React.CSSProperties }> = ({ f, at, label, color, size = 44, rot = -12, style }) =>
  f < at ? null : (
    <div
      style={{
        position: "absolute",
        border: `${Math.round(size / 6)}px solid ${color}`,
        color,
        fontFamily: display,
        fontSize: size,
        padding: "4px 18px",
        transform: `rotate(${rot}deg) scale(${interpolate(f - at, [0, 5], [2.4, 1], clamp)})`,
        opacity: interpolate(f - at, [0, 2], [0, 0.92], clamp),
        whiteSpace: "nowrap",
        mixBlendMode: "multiply",
        ...style,
      }}
    >
      {label}
    </div>
  );

/** Мягкий свет на герое в тёмной панели (контурная подсветка цветом источника). */
const Lit: React.FC<{ color: string; children: React.ReactNode; style?: React.CSSProperties }> = ({ color, children, style }) => (
  <div style={{ position: "absolute", filter: `drop-shadow(0 0 14px ${color}) brightness(0.92)`, ...style }}>{children}</div>
);

const Tag: React.FC<{ x: number; y: number; color: string; children: React.ReactNode; size?: number; rot?: number }> = ({ x, y, color, children, size = 22, rot = 0 }) => (
  <div style={{ position: "absolute", left: x, top: y, background: INK, border: `4px solid ${color}`, padding: "8px 14px", fontFamily: pixel, fontSize: size, color, lineHeight: 1.3, transform: `rotate(${rot}deg)`, zIndex: 4 }}>
    {children}
  </div>
);

// ---------- 1. Хук: кабинет с доской улик, мерцает лампа; внизу — эксперт с телефоном, на экране новый номер

export const NHook: React.FC<ComicPageProps> = ({ f, hitF, Hero }) => {
  const title = "ЧУЖОЙ ГОЛОС";
  const nT = Math.max(0, Math.min(title.length, Math.floor((f - 10) / 2.5)));
  const glitch = f >= hitF && f < hitF + 14 ? 10 * (1 - (f - hitF) / 14) + 2 : random(`hg${Math.floor(f / 3)}`) < 0.08 ? 5 : 0;
  const buzz = f < hitF ? Math.round(Math.sin(f * 2.4) * 3) : 0;
  return (
    <>
      <Frame x={36} y={320} w={1008} h={1010} bg="#0A0B12">
        <Cam f={f} from={[0, 30, 1]} to={[-30, 0, 1.12]} dur={200}>
          <Px src="bg_board" x={-136} y={-70} s={5} style={{ transformOrigin: "0 0" }} />
          <Glow x={30 * 5 - 136 + 60} y={40 * 5 - 70} r={150} color="rgba(200,50,58,0.55)" o={0.5 + 0.5 * Math.abs(Math.sin(f / 9))} />
          <Rain f={f} w={1008} h={1010} n={18} seed="hk" color="rgba(120,140,210,0.25)" />
        </Cam>
        <div style={{ position: "absolute", inset: 0, background: "#000", opacity: flicker(f, "hk") }} />
        <div style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: 300, background: "linear-gradient(transparent, rgba(5,6,10,0.95))" }} />
        <Glitch glitch={glitch} style={{ left: 40, bottom: 110, fontFamily: pixel, fontSize: 64, color: RED, textShadow: `5px 5px 0 ${INK}`, whiteSpace: "nowrap" }}>
          {title.slice(0, nT)}
          {nT < title.length && Math.floor(f / 6) % 2 ? "▌" : ""}
        </Glitch>
        <PixText x={44} y={1010 - 90} size={20} color="#8A93B0" style={{ opacity: interpolate(f, [30, 40], [0, 1], clamp) }}>
          ПО РЕАЛЬНОМУ КЕЙСУ ОТК · ДЕЛО ОТКРЫТО
        </PixText>
      </Frame>
      <Frame x={36} y={1360} w={1008} h={524} bg="#06070C" tilt={-1}>
        <Glow x={300} y={300} r={340} color="rgba(90,140,255,0.35)" />
        <Lit color="rgba(110,160,255,0.55)" style={{ left: 290 - HEAD_X * 1.55, top: 40 }}>
          <Hero scale={1.55} />
        </Lit>
        {/* телефон с новым номером */}
        <div style={{ position: "absolute", left: 600, top: 50 + buzz, width: 370, height: 430, background: "#0E0F15", border: `8px solid ${INK}`, borderRadius: 36, boxShadow: "0 0 60px rgba(90,150,255,0.5)", padding: 18, transform: `rotate(${4 + buzz * 0.4}deg)` }}>
          <div style={{ width: "100%", height: "100%", background: f >= hitF ? "#2A0E14" : "#121A33", borderRadius: 22, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 18, fontFamily: text, color: "#fff" }}>
            <div style={{ fontFamily: pixel, fontSize: 18, color: "#9AA6C8" }}>ВХОДЯЩИЙ</div>
            <div style={{ width: 110, height: 110, borderRadius: "50%", background: "#2A2E40", border: "5px solid #4A5070", display: "flex", alignItems: "center", justifyContent: "center", fontFamily: display, fontSize: 64, color: f >= hitF ? RED : "#7A86A8" }}>?</div>
            <div style={{ fontSize: 30, fontWeight: 900 }}>Водитель</div>
            <div style={{ fontFamily: pixel, fontSize: 15, color: f >= hitF ? RED : "#C9D2EE", whiteSpace: "nowrap" }}>+7 9•• •••-77-03</div>
            {f >= hitF && <div style={{ fontFamily: pixel, fontSize: 15, whiteSpace: "nowrap", color: RED, opacity: Math.floor(f / 5) % 2 ? 1 : 0.4 }}>НЕ ЕГО НОМЕР?</div>}
          </div>
        </div>
        {f < hitF &&
          [0, 1, 2].map((k) => {
            const p = ((f + k * 10) % 30) / 30;
            return <div key={k} style={{ position: "absolute", left: 785 - 200 * p, top: 265 - 250 * p, width: 400 * p, height: 500 * p, border: "4px solid rgba(120,170,255,0.5)", borderRadius: 60, opacity: 1 - p }} />;
          })}
      </Frame>
    </>
  );
};

// ---------- 2. Досье: папка водителя под лампой, история проверок, штамп «ПРОВЕРЕН»

export const NFile: React.FC<ComicPageProps> = ({ f, hitF, Hero }) => {
  const checks = ["12.03", "02.05", "19.07", "30.09", "14.11"];
  const blink = f % 70 > 66;
  return (
    <>
      <Frame x={36} y={320} w={1008} h={990} bg="#16130E">
        <Cam f={f} from={[0, 0, 1]} to={[0, -10, 1.05]} dur={180}>
          {/* раскрытая папка */}
          <div style={{ position: "absolute", left: 40, top: 70, width: 928, height: 860, background: "#C9A25A", border: `7px solid ${INK}`, transform: "rotate(-2deg)", boxShadow: `14px 16px 0 rgba(0,0,0,0.6)` }}>
            <div style={{ position: "absolute", left: -7, top: -60, width: 260, height: 66, background: "#C9A25A", border: `7px solid ${INK}`, borderBottom: "none", fontFamily: pixel, fontSize: 20, color: "#5A3E1A", padding: "18px 20px" }}>ДЕЛО 0417</div>
            <div style={{ position: "absolute", left: 20, top: 20, width: 420, height: 806, background: "#F2EBD8", border: `5px solid ${INK}`, padding: 26, fontFamily: text, color: INK }}>
              <div style={{ fontFamily: pixel, fontSize: 18, color: "#6A604A" }}>ВОДИТЕЛЬ</div>
              <div style={{ position: "relative", width: 300, height: 340, margin: "18px auto 0", background: "#8A93A8", border: `6px solid ${INK}`, overflow: "hidden", transform: "rotate(2deg)" }}>
                <Px src={blink ? "driver_blink" : "driver_smirk"} x={-30} y={20} s={4.5} />
              </div>
              <div style={{ position: "absolute", left: 150, top: 70, width: 30, height: 80, border: "6px solid #9AA0AC", borderRadius: 14, transform: "rotate(8deg)" }} />
              <div style={{ fontSize: 34, fontWeight: 900, marginTop: 26 }}>И. С. В•••••</div>
              <div style={{ fontSize: 26, fontWeight: 700, color: "#555", marginTop: 6 }}>паспорт •••• ••• 418</div>
              <div style={{ fontSize: 26, fontWeight: 700, color: "#555", marginTop: 6 }}>тел. +7 9•• •••-12-40</div>
              <div style={{ fontSize: 26, fontWeight: 900, color: "#1E7A47", marginTop: 18 }}>Перевозчик: знаком ОТК</div>
            </div>
            <div style={{ position: "absolute", left: 470, top: 20, width: 420, height: 806, background: "#EFE7D2", border: `5px solid ${INK}`, padding: 26, fontFamily: text, color: INK }}>
              <div style={{ fontFamily: pixel, fontSize: 18, color: "#6A604A" }}>ИСТОРИЯ ПРОВЕРОК</div>
              {checks.map((d, i) => {
                const t0 = 8 + i * Math.max(6, (hitF - 14) / checks.length);
                return (
                  <div key={d} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginTop: 26, fontSize: 34, fontWeight: 900, opacity: f >= t0 ? 1 : 0, transform: `translateX(${interpolate(f - t0, [0, 6], [40, 0], clamp)}px)` }}>
                    <span>{d}</span>
                    <span style={{ fontFamily: pixel, fontSize: 18, color: "#555" }}>проверка</span>
                    <span style={{ width: 46, height: 46, background: GREEN, border: `5px solid ${INK}`, color: "#fff", fontFamily: display, fontSize: 28, display: "flex", alignItems: "center", justifyContent: "center" }}>✓</span>
                  </div>
                );
              })}
              <Stamp f={f} at={hitF} label="ПРОВЕРЕН" color="#1E7A47" size={52} rot={-14} style={{ left: 40, bottom: 80 }} />
            </div>
          </div>
        </Cam>
        {/* свет лампы сверху и мерцание */}
        <div style={{ position: "absolute", inset: 0, background: "radial-gradient(ellipse at 45% 20%, rgba(255,217,138,0.25), rgba(0,0,0,0.55) 75%)", mixBlendMode: "multiply" }} />
        <div style={{ position: "absolute", inset: 0, background: "#000", opacity: flicker(f, "fl") * 0.7 }} />
      </Frame>
      <Frame x={36} y={1340} w={1008} h={544} bg="#0A0B12" tilt={1}>
        <Px src="bg_board" x={-300} y={-420} s={5} style={{ transformOrigin: "0 0", filter: "brightness(0.8)" }} />
        <Lit color="rgba(255,217,138,0.45)" style={{ left: 330 - HEAD_X * 1.6, top: 40 }}>
          <Hero scale={1.6} />
        </Lit>
        <Tag x={640} y={60} color={GREEN} size={22}>
          ВСЁ ЧИСТО.
          <br />
          ПОЧТИ.
        </Tag>
      </Frame>
    </>
  );
};

// ---------- 3. Номер: старый и новый; поиск по источникам — пусто; на карте номер «живёт» в другом регионе

export const NNumber: React.FC<ComicPageProps> = ({ f, at, hitF, Hero }) => {
  const tNew = at("новый");
  const tInfo = at("информации");
  const tNo = at("нет");
  const sources = ["Базы операторов", "Мессенджеры", "Объявления", "Отзывы"];
  const line = ease(f, hitF - 4, hitF + 14);
  const A = { x: 300, y: 250 };
  const B = { x: 760, y: 330 };
  return (
    <>
      <Frame x={36} y={320} w={1008} h={660} bg="#0E1118">
        <div style={{ position: "absolute", left: 30, top: 26, fontFamily: pixel, fontSize: 20, color: "#6A7494" }}>ОТК · СВЕРКА КОНТАКТОВ</div>
        {[
          { k: "БЫЛ", v: "+7 9•• •••-12-40", ok: true, t0: 2 },
          { k: "СТАЛ", v: "+7 9•• •••-77-03", ok: false, t0: tNew - 4 },
        ].map((r, i) => (
          <div key={r.k} style={{ position: "absolute", left: 30, top: 80 + i * 120, width: 948, height: 100, background: "#171B26", border: `5px solid ${!r.ok && f >= tNew ? RED : "#2A3044"}`, display: "flex", alignItems: "center", gap: 26, padding: "0 26px", fontFamily: text, fontWeight: 900, fontSize: 40, color: "#E8ECF6", transform: `scale(${pop(f, r.t0, 9)})`, boxShadow: !r.ok && f >= tNew ? `0 0 30px ${RED}` : "none" }}>
            <span style={{ fontFamily: pixel, fontSize: 20, color: "#8A93B0", width: 90 }}>{r.k}</span>
            <span style={{ flex: 1 }}>{r.v}</span>
            <span style={{ fontFamily: display, fontSize: 46, color: r.ok ? GREEN : RED }}>{r.ok ? "✓" : "?"}</span>
          </div>
        ))}
        {sources.map((s, i) => {
          const t0 = tInfo - 6 + i * 5;
          const done = f >= tNo + i * 3;
          return (
            <div key={s} style={{ position: "absolute", left: 30 + (i % 2) * 480, top: 350 + Math.floor(i / 2) * 140, width: 468, height: 120, background: "#121520", border: "4px solid #2A3044", display: "flex", alignItems: "center", gap: 20, padding: "0 22px", fontFamily: text, fontWeight: 700, fontSize: 30, color: "#C9D2EE", opacity: f >= t0 ? 1 : 0 }}>
              {done ? (
                <span style={{ fontFamily: pixel, fontSize: 30, color: RED, width: 48 }}>0</span>
              ) : (
                <div style={{ width: 40, height: 40, borderRadius: "50%", border: "6px solid #2A3044", borderTopColor: "#7AA0FF", transform: `rotate(${f * 25}deg)` }} />
              )}
              <span>{s}</span>
              {done && <span style={{ marginLeft: "auto", fontFamily: pixel, fontSize: 16, color: "#6A7494" }}>ПУСТО</span>}
            </div>
          );
        })}
      </Frame>
      <Frame x={36} y={1010} w={1008} h={874} bg="#0E1A2A" tilt={-1}>
        <Px src="map_land" x={4} y={30} s={5} style={{ transformOrigin: "0 0" }} />
        {/* регион водителя */}
        <div style={{ position: "absolute", left: A.x - 14, top: A.y - 14, width: 28, height: 28, background: GREEN, border: `5px solid ${INK}`, transform: `scale(${pop(f, 6, 9)})` }} />
        <Tag x={A.x - 160} y={A.y + 34} color={GREEN} size={18}>РЕГИОН ВОДИТЕЛЯ</Tag>
        {/* пунктир до чужого региона */}
        <svg width="1008" height="874" style={{ position: "absolute", inset: 0 }}>
          <line x1={A.x} y1={A.y} x2={A.x + (B.x - A.x) * line} y2={A.y + (B.y - A.y) * line} stroke={RED} strokeWidth="8" strokeDasharray="20 14" />
        </svg>
        {f >= hitF + 8 && (
          <>
            {[0, 1].map((k) => {
              const p = ((f + k * 12) % 24) / 24;
              return <div key={k} style={{ position: "absolute", left: B.x - 90 * p, top: B.y - 90 * p, width: 180 * p, height: 180 * p, borderRadius: "50%", border: `5px solid ${RED}`, opacity: 1 - p }} />;
            })}
            <div style={{ position: "absolute", left: B.x - 18, top: B.y - 18, width: 36, height: 36, background: RED, border: `5px solid ${INK}`, transform: `scale(${pop(f, hitF + 8, 9)})` }} />
            <Tag x={B.x - 120} y={B.y - 110} color={RED} size={18}>НОМЕР ОТСЮДА</Tag>
          </>
        )}
        <Lit color="rgba(200,50,58,0.45)" style={{ left: 760 - HEAD_X * 1.45, top: 470 }}>
          <Hero scale={1.45} />
        </Lit>
      </Frame>
    </>
  );
};

// ---------- 4. Звонок на старый номер: в кабине настоящий водитель — «этот номер не мой»

export const NCall1: React.FC<ComicPageProps> = ({ f, at, hitF, Hero }) => {
  const tNew = at("новый");
  const blink = f % 60 > 56;
  const secs = Math.floor(f / 30);
  return (
    <>
      <Frame x={36} y={320} w={492} h={1010} bg="#101624">
        <Px src="bg_board" x={-560} y={-260} s={5} style={{ transformOrigin: "0 0", filter: "brightness(0.7)" }} />
        <Lit color="rgba(255,217,138,0.4)" style={{ left: 246 - HEAD_X * 1.4, top: 250 }}>
          <Hero scale={1.4} />
        </Lit>
        <Tag x={24} y={24} color={GREEN} size={18}>
          СТАРЫЙ НОМЕР
          <br />
          ИЗ БАЗЫ ОТК
        </Tag>
      </Frame>
      <Frame x={552} y={320} w={492} h={1010} bg="#B8261E">
        <Px src="cab_window" x={-110} y={150} s={4.2} style={{ transformOrigin: "0 0" }} />
        <Px src={blink ? "driver_blink" : f >= tNew ? "driver_angry" : "driver_smirk"} x={20} y={470} s={5} />
        <Rain f={f} w={492} h={1010} n={30} seed="c1" color="rgba(160,190,255,0.35)" />
        {f >= tNew && (
          <div style={{ position: "absolute", left: 24, top: 40, width: 440, background: "#fff", border: `7px solid ${INK}`, borderRadius: 36, boxShadow: `8px 8px 0 ${INK}`, padding: "18px 20px", fontFamily: text, fontWeight: 900, fontSize: 42, color: INK, textAlign: "center", lineHeight: 1.1, transform: `scale(${pop(f, tNew, 9)})` }}>
            ЭТОТ НОМЕР — <span style={{ color: RED }}>НЕ МОЙ!</span>
            <svg width="60" height="56" style={{ position: "absolute", bottom: -52, left: 120 }}>
              <polygon points="0,0 46,0 10,52" fill="#fff" stroke={INK} strokeWidth="7" strokeLinejoin="round" />
              <rect x="4" y="-8" width="38" height="12" fill="#fff" />
            </svg>
          </div>
        )}
        <PixText x={24} y={960} size={18} color="#FFE9C0" style={{ textShadow: `3px 3px 0 ${INK}` }}>НАСТОЯЩИЙ ВОДИТЕЛЬ</PixText>
      </Frame>
      <Frame x={36} y={1360} w={1008} h={524} bg={INK} tilt={-1}>
        <div style={{ position: "absolute", left: 40, top: 36, right: 40, display: "flex", justifyContent: "space-between", fontFamily: pixel, fontSize: 24, color: GREEN }}>
          <span>● СОЕДИНЕНО</span>
          <span>00:{String(secs + 4).padStart(2, "0")}</span>
        </div>
        <div style={{ position: "absolute", left: 40, right: 40, top: 110 }}>
          <Wave f={f} n={44} color={GREEN} h={180} seed="w1" />
        </div>
        <div style={{ position: "absolute", left: 40, right: 40, top: 330, background: "#0F2A1C", border: `4px solid ${GREEN}`, padding: "16px 20px", fontFamily: text, fontWeight: 900, fontSize: 30, color: "#BFF5D4", opacity: f >= hitF ? 1 : 0, transform: `translateY(${interpolate(f - hitF, [0, 6], [20, 0], clamp)}px)` }}>
          ✓ Этот контакт подтверждён на прошлых проверках
        </div>
      </Frame>
    </>
  );
};

// ---------- 5. Звонок на новый номер: гудки в тумане, под фонарём — незнакомец без лица: «Да, это я»

export const NCall2: React.FC<ComicPageProps> = ({ f, at, hitF, Hero }) => {
  const tAns = at("отвечает");
  const tSays = at("называет");
  const appear = ease(f, tAns - 6, tAns + 20);
  const talk = f >= tSays && f < hitF + 30 && Math.floor(f / 4) % 2 === 0;
  const ringing = f < tAns;
  return (
    <>
      <Frame x={36} y={320} w={1008} h={1070} bg="#05070F">
        <Cam f={f} from={[0, 0, 1]} to={[-40, -30, 1.14]} dur={200}>
          <Px src="bg_street" x={-136} y={-80} s={5} style={{ transformOrigin: "0 0" }} />
          <div style={{ position: "absolute", left: 480, top: 300, opacity: appear, filter: `brightness(${0.4 + appear * 0.6})` }}>
            <Px src={talk ? "stranger_talk" : "stranger_hide"} x={0} y={0} s={5.2} />
            <Glow x={340} y={220} r={150} color="rgba(120,170,255,0.6)" o={appear} />
          </div>
          <Fog f={f} w={1008} h={240} y={560} o={0.55} />
          <Rain f={f} w={1008} h={1070} n={70} seed="c2" color="rgba(150,170,230,0.35)" />
        </Cam>
        <div style={{ position: "absolute", inset: 0, background: "#000", opacity: flicker(f, "st") * 0.8 }} />
        {ringing && (
          <PixText x={40} y={40} size={34} color="#9AA6C8" style={{ textShadow: `3px 3px 0 ${INK}`, opacity: Math.floor(f / 12) % 2 ? 1 : 0.3 }}>
            ГУДКИ…
          </PixText>
        )}
        {f >= tSays && (
          <div style={{ position: "absolute", left: 40, top: 70, width: 470, background: "#0B0C12", border: `7px solid ${RED}`, padding: "20px 22px", fontFamily: text, fontWeight: 900, fontSize: 44, color: "#F2F4FA", lineHeight: 1.1, transform: `scale(${pop(f, tSays, 9)}) rotate(-2deg)`, boxShadow: `0 0 40px rgba(200,50,58,0.6)`, clipPath: "polygon(0 6%, 8% 0, 30% 4%, 55% 0, 80% 5%, 100% 0, 97% 40%, 100% 100%, 70% 95%, 40% 100%, 12% 94%, 0 100%, 3% 50%)" }}>
            <Glitch glitch={Math.floor(f / 3) % 5 === 0 ? 5 : 0} style={{ position: "relative" }}>
              ДА… ЭТО Я.
              <br />
              ВОДИТЕЛЬ.
            </Glitch>
          </div>
        )}
        <PixText x={40} y={1010} size={18} color="#8A93B0">НОВЫЙ НОМЕР · ДРУГОЙ РЕГИОН</PixText>
      </Frame>
      <Frame x={36} y={1420} w={1008} h={464} bg="#08090E" tilt={1}>
        <Glow x={250} y={260} r={300} color="rgba(200,50,58,0.25)" />
        <Lit color="rgba(200,50,58,0.5)" style={{ left: 230 - HEAD_X * 1.45, top: 30 }}>
          <Hero scale={1.45} />
        </Lit>
        <div style={{ position: "absolute", left: 470, right: 36, top: 70 }}>
          <div style={{ fontFamily: pixel, fontSize: 20, color: RED, marginBottom: 20 }}>+7 9•• •••-77-03</div>
          <Wave f={f} n={26} color={RED} h={200} jag={ringing ? 0 : 0.6} seed="w2" live={!ringing} />
          <div style={{ fontFamily: pixel, fontSize: 16, color: "#6A7494", marginTop: 22 }}>{ringing ? "ВЫЗОВ…" : "ГОЛОС: НЕ СОВПАДАЕТ"}</div>
        </div>
      </Frame>
    </>
  );
};

// ---------- 6. Подмена: настоящий и «тот, кто в трубке»; данные совпадают все, человек — нет

export const NMask: React.FC<ComicPageProps> = ({ f, at, hitF, Hero }) => {
  const tKnows = at("знает");
  const tData = at("данные");
  const rows = ["Ф.И.О.", "Дата рождения", "Паспорт", "Права"];
  const shake = f >= hitF && f < hitF + 10 ? (random(`mk${f}`) - 0.5) * 16 : 0;
  return (
    <>
      <Frame x={36} y={320} w={492} h={800} bg="#3A3326">
        <div style={{ position: "absolute", inset: 0, background: "radial-gradient(circle at 50% 40%, rgba(255,217,138,0.35), transparent 70%)" }} />
        <Px src="driver_smirk" x={46} y={240} s={5} />
        <Tag x={24} y={24} color={GREEN} size={20}>НАСТОЯЩИЙ</Tag>
      </Frame>
      <Frame x={552} y={320} w={492} h={800} bg="#07080D">
        <Fog f={f} w={492} h={200} y={480} o={0.4} />
        <div style={{ position: "absolute", left: 30, top: 200, filter: `brightness(${f >= hitF ? 1.15 : 0.8})` }}>
          <Px src={Math.floor(f / 5) % 3 === 0 && f < hitF ? "stranger_talk" : "stranger_hide"} x={0} y={0} s={5.2} />
        </div>
        <Tag x={24} y={24} color={RED} size={20}>В ТРУБКЕ</Tag>
        {f >= hitF && (
          <div style={{ position: "absolute", left: 330, top: 70, fontFamily: display, fontSize: 150, color: RED, textShadow: `8px 8px 0 ${INK}`, transform: `scale(${pop(f, hitF, 8)})` }}>?</div>
        )}
      </Frame>
      <div style={{ position: "absolute", left: 470, top: 640, width: 140, height: 140, borderRadius: "50%", background: f >= hitF ? RED : "#2A3044", border: `8px solid ${INK}`, display: "flex", alignItems: "center", justifyContent: "center", fontFamily: display, fontSize: 90, color: "#fff", zIndex: 5, transform: `scale(${pop(f, 4, 10)})` }}>
        {f >= hitF ? "≠" : "="}
      </div>
      <Frame x={36} y={1150} w={1008} h={734} bg="#E9E2D0" tilt={-1}>
        <div style={{ position: "absolute", left: 30, top: 30, width: 600, height: 670, background: "#F7F2E4", border: `6px solid ${INK}`, padding: "24px 28px", fontFamily: text, color: INK, transform: `translateX(${shake}px)` }}>
          <div style={{ fontFamily: pixel, fontSize: 18, color: "#6A604A" }}>ЧТО ОН ЗНАЕТ</div>
          {rows.map((r, i) => {
            const t0 = tKnows + Math.round(((tData - tKnows + 12) * i) / rows.length);
            return (
              <div key={r} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: 22, fontSize: 36, fontWeight: 900, opacity: f >= t0 ? 1 : 0.15 }}>
                {r}
                <span style={{ width: 50, height: 50, background: GREEN, border: `5px solid ${INK}`, color: "#fff", fontFamily: display, fontSize: 30, display: "flex", alignItems: "center", justifyContent: "center" }}>✓</span>
              </div>
            );
          })}
          <div style={{ height: 5, background: INK, margin: "26px 0 0" }} />
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: 22, fontSize: 40, fontWeight: 900, color: f >= hitF ? RED : "#999", background: f >= hitF ? "#FFD9D6" : "transparent", padding: "6px 10px" }}>
            Это он?
            <span style={{ width: 54, height: 54, background: f >= hitF ? RED : "#CCC", border: `5px solid ${INK}`, color: "#fff", fontFamily: display, fontSize: 34, display: "flex", alignItems: "center", justifyContent: "center" }}>{f >= hitF ? "✕" : "…"}</span>
          </div>
        </div>
        <div style={{ position: "absolute", left: 830 - HEAD_X * 1.25, top: 200 }}>
          <Hero scale={1.25} />
        </div>
      </Frame>
    </>
  );
};

// ---------- 7. Резолюция: «ЗАПРЕЩЕНО», шлагбаум закрыт, клиент предупреждён, груз 1–2 млн цел

export const NVerdict: React.FC<ComicPageProps> = ({ f, at, hitF, Hero }) => {
  const tBan = at("запрещающую");
  const tClient = at("клиента");
  const money = Math.round(interpolate(f, [tClient, hitF + 6], [0, 2], clamp) * 10) / 10;
  return (
    <>
      <Frame x={36} y={320} w={1008} h={720} bg="#1A1812">
        <div style={{ position: "absolute", left: 60, top: 40, width: 888, height: 640, background: "#F7F2E4", border: `6px solid ${INK}`, transform: "rotate(1.5deg)", padding: "30px 36px", fontFamily: text, color: INK, boxShadow: "14px 16px 0 rgba(0,0,0,0.6)" }}>
          <div style={{ display: "flex", justifyContent: "space-between", fontFamily: pixel, fontSize: 20, color: "#6A604A" }}>
            <span>ОТК · РЕЗОЛЮЦИЯ</span>
            <span>ДЕЛО 0417</span>
          </div>
          <div style={{ fontFamily: display, fontSize: 46, marginTop: 24 }}>Признаки мошенничества</div>
          {["Номер не принадлежит водителю", "Номер из другого региона", "На связи — другой человек"].map((r, i) => (
            <div key={r} style={{ display: "flex", alignItems: "center", gap: 18, fontSize: 34, fontWeight: 700, marginTop: 22, opacity: f >= 4 + i * 6 ? 1 : 0 }}>
              <span style={{ width: 40, height: 40, flex: "none", background: RED, border: `5px solid ${INK}`, color: "#fff", fontFamily: display, fontSize: 26, display: "flex", alignItems: "center", justifyContent: "center" }}>!</span>
              {r}
            </div>
          ))}
          <div style={{ fontFamily: pixel, fontSize: 20, color: "#6A604A", marginTop: 40 }}>РЕШЕНИЕ:</div>
          <Stamp f={f} at={tBan} label="ЗАПРЕЩЕНО" color={RED} size={80} rot={-8} style={{ left: 90, bottom: 50 }} />
        </div>
        <div style={{ position: "absolute", inset: 0, background: "radial-gradient(ellipse at 50% 30%, transparent 40%, rgba(0,0,0,0.5) 100%)" }} />
      </Frame>
      <Frame x={36} y={1070} w={600} h={814} bg="#0A0F20" tilt={-1}>
        <Px src="bg_gate" x={-420} y={-120} s={5} style={{ transformOrigin: "0 0", filter: "brightness(0.75)" }} />
        <Px src="truck_front" x={60} y={330} s={4} style={{ transformOrigin: "0 0" }} />
        <Glow x={60 + 15 * 4} y={330 + 57 * 4} r={110} color="rgba(255,250,200,0.8)" />
        <Glow x={60 + 89 * 4} y={330 + 57 * 4} r={110} color="rgba(255,250,200,0.8)" />
        <Px src="barrier_arm" x={0} y={560} s={5} style={{ transformOrigin: "0 0" }} />
        <Glow x={30} y={540} r={70} color="rgba(255,40,30,0.9)" o={Math.floor(f / 6) % 2 ? 1 : 0.3} />
        <Rain f={f} w={600} h={814} n={50} seed="vd" />
        <Tag x={24} y={24} color={RED} size={20}>
          ГРУЗ
          <br />
          НЕ ВЫДАН
        </Tag>
      </Frame>
      <Frame x={666} y={1070} w={378} h={814} bg="#0F2A1C" tilt={1}>
        <div style={{ position: "absolute", left: 20, top: 24, right: 20, background: "#fff", border: `5px solid ${INK}`, padding: "12px 14px", fontFamily: text, fontWeight: 900, fontSize: 26, color: INK, lineHeight: 1.15, transform: `scale(${pop(f, tClient, 9)})`, opacity: f >= tClient ? 1 : 0 }}>
          ⚠ Клиент предупреждён
          <div style={{ fontFamily: pixel, fontSize: 13, color: "#1E7A47", marginTop: 8 }}>ДО ПЕРЕДАЧИ ГРУЗА</div>
        </div>
        <div style={{ position: "absolute", left: 0, right: 0, top: 190, textAlign: "center", fontFamily: display, fontSize: 64, color: f >= hitF ? GREEN : "#E8ECF6", textShadow: `5px 5px 0 ${INK}` }}>
          {money > 1 ? `1–${money.toFixed(money % 1 ? 1 : 0)}` : money.toFixed(1)}
          <div style={{ fontSize: 36 }}>МЛН ₽</div>
        </div>
        <div style={{ position: "absolute", left: 0, right: 0, top: 360, textAlign: "center", fontFamily: pixel, fontSize: 16, color: "#BFF5D4", opacity: f >= hitF ? 1 : 0 }}>ГРУЗ ЦЕЛ</div>
        <div style={{ position: "absolute", left: 189 - HEAD_X * 1.0, top: 420 }}>
          <Hero scale={1.0} />
        </div>
      </Frame>
    </>
  );
};

// ---------- 8. Финал: ночь, луч света на эксперте, плашка otk.su; незнакомец в тумане растворяется

export const NCta: React.FC<ComicPageProps> = ({ f, hitF, accent, Hero }) => {
  const fade = interpolate(f, [hitF + 20, hitF + 50], [0.55, 0], clamp);
  return (
    <Frame x={36} y={320} w={1008} h={1564} bg="#07080E">
      <Px src="bg_street" x={-276} y={300} s={6} style={{ transformOrigin: "0 0", filter: "brightness(0.55)" }} />
      <div style={{ position: "absolute", left: 640, top: 720, opacity: fade, filter: "blur(1px)" }}>
        <Px src="stranger_hide" x={0} y={0} s={4} />
      </div>
      <Fog f={f} w={1008} h={300} y={1000} o={0.5} />
      <Rain f={f} w={1008} h={1564} n={60} seed="ct" color="rgba(150,170,230,0.3)" />
      {/* луч сверху на героя */}
      <div style={{ position: "absolute", left: 160, top: 300, width: 690, height: 1264, background: "linear-gradient(rgba(255,230,170,0.28), rgba(255,230,170,0.05))", clipPath: "polygon(40% 0, 60% 0, 100% 100%, 0 100%)" }} />
      <div style={{ position: "absolute", left: -60, top: -440 }}>
        <CtaCard f={f} accent={accent} pressAt={hitF} />
      </div>
      <div style={{ position: "absolute", left: 504 - HEAD_X * 2.45, top: 1564 - 460 * 2.45 + 50 }}>
        <Hero scale={2.45} />
      </div>
    </Frame>
  );
};

export const PAGES3: Record<string, React.FC<ComicPageProps>> = {
  nhook: NHook,
  nfile: NFile,
  nnumber: NNumber,
  ncall1: NCall1,
  ncall2: NCall2,
  nmask: NMask,
  nverdict: NVerdict,
  ncta: NCta,
};
