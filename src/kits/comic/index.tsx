import React, { useContext } from "react";
import { AbsoluteFill, Img, interpolate, random, Sequence, useCurrentFrame, useVideoConfig } from "remotion";
import { Audio } from "@remotion/media";
import { SceneCues } from "@/sandbox/scene-context";
import { kitFile } from "./assets";
import { Backdrop, Boom, Bubble, Chapter, clamp, display, ease, INK, Narration, Panel, PAPER, Poof, pop, text } from "./comic";
import { Brows, eyesAt, Eyes, HEAD_DX, Look, Mikhail, Mouth, mouthAt, Who, Word } from "./Mikhail";
import { BODY_H, BODY_W, HEAD_OFF, mixPose, Pose, POSES } from "./Body";
import { Cam, CtaCard, Frame, Glow, PAGES, pixel, PixText, Px, Rain, SavedCard } from "./pages";
import { HeroProps, PAGES2 } from "./pages2";
import { NoirFx, PAGES3 } from "./pages3";
import { PAGES4 } from "./pages4";
import propsJson from "../../../assets/kits/comic/mikhail/props.json";

/**
 * Набор «Комикс ОТК» — перенесён из студии роликов-комиксов (~/Desktop/ОТК - контент фабрика/studio).
 * Сцена собирается из готовых деталей: шаблоны PageScene / HostScene / ComicScene (как в студии) или вручную
 * из Panel, Frame, Px, Narration, Presenter, Boom… Лип-синк и тайминги — по словам озвучки текущей сцены.
 */

const FPS = 30;
const norm = (s: string) => s.toLowerCase().replace(/ё/g, "е");
const clean = (w: string) => w.replace(/^[^0-9a-zа-яё]+|[^0-9a-zа-яё]+$/gi, "");

/** Слова озвучки текущей сцены: {words, raw, wordFrame(prefix), dur} */
export function useSpeech(fallbackText?: string) {
  const cues = useContext(SceneCues);
  // Без озвучки (демо стиля) — тайминги по длине слов, как в студии
  const all = cues.length ? cues.flatMap((c) => c.words) : estimate(fallbackText ?? "");
  const words: Word[] = all.map((w) => ({ w: clean(w.w), s: w.s, e: w.e })).filter((w) => w.w);
  const raw = all.map((w) => w.w).join(" ");
  const dur = words.length ? words[words.length - 1].e : 0;
  const wordFrame = (prefix: string, fallback = 0) => {
    const w = prefix ? words.find((x) => norm(x.w).startsWith(norm(prefix))) : undefined;
    return w ? Math.round(w.s * FPS) : fallback;
  };
  return { words, raw, dur, wordFrame };
}

function estimate(text: string) {
  const out: { w: string; s: number; e: number }[] = [];
  let t = 0.2;
  for (const raw of text.split(/\s+/).filter(Boolean)) {
    const d = 0.1 + clean(raw).length * 0.058;
    out.push({ w: raw, s: t, e: t + d });
    t += d + (/[.!?—:]$/.test(raw) ? 0.32 : /,$/.test(raw) ? 0.16 : 0.03);
  }
  return out;
}

type PresenterOpts = {
  /** Текст реплики, если у сцены нет озвучки (демо) */
  text?: string;
  who?: Who;
  pose?: string;
  pose2?: string;
  pose2At?: string;
  brows?: Brows;
  hit?: string;
  wink?: boolean;
  look?: Look;
};

/** Состояние ведущего в кадре: рот по слогам, моргание, брови на ключевом слове, жесты, дыхание, кивки. */
export function usePresenter(o: PresenterOpts = {}) {
  const f = useCurrentFrame();
  const { durationInFrames } = useVideoConfig();
  const sp = useSpeech(o.text);
  const who = o.who ?? "hero";
  const t = f / FPS;
  const hitF = sp.wordFrame(o.hit ?? "", Math.round((sp.words[Math.floor(sp.words.length / 2)]?.s ?? 0) * FPS));
  const speaking = t >= 0 && t <= sp.dur;
  let mouth: Mouth = speaking ? mouthAt(sp.words, t) : 0;
  let eyes: Eyes = eyesAt(f, who);
  let brows: Brows = o.brows;
  const sinceHit = f - hitF;
  if (!brows && sinceHit >= 0 && sinceHit < 18) brows = "up";
  let pose: Pose = mixPose(POSES.idle, POSES[o.pose ?? "idle"] ?? POSES.idle, ease(f, 2, 10));
  if (o.pose2 && POSES[o.pose2]) {
    const p2 = sp.wordFrame(o.pose2At ?? "", hitF);
    pose = mixPose(pose, POSES[o.pose2], ease(f, p2 - 4, p2 + 3));
  }
  const beat = sp.words.reduce((a, w) => a + (t >= w.s ? Math.exp(-(t - w.s) * 10) : 0), 0);
  pose = { ...pose, b: { ...pose.b, fore: pose.b.fore - Math.min(1.2, beat) * 6 }, a: { ...pose.a, fore: pose.a.fore + Math.min(1.2, beat) * 3 } };
  const outroAt = durationInFrames - Math.round(2.2 * FPS) + 6;
  const isOutro = !!o.wink && f >= outroAt;
  if (isOutro) {
    eyes = f - outroAt > 6 ? "wink" : "open";
    mouth = f - outroAt > 6 ? 1 : 0;
    pose = mixPose(pose, POSES.thumbs, ease(f, outroAt, outroAt + 6));
  }
  const look: Look = isOutro ? "plain" : (o.look ?? "plain");
  const breathe = Math.round(Math.sin(f / 20) * 1.5);
  const nod = Math.min(1.4, beat) * 5;
  return { f, t, mouth, eyes, brows, pose, look, breathe, nod, isOutro, outroAt, sinceHit, hitF, who, speech: sp };
}

/** Ведущий (пиксельный герой или Михаил) с телом, жестами и лип-синком — одной строкой. */
export const Presenter: React.FC<PresenterOpts & { scale?: number; noBody?: boolean; flip?: boolean; quiet?: boolean }> = (p) => {
  const m = usePresenter(p);
  return (
    <div style={{ transform: `${p.flip ? "scaleX(-1)" : ""} translateY(${m.nod * 0.4 + m.breathe}px)`, transformOrigin: "50% 100%" }}>
      <Mikhail who={m.who} scale={p.scale ?? 2} look={m.look} mouth={p.quiet ? 0 : m.mouth} eyes={m.eyes} brows={m.brows} body={p.noBody ? undefined : { pose: m.pose, breathe: m.breathe }} />
    </div>
  );
};

/** Звук из набора на кадре at (относительно начала сцены). */
// Модель иногда придумывает имя звука (например «pop» — это хелпер Kit.pop, не звук). Неизвестный звук
// не должен ронять сборку MP4 (404 на файл) — похожие подменяем, остальные молча пропускаем.
const SFX_ALIAS: Record<string, SfxName> = { pop: "poof", click: "blip", ding: "coin", swoosh: "whoosh", whoosh2: "whoosh", stamp2: "stamp", typing: "type", phone: "ring", alarm: "buzz", hit: "dmg", error: "buzz", success: "levelup", page: "pageturn" };
export const sfxName = (name: string): SfxName | null =>
  (SFX as readonly string[]).includes(name) ? (name as SfxName) : (SFX_ALIAS[name] ?? null);

export const Sfx: React.FC<{ name: SfxName; at: number; volume?: number }> = ({ name, at, volume = 0.25 }) => {
  const n = sfxName(String(name));
  if (!n) return null;
  return (
    <Sequence from={Math.max(0, Math.round(at))} premountFor={30}>
      <Audio src={kitFile(`sfx/${n}.wav`)} volume={Math.min(0.45, volume)} />
    </Sequence>
  );
};

export const SFX = [
  "beam", "blip", "buzz", "charge", "choir", "coin", "dial", "dmg", "drone_hit", "gameover", "glitch", "heartbeat", "levelup",
  "pageturn", "paper", "poof", "record", "rewind", "ring", "ringback", "scan", "shatter", "shock", "stamp", "static", "ticks",
  "type", "vibrate", "victory", "whoosh",
] as const;
export type SfxName = (typeof SFX)[number];

/** Звуки страниц из студии (по ключевым словам). */
function pageSfx(page: string, hitF: number, w: (p: string) => number): [number, SfxName, number][] {
  const out: [number, SfxName, number][] = [];
  switch (page) {
    case "night": out.push([0, "shatter", 0.35], [9, "shatter", 0.2], [hitF, "coin", 0.2]); break;
    case "office": out.push([w("пять"), "blip", 0.2], [w("цена"), "coin", 0.18], [w("документы"), "levelup", 0.2]); break;
    case "gate": out.push([w("проверяем") - 10, "vibrate", 0.25], [hitF, "dmg", 0.3]); break;
    case "evidence": out.push([w("другим"), "dmg", 0.25]); break;
    case "leave": out.push([4, "shock", 0.2], [w("мошенник"), "rewind", 0.25]); break;
    case "hook": out.push([2, "shock", 0.25], [hitF - 8, "whoosh", 0.25], [hitF + 4, "stamp", 0.4]); break;
    case "chat": out.push([6, "blip", 0.22], [22, "blip", 0.22]); break;
    case "deal": out.push([4, "type", 0.3], [hitF, "stamp", 0.35]); break;
    case "check": out.push([2, "blip", 0.18], [8, "blip", 0.18], [hitF, "dmg", 0.25]); break;
    case "call": out.push([0, "ring", 0.2], [hitF - 4, "shock", 0.25]); break;
    case "villain": out.push([2, "type", 0.3], [14, "stamp", 0.2], [22, "stamp", 0.2], [30, "stamp", 0.2]); break;
    case "calm": out.push([10, "blip", 0.15], [18, "blip", 0.15], [26, "blip", 0.15], [hitF, "levelup", 0.22]); break;
    case "nhook": out.push([0, "drone_hit", 0.35], [4, "buzz", 0.3], [hitF, "glitch", 0.3]); break;
    case "nfile": out.push([2, "paper", 0.3], [hitF, "stamp", 0.3]); break;
    case "nnumber": out.push([w("новый") - 4, "glitch", 0.2], [hitF + 8, "heartbeat", 0.4]); break;
    case "ncall1": out.push([0, "dial", 0.25]); break;
    case "ncall2": out.push([0, "ringback", 0.25], [hitF, "heartbeat", 0.45]); break;
    case "nmask": out.push([hitF, "drone_hit", 0.4]); break;
    case "nverdict": out.push([2, "paper", 0.25], [hitF, "levelup", 0.18]); break;
  }
  return out;
}

/** Перелистывание страницы при входе в сцену (вместо перехода между сценами). */
const PageIn: React.FC<{ children: React.ReactNode; first?: boolean }> = ({ children, first }) => {
  const f = useCurrentFrame();
  if (first) return <AbsoluteFill>{children}</AbsoluteFill>;
  const k = ease(f, 0, 14);
  return (
    <AbsoluteFill style={{ background: INK, perspective: 2400 }}>
      <AbsoluteFill style={{ transform: `rotateY(${(1 - k) * -78}deg)`, transformOrigin: "0% 50%", boxShadow: k < 1 ? `0 0 80px rgba(0,0,0,${0.6 * (1 - k)})` : "none" }}>
        {children}
      </AbsoluteFill>
    </AbsoluteFill>
  );
};

type SceneOpts = PresenterOpts & {
  /** Текст на экране (по умолчанию — слова озвучки) */
  hit: string;
  accent?: string;
  boom?: string;
  boomX?: number;
  boomY?: number;
  /** Первая сцена ролика — без перелистывания */
  first?: boolean;
  /** Без автоматических звуков */
  noSfx?: boolean;
};

const Halftone: React.FC<{ color: string }> = ({ color }) => (
  <div style={{ position: "absolute", inset: 0, background: color, backgroundImage: "radial-gradient(circle, rgba(0,0,0,0.13) 4px, transparent 4.6px)", backgroundSize: "24px 24px" }} />
);

const SceneSfx: React.FC<{ o: SceneOpts; page?: string; hitF: number; w: (p: string) => number; mood?: "noir" }> = ({ o, page, hitF, w, mood }) => {
  if (o.noSfx) return null;
  const list: [number, SfxName, number][] = [];
  if (!o.first) list.push([0, mood === "noir" ? "pageturn" : "whoosh", 0.22]);
  if (o.boom) list.push([hitF, "stamp", 0.4]);
  if (page) list.push(...pageSfx(page, hitF, w));
  return (
    <>
      {list.map(([at, name, v], i) => (
        <Sfx key={i} name={name} at={at} volume={v} />
      ))}
    </>
  );
};

/** Страница комикса с пиксельным миром (night, office, gate, evidence, leave): внизу плашка рассказчика и окошко с ведущим. */
export const PageScene: React.FC<SceneOpts & { page: keyof typeof PAGES | string }> = (o) => {
  const m = usePresenter(o);
  const f = m.f;
  const accent = o.accent ?? "#E8322B";
  const Page = PAGES[o.page];
  const at = (p: string) => m.speech.wordFrame(p, m.hitF);
  const shake = m.sinceHit >= 0 && m.sinceHit < 8 && o.boom ? (random(`sh${f}`) - 0.5) * 22 * (1 - m.sinceHit / 8) : 0;
  const INS = 1.75;
  return (
    <PageIn first={o.first}>
      <AbsoluteFill style={{ background: "#F3EBD8", transform: `translate(${shake}px, ${shake * 0.5}px)` }}>
        <div style={{ position: "absolute", inset: 0, backgroundImage: "radial-gradient(circle, rgba(0,0,0,0.07) 3px, transparent 3.5px)", backgroundSize: "20px 20px" }} />
        {Page && <Page f={f} at={at} hitF={m.hitF} accent={accent} />}
        <Narration words={m.speech.words} raw={m.speech.raw} t={m.t} accent={accent === "#2B3A7A" || accent === "#1F2A55" ? "#E8322B" : accent} hit={o.hit} x={36} y={1330} w={520} h={548} />
        <Frame x={590} y={1360} w={454} h={518} bg={accent}>
          <Halftone color={accent} />
        </Frame>
        <div style={{ position: "absolute", left: 590 + 9, top: 1250, width: 436, height: 619, overflow: "hidden" }}>
          <div style={{ position: "absolute", left: 218 - (HEAD_OFF.x + HEAD_DX[m.who] + 100) * INS, top: m.breathe + m.nod * 0.5 }}>
            <Mikhail who={m.who} scale={INS} look={m.look} mouth={m.mouth} eyes={m.eyes} brows={m.brows} body={{ pose: m.pose, breathe: m.breathe }} />
          </div>
        </div>
        {o.boom && <Boom label={o.boom} f={f} at={m.hitF} color="#E8322B" x={o.boomX ?? 560} y={o.boomY ?? (o.page === "night" ? 980 : 640)} size={o.boom.length > 7 ? 0.95 : 0.85} />}
      </AbsoluteFill>
      <SceneSfx o={o} page={o.page} hitF={m.hitF} w={at} />
    </PageIn>
  );
};

const PROPS = propsJson as unknown as Record<string, [number, number, number, number]>;

/** Ведущий во весь рост на ярком фоне с лучами, текст — в пузыре. cta — финальная карточка ОТК с кнопкой. */
export const HostScene: React.FC<SceneOpts & { cta?: boolean | string; saved?: boolean }> = (o) => {
  const m = usePresenter(o);
  const f = m.f;
  const accent = o.accent ?? "#E8322B";
  const S = o.cta ? 2.15 : 2.8;
  const MX = (1080 - BODY_W * S) / 2;
  const MY = 1920 - BODY_H * S + 30;
  const HEAD_CX = MX + (HEAD_OFF.x + HEAD_DX[m.who] + 103) * S;
  const HEAD_CY = MY + 120 * S;
  const punch = m.sinceHit >= 0 ? 1 + 0.05 * Math.exp(-m.sinceHit / 4) : 1;
  const shake = m.sinceHit >= 0 && m.sinceHit < 8 && o.boom ? (random(`hs${f}`) - 0.5) * 24 * (1 - m.sinceHit / 8) : 0;
  const appear = interpolate(f, [6, 10, 14], [0.9, 1.05, 1], clamp);
  const tilt = Math.sin(f / 19) * 1.2;
  return (
    <PageIn first={o.first}>
      <AbsoluteFill style={{ transform: `translate(${shake}px, ${shake * 0.5}px)` }}>
        <Backdrop color={accent} frame={f} cx={HEAD_CX} cy={HEAD_CY} />
        {o.saved && <SavedCard f={f} />}
        {o.cta && <CtaCard f={f} accent={accent} pressAt={m.hitF} label={typeof o.cta === "string" ? o.cta : undefined} />}
        <div style={{ position: "absolute", left: MX, top: MY + m.nod, transform: `rotate(${tilt}deg) scale(${appear * punch})`, transformOrigin: "50% 100%", filter: `drop-shadow(16px 16px 0 ${INK})` }}>
          <Mikhail who={m.who} scale={S} look={m.look} mouth={m.mouth} eyes={m.eyes} brows={m.brows} body={{ pose: m.pose, breathe: m.breathe }} />
        </div>
        {m.isOutro &&
          (() => {
            const [x, y, w, h] = PROPS.shades;
            const k = ease(f, m.outroAt, m.outroAt + 14);
            return (
              <Img
                src={kitFile("mikhail/prop_shades.png")}
                style={{ position: "absolute", left: MX + (HEAD_OFF.x + HEAD_DX[m.who] + x) * S + k * 160, top: MY + y * S - k * 900, width: w * S, height: h * S, imageRendering: "pixelated", transform: `rotate(${k * 50}deg)` }}
              />
            );
          })()}
        <Bubble words={m.speech.words} raw={m.speech.raw} t={m.t} accent={accent} hit={o.hit} />
        {o.boom && <Boom label={o.boom} f={f} at={m.hitF} color="#E8322B" x={o.boomX ?? 300} y={o.boomY ?? 620} size={0.85} />}
        <Poof f={f - 6} cx={HEAD_CX} cy={HEAD_CY} />
      </AbsoluteFill>
      <SceneSfx o={o} hitF={m.hitF} w={(p) => m.speech.wordFrame(p, m.hitF)} />
      {o.cta ? <Sfx name="levelup" at={m.hitF} volume={0.25} /> : null}
    </PageIn>
  );
};

/** Целая страница-история: плашка рассказчика сверху, ведущий играет в панелях. page — из готовых страниц студии. */
export const ComicScene: React.FC<SceneOpts & { page: string; mood?: "noir" }> = (o) => {
  const m = usePresenter(o);
  const f = m.f;
  const accent = o.accent ?? "#E8322B";
  const Page = PAGES2[o.page] ?? PAGES3[o.page] ?? PAGES4[o.page];
  const noir = o.mood === "noir" || o.page.startsWith("n");
  const at = (p: string) => m.speech.wordFrame(p, m.hitF);
  const shake = m.sinceHit >= 0 && m.sinceHit < 8 && o.boom ? (random(`cs${f}`) - 0.5) * 22 * (1 - m.sinceHit / 8) : 0;
  const Hero: React.FC<HeroProps> = (p) => {
    const pose = p.pose ? mixPose(POSES.idle, POSES[p.pose], ease(f, (p.poseAt ?? 0) - 6, p.poseAt ?? 6)) : m.pose;
    return (
      <div style={{ transform: `${p.flip ? "scaleX(-1)" : ""} translateY(${m.nod * 0.4}px)`, transformOrigin: "50% 100%" }}>
        <Mikhail who={m.who} scale={p.scale} look={p.look ?? m.look} mouth={p.quiet ? 0 : (p.mouth ?? m.mouth)} eyes={p.eyes ?? m.eyes} brows={p.brows ?? m.brows} body={p.noBody ? undefined : { pose, breathe: m.breathe }} />
      </div>
    );
  };
  return (
    <PageIn first={o.first}>
      <AbsoluteFill style={{ background: noir ? "#14151C" : "#F3EBD8", transform: `translate(${shake}px, ${shake * 0.5}px)` }}>
        <div style={{ position: "absolute", inset: 0, backgroundImage: `radial-gradient(circle, ${noir ? "rgba(255,255,255,0.04)" : "rgba(0,0,0,0.07)"} 3px, transparent 3.5px)`, backgroundSize: "20px 20px" }} />
        {Page && <Page f={f} at={at} hitF={m.hitF} accent={accent} Hero={Hero} m={m} />}
        <Narration words={m.speech.words} raw={m.speech.raw} t={m.t} accent="#E8322B" hit={o.hit} x={36} y={36} w={1008} h={250} />
        {o.boom && <Boom label={o.boom} f={f} at={m.hitF} color="#E8322B" x={o.boomX ?? 560} y={o.boomY ?? 720} size={o.boom.length > 7 ? 0.95 : 0.85} />}
        {noir && <NoirFx f={f} seed={o.page} />}
      </AbsoluteFill>
      <SceneSfx o={o} page={o.page} hitF={m.hitF} w={at} mood={noir ? "noir" : undefined} />
    </PageIn>
  );
};

/** Своя страница: фон-бумага + плашка рассказчика сверху (как ComicScene), а содержимое — ваше (children получает f и at). */
export const CustomPage: React.FC<SceneOpts & { children: (p: { f: number; at: (w: string) => number; hitF: number; m: ReturnType<typeof usePresenter> }) => React.ReactNode; narration?: "top" | "none" }> = (o) => {
  const m = usePresenter(o);
  const at = (p: string) => m.speech.wordFrame(p, m.hitF);
  return (
    <PageIn first={o.first}>
      <AbsoluteFill style={{ background: "#F3EBD8" }}>
        <div style={{ position: "absolute", inset: 0, backgroundImage: "radial-gradient(circle, rgba(0,0,0,0.07) 3px, transparent 3.5px)", backgroundSize: "20px 20px" }} />
        {o.children({ f: m.f, at, hitF: m.hitF, m })}
        {o.narration !== "none" && <Narration words={m.speech.words} raw={m.speech.raw} t={m.t} accent={o.accent ?? "#E8322B"} hit={o.hit} x={36} y={36} w={1008} h={250} />}
        {o.boom && <Boom label={o.boom} f={m.f} at={m.hitF} color="#E8322B" x={o.boomX ?? 560} y={o.boomY ?? 720} size={0.85} />}
      </AbsoluteFill>
      <SceneSfx o={o} hitF={m.hitF} w={at} />
    </PageIn>
  );
};

/** Пиксельный спрайт мира по имени (world/*.png), s — масштаб пикселя. */
export const Sprite = Px;

export const KIT_PAGES = {
  page: Object.keys(PAGES),
  comic: [...Object.keys(PAGES2), ...Object.keys(PAGES3), ...Object.keys(PAGES4)],
};

/** Всё, что видит код сцены как Kit.* */
export const Kit = {
  PageScene, HostScene, ComicScene, CustomPage, Presenter, Sfx, Sprite,
  Panel, Frame, Cam, Rain, Glow, PixText, Chapter, Narration, Bubble, Boom, Poof, Backdrop, Halftone, CtaCard, SavedCard, Mikhail,
  usePresenter, useSpeech, pop, ease, clamp, INK, PAPER, fonts: { display, text, pixel }, POSES: Object.keys(POSES), PAGES: KIT_PAGES, SFX, file: kitFile,
};
