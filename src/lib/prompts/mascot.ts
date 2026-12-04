import { BRAND } from "@/lib/codegen/brand";

/** Позы маскота. Код сцен и превью используют ровно эти значения. */
export const MASCOT_POSES = ["idle", "pointing", "happy", "worried", "thinking"] as const;

export function conceptPrompt(description: string, variant: number) {
  const angle = [
    "строгий и надёжный характер",
    "дружелюбный и тёплый характер",
    "энергичный и смелый характер",
    "умный, слегка ироничный характер",
  ][variant % 4];
  return `
Концепт маскота для B2B-сервиса ОТК (проверка контрагентов в грузоперевозках и найме). ${angle}.
Описание персонажа: ${description}
Стиль: плоская векторная графика из простых геометрических форм, чистые толстые контуры, без мелких деталей и текстур —
персонажа потом перерисуют в SVG и анимируют кодом. Палитра строго: белый, чёрный, оттенки серого и один фирменный
бордовый ${BRAND.accent}. Вид спереди, во весь рост, нейтральная поза, крупные выразительные глаза и рот (рот будет двигаться при речи).
Фон однотонный светло-серый. Без текста, без надписей, без логотипов других компаний, без лишних предметов.`.trim();
}

export const MASCOT_SYSTEM = `
You are an expert motion designer. You convert a mascot concept image into ONE reusable, animatable React/SVG component
for Remotion. The component will be reused in many videos, so it must be clean, compact and robust.

## OUTPUT (CRITICAL)
- Output ONLY code, no markdown, no explanations.
- Exactly: \`export const Mascot = ({ pose = "idle", talk = 0, size = 600 }) => { ... };\`
- No imports. Available names: React, useCurrentFrame, useVideoConfig, interpolate, spring, Easing, BRAND.
- Pure SVG (<svg viewBox="0 0 400 500" width={size} height={size * 1.25}>). No <img>, no external resources, no fetch.
- At most ~220 lines.

## PROPS
- pose: "idle" | "pointing" | "happy" | "worried" | "thinking" — changes arms, eyebrows, eyes and mouth shape.
  idle = calm, pointing = one arm points to the viewer's right (towards content), happy = smile + raised arms,
  worried = raised inner brows + small "o" mouth + slight lean back, thinking = hand near chin + eyes up.
- talk: number 0..1 — mouth openness for lip-sync. 0 = closed (pose default mouth), 1 = wide open. Interpolate smoothly.
- size: rendered width in px.

## ANIMATION BUILT INTO THE COMPONENT
- Blink every ~3 seconds (use useCurrentFrame + fps), 4–5 frames long.
- Subtle idle "breathing" bob (1–2% vertical), never distracting.

## LOOK
- Match the concept image: silhouette, proportions, key features, colors. Simplify into flat shapes.
- Palette strictly from BRAND: BRAND.accent (${BRAND.accent}), BRAND.accentDark, BRAND.black, BRAND.white, BRAND.gray, BRAND.grayLight.
- Thick clean outlines (stroke ~6 in viewBox units), friendly and trustworthy, B2B-appropriate (not childish).
`.trim();

export function mascotUserPrompt(name: string, description: string, previousCode?: string | null, feedback?: string) {
  let t = `Mascot name: ${name}\nDescription: ${description}\nRecreate the attached concept as the Mascot component.`;
  if (previousCode && feedback) {
    t += `\n\nCURRENT CODE:\n${previousCode}\n\nAUTHOR FEEDBACK — apply it, keep everything else:\n${feedback}`;
  }
  return t;
}

/** Демо-сцена для превью маскота: перебирает позы и «говорит». */
export const MASCOT_DEMO_SCENE = `
export const Scene = () => {
  const frame = useCurrentFrame();
  const { width, fps } = useVideoConfig();
  const POSES = ["idle", "pointing", "happy", "worried", "thinking"];
  const pose = POSES[Math.floor(frame / (fps * 2)) % POSES.length];
  const talk = (Math.sin(frame / 2.2) + 1) / 2 * (Math.floor(frame / 9) % 3 === 0 ? 0.2 : 1);
  return (
    <AbsoluteFill style={{ backgroundColor: BRAND.page, justifyContent: "center", alignItems: "center", fontFamily: BRAND.font }}>
      <Mascot pose={pose} talk={talk} size={Math.round(width * 0.62)} />
      <div style={{ position: "absolute", bottom: "7%", fontSize: Math.round(width * 0.035), color: BRAND.gray }}>{pose}</div>
    </AbsoluteFill>
  );
};`;
