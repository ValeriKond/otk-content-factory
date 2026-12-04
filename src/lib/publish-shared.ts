/** Выкладка: общее для сервера и браузера (без базы данных) */
export type Platform = "youtube" | "rutube" | "vk" | "telegram" | "max";

export const PLATFORMS: Platform[] = ["telegram", "vk", "max", "youtube", "rutube"];

export const PLATFORM_INFO: Record<Platform, { label: string; captionMax: number; titleMax?: number; autopublish: "off" | "soon" }> = {
  telegram: { label: "Telegram", captionMax: 1024, autopublish: "off" },
  vk: { label: "VK", captionMax: 2200, autopublish: "off" },
  max: { label: "MAX", captionMax: 4000, autopublish: "off" },
  youtube: { label: "YouTube", captionMax: 5000, titleMax: 100, autopublish: "soon" },
  rutube: { label: "Rutube", captionMax: 5000, titleMax: 100, autopublish: "soon" },
};

/** Клип/Shorts — вертикальный ролик до 3 минут (YouTube Shorts, VK Клипы, Rutube Shorts); иначе обычное видео */
export const CLIP_MAX_SEC = 180;

export type PostFormat = "clip" | "video" | "post";

/** Какие форматы есть на площадке (проверено 2026-11-24 по справкам площадок) */
export const PLATFORM_FORMATS: Record<Platform, { format: PostFormat; label: string; note: string }[]> = {
  telegram: [{ format: "post", label: "Пост с видео", note: "Через приложение — до 2 ГБ; через бота — до 50 МБ" }],
  vk: [
    { format: "clip", label: "Клип", note: "Вертикальный, 5 с – 3 мин" },
    { format: "video", label: "VK Видео + пост", note: "Любая длина" },
  ],
  max: [{ format: "post", label: "Пост с видео", note: "Пост в канале" }],
  youtube: [
    { format: "clip", label: "Shorts", note: "Вертикальный или квадратный, до 3 мин" },
    { format: "video", label: "Видео", note: "До 15 мин без подтверждения канала" },
  ],
  rutube: [
    { format: "clip", label: "Shorts", note: "Вертикальный, 2 с – 3 мин" },
    { format: "video", label: "Видео", note: "Обычный ролик" },
  ],
};

/** Можно ли выложить ролик в этом формате; если нет — причина */
export function formatBlocker(platform: Platform, format: PostFormat, v: { durationSec: number | null; vertical: boolean }): string | null {
  const d = v.durationSec ?? 0;
  if (format === "clip") {
    if (!v.vertical) return "только вертикальный ролик";
    if (d > CLIP_MAX_SEC) return `до 3 мин, а ролик ${Math.floor(d / 60)}:${String(Math.round(d % 60)).padStart(2, "0")}`;
    if (platform === "vk" && d && d < 5) return "от 5 секунд";
  }
  if (format === "video" && platform === "youtube" && d > 15 * 60) return "больше 15 мин — нужен подтверждённый канал";
  return null;
}

/** Формат по умолчанию: клип/Shorts, если вертикальный и до 3 мин; Telegram и MAX — пост */
export function defaultFormat(platform: Platform, v: { durationSec: number | null; vertical: boolean }): PostFormat {
  const options = PLATFORM_FORMATS[platform].map((f) => f.format);
  if (options.includes("post")) return "post";
  return !formatBlocker(platform, "clip", v) ? "clip" : "video";
}

/** review — команда обучения отправила на согласование ведущему каналы */
export type PostStatus = "draft" | "review" | "scheduled" | "publishing" | "published" | "failed" | "cancelled";

export interface PostRow {
  id: number;
  video_id: number;
  platform: Platform;
  enabled: number;
  format: PostFormat;
  title: string;
  caption: string;
  scheduled_at: string | null;
  status: PostStatus;
  url: string | null;
  publication_id: number | null;
  error: string | null;
  /** Комментарий ведущего каналы, если вернул на доработку */
  review_note: string | null;
  updated_at: string;
}

/** Проверки перед выходом (показываются в предпросмотре) */
export function postChecks(post: Pick<PostRow, "platform" | "format" | "title" | "caption" | "scheduled_at">, ctx: { durationSec: number | null; vertical: boolean; marketing: boolean; hasCover: boolean; hasMp4: boolean }) {
  const info = PLATFORM_INFO[post.platform];
  const fmt = PLATFORM_FORMATS[post.platform].find((f) => f.format === post.format);
  const blocker = formatBlocker(post.platform, post.format, ctx);
  const checks: { ok: boolean; label: string }[] = [
    { ok: ctx.hasMp4, label: "MP4 собран" },
    { ok: !!fmt && !blocker, label: fmt ? `Формат «${fmt.label}»${blocker ? ": " + blocker : ""}` : "Формат не поддерживается площадкой" },
    { ok: post.caption.trim().length > 0 && post.caption.length <= info.captionMax, label: `Подпись до ${info.captionMax} символов` },
  ];
  if (info.titleMax) checks.push({ ok: post.title.trim().length > 0 && post.title.length <= info.titleMax, label: `Название до ${info.titleMax} символов` });
  if (ctx.marketing) checks.push({ ok: /erid/i.test(post.caption), label: "Маркировка рекламы (erid)" });
  checks.push({ ok: ctx.hasCover, label: "Обложка" });
  checks.push({ ok: !!post.scheduled_at, label: "Время выхода" });
  return checks;
}
