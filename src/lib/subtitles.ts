/**
 * Субтитры: наложение поверх ролика по тексту озвучки сцен.
 * Тайминг слов — пропорционально длине слов внутри длительности озвучки сегмента, с паузами на пунктуации.
 * Модуль чистый (без сервера) — используется и на странице, и в песочнице.
 */
export type SubtitlePreset = "clean" | "box" | "karaoke" | "pop";

export interface SubtitleSettings {
  enabled: boolean;
  preset: SubtitlePreset;
  /** центр блока, доли кадра */
  x: number;
  y: number;
  /** максимальная ширина блока, доля ширины кадра */
  w: number;
  /** размер шрифта, доля ширины кадра */
  size: number;
  uppercase: boolean;
  scenes: "all" | number[];
}

export const SUBTITLE_PRESETS: { key: SubtitlePreset; label: string }[] = [
  { key: "clean", label: "Чистый" },
  { key: "box", label: "Плашка" },
  { key: "karaoke", label: "Караоке" },
  { key: "pop", label: "Пословно" },
];

export const DEFAULT_SUBTITLES: SubtitleSettings = {
  enabled: false,
  preset: "karaoke",
  x: 0.5,
  y: 0.8,
  w: 0.86,
  size: 0.058,
  uppercase: false,
  scenes: "all",
};

export interface CueWord {
  w: string;
  s: number;
  e: number;
}
export interface Cue {
  s: number;
  e: number;
  words: CueWord[];
}

export function parseSubtitles(json: string | null | undefined): SubtitleSettings {
  try {
    return { ...DEFAULT_SUBTITLES, ...(json ? JSON.parse(json) : {}) };
  } catch {
    return { ...DEFAULT_SUBTITLES };
  }
}

export function sanitizeSubtitles(raw: unknown, sceneIds: number[]): SubtitleSettings {
  const o = (raw ?? {}) as Record<string, unknown>;
  const num = (v: unknown, lo: number, hi: number, d: number) => (typeof v === "number" && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d);
  const scenes = Array.isArray(o.scenes) ? (o.scenes as unknown[]).map(Number).filter((n) => sceneIds.includes(n)) : "all";
  return {
    enabled: o.enabled === true,
    preset: SUBTITLE_PRESETS.some((p) => p.key === o.preset) ? (o.preset as SubtitlePreset) : DEFAULT_SUBTITLES.preset,
    x: num(o.x, 0, 1, DEFAULT_SUBTITLES.x),
    y: num(o.y, 0, 1, DEFAULT_SUBTITLES.y),
    w: num(o.w, 0.3, 1, DEFAULT_SUBTITLES.w),
    size: num(o.size, 0.025, 0.14, DEFAULT_SUBTITLES.size),
    uppercase: o.uppercase === true,
    scenes: Array.isArray(scenes) && scenes.length === 0 ? "all" : scenes,
  };
}

/**
 * Фразы по 3–5 слов. speechDuration — длительность озвучки сегмента (без паузы после фразы).
 * maxChars зависит от формата: вертикаль ~22, горизонталь ~38.
 */
export function buildCues(text: string, speechDuration: number, maxChars: number): Cue[] {
  const tokens = text.replace(/\s+/g, " ").trim().split(" ").filter(Boolean);
  if (!tokens.length || speechDuration <= 0) return [];
  // Вес слова: буквы + пауза после знака препинания
  const weights = tokens.map((t) => t.replace(/[^\p{L}\p{N}]/gu, "").length + 1 + (/[.!?…]$/.test(t) ? 4 : /[,;:—–-]$/.test(t) ? 2 : 0));
  const total = weights.reduce((a, b) => a + b, 0);
  const lead = Math.min(0.08, speechDuration * 0.03);
  const span = speechDuration - lead;
  let acc = 0;
  const words: CueWord[] = tokens.map((w, i) => {
    const s = lead + (acc / total) * span;
    acc += weights[i];
    return { w, s, e: lead + (acc / total) * span };
  });
  const cues: Cue[] = [];
  let cur: CueWord[] = [];
  let len = 0;
  for (const word of words) {
    const wouldBe = len + (cur.length ? 1 : 0) + word.w.length;
    if (cur.length && (wouldBe > maxChars || cur.length >= 5)) {
      cues.push({ s: cur[0].s, e: cur[cur.length - 1].e, words: cur });
      cur = [];
      len = 0;
    }
    cur.push(word);
    len += (len ? 1 : 0) + word.w.length;
    if (/[.!?…]$/.test(word.w)) {
      cues.push({ s: cur[0].s, e: cur[cur.length - 1].e, words: cur });
      cur = [];
      len = 0;
    }
  }
  if (cur.length) cues.push({ s: cur[0].s, e: cur[cur.length - 1].e, words: cur });
  // Фраза держится до начала следующей — без мигания
  for (let i = 0; i < cues.length - 1; i++) cues[i].e = cues[i + 1].s;
  return cues;
}
