import React from "react";
import { Img, interpolate, random} from "remotion";
import { kitFile } from "./assets";
import { clamp, display, ease, INK, pop, text } from "./comic";
import world from "../../../assets/kits/comic/world/world.json";

const SIZES = world as unknown as Record<string, [number, number]>;

/**
 * Страницы комикса «Пятница, 17:40»: панели с пиксельным миром (art/build_world.py, ×5 без сглаживания),
 * камера внутри панелей, дождь, свет фар. Каждая страница получает кадр f и функцию at(«слово») — кадр, когда
 * это слово произносится, поэтому события в панелях идут ровно под голос.
 */

export const pixel = "'Press Start 2P'";

export type PageProps = { f: number; at: (word: string) => number; hitF: number; accent: string };

// ---------- примитивы

/** Пиксельная картинка из public/world, координаты и размер — в пикселях мира × s. */
export const Px: React.FC<{ src: string; x: number; y: number; s?: number; style?: React.CSSProperties }> = ({ src, x, y, s = 5, style }) => {
  const [w, h] = SIZES[src];
  return (
    <Img
      src={kitFile(`world/${src}.png`)}
      style={{ position: "absolute", left: x, top: y, width: w * s, height: h * s, imageRendering: "pixelated", transformOrigin: "50% 100%", ...style }}
    />
  );
};

/** Панель: чёрная рамка, жёсткая тень, всё лишнее обрезается. */
export const Frame: React.FC<{ x: number; y: number; w: number; h: number; tilt?: number; bg?: string; children?: React.ReactNode; enter?: number }> = ({
  x,
  y,
  w,
  h,
  tilt = 0,
  bg = "#111",
  children,
  enter = 1,
}) => (
  <div
    style={{
      position: "absolute",
      left: x,
      top: y,
      width: w,
      height: h,
      border: `9px solid ${INK}`,
      boxShadow: `12px 14px 0 ${INK}`,
      background: bg,
      overflow: "hidden",
      transform: `rotate(${tilt}deg) scale(${enter})`,
      opacity: enter > 0 ? 1 : 0,
    }}
  >
    {children}
  </div>
);

/** Камера: медленный наезд/проезд по содержимому панели. */
export const Cam: React.FC<{ f: number; from: [number, number, number]; to: [number, number, number]; dur: number; children: React.ReactNode }> = ({ f, from, to, dur, children }) => {
  const k = ease(f, 0, dur);
  const [x0, y0, s0] = from;
  const [x1, y1, s1] = to;
  const x = x0 + (x1 - x0) * k;
  const y = y0 + (y1 - y0) * k;
  const s = s0 + (s1 - s0) * k;
  return <div style={{ position: "absolute", inset: 0, transform: `translate(${x}px, ${y}px) scale(${s})`, transformOrigin: "50% 50%" }}>{children}</div>;
};

/** Дождь: короткие косые штрихи, позиции на сетке 4 px (чтобы оставался пиксельным). */
export const Rain: React.FC<{ f: number; w: number; h: number; n?: number; seed?: string; color?: string }> = ({ f, w, h, n = 90, seed = "r", color = "rgba(170,200,255,0.55)" }) => (
  <>
    {Array.from({ length: n }, (_, i) => {
      const sp = 38 + random(`${seed}s${i}`) * 26;
      const len = 20 + Math.round(random(`${seed}l${i}`) * 3) * 8;
      const y0 = random(`${seed}y${i}`) * (h + 200);
      const y = ((y0 + f * sp) % (h + 200)) - 100;
      const x = random(`${seed}x${i}`) * (w + 200) - 100 + y * 0.18;
      return (
        <div
          key={i}
          style={{ position: "absolute", left: Math.round(x / 4) * 4, top: Math.round(y / 4) * 4, width: 4, height: len, background: color, transform: "skewX(-10deg)" }}
        />
      );
    })}
  </>
);

export const Glow: React.FC<{ x: number; y: number; r: number; color: string; o?: number }> = ({ x, y, r, color, o = 1 }) => (
  <div style={{ position: "absolute", left: x - r, top: y - r, width: r * 2, height: r * 2, borderRadius: "50%", background: `radial-gradient(circle, ${color} 0%, transparent 70%)`, mixBlendMode: "screen", opacity: o }} />
);

export const PixText: React.FC<{ x: number; y: number; size: number; color: string; children: React.ReactNode; style?: React.CSSProperties }> = ({ x, y, size, color, children, style }) => (
  <div style={{ position: "absolute", left: x, top: y, fontFamily: pixel, fontSize: size, color, whiteSpace: "nowrap", lineHeight: 1.2, ...style }}>{children}</div>
);

const Check: React.FC<{ ok: boolean; size?: number }> = ({ ok, size = 46 }) => (
  <div
    style={{
      width: size,
      height: size,
      flex: "none",
      border: `5px solid ${INK}`,
      background: ok ? "#2BC46B" : "#E8322B",
      color: "#fff",
      fontFamily: display,
      fontSize: size * 0.6,
      display: "flex",
      alignItems: "center",
      justifyContent: "center",
    }}
  >
    {ok ? "✓" : "!"}
  </div>
);

const Spinner: React.FC<{ f: number; size?: number; color?: string }> = ({ f, size = 40, color = "#2F6FE4" }) => (
  <div style={{ width: size, height: size, flex: "none", borderRadius: "50%", border: "6px solid #C9CFDA", borderTopColor: color, transform: `rotate(${f * 25}deg)` }} />
);

/** Карточка интерфейса (экран сервиса) — чистая, но в духе комикса: толстая рамка, жёсткая тень. */
const Card: React.FC<{ x: number; y: number; w: number; children: React.ReactNode; k?: number; tilt?: number; bg?: string }> = ({ x, y, w, children, k = 1, tilt = 0, bg = "#fff" }) => (
  <div
    style={{
      position: "absolute",
      left: x,
      top: y,
      width: w,
      background: bg,
      border: `7px solid ${INK}`,
      boxShadow: `10px 10px 0 ${INK}`,
      padding: "22px 26px",
      fontFamily: text,
      fontWeight: 700,
      color: INK,
      transform: `scale(${k}) rotate(${tilt}deg)`,
      transformOrigin: "50% 50%",
    }}
  >
    {children}
  </div>
);

const flashAt = (f: number, at: number, len = 10, peak = 0.7) => (f >= at ? interpolate(f - at, [0, 2, len], [peak, peak * 0.6, 0], clamp) : 0);

// ---------- 1. Ночь, склад, 17:40 (хук: молния в первом кадре, наезд на фуру у освещённых ворот)

export const PageNight: React.FC<PageProps> = ({ f, hitF }) => {
  const lightning = Math.max(flashAt(f, 0, 6, 0.85), flashAt(f, 9, 8, 0.5));
  const tag = pop(f, hitF - 2, 10);
  return (
    <>
      <Frame x={36} y={36} w={1008} h={1254}>
        <Cam f={f} from={[0, 0, 1.0]} to={[60, -10, 1.12]} dur={150}>
          <div style={{ position: "absolute", left: -136, top: 0 }}>
            <Px src="bg_night" x={0} y={0} s={5} style={{ transformOrigin: "0 0" }} />
            <PixText x={158 * 5 + 8} y={72 * 5 + 10} size={34} color="#FFD84A">
              СКЛАД 3
            </PixText>
            <Px src="truck_side" x={60 * 5} y={104 * 5} s={5} style={{ transform: `translateY(${Math.round(Math.sin(f / 6)) * 0}px)` }} />
            <Glow x={212 * 5} y={92 * 5} r={160} color="rgba(255,240,170,0.55)" o={0.8 + 0.2 * Math.sin(f / 3)} />
            <Glow x={68 * 5} y={128 * 5} r={260} color="rgba(255,216,106,0.35)" />
            {/* габариты фуры мигают */}
            <Glow x={207 * 5} y={146 * 5} r={50} color="rgba(255,200,80,0.9)" o={Math.floor(f / 8) % 2 ? 1 : 0.2} />
          </div>
          <Rain f={f} w={1008} h={1254} n={110} seed="night" />
        </Cam>
        {/* табло часов */}
        <div style={{ position: "absolute", right: 30, top: 30, background: "#120808", border: `7px solid ${INK}`, padding: "16px 22px", boxShadow: `8px 8px 0 ${INK}` }}>
          <PixText x={0} y={0} size={26} color="#FF6B5B" style={{ position: "relative" }}>
            ПЯТНИЦА
          </PixText>
          <PixText x={0} y={0} size={70} color="#FF3B30" style={{ position: "relative", marginTop: 10, textShadow: "0 0 18px #FF3B30" }}>
            17{Math.floor(f / 15) % 2 ? ":" : " "}40
          </PixText>
        </div>
        {/* ценник груза — на ключевом слове */}
        {f >= hitF - 2 && (
          <div
            style={{
              position: "absolute",
              left: 90,
              top: 560,
              transform: `rotate(-6deg) scale(${tag})`,
              background: "#FFE14D",
              border: `7px solid ${INK}`,
              boxShadow: `8px 8px 0 ${INK}`,
              padding: "14px 22px",
              fontFamily: display,
              fontSize: 54,
              color: INK,
            }}
          >
            ГРУЗ: 8 000 000 ₽
          </div>
        )}
        <div style={{ position: "absolute", inset: 0, background: "#DDE6FF", opacity: lightning, mixBlendMode: "screen" }} />
      </Frame>
    </>
  );
};

// ---------- 2. Офис: логист Лена довольна находкой; карточка перевозчика с биржи заполняется под слова

export const PageOffice: React.FC<PageProps> = ({ f, at }) => {
  const tStars = at("пять");
  const tPrice = at("цена");
  const tDocs = at("документы");
  const blink = f % 70 > 66;
  const typing = Math.round(Math.sin(f * 1.6)) * 4;
  return (
    <>
      <Frame x={36} y={36} w={1008} h={760} enter={1}>
        <Cam f={f} from={[0, 0, 1.0]} to={[-30, 10, 1.08]} dur={120}>
          <Px src="bg_office" x={-136} y={-130} s={5} style={{ transformOrigin: "0 0" }} />
          <Rain f={f} w={1008} h={760} n={26} seed="office" color="rgba(170,200,255,0.35)" />
          <Px src={blink ? "lena_blink" : "lena_smile"} x={150} y={300 + typing * 0} s={5} />
          <Px src="office_desk" x={-136} y={600} s={5} style={{ transformOrigin: "0 0" }} />
          <Glow x={480} y={560} r={240} color="rgba(120,190,255,0.35)" />
        </Cam>
        <Card x={560} y={70} w={400} k={pop(f, 4, 10)} tilt={3}>
          <div style={{ fontSize: 26, color: "#2F6FE4" }}>Лена, логист</div>
          <div style={{ fontSize: 34, fontWeight: 900, marginTop: 6 }}>«Нашла! Дёшево и быстро»</div>
        </Card>
      </Frame>
      <Frame x={36} y={826} w={1008} h={464} bg="#EEF2FA">
        <div style={{ position: "absolute", left: 30, top: 24, fontFamily: pixel, fontSize: 24, color: "#5A6478" }}>БИРЖА ГРУЗОВ · ПЕРЕВОЗЧИК</div>
        <Card x={30} y={78} w={930} k={pop(f, 2, 10)}>
          <div style={{ display: "flex", alignItems: "center", gap: 22 }}>
            <div style={{ width: 96, height: 96, background: "#2F6FE4", border: `6px solid ${INK}`, color: "#fff", fontFamily: display, fontSize: 40, display: "flex", alignItems: "center", justifyContent: "center", flex: "none" }}>
              ТЛ
            </div>
            <div>
              <div style={{ fontSize: 44, fontWeight: 900 }}>ООО «ТрансЛайн-М»</div>
              <div style={{ fontSize: 46, color: "#F2B705", letterSpacing: 4, height: 56 }}>
                {"★★★★★".slice(0, Math.max(0, Math.min(5, Math.floor((f - tStars + 4) / 2))))}
                <span style={{ fontSize: 30, color: INK, marginLeft: 12 }}>{f >= tStars ? "4,9" : ""}</span>
              </div>
            </div>
          </div>
          <div style={{ display: "flex", gap: 20, marginTop: 20, fontSize: 34 }}>
            <div style={{ flex: 1, padding: "14px 18px", border: `5px solid ${INK}`, background: f >= tPrice ? "#D7F5E3" : "#fff", transform: `scale(${f >= tPrice ? pop(f, tPrice, 8) : 1})` }}>
              92 000 ₽ <span style={{ color: "#2BAE66", fontWeight: 900 }}>{f >= tPrice ? "−15%" : ""}</span>
            </div>
            <div style={{ flex: 1, padding: "14px 18px", border: `5px solid ${INK}`, display: "flex", alignItems: "center", gap: 14 }}>
              {f >= tDocs ? <Check ok size={42} /> : <Spinner f={f} size={38} />} Документы
            </div>
          </div>
        </Card>
      </Frame>
    </>
  );
};

// ---------- 4. Ворота: фура с фарами подъезжает; крупно — водитель с ухмылкой; телефон — проверка номера

export const PageGate: React.FC<PageProps> = ({ f, at, hitF }) => {
  const tCheck = at("проверяем");
  const approach = ease(f, 0, 40);
  const ts = 3 + approach * 2; // фура растёт, приближаясь
  const blink = f % 64 > 60;
  const alarm = f >= hitF;
  return (
    <>
      <Frame x={36} y={36} w={1008} h={620}>
        <Cam f={f} from={[0, 0, 1]} to={[0, 0, 1.05]} dur={120}>
          <Px src="bg_gate" x={-136} y={-300} s={5} style={{ transformOrigin: "0 0" }} />
          <div style={{ position: "absolute", left: 504 - 52 * ts - 120, top: 560 - 96 * ts, width: 104 * ts, height: 100 * ts }}>
            <Img src={kitFile("world/truck_front.png")} style={{ width: "100%", height: "100%", imageRendering: "pixelated" }} />
            <Glow x={15 * ts} y={57 * ts} r={60 * ts} color="rgba(255,250,200,0.9)" />
            <Glow x={89 * ts} y={57 * ts} r={60 * ts} color="rgba(255,250,200,0.9)" />
          </div>
          <Px src="barrier_arm" x={136 * 5 - 136} y={122 * 5 - 300} s={5} style={{ transformOrigin: "0 50%" }} />
          <Rain f={f} w={1008} h={620} n={80} seed="gate" />
        </Cam>
        <PixText x={30} y={28} size={26} color="#FFD84A" style={{ textShadow: `3px 3px 0 ${INK}` }}>
          КПП · 17:52
        </PixText>
      </Frame>
      <Frame x={36} y={686} w={500} h={604} bg="#B8261E">
        <Px src="cab_window" x={-50} y={-10} s={4} style={{ transformOrigin: "0 0" }} />
        <Cam f={f} from={[0, 30, 1]} to={[0, 0, 1.1]} dur={100}>
          <Px src={alarm ? "driver_angry" : blink ? "driver_blink" : "driver_smirk"} x={70} y={150} s={4.5} />
        </Cam>
        <Rain f={f} w={500} h={604} n={30} seed="cab" color="rgba(170,200,255,0.35)" />
        <PixText x={24} y={540} size={20} color="#fff" style={{ textShadow: `3px 3px 0 ${INK}` }}>
          «ДОКИ В ПОРЯДКЕ, ШЕФ»
        </PixText>
      </Frame>
      <Frame x={566} y={686} w={478} h={604} bg="#1B2440">
        <div
          style={{
            position: "absolute",
            left: 40,
            top: 40,
            width: 398,
            height: 560,
            background: INK,
            borderRadius: 40,
            padding: 14,
            transform: `translateY(${interpolate(ease(f, tCheck - 14, tCheck), [0, 1], [600, 0])}px) rotate(-3deg)`,
          }}
        >
          <div style={{ width: "100%", height: "100%", background: "#F4F6FA", borderRadius: 28, padding: "40px 22px", fontFamily: text, color: INK }}>
            <div style={{ fontFamily: pixel, fontSize: 16, color: "#E8322B" }}>ОТК · ПРОВЕРКА</div>
            <div style={{ fontSize: 26, fontWeight: 700, marginTop: 18, color: "#555" }}>Телефон водителя</div>
            <div style={{ fontSize: 36, fontWeight: 900 }}>+7 9•• ••• 13 13</div>
            <div style={{ display: "flex", alignItems: "center", gap: 14, marginTop: 26, fontSize: 28, fontWeight: 700 }}>
              {alarm ? <Check ok={false} size={44} /> : <Spinner f={f} />}
              {alarm ? "Зарегистрирован" : "Проверяем…"}
            </div>
            {alarm && (
              <div style={{ marginTop: 16, background: "#E8322B", color: "#fff", fontFamily: display, fontSize: 38, padding: "14px 10px", textAlign: "center", transform: `scale(${pop(f, hitF, 8)})` }}>
                3 ДНЯ НАЗАД
              </div>
            )}
          </div>
        </div>
      </Frame>
    </>
  );
};

// ---------- 5. Улики: ВТС — фура не того владельца; стена жалоб, счётчик до 14

export const PageEvidence: React.FC<PageProps> = ({ f, at, hitF }) => {
  const tOwner = at("другим");
  const n = Math.min(14, Math.max(0, Math.round(interpolate(f, [hitF - 22, hitF], [0, 14], clamp))));
  return (
    <>
      <Frame x={36} y={36} w={1008} h={640} bg="#EEF2FA">
        <div style={{ position: "absolute", left: 30, top: 24, fontFamily: pixel, fontSize: 24, color: "#5A6478" }}>ОТК · ВТС · ВЛАДЕЛЕЦ ТС</div>
        <Px src="truck_side" x={-40} y={300} s={4} style={{ transform: `translateX(${interpolate(ease(f, 0, 16), [0, 1], [-300, 0])}px)`, transformOrigin: "0 0" }} />
        <div
          style={{
            position: "absolute",
            left: 520,
            top: 420,
            padding: "10px 18px",
            background: "#fff",
            border: `6px solid ${INK}`,
            fontFamily: text,
            fontWeight: 900,
            fontSize: 44,
            letterSpacing: 2,
          }}
        >
          К 777 РУ 77
        </div>
        <Card x={430} y={90} w={540} k={pop(f, 6, 10)} tilt={2}>
          <div style={{ fontSize: 26, color: "#555" }}>Перевозчик в заявке</div>
          <div style={{ fontSize: 34, fontWeight: 900 }}>ООО «ТрансЛайн-М»</div>
          <div style={{ fontSize: 26, color: "#555", marginTop: 14 }}>Владелец фуры</div>
          <div style={{ display: "flex", alignItems: "center", gap: 12, fontSize: 34, fontWeight: 900, color: f >= tOwner ? "#E8322B" : INK }}>
            {f >= tOwner ? <Check ok={false} size={40} /> : <Spinner f={f} size={36} />}
            {f >= tOwner ? "ИП Морозов — не он" : "ищем…"}
          </div>
        </Card>
      </Frame>
      <Frame x={36} y={706} w={1008} h={584} bg="#3B2A22">
        {/* пробковая доска с жалобами и фото водителя */}
        <div style={{ position: "absolute", inset: 0, backgroundImage: "radial-gradient(circle, rgba(0,0,0,0.25) 3px, transparent 3.5px)", backgroundSize: "18px 18px", background: "#B98A57" }} />
        <div style={{ position: "absolute", left: 360, top: 60, width: 300, height: 340, background: "#fff", border: `6px solid ${INK}`, transform: "rotate(-4deg)", boxShadow: `8px 8px 0 ${INK}`, overflow: "hidden" }}>
          <div style={{ position: "absolute", inset: 14, background: "#2A3456" }} />
          <Px src="driver_smirk" x={30} y={16} s={3} />
        </div>
        {Array.from({ length: n }, (_, i) => {
          const a = (i / 14) * Math.PI * 2;
          const x = 510 + Math.cos(a) * (360 + random(`jx${i}`) * 60) - 90;
          const y = 230 + Math.sin(a) * (190 + random(`jy${i}`) * 40) - 50;
          return (
            <div key={i} style={{ position: "absolute", left: x, top: y, width: 180, height: 100, background: "#FFF6D6", border: `5px solid ${INK}`, transform: `rotate(${(random(`jr${i}`) - 0.5) * 24}deg)`, padding: 10, fontFamily: text, fontWeight: 900, fontSize: 22, color: "#B3261E" }}>
              ЖАЛОБА №{i + 1}
              <div style={{ height: 8, background: "#C9B88A", marginTop: 10, width: "80%" }} />
              <div style={{ height: 8, background: "#C9B88A", marginTop: 8, width: "60%" }} />
            </div>
          );
        })}
        <div style={{ position: "absolute", left: 30, bottom: 26, background: INK, color: "#FF3B30", fontFamily: pixel, fontSize: 40, padding: "14px 18px" }}>ЖАЛОБ: {n}</div>
      </Frame>
    </>
  );
};

// ---------- 6. Шлагбаум закрыт, фура уезжает в дождь; водитель злится

export const PageLeave: React.FC<PageProps> = ({ f, at }) => {
  const tGo = at("мошенник");
  const k = ease(f, tGo - 6, tGo + 40);
  const s = 4.5 - k * 3.2;
  const blink = f % 50 > 46;
  return (
    <>
      <Frame x={36} y={36} w={1008} h={780}>
        <Px src="bg_gate" x={-136} y={-220} s={5} style={{ transformOrigin: "0 0" }} />
        <div style={{ position: "absolute", left: 504 - 48 * s - 60, top: 640 - 96 * s - k * 90, width: 96 * s, height: 96 * s }}>
          <Img src={kitFile("world/truck_back.png")} style={{ width: "100%", height: "100%", imageRendering: "pixelated" }} />
          <Glow x={11 * s} y={78 * s} r={34 * s} color="rgba(255,40,30,0.95)" />
          <Glow x={85 * s} y={78 * s} r={34 * s} color="rgba(255,40,30,0.95)" />
        </div>
        <Px src="barrier_arm" x={136 * 5 - 136} y={122 * 5 - 220} s={5} style={{ transformOrigin: "0 50%" }} />
        <Glow x={136 * 5 - 136 + 18} y={110 * 5 - 220} r={70} color="rgba(255,40,30,0.9)" o={Math.floor(f / 6) % 2 ? 1 : 0.3} />
        <Rain f={f} w={1008} h={780} n={110} seed="leave" />
        <div style={{ position: "absolute", left: 40, top: 40, background: "#E8322B", border: `7px solid ${INK}`, boxShadow: `8px 8px 0 ${INK}`, padding: "12px 20px", fontFamily: pixel, fontSize: 34, color: "#fff", transform: `scale(${pop(f, 4, 10)}) rotate(-3deg)` }}>
          ВЪЕЗД ЗАПРЕЩЁН
        </div>
      </Frame>
      <Frame x={36} y={846} w={1008} h={444} bg="#B8261E">
        <Px src="cab_window" x={0} y={-60} s={5} style={{ transformOrigin: "0 0" }} />
        <Px src={blink ? "driver_blink" : "driver_angry"} x={330} y={50} s={4.5} style={{ transform: `translateX(${Math.round(Math.sin(f * 2.2) * 2) * 3}px)` }} />
        <Rain f={f} w={1008} h={444} n={40} seed="cab2" color="rgba(170,200,255,0.4)" />
        <PixText x={40} y={370} size={24} color="#fff" style={{ textShadow: `3px 3px 0 ${INK}` }}>
          «ДА ЧТО Ж ТАКОЕ…»
        </PixText>
      </Frame>
    </>
  );
};

export const PAGES: Record<string, React.FC<PageProps>> = { night: PageNight, office: PageOffice, gate: PageGate, evidence: PageEvidence, leave: PageLeave };

// ---------- карточки для ведущего (host): «Груз спасён» и финальная плашка

export const SavedCard: React.FC<{ f: number }> = ({ f }) => (
  <div style={{ position: "absolute", left: 560, top: 470, width: 470, transform: `rotate(4deg) scale(${pop(f, 6, 10)})` }}>
    <Frame x={0} y={0} w={470} h={330} bg="#D7F5E3">
      <Px src="lena_smile" x={20} y={20} s={3.5} />
      <div style={{ position: "absolute", left: 260, top: 40, width: 180, fontFamily: display, fontSize: 34, color: "#1E7A47", lineHeight: 1.1 }}>
        ГРУЗ
        <br />
        СПАСЁН
      </div>
      <div style={{ position: "absolute", left: 300, top: 180 }}>
        <Check ok size={90} />
      </div>
    </Frame>
  </div>
);

export const CtaCard: React.FC<{ f: number; accent: string; pressAt: number; label?: string; brand?: boolean }> = ({ f, accent, pressAt, label = "ПРОВЕРИТЬ ПЕРЕВОЗЧИКА БЕСПЛАТНО", brand = true }) => {
  const press = f >= pressAt && f < pressAt + 6 ? 0.94 : 1;
  return (
    <div style={{ position: "absolute", left: 60, top: 470, width: 960, transform: `scale(${pop(f, 4, 12)})` }}>
      <Frame x={0} y={0} w={960} h={brand ? 440 : 400} bg="#fff">
        {brand ? (
          // фирменный знак ОТК (public/ui/otk-logo.png — щит + «Объединенная технологическая компания»)
          <>
            <Img src={kitFile("ui/otk-logo.png")} style={{ position: "absolute", left: 34, top: 30, width: 560 }} />
            <div style={{ position: "absolute", left: 34, top: 188, fontFamily: display, fontSize: 76, color: INK }}>otk.su</div>
            <div style={{ position: "absolute", right: 40, top: 212, fontFamily: text, fontWeight: 700, fontSize: 32, color: "#444" }}>Telegram @otk5757</div>
          </>
        ) : (
          <>
            <div style={{ position: "absolute", left: 30, top: 34, width: 190, height: 190, background: accent, border: `7px solid ${INK}`, display: "flex", alignItems: "center", justifyContent: "center", fontFamily: display, fontSize: 58, color: "#fff" }}>
              ОТК
            </div>
            <div style={{ position: "absolute", left: 250, top: 30, fontFamily: display, fontSize: 92, color: INK }}>otk.su</div>
            <div style={{ position: "absolute", left: 254, top: 140, fontFamily: text, fontWeight: 700, fontSize: 32, color: "#444" }}>Telegram @otk5757</div>
          </>
        )}
        <div
          style={{
            position: "absolute",
            left: 30,
            bottom: 24,
            right: 30,
            padding: "16px 0",
            textAlign: "center",
            background: accent,
            color: "#fff",
            border: `6px solid ${INK}`,
            boxShadow: press < 1 ? `2px 2px 0 ${INK}` : `8px 8px 0 ${INK}`,
            fontFamily: display,
            fontSize: 38,
            transform: `scale(${press * (1 + 0.025 * Math.sin(f / 4))})`,
          }}
        >
          {label}
        </div>
      </Frame>
    </div>
  );
};
