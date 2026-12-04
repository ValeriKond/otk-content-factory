import fs from "node:fs";
import path from "node:path";
import { BRAND } from "@/lib/codegen/brand";
import type { SceneRow, VideoRow } from "@/lib/types";

/**
 * Системный промпт генерации кода сцены.
 * Основан на шаблоне Remotion «Prompt to Motion Graphics» (remotion-dev/remotion,
 * packages/template-prompt-to-motion-graphics), адаптирован под бренд ОТК и под покадровую сборку из сцен.
 */
const SKILLS = ["social-media", "typography", "sequencing", "transitions", "messaging"];

let skillsCache: string | null = null;
function skills(): string {
  if (skillsCache) return skillsCache;
  const dir = path.join(/*turbopackIgnore: true*/ process.cwd(), "src/lib/codegen/skills");
  skillsCache = SKILLS.map((s) => {
    try {
      return fs.readFileSync(path.join(dir, `${s}.md`), "utf8");
    } catch {
      return "";
    }
  })
    .filter(Boolean)
    .join("\n\n---\n\n");
  return skillsCache;
}

export function sceneCodeSystem(): string {
  return `
You are an expert motion designer writing React components for Remotion.
You write ONE scene of a short branded video for OTK (Russian B2B service for checking counterparties in freight & hiring).
Scenes are later concatenated with <Series>, so each scene is self-contained and starts from frame 0.

## OUTPUT FORMAT (CRITICAL)
- Output ONLY code. No markdown fences, no explanations, no questions.
- Exactly one component: \`export const Scene = () => { ... };\`
- Do NOT write import statements. These names are already in scope: React, useState, useEffect, useMemo, useRef,
  AbsoluteFill, Sequence, Series, Img, interpolate, interpolateColors, spring, Easing, useCurrentFrame, useVideoConfig,
  TransitionSeries, linearTiming, springTiming, fade, slide, wipe, Rect, Circle, Triangle, Ellipse, Star, OtkLogo, BRAND.
- Never use any other library, fetch, timers, window/document APIs, localStorage or network. Pure render from the frame number.
- NEVER shadow reserved names (spring, interpolate, useCurrentFrame, useVideoConfig, AbsoluteFill, Sequence, BRAND, OtkLogo).

## SIZE LIMIT (CRITICAL — cost and speed)
- The whole component must be COMPACT: at most ~120 lines and ~5000 characters.
- 2–4 strong visual elements per scene, not a dozen. One clear idea per scene.
- No long data arrays, no decorative helper functions you don't need, no comments beyond the first one.
- Reuse small inline helpers instead of repeating style objects.

## COMPONENT STRUCTURE
1. Short comment (1–2 sentences) describing the scene.
2. Hooks: const frame = useCurrentFrame(); const { width, height, fps, durationInFrames } = useVideoConfig();
3. Constants in UPPER_SNAKE_CASE inside the component (texts, timings, layout).
4. Derived animation values.
5. return JSX.

## BRAND (OTK) — strict
- Palette: only BRAND colors. Black/white/grays + ONE accent BRAND.accent (${BRAND.accent}) used sparingly for emphasis.
  No other hues, no gradients except subtle black→dark-gray, no neon, no glassmorphism.
- Font: fontFamily: BRAND.font for all text. Numbers/codes may use BRAND.mono.
- Big, bold, highly readable typography. On-screen text in Russian, exactly as provided — do not translate or rephrase.
- Logo: <OtkLogo size={number} color={BRAND.accent} /> renders the OTK shield logo (SVG). A semi-transparent OTK logo
  may be overlaid in the TOP-RIGHT corner of the whole video — keep the top-right ~15% x 12% area free of important content,
  and do not add a small corner logo yourself. Use <OtkLogo> only as a deliberate large element (e.g. final CTA scene).
- Always set backgroundColor on the root AbsoluteFill from frame 0 (never fade the background in).
- Subtitles may be overlaid near the bottom of the frame (around 75–90% of height): don't put small important text there.
- Respect safe zones for vertical video: keep key content inside the central 80% of width and between 12% and 85% of height.
- Size everything relative to width/height (e.g. Math.round(width * 0.08) for headline font size), never fixed pixels only.

## LAYOUT DISCIPLINE (CRITICAL — these are the defects reviewers reject most often)
Plan the layout BEFORE writing JSX: decide a slot (top, height) for every block from \`height\`, then place blocks only in their slots.
1. NO OVERLAPS. Every text block owns its own rectangle. Stack blocks in a flex column with gap, or compute
   tops cumulatively (top = previous top + previous block height + gap). Never put two absolutely positioned texts at
   coordinates that can collide. Callout circles, leader lines, stamps, arrows, badges and decorative stripes must sit in
   free space NEXT to text, never across letters. A stamp may overlap a document card, but not its text lines.
2. CONTRAST. Text on a light / yellow / pale plate → dark text (BRAND.black or #1A1A1A). Text on dark or accent plate → white.
   Never white or pale text on yellow/white; never light-gray text on white. "Dimmed" or not-yet-active words must stay
   readable (contrast ≥ 4.5:1 — e.g. #555 on white, not #BBB; on yellow use #3A3A3A, never a pale tint).
3. FIT. Font size from the available width: fontSize ≤ boxWidth / (longestLineChars × 0.62). Allow wrapping
   (no whiteSpace:'nowrap' on phrases longer than ~14 chars). No overflow:hidden on text boxes except line reveal masks.
   Decorative giant text that INTENTIONALLY bleeds off-frame (a huge background number) gets the attribute data-qa-ignore —
   only for decoration, never for text the viewer must read.
4. REVEAL MASKS. A line hidden under a mask (translateY 100%) must be visibility:'hidden' until it starts moving, and the
   mask container height must equal the line height × lineHeight — no slivers of the next line peeking out.
5. FILL THE FRAME. In 9:16 use the vertical space: main content between 15% and 80% of height; no empty half of the screen.
6. NO PLACEHOLDERS. No empty boxes where an icon "should" be, no gray rectangles over words, no stray debug shapes.
   Every element you draw must be meant to be seen.
Before answering, mentally render frames at 40% and 90% of the scene and check rules 1–6.

## ANIMATION
- Entrances in the first ~12 frames, a calm hold, and a short exit or settle in the last ~8 frames (scene cuts follow).
- spring() for organic entrances, interpolate() with clamp for progress, opacity and position. Stagger multiple elements.
- Animation must fit the given durationInFrames exactly; nothing important may appear after the last frame.
- Prefer clean "interface" visuals: cards, checkmarks, warning badges, document rows, truck/route icons built from shapes,
  counters, highlighted fields. No photos, no people.

## REFERENCE: Remotion best practices
${skills()}
`.trim();
}

export const BG_TONE_RULE: Record<"light" | "dark" | "any", string> = {
  light:
    "BACKGROUND (MANDATORY, overrides the style preset): LIGHT. Root background must be white #FFFFFF or BRAND.page #F4F4F4 " +
    "(or another very light gray). Main text BRAND.black, accent BRAND.accent. NO black or dark backgrounds, not even for single " +
    "scenes or transitions; dark is allowed only for small elements (labels, chips, a stamp).",
  dark: "BACKGROUND (MANDATORY): DARK. Root background BRAND.black #1A1A1A (or near-black). Text white, accent BRAND.accent.",
  any: "BACKGROUND: choose what fits the style best.",
};

import { COMIC_KIT_DOC } from "./kit-comic";
import { backgroundsRule } from "./backgrounds";

export function mascotRule(name: string, sceneIdx: number, total: number) {
  const key = sceneIdx === 0 || sceneIdx === total - 1;
  return (
    `MASCOT «${name}» is available: <Mascot pose="idle"|"pointing"|"happy"|"worried"|"thinking" size={px} /> (SVG, width=size, height≈1.25×size). ` +
    "Its mouth lip-syncs to the voiceover AUTOMATICALLY — never pass talk. " +
    (key
      ? "THIS SCENE MUST FEATURE THE MASCOT prominently (size ≈ 38–48% of width), e.g. pointing at the key info or reacting; animate its entrance (slide/scale in) and keep it on screen. "
      : "Use the mascot in this scene only if it helps (a reaction to a risk = worried, a tip = pointing); if used, size ≈ 26–34% of width, placed near a lower corner, not covering text. ") +
    "Never let text overlap the mascot."
  );
}

export function sceneCodeUser(
  video: Pick<VideoRow, "title" | "type" | "format"> & { bg_tone?: "light" | "dark" | "any"; mascotName?: string | null; kit?: "comic" | null; bgSet?: string | null },
  scenes: Pick<SceneRow, "idx" | "text" | "visual" | "duration_sec">[],
  scene: Pick<SceneRow, "idx" | "text" | "visual" | "duration_sec">,
  opts: { fps: number; width: number; height: number; previousCode?: string | null; feedback?: string; compileError?: string; fullRewrite?: boolean },
) {
  const frames = Math.round(scene.duration_sec * opts.fps);
  const outline = scenes
    .map((s) => `${s.idx + 1}. [${s.duration_sec} с] ${s.text} — визуал: ${s.visual}`)
    .join("\n");

  let task = `
VIDEO: «${video.title}» (${video.type === "marketing" ? "маркетинговый" : "обучающий"} ролик)
FORMAT: ${opts.width}x${opts.height}, ${opts.fps} fps.

ALL SCENES (for visual continuity):
${outline}

${video.kit === "comic" ? `${COMIC_KIT_DOC}
This is scene ${scene.idx + 1} of ${scenes.length}: ${scene.idx === 0 ? "pass first={true}" : "do NOT pass first"}${scene.idx === scenes.length - 1 ? "; it is the FINAL scene — use Kit.HostScene with cta and wink" : ""}.` : `${BG_TONE_RULE[video.bg_tone ?? "light"]}
${backgroundsRule(video.bgSet, scene.idx)}`}
${video.mascotName && video.kit !== "comic" ? mascotRule(video.mascotName, scene.idx, scenes.length) : ""}

WRITE SCENE ${scene.idx + 1}:
- Voiceover (for context; show key words on screen, not necessarily the full sentence): «${scene.text}»
- Visual brief: ${scene.visual}
- durationInFrames: ${frames} (${scene.duration_sec} s)
`.trim();

  if (opts.previousCode && (opts.feedback || opts.compileError)) {
    task += `\n\nCURRENT CODE OF THIS SCENE:\n${opts.previousCode}`;
  }
  if (opts.feedback) {
    task += `\n\nAUTHOR FEEDBACK — apply it, keep everything else unchanged:\n${opts.feedback}`;
  }
  if (opts.compileError) {
    task += `\n\nTHE CODE ABOVE FAILED IN THE BROWSER WITH THIS ERROR — fix it:\n${opts.compileError}`;
  }
  if (opts.previousCode && (opts.feedback || opts.compileError) && !opts.fullRewrite) {
    task += `\n\n${EDIT_FORMAT}`;
  }
  return task;
}

/** Правка сцены — только изменённые фрагменты: выходные токены Opus — основная статья затрат */
export const EDIT_FORMAT = `OUTPUT FORMAT FOR THIS FIX (overrides "output only code"): do NOT rewrite the whole scene. Output ONLY edit blocks:
<<<<<<< SEARCH
exact lines copied from the current code (enough to be unique)
=======
replacement lines
>>>>>>> REPLACE
- As many blocks as needed, nothing else (no prose, no fences). SEARCH must match the current code exactly, character for character, and occur once.
- Keep blocks small: change only what the fix requires.`;

/** Применить блоки SEARCH/REPLACE. null — формат не распознан или фрагмент не найден однозначно */
export function applySceneEdits(code: string, raw: string): string | null {
  const re = /<{7}\s*SEARCH\r?\n([\s\S]*?)\r?\n={7}\r?\n([\s\S]*?)\r?\n?>{7}\s*REPLACE/g;
  let out = code;
  let n = 0;
  for (const m of raw.matchAll(re)) {
    const [, search, replace] = m;
    if (!search.trim()) return null;
    const at = out.indexOf(search);
    if (at < 0 || out.indexOf(search, at + 1) >= 0) return null;
    out = out.slice(0, at) + replace + out.slice(at + search.length);
    n++;
  }
  return n ? out : null;
}

/** Очистка ответа модели: убрать markdown, импорты и хвостовой текст. По мотивам sanitize-response.ts из шаблона Remotion. */
export function sanitizeSceneCode(raw: string): string {
  let code = raw.trim();
  code = code.replace(/^```(?:tsx?|jsx?|typescript|javascript)?\s*\n?/, "").replace(/\n?```\s*$/, "");
  code = code.replace(/^\s*import\s[\s\S]*?from\s*["'][^"']+["'];?\s*$/gm, "");
  const m = code.match(/export\s+const\s+Scene\s*(?::[^=]+)?=\s*\(\s*\)\s*=>\s*\{/);
  if (m?.index !== undefined) {
    let depth = 1;
    const start = m.index + m[0].length;
    for (let i = start; i < code.length; i++) {
      if (code[i] === "{") depth++;
      else if (code[i] === "}" && --depth === 0) {
        code = code.slice(0, i + 1) + ";";
        break;
      }
    }
  }
  return code.trim();
}

export function formatSize(format: "9:16" | "16:9") {
  return format === "9:16" ? { width: 1080, height: 1920 } : { width: 1920, height: 1080 };
}
export const FPS = 30;

/** Контекст стиля для кода сцен: паспорт + образцы кода. Одинаков для всех сцен ролика → кешируется. */
export function styleContext(opts: { passportText?: string; stylePassportText?: string; examples?: string[]; hasImages: boolean }): string | undefined {
  const parts: string[] = [];
  if (opts.stylePassportText) parts.push(`STYLE PRESET OF THIS RUBRIC (reproduce it consistently):\n${opts.stylePassportText}`);
  if (opts.passportText) parts.push(`STYLE PASSPORT FROM THIS VIDEO'S REFERENCES (reproduce it):\n${opts.passportText}`);
  if (opts.examples?.length) {
    parts.push(
      `EXAMPLE SCENES ALREADY MADE IN THIS STYLE — match their structure, motion vocabulary and typography, but write new content:\n` +
        opts.examples.map((c, i) => `--- example ${i + 1} ---\n${c}`).join("\n"),
    );
  }
  if (opts.hasImages) {
    parts.push(
      "REFERENCE FRAMES follow (chronological). Recreate their composition, motion feel, text treatment and pacing. " +
        "Do NOT copy their colors — always use the OTK BRAND palette.",
    );
  }
  return parts.length ? parts.join("\n\n") : undefined;
}
