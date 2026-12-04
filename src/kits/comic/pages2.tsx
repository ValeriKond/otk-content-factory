import React from "react";
import { interpolate, random } from "remotion";
import { clamp, display, ease, INK, pop, text } from "./comic";
import { Brows, Eyes, Look, Mouth } from "./Mikhail";
import { Cam, CtaCard, Frame, pixel, Px, Rain } from "./pages";

/**
 * Страницы истории «Двойник» (layout "comic"): сверху плашка рассказчика (её рисует Promo),
 * ниже — 2–3 панели. Герой появляется в панелях через <Hero …/> — с теми же эмоциями и ртом, что в озвучке.
 * Поле страницы под панели: y 320…1884, x 36…1044.
 */

export type HeroProps = {
  scale: number;
  pose?: string;
  poseAt?: number;
  look?: Look;
  brows?: Brows;
  mouth?: Mouth;
  eyes?: Eyes;
  quiet?: boolean;
  flip?: boolean;
  noBody?: boolean;
};
export type ComicPageProps = { f: number; at: (word: string) => number; hitF: number; accent: string; Hero: React.FC<HeroProps>; m: { mouth: Mouth } };

/** центр головы (и тела) героя от левого края его блока — 228 пикселей спрайта × масштаб */
export const HEAD_X = 228;

const Speed: React.FC<{ color: string; f: number }> = ({ color, f }) => (
  <div
    style={{
      position: "absolute",
      left: -600,
      top: -600,
      right: -600,
      bottom: -600,
      background: `repeating-conic-gradient(${color} 0deg 6deg, transparent 6deg 15deg)`,
      transform: `rotate(${f * 0.4}deg)`,
      opacity: 0.35,
    }}
  />
);

const Bubble2: React.FC<{ x: number; y: number; w: number; children: React.ReactNode; k?: number; tail?: "left" | "right"; size?: number }> = ({ x, y, w, children, k = 1, tail = "left", size = 44 }) => (
  <div
    style={{
      position: "absolute",
      left: x,
      top: y,
      width: w,
      background: "#fff",
      border: `7px solid ${INK}`,
      borderRadius: 40,
      padding: "18px 24px",
      fontFamily: text,
      fontWeight: 900,
      fontSize: size,
      color: INK,
      textAlign: "center",
      lineHeight: 1.1,
      boxShadow: `8px 8px 0 ${INK}`,
      transform: `scale(${k})`,
      zIndex: 3,
    }}
  >
    {children}
    <svg width="70" height="60" style={{ position: "absolute", bottom: -56, [tail === "left" ? "left" : "right"]: 50 }}>
      <polygon points={tail === "left" ? "0,0 46,0 6,56" : "24,0 70,0 64,56"} fill="#fff" stroke={INK} strokeWidth="7" strokeLinejoin="round" />
      <rect x={tail === "left" ? 4 : 28} y="-8" width="38" height="12" fill="#fff" />
    </svg>
  </div>
);

const Ok: React.FC<{ ok: boolean; size?: number }> = ({ ok, size = 44 }) => (
  <div style={{ width: size, height: size, flex: "none", border: `5px solid ${INK}`, background: ok ? "#2BC46B" : "#E8322B", color: "#fff", fontFamily: display, fontSize: size * 0.6, display: "flex", alignItems: "center", justifyContent: "center" }}>
    {ok ? "✓" : "✕"}
  </div>
);

/** Логотип перевозчика «ТрансЛайн-М» (вымышленный) — одинаковый у настоящего и у двойника. */
const Logo: React.FC<{ size: number }> = ({ size }) => (
  <div style={{ width: size, height: size, flex: "none", background: "#2F6FE4", border: `${Math.max(4, size / 16)}px solid ${INK}`, color: "#fff", fontFamily: display, fontSize: size * 0.42, display: "flex", alignItems: "center", justifyContent: "center" }}>
    ТЛ
  </div>
);

// ---------- 1. Хук: герой в шоке, мигает тревога; во второй панели — приказ об увольнении со штампом

export const PHook: React.FC<ComicPageProps> = ({ f, hitF, Hero }) => {
  const s = 2.3;
  const flash = Math.floor(f / 5) % 2 ? 0.18 : 0;
  const paper = interpolate(ease(f, hitF - 10, hitF + 4), [0, 1], [-700, 0]);
  return (
    <>
      <Frame x={36} y={320} w={1008} h={1000} bg="#E8322B">
        <Speed color="rgba(255,255,255,0.5)" f={f} />
        <div style={{ position: "absolute", left: 504 - HEAD_X * s, top: 1000 - 460 * s + 120 }}>
          <Hero scale={s} />
        </div>
        <div style={{ position: "absolute", inset: 0, background: "#fff", opacity: flash }} />
      </Frame>
      <Frame x={36} y={1350} w={1008} h={534} bg="#3A4566" tilt={-1}>
        <Px src="bg_office" x={-136} y={-200} s={5} style={{ transformOrigin: "0 0", filter: "brightness(0.6)" }} />
        <div
          style={{
            position: "absolute",
            left: 230,
            top: 60 + paper,
            width: 540,
            height: 420,
            background: "#FBF8F0",
            border: `6px solid ${INK}`,
            transform: "rotate(-4deg)",
            boxShadow: `10px 10px 0 ${INK}`,
            padding: 28,
            fontFamily: text,
            color: INK,
          }}
        >
          <div style={{ fontFamily: display, fontSize: 34 }}>ПРИКАЗ</div>
          <div style={{ fontWeight: 700, fontSize: 26, marginTop: 8 }}>об увольнении логиста…</div>
          {Array.from({ length: 6 }, (_, i) => (
            <div key={i} style={{ height: 10, background: "#C9C3B4", margin: "18px 0", width: `${60 + random(`pr${i}`) * 35}%` }} />
          ))}
          {f >= hitF + 4 && (
            <div style={{ position: "absolute", right: 30, bottom: 40, transform: `rotate(-14deg) scale(${interpolate(f - hitF - 4, [0, 5], [2.4, 1], clamp)})`, border: "7px solid #E8322B", color: "#E8322B", fontFamily: display, fontSize: 44, padding: "4px 16px" }}>
              ЧУТЬ НЕ…
            </div>
          )}
        </div>
      </Frame>
    </>
  );
};

// ---------- 2. Чат: «тот самый» перевозчик пишет; герой с телефоном в офисе

export const PChat: React.FC<ComicPageProps> = ({ f, at, Hero }) => {
  const tLogo = at("логотип");
  const msgs = [
    { t: 6, text: "Добрый день! Срочный рейс Москва → Казань" },
    { t: 22, text: "85 000 ₽, машина уже сегодня 🚚" },
  ];
  return (
    <>
      <Frame x={36} y={320} w={1008} h={820} bg="#DDE6F5">
        <Cam f={f} from={[0, 0, 1]} to={[0, -20, 1.05]} dur={140}>
          <div style={{ position: "absolute", left: 140, top: 40, width: 728, height: 880, background: INK, borderRadius: 60, padding: 18 }}>
            <div style={{ width: "100%", height: "100%", background: "#F4F6FA", borderRadius: 44, overflow: "hidden", fontFamily: text, color: INK }}>
              <div style={{ display: "flex", alignItems: "center", gap: 18, padding: "40px 30px 20px", background: "#fff", borderBottom: "4px solid #E1E5EE" }}>
                <div style={{ transform: f >= tLogo ? `scale(${pop(f, tLogo, 8) * 1.08})` : "none", boxShadow: f >= tLogo ? "0 0 0 8px #FFE14D" : "none" }}>
                  <Logo size={90} />
                </div>
                <div>
                  <div style={{ fontSize: 40, fontWeight: 900, background: f >= tLogo + 8 ? "#FFE14D" : "transparent" }}>ООО «ТрансЛайн-М»</div>
                  <div style={{ fontSize: 26, color: "#2BAE66", fontWeight: 700 }}>● на связи · партнёры с 2021</div>
                </div>
              </div>
              <div style={{ padding: 30, display: "flex", flexDirection: "column", gap: 22 }}>
                {msgs.map(
                  (msg) =>
                    f >= msg.t && (
                      <div key={msg.t} style={{ alignSelf: "flex-start", maxWidth: "85%", background: "#fff", border: `5px solid ${INK}`, borderRadius: "28px 28px 28px 6px", padding: "18px 24px", fontSize: 36, fontWeight: 700, transform: `scale(${pop(f, msg.t, 8)})`, transformOrigin: "0 100%" }}>
                        {msg.text}
                      </div>
                    ),
                )}
                {f < 40 && (
                  <div style={{ display: "flex", gap: 8, padding: "10px 20px" }}>
                    {[0, 1, 2].map((i) => (
                      <div key={i} style={{ width: 16, height: 16, borderRadius: 8, background: "#9AA0AC", opacity: 0.4 + 0.6 * Math.abs(Math.sin(f / 4 + i)) }} />
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </Cam>
      </Frame>
      <Frame x={36} y={1170} w={1008} h={714} bg="#3A4566" tilt={1}>
        <Px src="bg_office" x={-200} y={-160} s={5} style={{ transformOrigin: "0 0" }} />
        <div style={{ position: "absolute", left: 504 - HEAD_X * 1.75, top: 60 }}>
          <Hero scale={1.75} brows="up" />
        </div>
        <Px src="office_desk" x={-200} y={590} s={5} style={{ transformOrigin: "0 0" }} />
      </Frame>
    </>
  );
};

// ---------- 3. Сделка: герой доволен; часы; договор-заявка заполняется сам и получает штамп

export const PDeal: React.FC<ComicPageProps> = ({ f, at, hitF, Hero }) => {
  const tPrice = at("отличная");
  const fields = ["Маршрут: Москва → Казань", "Груз: 20 т, тент", "Ставка: 85 000 ₽", "Перевозчик: ТрансЛайн-М"];
  return (
    <>
      <Frame x={36} y={320} w={640} h={880} bg="#2BAE66">
        <Speed color="rgba(255,255,255,0.35)" f={f} />
        <div style={{ position: "absolute", left: 320 - HEAD_X * 1.9, top: 880 - 460 * 1.9 + 60 }}>
          <Hero scale={1.9} brows="up" />
        </div>
        {f >= tPrice && (
          <div style={{ position: "absolute", left: 30, top: 40, fontFamily: display, fontSize: 64, color: "#FFE14D", WebkitTextStroke: `4px ${INK}`, paintOrder: "stroke", transform: `rotate(-8deg) scale(${pop(f, tPrice, 9)})` }}>
            85 000 ₽!
          </div>
        )}
      </Frame>
      <Frame x={706} y={320} w={338} h={880} bg="#1E2436">
        <div style={{ position: "absolute", left: 30, top: 60, width: 278, height: 278, borderRadius: "50%", background: "#F4F1EA", border: `8px solid ${INK}` }}>
          <div style={{ position: "absolute", left: 131, top: 40, width: 12, height: 100, background: INK, transformOrigin: "50% 100%", transform: `rotate(${f * 6}deg)` }} />
          <div style={{ position: "absolute", left: 131, top: 80, width: 12, height: 60, background: "#E8322B", transformOrigin: "50% 100%", transform: `rotate(${150 + f * 0.5}deg)` }} />
        </div>
        <div style={{ position: "absolute", left: 0, right: 0, top: 380, textAlign: "center", fontFamily: pixel, fontSize: 40, color: "#FF6B5B" }}>18:05</div>
        <div style={{ position: "absolute", left: 0, right: 0, top: 460, textAlign: "center", fontFamily: text, fontWeight: 900, fontSize: 34, color: "#fff" }}>
          машина
          <br />
          через час
        </div>
      </Frame>
      <Frame x={36} y={1230} w={1008} h={654} bg="#E9E2D0" tilt={-1}>
        <div style={{ position: "absolute", left: 60, top: 40, right: 60, bottom: 40, background: "#FBF8F0", border: `6px solid ${INK}`, padding: "26px 34px", fontFamily: text, color: INK }}>
          <div style={{ fontFamily: display, fontSize: 34 }}>ДОГОВОР-ЗАЯВКА №418</div>
          {fields.map((fl, i) => {
            const t0 = 4 + i * 9;
            const n = Math.max(0, Math.min(fl.length, Math.floor((f - t0) * 2.2)));
            return (
              <div key={fl} style={{ fontSize: 34, fontWeight: 700, marginTop: 18, borderBottom: "3px dashed #C9C3B4", minHeight: 44 }}>
                {fl.slice(0, n)}
              </div>
            );
          })}
          {f >= hitF && (
            <div style={{ position: "absolute", right: 40, bottom: 30, transform: `rotate(-10deg) scale(${interpolate(f - hitF, [0, 5], [2.2, 1], clamp)})`, border: "7px solid #2BAE66", color: "#2BAE66", fontFamily: display, fontSize: 36, padding: "4px 14px" }}>
              К ОТПРАВКЕ
            </div>
          )}
        </div>
      </Frame>
    </>
  );
};

// ---------- 4. Проверка в ОТК: две карточки — настоящий и «этот»; ИНН другой, рейсов ноль

export const PCheck: React.FC<ComicPageProps> = ({ f, at, hitF, Hero }) => {
  const tInn = at("инн");
  const rows = (fake: boolean) => [
    { k: "ИНН", v: fake ? "5009 ••• 13" : "7701 ••• 45", bad: fake && f >= tInn },
    { k: "Рейсов", v: fake ? (f >= hitF ? "0" : "…") : "1 240", bad: fake && f >= hitF },
    { k: "На рынке", v: fake ? "12 дней" : "с 2019", bad: fake && f >= hitF + 8 },
  ];
  const card = (fake: boolean, x: number, delay: number) => (
    <div
      style={{
        position: "absolute",
        left: x,
        top: 90,
        width: 440,
        background: "#fff",
        border: `7px solid ${INK}`,
        boxShadow: `10px 10px 0 ${INK}`,
        padding: "22px 24px",
        fontFamily: text,
        color: INK,
        transform: `scale(${pop(f, delay, 10)}) rotate(${fake ? 2 : -2}deg)`,
      }}
    >
      <div style={{ fontFamily: pixel, fontSize: 18, color: fake ? "#E8322B" : "#2BAE66", marginBottom: 14 }}>{fake ? "ЭТОТ" : "НАСТОЯЩИЙ"}</div>
      <div style={{ display: "flex", gap: 14, alignItems: "center" }}>
        <Logo size={72} />
        <div style={{ fontSize: 30, fontWeight: 900, lineHeight: 1.1 }}>ООО «ТрансЛайн-М»</div>
      </div>
      {rows(fake).map((r) => (
        <div key={r.k} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: 16, fontSize: 30, fontWeight: 700, padding: "6px 10px", background: r.bad ? "#FFD9D6" : "transparent" }}>
          <span style={{ color: "#666" }}>{r.k}</span>
          <span style={{ color: r.bad ? "#E8322B" : INK, fontWeight: 900 }}>{r.v}</span>
        </div>
      ))}
    </div>
  );
  return (
    <>
      <Frame x={36} y={320} w={1008} h={760} bg="#EEF2FA">
        <div style={{ position: "absolute", left: 30, top: 24, fontFamily: pixel, fontSize: 24, color: "#5A6478" }}>ОТК · ПРОВЕРКА КОНТРАГЕНТА</div>
        {card(false, 40, 2)}
        {card(true, 520, 8)}
        <div style={{ position: "absolute", left: 470, top: 300, fontFamily: display, fontSize: 70, color: f >= tInn ? "#E8322B" : INK }}>{f >= tInn ? "≠" : "="}</div>
      </Frame>
      <Frame x={36} y={1110} w={1008} h={774} bg="#1F2A55" tilt={1}>
        <Rain f={f} w={1008} h={774} n={40} seed="chk" color="rgba(170,200,255,0.3)" />
        <div style={{ position: "absolute", left: 504 - HEAD_X * 1.9, top: 40 }}>
          <Hero scale={1.9} />
        </div>
      </Frame>
    </>
  );
};

// ---------- 5. Звонок: герой звонит настоящему перевозчику, тот в недоумении

export const PCall: React.FC<ComicPageProps> = ({ f, hitF, Hero }) => {
  const shocked = f >= hitF - 4;
  return (
    <>
      <Frame x={36} y={320} w={492} h={1080} bg="#5C8FD6">
        <Speed color="rgba(255,255,255,0.3)" f={f} />
        <div style={{ position: "absolute", left: 246 - HEAD_X * 1.55, top: 1080 - 460 * 1.55 + 40 }}>
          <Hero scale={1.55} brows={shocked ? "up" : undefined} />
        </div>
      </Frame>
      <Frame x={552} y={320} w={492} h={1080} bg="#E9E2D0">
        <Px src="bg_office" x={-420} y={-60} s={5} style={{ transformOrigin: "0 0", filter: "sepia(0.4)" }} />
        <Px src={shocked ? "boss_shock" : "boss_calm"} x={36} y={560} s={5.5} />
        <div style={{ position: "absolute", left: 360, top: 600, fontFamily: display, fontSize: 90, color: INK, opacity: shocked ? 1 : 0, transform: `rotate(${Math.sin(f / 3) * 10}deg)` }}>?</div>
        <div style={{ position: "absolute", left: 60, top: 640, fontFamily: display, fontSize: 70, color: INK, opacity: shocked ? 1 : 0, transform: `rotate(${-Math.sin(f / 3) * 10}deg)` }}>?</div>
        {shocked && (
          <Bubble2 x={30} y={250} w={420} k={pop(f, hitF - 4, 9)} tail="left" size={46}>
            КАКОЙ ЕЩЁ РЕЙС?!
          </Bubble2>
        )}
        <div style={{ position: "absolute", left: 24, top: 24, background: "#fff", border: `5px solid ${INK}`, padding: "8px 14px", fontFamily: text, fontWeight: 900, fontSize: 26 }}>
          Сергей Петрович
          <div style={{ fontSize: 20, color: "#2BAE66" }}>настоящий ТрансЛайн-М</div>
        </div>
      </Frame>
      <Frame x={36} y={1430} w={1008} h={454} bg={INK} tilt={-1}>
        <div style={{ position: "absolute", left: 40, top: 40, right: 40, display: "flex", alignItems: "center", gap: 26, fontFamily: text, color: "#fff" }}>
          <Logo size={110} />
          <div>
            <div style={{ fontSize: 40, fontWeight: 900 }}>ТрансЛайн-М (настоящий)</div>
            <div style={{ fontFamily: pixel, fontSize: 30, color: "#2BC46B", marginTop: 12 }}>
              00:{String(Math.min(59, Math.floor(f / 30) + 3)).padStart(2, "0")}
            </div>
          </div>
        </div>
        <div style={{ position: "absolute", left: 40, right: 40, bottom: 50, display: "flex", gap: 6, alignItems: "flex-end", height: 120 }}>
          {Array.from({ length: 40 }, (_, i) => (
            <div key={i} style={{ flex: 1, background: "#2BC46B", height: 10 + Math.abs(Math.sin(f / 3 + i * 0.7)) * 100 * (0.4 + random(`wv${i}`) * 0.6) }} />
          ))}
        </div>
      </Frame>
    </>
  );
};

// ---------- 6. Двойник: мошенник в тёмной комнате копирует логотип; ряд «копий» известных компаний

export const PVillain: React.FC<ComicPageProps> = ({ f, hitF, Hero }) => {
  const copies = ["ТрансЛайн-М", "ГрузЭкспресс", "АвтоЛогистик"];
  return (
    <>
      <Frame x={36} y={320} w={1008} h={960} bg="#0B0C12">
        <Cam f={f} from={[0, 0, 1]} to={[20, -20, 1.1]} dur={140}>
          <Px src="bg_room" x={-136} y={-160} s={5} style={{ transformOrigin: "0 0" }} />
          <Px src={f >= hitF + 20 ? "villain_shock" : "villain_smirk"} x={300} y={300} s={5} />
          {/* ноутбук с «скопированным» логотипом */}
          <div style={{ position: "absolute", left: 250, top: 720, width: 520, height: 300, background: "#22242C", border: `8px solid ${INK}`, transform: "perspective(800px) rotateX(18deg)" }}>
            <div style={{ position: "absolute", inset: 18, background: "#DDE6F5", display: "flex", alignItems: "center", justifyContent: "center", gap: 18 }}>
              <Logo size={110} />
              <div style={{ fontFamily: pixel, fontSize: 20, color: INK }}>CTRL+C
                <br />
                CTRL+V</div>
            </div>
          </div>
          <div style={{ position: "absolute", left: 250, top: 700, width: 520, height: 340, background: "radial-gradient(ellipse at 50% 0%, rgba(120,190,255,0.45), transparent 70%)", mixBlendMode: "screen" }} />
        </Cam>
      </Frame>
      <Frame x={36} y={1310} w={700} h={574} bg="#F3EBD8" tilt={-1}>
        {copies.map((c, i) => {
          const t0 = 6 + i * 8;
          return (
            <div key={c} style={{ position: "absolute", left: 30, top: 30 + i * 175, width: 640, height: 150, background: "#fff", border: `6px solid ${INK}`, display: "flex", alignItems: "center", gap: 20, padding: "0 20px", fontFamily: text, fontWeight: 900, fontSize: 36, color: INK, transform: `scale(${pop(f, t0, 9)})` }}>
              <div style={{ width: 90, height: 90, background: ["#2F6FE4", "#F2B705", "#2BAE66"][i], border: `5px solid ${INK}` }} />
              {c}
              {f >= t0 + 10 && (
                <div style={{ position: "absolute", right: 20, transform: `rotate(-12deg) scale(${interpolate(f - t0 - 10, [0, 5], [2, 1], clamp)})`, border: "6px solid #E8322B", color: "#E8322B", fontFamily: display, fontSize: 30, padding: "2px 12px" }}>
                  КОПИЯ
                </div>
              )}
            </div>
          );
        })}
      </Frame>
      <Frame x={766} y={1310} w={278} h={574} bg="#5A3A8A">
        <div style={{ position: "absolute", left: 139 - HEAD_X * 1.1, top: 40 }}>
          <Hero scale={1.1} />
        </div>
      </Frame>
    </>
  );
};

// ---------- 7. Спокойствие: вечер, герой с чаем, на мониторе — «Проверено ОТК»; таймер 3 минуты

export const PCalm: React.FC<ComicPageProps> = ({ f, hitF, Hero }) => {
  const secs = Math.min(180, Math.floor(interpolate(f, [8, hitF], [0, 180], clamp)));
  return (
    <>
      <Frame x={36} y={320} w={1008} h={1000} bg="#3A4566">
        <Px src="bg_office" x={-136} y={-120} s={5} style={{ transformOrigin: "0 0" }} />
        <div style={{ position: "absolute", left: 504 - HEAD_X * 2.05, top: 1000 - 460 * 2.05 + 80 }}>
          <Hero scale={2.05} />
        </div>
        <div style={{ position: "absolute", right: 30, top: 30, background: "#fff", border: `6px solid ${INK}`, boxShadow: `8px 8px 0 ${INK}`, padding: "16px 20px", fontFamily: text, fontWeight: 900, fontSize: 30, color: INK, transform: `scale(${pop(f, 6, 10)}) rotate(3deg)` }}>
          {["Перевозчик", "Водитель", "Машина"].map((r, i) => (
            <div key={r} style={{ display: "flex", alignItems: "center", gap: 12, marginTop: i ? 10 : 0, opacity: f >= 10 + i * 8 ? 1 : 0.15 }}>
              <Ok ok size={36} /> {r}
            </div>
          ))}
          <div style={{ fontFamily: pixel, fontSize: 16, color: "#E8322B", marginTop: 12 }}>ПРОВЕРЕНО ОТК</div>
        </div>
      </Frame>
      <Frame x={36} y={1350} w={1008} h={534} bg="#0E1530" tilt={1}>
        {Array.from({ length: 30 }, (_, i) => (
          <div key={i} style={{ position: "absolute", left: random(`cs${i}`) * 1000, top: random(`ct${i}`) * 520, width: 6, height: 6, background: "#fff", opacity: 0.3 + 0.7 * Math.abs(Math.sin(f / 10 + i)) }} />
        ))}
        <div style={{ position: "absolute", left: 60, top: 120, fontFamily: display, fontSize: 150, color: f >= hitF ? "#2BC46B" : "#fff", textShadow: `8px 8px 0 ${INK}` }}>
          {Math.floor(secs / 60)}:{String(secs % 60).padStart(2, "0")}
        </div>
        <div style={{ position: "absolute", right: 70, top: 110, width: 200, height: 200, borderRadius: "50%", background: "#FFF3B0", boxShadow: "0 0 80px #FFF3B0" }} />
        <div style={{ position: "absolute", right: 30, top: 70, width: 180, height: 180, borderRadius: "50%", background: "#0E1530" }} />
        <div style={{ position: "absolute", left: 640, top: 360, fontFamily: pixel, fontSize: 42, color: "#9FB4E8", opacity: f >= hitF + 10 ? 1 : 0 }}>z z Z</div>
      </Frame>
    </>
  );
};

// ---------- 8. Финал: плашка otk.su, герой в очках машет, затем показывает на кнопку

export const PCta: React.FC<ComicPageProps> = ({ f, hitF, accent, Hero }) => (
  <Frame x={36} y={320} w={1008} h={1564} bg={accent}>
    <Speed color="rgba(255,255,255,0.25)" f={f} />
    <div style={{ position: "absolute", left: -60, top: -440 }}>
      <CtaCard f={f} accent={accent} pressAt={hitF} />
    </div>
    <div style={{ position: "absolute", left: 504 - HEAD_X * 2.45, top: 1564 - 460 * 2.45 + 50 }}>
      <Hero scale={2.45} />
    </div>
  </Frame>
);

export const PAGES2: Record<string, React.FC<ComicPageProps>> = {
  hook: PHook,
  chat: PChat,
  deal: PDeal,
  check: PCheck,
  call: PCall,
  villain: PVillain,
  calm: PCalm,
  cta: PCta,
};
