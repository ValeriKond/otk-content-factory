export type Role = "admin" | "smm" | "training";

export type VideoType = "marketing" | "training";
export type LogoMode = "none" | "corner";
export type VideoFormat = "9:16" | "16:9";

/** Этапы ролика в порядке прохождения. Совпадают со степпером в интерфейсе. */
export const STAGES = [
  { key: "input", label: "Вход" },
  { key: "script", label: "Сценарий" },
  { key: "voice", label: "Голос" },
  { key: "voiceover", label: "Озвучка" },
  { key: "visual", label: "Визуал" },
  { key: "final", label: "Финал" },
  { key: "publish", label: "Выкладка" },
  { key: "done", label: "Готово" },
] as const;
export type Stage = (typeof STAGES)[number]["key"];

export type VideoStatus = "generating" | "awaiting_approval" | "error" | "done" | "cancelled";

export const STATUS_LABEL: Record<VideoStatus, string> = {
  generating: "Генерация",
  awaiting_approval: "Ждёт аппрува",
  error: "Ошибка",
  done: "Готово",
  cancelled: "Отменён",
};

export interface User {
  id: number;
  login: string;
  name: string;
  role: Role;
  /** 1 — доступ отключён (уволился и т.п.), вход невозможен */
  disabled: number;
}

export interface Hook {
  text: string;
  score: number;
}

export interface Checks {
  facts?: { status: "ok" | "warn"; note: string }[];
  tone?: { status: "ok" | "warn"; note: string };
  timing?: { status: "ok" | "warn"; note: string };
  adMarking?: { status: "ok" | "warn"; note: string };
  /** Явные требования из идеи автора (N вопросов и т. п.) — выполнены ли */
  requirements?: { status: "ok" | "warn"; note: string }[];
  /** Посчитано системой: влезает ли сценарий в целевую длительность (±15%) */
  fit?: { targetSec: number; totalSec: number; ok: boolean };
}

export interface VideoRow {
  id: number;
  title: string;
  type: VideoType;
  rubric: string;
  format: VideoFormat;
  author_id: number;
  idea: string;
  materials: string;
  stage: Stage;
  status: VideoStatus;
  status_note: string;
  hooks_json: string;
  selected_hook: number | null;
  checks_json: string;
  script_version: number;
  cover_path: string | null;
  voice_id: string | null;
  voice_samples_json: string;
  /** Водяной знак ОТК поверх всего ролика: none — без лого, corner — полупрозрачно в правом верхнем углу */
  logo_mode: LogoMode;
  /** Логотипы поверх ролика (позиция, размер, прозрачность, сцены) */
  overlays_json: string;
  /** Стиль из библиотеки (рубрика) */
  style_id: number | null;
  /** Стилевой паспорт по референсам ролика (JSON StylePassport) */
  passport_json: string;
  refs_status: "none" | "analyzing" | "ready" | "error";
  /** Желаемая длительность ролика, с (null — по умолчанию для типа) */
  target_sec: number | null;
  /** Настройки субтитров (JSON SubtitleSettings) */
  subtitles_json: string;
  /** Тон фона сцен: light — светлый (по умолчанию, как ЛК ОТК), dark — тёмный, any — на усмотрение стиля */
  /** Скорость финального ролика (1 — как есть) */
  speed: number;
  /** Собранный MP4 (ключ в хранилище) и его параметры JSON {speed, bytes, durationSec, at} */
  final_key: string | null;
  final_meta: string;
  /** Облегчённая версия MP4 (пережата под лимит веса) и её состояние JSON {status, targetMB, bytes, error, at} */
  light_key: string | null;
  light_meta: string;
  /** В корзине с этого момента (UTC); null — не удалён */
  deleted_at: string | null;
  deleted_by: number | null;
  bg_tone: "light" | "dark" | "any";
  /** Персонаж (маскот) из библиотеки — появляется в ключевых сценах и «говорит» под озвучку */
  character_id: number | null;
  total_cost: number;
  created_at: string;
  updated_at: string;
}

export interface SceneRow {
  id: number;
  video_id: number;
  idx: number;
  text: string;
  visual: string;
  duration_sec: number;
  code: string | null;
  code_version: number;
  code_status: "none" | "generating" | "ready" | "error";
  code_error: string | null;
  autofix_attempts: number;
  audio_key: string | null;
  audio_text: string | null;
  audio_duration: number | null;
  audio_status: "none" | "generating" | "ready" | "error";
  audio_error: string | null;
  audio_cached: number;
  /**
   * Автопроверка: none/pending — ждёт браузер, reviewing — кадры у модели со зрением,
   * passed — ок, failed — проблемы остались после 2 кругов
   */
  qa_status: "none" | "pending" | "reviewing" | "passed" | "failed";
  /** Текст озвучки с аудиотегами и ударениями (слова как в text); пусто — озвучивается text */
  voice_text: string;
  /** Последняя визуальная оценка (JSON VisualReview) */
  qa_visual: string;
  qa_rounds: number;
  qa_notes: string;
  updated_at: string;
}

/**
 * Логотип поверх ролика. Координаты — доли кадра: x, y — центр логотипа, w — ширина от ширины кадра.
 * logoId: "otk" — встроенный щит ОТК, число — логотип из библиотеки.
 */
export interface Overlay {
  id: string;
  logoId: "otk" | number;
  x: number;
  y: number;
  w: number;
  opacity: number;
  scenes: "all" | number[];
  /** Вариант цвета логотипа (без подложки): оригинал / белый / чёрный */
  tint?: "original" | "white" | "black" | "auto";
}

export interface VoiceSample {
  voiceId: string;
  name: string;
  key: string;
  duration: number;
}

export interface EventRow {
  id: number;
  video_id: number;
  ts: string;
  stage: string;
  actor: string;
  message: string;
  cost: number;
  duration_ms: number | null;
  data: string | null;
}

export type JobKind = "script.generate" | "scene.code" | "cover.generate" | "voice.samples" | "voice.segment" | "refs.analyze" | "scene.vqa" | "voice.revise" | "publish.captions" | "video.lighten";

export const videoCode = (id: number) => `R-${String(id).padStart(4, "0")}`;
