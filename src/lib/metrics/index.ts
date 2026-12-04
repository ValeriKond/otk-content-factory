import { db } from "@/lib/db";
import { linkPostsAndPublications } from "@/lib/publish";
import { NotConfigured, rutube, youtube, telegram, vk, max, type Platform, type PubItem } from "./collectors";

export type { Platform } from "./collectors";

export interface ChannelRow {
  id: number;
  platform: Platform;
  handle: string;
  url: string;
  title: string;
  external_id: string | null;
  enabled: number;
  last_sync: string | null;
  last_error: string | null;
  subscribers: number | null;
}

export interface PublicationRow {
  id: number;
  channel_id: number;
  platform: Platform;
  external_id: string;
  url: string;
  title: string;
  kind: "clip" | "video" | "post";
  published_at: string | null;
  duration_sec: number | null;
  video_id: number | null;
  match_status: "none" | "suggested" | "confirmed" | "rejected";
  views: number | null;
  likes: number | null;
  comments: number | null;
  shares: number | null;
  updated_at: string;
}

export const PLATFORM_LABEL: Record<Platform, string> = {
  youtube: "YouTube",
  rutube: "Rutube",
  vk: "VK",
  telegram: "Telegram",
  max: "MAX",
};

export function listChannels(): ChannelRow[] {
  return db().prepare("SELECT * FROM channels ORDER BY id").all() as ChannelRow[];
}

async function collect(ch: ChannelRow): Promise<PubItem[]> {
  switch (ch.platform) {
    case "rutube":
      return rutube(ch.external_id ?? ch.handle);
    case "youtube":
      return youtube(ch.external_id!, process.env.YOUTUBE_API_KEY || undefined);
    case "telegram":
      return telegram(ch.external_id ?? ch.handle, process.env.METRICS_PROXY || undefined);
    case "vk":
      return vk(ch.external_id!, process.env.VK_SERVICE_TOKEN || undefined);
    case "max":
      return max(ch.external_id, process.env.MAX_BOT_TOKEN || undefined);
  }
}

/** Один канал: найти публикации, обновить цифры, записать снимок истории. Ошибка канала не мешает остальным. */
export async function syncChannel(ch: ChannelRow): Promise<{ count: number; error?: string }> {
  const d = db();
  try {
    const items = await collect(ch);
    const upsert = d.prepare(`
      INSERT INTO publications (channel_id, platform, external_id, url, title, kind, published_at, duration_sec, views, likes, comments, shares, updated_at)
      VALUES (@channel_id, @platform, @externalId, @url, @title, @kind, @publishedAt, @durationSec, @views, @likes, @comments, @shares, datetime('now'))
      ON CONFLICT(platform, external_id) DO UPDATE SET
        url = excluded.url, title = excluded.title, kind = excluded.kind,
        published_at = COALESCE(excluded.published_at, published_at),
        duration_sec = COALESCE(excluded.duration_sec, duration_sec),
        views = COALESCE(excluded.views, views), likes = COALESCE(excluded.likes, likes),
        comments = COALESCE(excluded.comments, comments), shares = COALESCE(excluded.shares, shares),
        updated_at = datetime('now')
      RETURNING id`);
    // Точка истории — не чаще раза в 30 минут на публикацию: «Обновить сейчас» несколько раз подряд не плодит дубли
    const snap = d.prepare(`INSERT INTO metric_snapshots (publication_id, views, likes, comments, shares)
      SELECT @pid, @views, @likes, @comments, @shares WHERE NOT EXISTS (
        SELECT 1 FROM metric_snapshots WHERE publication_id = @pid AND ts >= datetime('now', '-30 minutes'))`);
    d.transaction(() => {
      for (const it of items) {
        const row = upsert.get({ channel_id: ch.id, platform: ch.platform, ...it }) as { id: number };
        snap.run({ pid: row.id, views: it.views, likes: it.likes, comments: it.comments, shares: it.shares });
      }
    })();
    d.prepare("UPDATE channels SET last_sync = datetime('now'), last_error = NULL WHERE id = ?").run(ch.id);
    suggestMatches();
    return { count: items.length };
  } catch (e) {
    // «fetch failed» сам по себе ничего не говорит — добавляем первопричину (код сети/TLS)
    const cause = (e as { cause?: { code?: string; message?: string } })?.cause;
    const why = cause ? ` (${cause.code ?? cause.message ?? ""})` : "";
    const msg = e instanceof NotConfigured ? `⚙ ${e.message}` : e instanceof Error ? e.message + why : String(e);
    d.prepare("UPDATE channels SET last_sync = datetime('now'), last_error = ? WHERE id = ?").run(msg.slice(0, 300), ch.id);
    return { count: 0, error: msg };
  }
}

/**
 * Подтянуть публикации и расчёты из DWH (marts.dim_social_publications) — источник правды по цифрам.
 * Сбор с площадок делает Dagu (etl_social, каждый час в :05), витрины — dbt. Связи с роликами остаются в заводе.
 */
export async function syncFromDwh(): Promise<{ publications: number; at: string }> {
  const { dwhQuery } = await import("@/lib/dwh");
  type Row = {
    platform: Platform; channel: string; external_id: string; url: string; title: string; pub_kind: "clip" | "video" | "post";
    published_at_msk: Date | null; duration_sec: string | null; views: string | null; likes: string | null; comments: string | null; shares: string | null;
    index_vs_channel: string | null; percentile_in_channel: string | null; is_preliminary: boolean; channel_median_views: string | null;
    channel_peers_n: number | null; engagement_rate: string | null; views_last_24h: string | null; age_days: string | null; stats_at_msk: Date | null;
    likes_last_24h: string | null; comments_last_24h: string | null; reactions_breakdown: string | null;
  };
  const rows = await dwhQuery<Row>(
    `select platform, channel, external_id, url, title, pub_kind, published_at_msk at time zone 'Europe/Moscow' as published_at_msk,
            duration_sec, views, likes, comments, shares,
            index_vs_channel, percentile_in_channel, is_preliminary, channel_median_views, channel_peers_n, engagement_rate,
            views_last_24h, age_days, stats_at_msk at time zone 'Europe/Moscow' as stats_at_msk,
            likes_last_24h, comments_last_24h, reactions_breakdown
     from marts.dim_social_publications`,
  );
  const runs = await dwhQuery<{ platform: Platform; collected_at_msk: Date; run_errors: string | null }>(
    `select distinct on (platform) platform, collected_at_msk at time zone 'Europe/Moscow' as collected_at_msk, run_errors
     from marts.fct_social_collect_deltas order by platform, collected_at_msk desc`,
  );
  const subs = await dwhQuery<{ platform: Platform; subscribers: string | null }>(
    `select distinct on (platform) platform, subscribers from marts.fct_social_channel_daily where subscribers is not null order by platform, date_msk desc`,
  );
  const n = (v: string | number | null) => (v === null || v === undefined ? null : Number(v));
  // Время в витринах — МСК без зоны; в запросе оно переведено в timestamptz, здесь уже настоящий момент времени
  const mskToIso = (d: Date | null) => (d ? d.toISOString() : null);
  const d = db();
  const channels = listChannels();
  const chId = (platform: Platform, handle: string) => (channels.find((c) => c.platform === platform && c.handle === handle) ?? channels.find((c) => c.platform === platform))?.id;
  const upsert = d.prepare(`
    INSERT INTO publications (channel_id, platform, external_id, url, title, kind, published_at, duration_sec, views, likes, comments, shares,
      index_vs_channel, percentile_in_channel, is_preliminary, channel_median_views, channel_peers_n, engagement_rate, views_last_24h, age_days,
      likes_last_24h, comments_last_24h, reactions_breakdown, dwh_synced_at, updated_at)
    VALUES (@channel_id, @platform, @external_id, @url, @title, @kind, @published_at, @duration_sec, @views, @likes, @comments, @shares,
      @index_vs_channel, @percentile_in_channel, @is_preliminary, @channel_median_views, @channel_peers_n, @engagement_rate, @views_last_24h, @age_days,
      @likes_last_24h, @comments_last_24h, @reactions_breakdown, datetime('now'), COALESCE(@stats_at, datetime('now')))
    ON CONFLICT(platform, external_id) DO UPDATE SET
      url = excluded.url, title = excluded.title, kind = excluded.kind, published_at = excluded.published_at, duration_sec = excluded.duration_sec,
      views = excluded.views, likes = excluded.likes, comments = excluded.comments, shares = excluded.shares,
      index_vs_channel = excluded.index_vs_channel, percentile_in_channel = excluded.percentile_in_channel, is_preliminary = excluded.is_preliminary,
      channel_median_views = excluded.channel_median_views, channel_peers_n = excluded.channel_peers_n, engagement_rate = excluded.engagement_rate,
      views_last_24h = excluded.views_last_24h, age_days = excluded.age_days,
      likes_last_24h = excluded.likes_last_24h, comments_last_24h = excluded.comments_last_24h, reactions_breakdown = excluded.reactions_breakdown, dwh_synced_at = excluded.dwh_synced_at, updated_at = excluded.updated_at`);
  d.transaction(() => {
    for (const r of rows) {
      const channel_id = chId(r.platform, r.channel);
      if (!channel_id) continue;
      upsert.run({
        channel_id, platform: r.platform, external_id: r.external_id, url: r.url, title: r.title ?? "", kind: r.pub_kind,
        published_at: mskToIso(r.published_at_msk), duration_sec: n(r.duration_sec), views: n(r.views), likes: n(r.likes), comments: n(r.comments), shares: n(r.shares),
        index_vs_channel: n(r.index_vs_channel), percentile_in_channel: n(r.percentile_in_channel), is_preliminary: r.is_preliminary ? 1 : 0,
        channel_median_views: n(r.channel_median_views), channel_peers_n: r.channel_peers_n, engagement_rate: n(r.engagement_rate),
        views_last_24h: n(r.views_last_24h), age_days: n(r.age_days),
        likes_last_24h: n(r.likes_last_24h), comments_last_24h: n(r.comments_last_24h), reactions_breakdown: r.reactions_breakdown, stats_at: mskToIso(r.stats_at_msk)?.replace("T", " ").slice(0, 19) ?? null,
      });
    }
    for (const ch of channels) {
      const run = runs.find((x) => x.platform === ch.platform);
      const s = subs.find((x) => x.platform === ch.platform);
      d.prepare("UPDATE channels SET last_sync = COALESCE(?, last_sync), last_error = ?, subscribers = COALESCE(?, subscribers) WHERE id = ?").run(
        run ? mskToIso(run.collected_at_msk)!.replace("T", " ").slice(0, 19) : null,
        run?.run_errors ? run.run_errors.slice(0, 300) : null,
        n(s?.subscribers ?? null),
        ch.id,
      );
    }
  })();
  suggestMatches();
  linkPostsAndPublications();
  return { publications: rows.length, at: new Date().toISOString() };
}

export async function syncAll() {
  const res: Record<string, { count: number; error?: string }> = {};
  for (const ch of listChannels().filter((c) => c.enabled)) res[ch.platform] = await syncChannel(ch);
  // План выкладки ↔ найденные посты: вставленные ссылки и подтверждённые совпадения связываются в обе стороны
  linkPostsAndPublications();
  return res;
}

/* ---------- Связь публикаций с роликами завода ---------- */

function words(s: string): Set<string> {
  return new Set(
    s
      .toLowerCase()
      .replace(/ё/g, "е")
      .replace(/[^a-zа-я0-9 ]+/g, " ")
      .split(/\s+/)
      .filter((w) => w.length > 3),
  );
}

/**
 * Предложить ролик завода для публикации: похожее название (общие слова ≥ 50%) и публикация после создания ролика.
 * Человек подтверждает или отклоняет одним кликом.
 */
export function suggestMatches() {
  const d = db();
  const videos = d.prepare("SELECT id, title, created_at FROM videos WHERE title != '' AND status != 'cancelled' AND deleted_at IS NULL").all() as { id: number; title: string; created_at: string }[];
  if (!videos.length) return;
  const pubs = d.prepare("SELECT id, title, published_at FROM publications WHERE video_id IS NULL AND match_status = 'none'").all() as { id: number; title: string; published_at: string | null }[];
  const set = d.prepare("UPDATE publications SET video_id = ?, match_status = 'suggested' WHERE id = ?");
  for (const p of pubs) {
    const pw = words(p.title);
    if (pw.size < 2) continue;
    let best: { id: number; score: number } | null = null;
    for (const v of videos) {
      if (p.published_at && new Date(p.published_at) < new Date(v.created_at + "Z")) continue;
      const vw = words(v.title);
      const common = [...vw].filter((w) => pw.has(w)).length;
      const score = common / Math.max(1, Math.min(vw.size, pw.size));
      if (score >= 0.5 && (!best || score > best.score)) best = { id: v.id, score };
    }
    if (best) set.run(best.id, p.id);
  }
}

export function setPublicationVideo(pubId: number, videoId: number | null, status: "confirmed" | "rejected" | "none") {
  db().prepare("UPDATE publications SET video_id = ?, match_status = ? WHERE id = ?").run(videoId, status, pubId);
}

/* ---------- Чтение для экрана «Метрики» ---------- */

export interface PublicationView extends PublicationRow {
  video_title: string | null;
  /** Прирост просмотров за 24 часа (из DWH) */
  views_24h: number | null;
  likes_last_24h: number | null;
  comments_last_24h: number | null;
  reactions_breakdown: string | null;
}

export function listPublications(filter: { platform?: Platform; videoId?: number } = {}): PublicationView[] {
  const where: string[] = [];
  const args: unknown[] = [];
  if (filter.platform) {
    where.push("p.platform = ?");
    args.push(filter.platform);
  }
  if (filter.videoId) {
    where.push("p.video_id = ? AND p.match_status = 'confirmed'");
    args.push(filter.videoId);
  }
  return db()
    .prepare(
      `SELECT p.*, v.title AS video_title,
        p.views_last_24h AS views_24h
       FROM publications p LEFT JOIN videos v ON v.id = p.video_id
       ${where.length ? "WHERE " + where.join(" AND ") : ""}
       ORDER BY COALESCE(p.published_at, p.updated_at) DESC LIMIT 500`,
    )
    .all(...args) as PublicationView[];
}

/** Итог по каждому ролику завода: сумма просмотров по подтверждённым публикациям всех площадок. */
export function factoryTotals(): { video_id: number; title: string; platforms: string; views: number; likes: number; cost: number }[] {
  return db()
    .prepare(
      `SELECT v.id AS video_id, v.title, GROUP_CONCAT(DISTINCT p.platform) AS platforms,
              COALESCE(SUM(p.views), 0) AS views, COALESCE(SUM(p.likes), 0) AS likes,
              (SELECT COALESCE(SUM(e.cost), 0) FROM events e WHERE e.video_id = v.id) AS cost
       FROM publications p JOIN videos v ON v.id = p.video_id
       WHERE p.match_status = 'confirmed' AND v.deleted_at IS NULL
       GROUP BY v.id ORDER BY views DESC`,
    )
    .all() as { video_id: number; title: string; platforms: string; views: number; likes: number; cost: number }[];
}

/* ---------- Запрос «обновить сейчас» из интерфейса (сбор выполняет воркер, у него сеть и время) ---------- */
export function requestMetricsSync() {
  db().prepare("INSERT OR REPLACE INTO kv (k, v) VALUES ('metrics_sync_requested', datetime('now'))").run();
}
export function takeMetricsRequest(): boolean {
  const r = db().prepare("DELETE FROM kv WHERE k = 'metrics_sync_requested' RETURNING v").get();
  return !!r;
}
