import React from "react";
import { Img, random} from "remotion";
import { kitFile } from "./assets";
import props from "../../../assets/kits/comic/mikhail/props.json";
import { BODY_H, BODY_W, BodyBack, BodyFront, HEAD_OFF, Outfit, Pose } from "./Body";

/**
 * Пиксельный Михаил: голова 200×230 + накладки (рот, глаза, брови, образ) — все из art/build_*.py.
 * Рот считается по таймингам слов (lip-sync по слогам), моргание — само.
 */

export const SPRITE_W = 200;
export const SPRITE_H = 230;

export type Look = "plain" | "detective" | "guard" | "visor" | "crown" | "shades";
export type Brows = "angry" | "up" | undefined;
export type Mouth = 0 | 1 | 2 | 3 | "O";
export type Eyes = "open" | "half" | "closed" | "wink";
export type Word = { w: string; s: number; e: number };

const PROPS = props as unknown as Record<string, [number, number, number, number]>;
const LOOK_PROPS: Record<Look, string[]> = {
  plain: [],
  detective: ["detective"],
  guard: ["guard"],
  visor: ["visor"],
  crown: ["crown"],
  shades: ["shades"],
};

const px: React.CSSProperties = { position: "absolute", imageRendering: "pixelated" };

/** Чей спрайт: mikhail — CEO из фото, hero — нарисованный герой-рассказчик (art/build_hero.py). Сетка у обоих 200×230. */
export type Who = "mikhail" | "hero";
const OUTFIT_OF: Record<Who, Outfit> = { mikhail: "suit", hero: "bomber" };
/** сдвиг головы с шеей по x, чтобы шея стояла по центру воротника (центр тела — x 228; шея героя в спрайте правее, чем у Михаила) */
export const HEAD_DX: Record<Who, number> = { mikhail: -1, hero: -16 };

const Layer: React.FC<{ name: string; scale: number; who: Who }> = ({ name, scale, who }) => (
  <Img src={kitFile(`${who}/${name}.png`)} style={{ ...px, left: 0, top: 0, width: SPRITE_W * scale, height: SPRITE_H * scale }} />
);

export const Mikhail: React.FC<{
  scale: number;
  look: Look;
  mouth: Mouth;
  eyes: Eyes;
  brows?: Brows;
  /** сдвиг лупы (детектив) в пикселях спрайта */
  magnifier?: { x: number; y: number; rot: number };
  /** тело с руками; без него — только голова (как раньше) */
  body?: { pose: Pose; breathe: number };
  who?: Who;
}> = ({ scale, look, mouth, eyes, brows, magnifier, body, who = "mikhail" }) => {
  const mouthLayer = mouth === "O" ? "mouthO" : mouth ? `mouth${mouth}` : null;
  const eyesLayer = eyes === "open" ? null : eyes === "half" ? "eyes_half" : eyes === "closed" ? "eyes_closed" : "wink";
  const head = (
    <div style={{ position: "relative", width: SPRITE_W * scale, height: SPRITE_H * scale }}>
      <Layer name="head" scale={scale} who={who} />
      {mouthLayer && <Layer name={mouthLayer} scale={scale} who={who} />}
      {brows && <Layer name={brows === "up" ? "brows_up" : "brows_angry"} scale={scale} who={who} />}
      {/* в очках/визоре глаза не видны — веки поверх не нужны, кроме подмигивания до того, как надел очки */}
      {eyesLayer && look !== "visor" && look !== "shades" && <Layer name={eyesLayer} scale={scale} who={who} />}
      {LOOK_PROPS[look].map((p) => {
        const [x, y, w, h] = PROPS[p];
        const m = p === "magnifier" && magnifier ? magnifier : { x: 0, y: 0, rot: 0 };
        return (
          <Img
            key={p}
            src={kitFile(`mikhail/prop_${p}.png`)}
            style={{
              ...px,
              left: (x + m.x) * scale,
              top: (y + m.y) * scale,
              width: w * scale,
              height: h * scale,
              transform: `rotate(${m.rot}deg)`,
              transformOrigin: "50% 90%",
            }}
          />
        );
      })}
    </div>
  );
  if (!body) return head;
  return (
    <div style={{ position: "relative", width: BODY_W * scale, height: BODY_H * scale }}>
      <BodyBack scale={scale} breathe={body.breathe} pose={body.pose} outfit={OUTFIT_OF[who]} />
      <Img src={kitFile(`${who}/neck.png`)} style={{ ...px, left: (HEAD_OFF.x + HEAD_DX[who]) * scale, top: (HEAD_OFF.y + 220 + body.breathe * 0.5) * scale, width: SPRITE_W * scale, height: 50 * scale }} />
      <div style={{ position: "absolute", left: (HEAD_OFF.x + HEAD_DX[who]) * scale, top: (HEAD_OFF.y + body.breathe * 0.5) * scale }}>{head}</div>
      <BodyFront scale={scale} breathe={body.breathe} pose={body.pose} outfit={OUTFIT_OF[who]} />
    </div>
  );
};

const VOWELS = "аеёиоуыэюяaeiouy";
const BIG = "аоуяю";

/** Рот в момент t (секунды от начала реплики): каждый слог — открытие, ширина зависит от гласной. */
export function mouthAt(words: Word[], t: number): Mouth {
  const w = words.find((x) => t >= x.s && t < x.e);
  if (!w) return 0;
  const vs = [...w.w.toLowerCase()].filter((c) => VOWELS.includes(c));
  const n = Math.max(1, vs.length);
  const ph = ((t - w.s) / Math.max(0.05, w.e - w.s)) * n;
  const k = Math.min(n - 1, Math.floor(ph));
  const open = Math.sin(Math.PI * (ph - k));
  const v = vs[k] ?? "а";
  const max = BIG.includes(v) ? 3 : v === "и" || v === "ы" ? 1 : 2;
  if (open < 0.25) return k === 0 && ph < 0.25 ? 0 : 1;
  if (open < 0.6) return Math.min(max, 2) as Mouth;
  return max as Mouth;
}

/** Моргание: раз в 2,5–4,5 с, 4 кадра (полу → закрыт → закрыт → полу). */
export function eyesAt(frame: number, seed: string): Eyes {
  let t = 20;
  for (let i = 0; i < 60; i++) {
    const next = t + 75 + Math.floor(random(`${seed}-blink-${i}`) * 60);
    if (frame >= t && frame < t + 4) return frame - t === 0 || frame - t === 3 ? "half" : "closed";
    if (frame < t) break;
    t = next;
  }
  return "open";
}
