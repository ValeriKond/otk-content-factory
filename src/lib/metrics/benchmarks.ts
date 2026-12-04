import { db } from "@/lib/db";

/**
 * Сравнение публикации с её каналом (docs/metrics-research.md):
 * «просмотр» на разных площадках — разные величины, поэтому между площадками сравниваем не просмотры,
 * а индекс к медиане своего канала того же формата и место (перцентиль) среди своих публикаций.
 */
export interface Bench {
  /** Просмотры ÷ медиана просмотров своего канала и формата (1 — как обычно) */
  index: number | null;
  /** Место среди публикаций своего канала и формата, 0–100 (50 — середина) */
  pct: number | null;
  /** Медиана, с которой сравнивали, и размер выборки */
  median: number | null;
  n: number;
  /** Мало публикаций для сравнения (< 8) или публикация моложе 7 дней и ещё набирает */
  preliminary: boolean;
  young: boolean;
  /** Вовлечённость на просмотр: (лайки + комментарии + репосты) ÷ просмотры */
  er: number | null;
}

/**
 * Сравнение считает dbt в DWH (marts.dim_social_publications); воркер подтягивает его в publications каждые 15 минут.
 */
export function benchmarks(): Map<number, Bench> {
  const rows = db()
    .prepare(
      "SELECT id, index_vs_channel, percentile_in_channel, is_preliminary, channel_median_views, channel_peers_n, engagement_rate, age_days FROM publications",
    )
    .all() as {
    id: number; index_vs_channel: number | null; percentile_in_channel: number | null; is_preliminary: number | null;
    channel_median_views: number | null; channel_peers_n: number | null; engagement_rate: number | null; age_days: number | null;
  }[];
  return new Map(
    rows.map((r) => [
      r.id,
      {
        index: r.index_vs_channel,
        pct: r.percentile_in_channel,
        median: r.channel_median_views,
        n: r.channel_peers_n ?? 0,
        preliminary: !!r.is_preliminary,
        young: (r.age_days ?? 99) < 7,
        er: r.engagement_rate,
      },
    ]),
  );
}

/** Цвет и подпись индекса: < 0,7 — хуже обычного, > 1,3 — лучше (пороги из исследования) */
export function indexTone(i: number | null): "low" | "norm" | "high" | null {
  if (i === null) return null;
  return i < 0.7 ? "low" : i > 1.3 ? "high" : "norm";
}

/** Медианы по каналам и форматам (из DWH) — для карточек каналов */
export function channelMedians(): { channel_id: number; kind: string; median: number; n: number }[] {
  return db()
    .prepare(
      `SELECT channel_id, kind, MAX(channel_median_views) AS median, MAX(channel_peers_n) AS n
       FROM publications WHERE channel_median_views IS NOT NULL GROUP BY channel_id, kind`,
    )
    .all() as { channel_id: number; kind: string; median: number; n: number }[];
}
