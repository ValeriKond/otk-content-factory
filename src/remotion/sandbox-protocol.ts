/** Протокол сообщений между страницей ролика и изолированным iframe превью. */

export interface OverlayItem {
  id: string;
  logoId: "otk" | number;
  x: number;
  y: number;
  w: number;
  opacity: number;
  scenes: "all" | number[];
  tint?: "original" | "white" | "black" | "auto";
}

export interface SandboxScene {
  id: number;
  idx: number;
  code: string | null;
  durationInFrames: number;
  /** Абсолютная подписанная ссылка на озвучку сцены */
  audioUrl?: string | null;
  /** Фразы субтитров сцены (секунды от начала сцены) */
  cues?: import("@/lib/subtitles").Cue[];
}

export type ToSandbox = {
  type: "load";
  scenes: SandboxScene[];
  width: number;
  height: number;
  fps: number;
  /** null — весь ролик, иначе id одной сцены */
  focusSceneId: number | null;
  /** Логотипы поверх ролика */
  overlays: OverlayItem[];
  /** Источники логотипов: url (подписанная ссылка) или null — встроенный щит OtkLogo; aspect = высота/ширина */
  logoSources: Record<string, { url: string | null; aspect: number }>;
  /** Код персонажа (маскота): доступен сценам как <Mascot pose talk size /> */
  mascotCode?: string | null;
  /** Набор готовых деталей стиля: сцены получают Kit.* в области видимости */
  kit?: "comic" | null;
  /** Субтитры поверх ролика */
  subtitles?: import("@/lib/subtitles").SubtitleSettings;
  /** Скорость ролика (финал): 1 — как есть, 1.25 — на четверть быстрее. Голос ускоряется без изменения тона */
  speed?: number;
  /** Режим плеера: миниатюра — без контролов, на заданном кадре */
  player?: { controls?: boolean; autoPlay?: boolean; initialFrame?: number };
};

export type ToSandboxRender = { type: "render"; requestId: string; scale?: number };
export type ToSandboxQa = { type: "qa"; requestId: string; sceneIds: number[] };
/** Один кадр в JPEG (обложка-превью стиля в библиотеке) */
export type ToSandboxStill = { type: "still"; requestId: string; frame: number; scale?: number };
/** Перемотка на кадр (для снимков кадров при проверке) */
export type ToSandboxSeek = { type: "seek"; requestId: string; frame: number };

/** Проблема, найденная автопроверкой: текст за пределами кадра или обрезан контейнером */
export interface QaIssue {
  text: string;
  frame: number;
  overflowPx: number;
  where: "кадр" | "контейнер";
}

/**
 * Результат автопроверки сцены. Если текст не обрезан — песочница снимает 4 ключевых кадра
 * и склеивает их в одно полотно 2×2 (JPEG) для визуальной проверки моделью со зрением.
 */
/** Дефект раскладки на спокойном кадре: надпись на надписи или текст, сливающийся с фоном */
export interface LayoutIssue {
  /** overlap/contrast — точно дефект, чинится сразу; covered — фигура поверх надписи, бывает задумано: подсказка для проверки кадров */
  kind: "overlap" | "contrast" | "covered";
  text: string;
  /** overlap — вторая надпись; contrast — «цвет текста на цвет фона, контраст N:1» */
  detail: string;
  frame: number;
}

export interface QaSceneResult {
  sceneId: number;
  issues: QaIssue[];
  /** Найдено кодом без модели: наложения и низкий контраст. Есть — кадры модели не отправляются, сначала чиним это */
  layout?: LayoutIssue[];
  sheet?: ArrayBuffer;
  /** Доли длительности сцены, на которых сняты кадры полотна (по порядку 1–4) */
  sheetAt?: number[];
  sheetError?: string;
  /** Надписи сцены всё время в движении — спокойных кадров нет, визуал проверяет человек */
  noStable?: boolean;
}

export type FromSandbox =
  | { type: "ready" }
  | { type: "render-progress"; requestId: string; progress: number }
  | { type: "rendered"; requestId: string; mime: string; buffer: ArrayBuffer }
  | { type: "render-error"; requestId: string; message: string }
  | { type: "qa-result"; requestId: string; results: QaSceneResult[] }
  | { type: "still-result"; requestId: string; buffer?: ArrayBuffer; error?: string }
  | { type: "seeked"; requestId: string; frame: number }
  | { type: "scene-error"; sceneId: number; message: string; kind: "compile" | "runtime" }
  | { type: "frame"; frame: number };
