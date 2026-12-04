import React, { useLayoutEffect, useRef } from "react";

/**
 * Тело и руки Михаила — пиксель-арт, который рисуется каждый кадр на маленьком холсте (сетка спрайта)
 * и увеличивается без сглаживания. Руки — риг: плечо → локоть → кисть, жест = углы + вид кисти.
 * После рисования холст «пикселизуется»: альфа в 0/1, цвета — к палитре, снаружи — тёмная обводка 1 px.
 */

export const BODY_W = 460;
export const BODY_H = 460;
/** поля холста слева (чтобы поднятая рука не обрезалась) и сдвиг пиджака вниз (видна шея) */
const MX = 60;
const DY = 34;
/** где лежит голова (спрайт 200×230) в координатах тела */
export const HEAD_OFF = { x: 82 + MX, y: 0 };

const INK = "#141014";
const C = {
  suit: "#2C3754",
  suitD: "#1C2336",
  suitL: "#43507A",
  shirt: "#F1F1F4",
  shirtD: "#C3C7D3",
  tie: "#D8322A",
  tieD: "#9E1F1A",
  skin: "#E7AE88",
  skinD: "#C1825F",
  skinL: "#F7CDAA",
  metal: "#B9BDC8",
  glass: "#9ED8F0",
  wood: "#7A4A26",
  phone: "#22242C",
  screen: "#5CC8FF",
  ink: INK,
};
// одежда: у Михаила — костюм, у героя-рассказчика — красный бомбер поверх белой футболки
export type Outfit = "suit" | "bomber";
const OUTFITS: Record<Outfit, { suit: string; suitD: string; suitL: string }> = {
  suit: { suit: C.suit, suitD: C.suitD, suitL: C.suitL },
  bomber: { suit: "#C8322A", suitD: "#8C1D16", suitL: "#E5584C" },
};
let O = OUTFITS.suit;
const PALETTE = [...Object.values(C), ...Object.values(OUTFITS.bomber), "#6E1611", "#9AA0AC"].map((h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)]);

export type Hand = "open" | "fist" | "point" | "thumb" | "three" | "magnifier" | "phone";
/** угол плеча и предплечья в градусах экрана (0 → вправо, 90 → вниз), вид кисти */
export type ArmPose = { up: number; fore: number; hand: Hand };
export type Pose = { a: ArmPose; b: ArmPose; shoulders?: number };

// a — рука слева на экране, b — справа
export const POSES: Record<string, Pose> = {
  idle: { a: { up: 100, fore: 96, hand: "fist" }, b: { up: 80, fore: 84, hand: "fist" } },
  stop: { a: { up: 100, fore: 96, hand: "fist" }, b: { up: 62, fore: -98, hand: "open" } },
  point: { a: { up: 100, fore: 96, hand: "fist" }, b: { up: -32, fore: -52, hand: "point" } },
  shrug: { a: { up: 128, fore: 196, hand: "open" }, b: { up: 52, fore: -16, hand: "open" }, shoulders: -6 },
  three: { a: { up: 100, fore: 96, hand: "fist" }, b: { up: 66, fore: -104, hand: "three" } },
  thumbs: { a: { up: 100, fore: 96, hand: "fist" }, b: { up: 64, fore: -112, hand: "thumb" } },
  cross: { a: { up: 104, fore: 4, hand: "fist" }, b: { up: 76, fore: 178, hand: "fist" } },
  magnifier: { a: { up: 100, fore: 96, hand: "fist" }, b: { up: 64, fore: -112, hand: "magnifier" } },
  phone: { a: { up: 112, fore: -24, hand: "phone" }, b: { up: 80, fore: 84, hand: "fist" } },
  wave: { a: { up: 100, fore: 96, hand: "fist" }, b: { up: 40, fore: -78, hand: "open" } },
};

const SH_A = { x: 64, y: 262 + DY };
const SH_B = { x: 276, y: 262 + DY };
const UP = 78;
const FORE = 70;
const rad = (d: number) => (d * Math.PI) / 180;

function lerpAngle(a: number, b: number, t: number) {
  const d = ((b - a + 540) % 360) - 180;
  return a + d * t;
}

export function mixPose(p: Pose, q: Pose, t: number): Pose {
  const arm = (x: ArmPose, y: ArmPose): ArmPose => ({
    up: lerpAngle(x.up, y.up, t),
    fore: lerpAngle(x.fore, y.fore, t),
    hand: t < 0.5 ? x.hand : y.hand,
  });
  return { a: arm(p.a, q.a), b: arm(p.b, q.b), shoulders: (p.shoulders ?? 0) * (1 - t) + (q.shoulders ?? 0) * t };
}

type Ctx = CanvasRenderingContext2D;

function capsule(ctx: Ctx, x1: number, y1: number, x2: number, y2: number, r: number, color: string) {
  ctx.strokeStyle = color;
  ctx.lineCap = "round";
  ctx.lineWidth = r * 2;
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();
}

function poly(ctx: Ctx, pts: number[][], color: string) {
  ctx.fillStyle = color;
  ctx.beginPath();
  pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  ctx.closePath();
  ctx.fill();
}

function ellipse(ctx: Ctx, x: number, y: number, rx: number, ry: number, color: string, rot = 0) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.ellipse(x, y, Math.max(0.5, rx), Math.max(0.5, ry), rot, 0, Math.PI * 2);
  ctx.fill();
}

/** Фигура с обводкой: сначала то же самое толще тёмным, потом цветом. */
function inked(draw: (grow: number, col: (c: string) => string) => void) {
  draw(2, () => INK);
  draw(0, (c) => c);
}

function drawTorso(ctx: Ctx, breathe: number, sh: number) {
  const y = (v: number) => v + breathe + DY;
  inked((g, col) => {
    poly(
      ctx,
      [
        [126 - g, y(208) - g],
        [70, y(240 + sh) - g],
        [36 - g, y(262 + sh)],
        [18 - g, BODY_H + 4],
        [322 + g, BODY_H + 4],
        [304 + g, y(262 + sh)],
        [270, y(240 + sh) - g],
        [212 + g, y(208) - g],
      ],
      col(O.suit),
    );
  });
  // тень справа и блик на левом плече
  poly(ctx, [[250, y(250 + sh)], [304, y(262 + sh)], [322, BODY_H], [262, BODY_H]], O.suitD);
  poly(ctx, [[60, y(250 + sh)], [96, y(240 + sh)], [86, y(300)], [44, y(320)]], O.suitL);
}

/** Рубашка, галстук и лацканы — поверх шеи. */
function drawFront(ctx: Ctx, breathe: number) {
  const y = (v: number) => v + breathe + DY;
  inked((g, col) => poly(ctx, [[132 - g, y(212) - g], [204 + g, y(212) - g], [190 + g, y(300)], [168, y(330) + g], [146 - g, y(300)]], col(C.shirt)));
  poly(ctx, [[136, y(216)], [150, y(216)], [168, y(250)], [154, y(262)]], C.shirtD);
  // воротник
  inked((g, col) => poly(ctx, [[130 - g, y(206) - g], [168, y(236) + g], [150, y(250) + g], [124 - g, y(226)]], col(C.shirt)));
  inked((g, col) => poly(ctx, [[206 + g, y(206) - g], [168, y(236) + g], [186, y(250) + g], [212 + g, y(226)]], col(C.shirt)));
  // галстук
  inked((g, col) => poly(ctx, [[160 - g, y(236) - g], [176 + g, y(236) - g], [174 + g, y(250)], [162 - g, y(250)]], col(C.tie)));
  inked((g, col) => poly(ctx, [[162 - g, y(250)], [174 + g, y(250)], [182 + g, y(330)], [168, y(346) + g], [154 - g, y(330)]], col(C.tie)));
  poly(ctx, [[170, y(252)], [174, y(252)], [180, y(330)], [170, y(342)]], C.tieD);
  // лацканы
  inked((g, col) => poly(ctx, [[126 - g, y(210)], [146 + g, y(292)], [160 + g, y(380)], [122 - g, y(300)], [108 - g, y(240)]], col(C.suitD)));
  inked((g, col) => poly(ctx, [[210 + g, y(210)], [190 - g, y(292)], [176 - g, y(380)], [214 + g, y(300)], [228 + g, y(240)]], col(C.suitD)));
  // пуговица и платок в кармане — фирменный красный
  ellipse(ctx, 168, y(398), 5, 5, INK);
  ellipse(ctx, 168, y(398), 3, 3, C.suitL);
  inked((g, col) => poly(ctx, [[232 - g, y(318) - g], [262 + g, y(318) - g], [258 + g, y(328)], [236 - g, y(328)]], col(C.tie)));
}


/** Бомбер нараспашку: белая футболка, красные полы с молнией, тёмный трикотажный воротник. */
function drawFrontBomber(ctx: Ctx, breathe: number) {
  const y = (v: number) => v + breathe + DY;
  inked((g, col) => poly(ctx, [[132 - g, y(212) - g], [204 + g, y(212) - g], [216 + g, BODY_H + 4], [120 - g, BODY_H + 4]], col(C.shirt)));
  poly(ctx, [[150, y(230)], [186, y(230)], [190, y(250)], [146, y(250)]], C.shirtD);
  ctx.strokeStyle = C.shirtD;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.ellipse(168, y(214), 34, 12, 0, 0.1, Math.PI - 0.1);
  ctx.stroke();
  // полы бомбера
  inked((g, col) => poly(ctx, [[124 - g, y(206)], [146 + g, y(226)], [140 + g, BODY_H + 4], [96 - g, BODY_H + 4], [104 - g, y(240)]], col(O.suit)));
  inked((g, col) => poly(ctx, [[212 + g, y(206)], [190 - g, y(226)], [196 - g, BODY_H + 4], [240 + g, BODY_H + 4], [232 + g, y(240)]], col(O.suit)));
  poly(ctx, [[200, y(240)], [232, y(250)], [240, BODY_H], [208, BODY_H]], O.suitD);
  // молния по краю
  for (let v = 232; v < BODY_H - DY; v += 8) {
    poly(ctx, [[141, y(v)], [145, y(v)], [145, y(v + 4)], [141, y(v + 4)]], "#9AA0AC");
    poly(ctx, [[191, y(v)], [195, y(v)], [195, y(v + 4)], [191, y(v + 4)]], "#9AA0AC");
  }
  // трикотажный воротник
  inked((g, col) => poly(ctx, [[118 - g, y(198) - g], [134, y(196) - g], [150 + g, y(222)], [140, y(232) + g], [112 - g, y(212)]], col("#6E1611")));
  inked((g, col) => poly(ctx, [[218 + g, y(198) - g], [202, y(196) - g], [186 - g, y(222)], [196, y(232) + g], [224 + g, y(212)]], col("#6E1611")));
}

function drawHand(ctx: Ctx, x: number, y: number, ang: number, hand: Hand, flip: boolean) {
  // локальная система кисти: ось u — вдоль предплечья, v — поперёк (большой палец со стороны v<0 для правой)
  const ux = Math.cos(rad(ang));
  const uy = Math.sin(rad(ang));
  const s = flip ? -1 : 1;
  const vx = -uy * s;
  const vy = ux * s;
  const P = (u: number, v: number): [number, number] => [x + ux * u + vx * v, y + uy * u + vy * v];
  const finger = (u0: number, v0: number, du: number, dv: number, r: number) => {
    const [ax, ay] = P(u0, v0);
    const [bx, by] = P(u0 + du, v0 + dv);
    capsule(ctx, ax, ay, bx, by, r + 2, INK);
    capsule(ctx, ax, ay, bx, by, r, C.skin);
  };
  const palm = (r: number) => {
    const [cx, cy] = P(10, 0);
    ellipse(ctx, cx, cy, r + 2, r * 0.9 + 2, INK, rad(ang));
    ellipse(ctx, cx, cy, r, r * 0.9, C.skin, rad(ang));
    const [hx, hy] = P(8, -3);
    ellipse(ctx, hx, hy, r * 0.45, r * 0.3, C.skinL, rad(ang));
  };
  // палец «наружу» вдоль кисти и вверх по экрану; для жестов пальцы торчат вдоль предплечья
  switch (hand) {
    case "open":
      palm(14);
      [-10, -3.5, 3.5, 10].forEach((v, i) => finger(18, v, 15 - Math.abs(i - 1.5) * 2, v * 0.25, 3.6));
      finger(6, -12, 6, -10, 3.2);
      break;
    case "point":
      palm(13);
      finger(16, -6, 24, -1, 3.8);
      finger(10, 12, 5, -8, 3);
      break;
    case "thumb":
      palm(13);
      finger(6, -14, -2, -19, 4);
      break;
    case "three":
      palm(13);
      [-8, -1, 6].forEach((v) => finger(18, v, 16, v * 0.3, 3.6));
      finger(12, 11, 3, -6, 3);
      break;
    case "magnifier": {
      palm(13);
      const [ax, ay] = P(10, 0);
      const [bx, by] = P(46, -6);
      capsule(ctx, ax, ay, bx, by, 6, INK);
      capsule(ctx, ax, ay, bx, by, 4, C.wood);
      const [lx, ly] = P(70, -10);
      ellipse(ctx, lx, ly, 26, 26, INK);
      ellipse(ctx, lx, ly, 23, 23, C.metal);
      ellipse(ctx, lx, ly, 18, 18, C.glass);
      ellipse(ctx, lx - 7, ly - 7, 5, 4, C.shirt);
      break;
    }
    case "phone": {
      const [cx, cy] = P(16, 0);
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(rad(ang + 90));
      ctx.fillStyle = INK;
      ctx.fillRect(-18, -34, 36, 60);
      ctx.fillStyle = C.phone;
      ctx.fillRect(-16, -32, 32, 56);
      ctx.fillStyle = C.screen;
      ctx.fillRect(-13, -28, 26, 44);
      ctx.restore();
      palm(12);
      break;
    }
    default:
      palm(13);
      [-6, 0, 6].forEach((v) => {
        const [fx, fy] = P(18, v);
        ellipse(ctx, fx, fy, 3, 3, C.skinD);
      });
  }
}

function drawArm(ctx: Ctx, sh: { x: number; y: number }, arm: ArmPose, flip: boolean, lift: number) {
  const x0 = sh.x;
  const y0 = sh.y + lift;
  const ex = x0 + Math.cos(rad(arm.up)) * UP;
  const ey = y0 + Math.sin(rad(arm.up)) * UP;
  const wx = ex + Math.cos(rad(arm.fore)) * FORE;
  const wy = ey + Math.sin(rad(arm.fore)) * FORE;
  // рукав: обводка → цвет → свет сверху
  capsule(ctx, x0, y0, ex, ey, 24, INK);
  capsule(ctx, ex, ey, wx, wy, 21, INK);
  capsule(ctx, x0, y0, ex, ey, 22, O.suit);
  capsule(ctx, ex, ey, wx, wy, 19, O.suit);
  capsule(ctx, x0 - 4, y0 - 4, ex - 4, ey - 4, 8, O.suitL);
  capsule(ctx, ex - 3, ey - 3, wx - 3 - Math.cos(rad(arm.fore)) * 8, wy - 3 - Math.sin(rad(arm.fore)) * 8, 6, O.suitL);
  // манжета рубашки
  const cx = wx + Math.cos(rad(arm.fore)) * 2;
  const cy = wy + Math.sin(rad(arm.fore)) * 2;
  capsule(ctx, wx - Math.cos(rad(arm.fore)) * 4, wy - Math.sin(rad(arm.fore)) * 4, cx, cy, 14, INK);
  capsule(ctx, wx - Math.cos(rad(arm.fore)) * 3, wy - Math.sin(rad(arm.fore)) * 3, cx, cy, 12, C.shirt);
  drawHand(ctx, cx, cy, arm.fore, arm.hand, flip);
}

/** Пиксельная обработка: альфа 0/1, цвета — ближайшие из палитры. */
function pixelize(ctx: Ctx) {
  const img = ctx.getImageData(0, 0, BODY_W, BODY_H);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] < 110) {
      d[i + 3] = 0;
      continue;
    }
    // убираем «предумноженный» тёмный край
    const a = d[i + 3] / 255;
    const r = d[i] / a;
    const g = d[i + 1] / a;
    const b = d[i + 2] / a;
    let best = 0;
    let bd = Infinity;
    for (let k = 0; k < PALETTE.length; k++) {
      const p = PALETTE[k];
      const dd = (p[0] - r) ** 2 + (p[1] - g) ** 2 + (p[2] - b) ** 2;
      if (dd < bd) {
        bd = dd;
        best = k;
      }
    }
    d[i] = PALETTE[best][0];
    d[i + 1] = PALETTE[best][1];
    d[i + 2] = PALETTE[best][2];
    d[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
}

const PixelCanvas: React.FC<{ scale: number; draw: (ctx: Ctx) => void; deps: unknown[] }> = ({ scale, draw, deps }) => {
  const ref = useRef<HTMLCanvasElement>(null);
  useLayoutEffect(() => {
    const ctx = ref.current?.getContext("2d", { willReadFrequently: true });
    if (!ctx) return;
    ctx.clearRect(0, 0, BODY_W, BODY_H);
    draw(ctx);
    pixelize(ctx);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  return (
    <canvas
      ref={ref}
      width={BODY_W}
      height={BODY_H}
      style={{ position: "absolute", left: 0, top: 0, width: BODY_W * scale, height: BODY_H * scale, imageRendering: "pixelated" }}
    />
  );
};

/** Задний слой: пиджак (под головой). */
export const BodyBack: React.FC<{ scale: number; breathe: number; pose: Pose; outfit?: Outfit }> = ({ scale, breathe, pose, outfit = "suit" }) => {
  const sh = Math.round(pose.shoulders ?? 0);
  const b = Math.round(breathe);
  return (
    <PixelCanvas
      scale={scale}
      deps={[b, sh, outfit]}
      draw={(ctx) => {
        O = OUTFITS[outfit];
        ctx.translate(MX, 0);
        drawTorso(ctx, b, sh);
        ctx.setTransform(1, 0, 0, 1, 0, 0);
      }}
    />
  );
};

/** Передний слой: рубашка с галстуком (поверх шеи) и руки. */
export const BodyFront: React.FC<{ scale: number; breathe: number; pose: Pose; outfit?: Outfit }> = ({ scale, breathe, pose, outfit = "suit" }) => {
  const sh = Math.round(pose.shoulders ?? 0);
  const b = Math.round(breathe);
  const key = JSON.stringify(pose);
  return (
    <PixelCanvas
      scale={scale}
      deps={[b, key, outfit]}
      draw={(ctx) => {
        O = OUTFITS[outfit];
        ctx.translate(MX, 0);
        if (outfit === "bomber") drawFrontBomber(ctx, b);
        else drawFront(ctx, b);
        // рука, которая «ближе» по жесту, рисуется последней
        const aFirst = pose.b.up < 0 || pose.b.fore < 0;
        const arms: [() => void, () => void] = [
          () => drawArm(ctx, SH_A, pose.a, true, b + sh),
          () => drawArm(ctx, SH_B, pose.b, false, b + sh),
        ];
        if (aFirst) {
          arms[0]();
          arms[1]();
        } else {
          arms[1]();
          arms[0]();
        }
        ctx.setTransform(1, 0, 0, 1, 0, 0);
      }}
    />
  );
};
