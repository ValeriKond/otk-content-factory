/**
 * Сбор статистики соцсетей для DWH. Запускает Dagu (DAG etl_social), не воркер.
 *   node dist/collect.cjs            — обычный сбор: все публикации с SOCIAL_SINCE (по умолчанию 26.08.2026)
 *   node dist/collect.cjs --deep     — вся история каналов (раз в сутки)
 * Пишет JSONL в stdout: одна строка — одна запись слоя raw (что пришло от площадки, как есть + разобранные поля).
 * Ошибки площадок — тоже строками (kind=channel_error), чтобы в DWH было видно, что и когда не собралось.
 * Код выхода 1 — если не собралась ни одна площадка (Dagu покажет падение и пришлёт алерт).
 */
import { randomUUID } from "node:crypto";
import { db } from "@/lib/db";
import {
  NotConfigured,
  maxChannel,
  max,
  rutube,
  rutubeChannel,
  setHorizonDays,
  telegram,
  telegramChannel,
  vk,
  vkChannel,
  youtube,
  youtubeChannel,
  type ChannelStat,
  type PubItem,
} from "@/lib/metrics/collectors";
import type { ChannelRow } from "@/lib/metrics";

const deepRun = process.argv.includes("--deep");
// Фиксированная стартовая точка: ежечасно отслеживаются ВСЕ публикации с этой даты (набор только растёт, ничего не выпадает).
// Глубокий сбор раз в сутки — вся история каналов.
const SINCE = process.env.SOCIAL_SINCE || "2026-08-26";
const sinceDays = Math.ceil((Date.now() - Date.parse(`${SINCE}T00:00:00+03:00`)) / 86_400_000) + 1;
setHorizonDays(deepRun ? 3650 : sinceDays);
const runId = `${new Date().toISOString().slice(0, 19).replace(/[-:T]/g, "")}-${randomUUID().slice(0, 8)}`;
// Обрезка текста может разрезать эмодзи пополам — одиночный суррогат PostgreSQL в jsonb не примет
const wellFormed = (_k: string, v: unknown) => (typeof v === "string" ? v.toWellFormed() : v);
const out = (o: Record<string, unknown>) => process.stdout.write(JSON.stringify({ run_id: runId, ...o }, wellFormed) + "\n");
const now = () => new Date().toISOString();

async function pubsOf(ch: ChannelRow): Promise<PubItem[]> {
  const env = process.env;
  switch (ch.platform) {
    case "rutube":
      return rutube(ch.external_id ?? ch.handle);
    case "youtube":
      return youtube(ch.external_id!, env.YOUTUBE_API_KEY || undefined);
    case "telegram":
      return telegram(ch.external_id ?? ch.handle, env.METRICS_PROXY || undefined);
    case "vk":
      return vk(ch.external_id!, env.VK_SERVICE_TOKEN || undefined);
    case "max":
      return max(ch.external_id, env.MAX_BOT_TOKEN || undefined);
  }
}
async function statOf(ch: ChannelRow): Promise<ChannelStat> {
  const env = process.env;
  switch (ch.platform) {
    case "rutube":
      return rutubeChannel(ch.external_id ?? ch.handle);
    case "youtube":
      return youtubeChannel(ch.external_id!, env.YOUTUBE_API_KEY || undefined);
    case "telegram":
      return telegramChannel(ch.external_id ?? ch.handle, env.METRICS_PROXY || undefined);
    case "vk":
      return vkChannel(ch.external_id!, env.VK_SERVICE_TOKEN || undefined);
    case "max":
      return maxChannel(ch.external_id, env.MAX_BOT_TOKEN || undefined);
  }
}

async function main() {
  const t0 = Date.now();
  out({ kind: "run_start", at: now(), mode: deepRun ? "deep" : "regular", since: deepRun ? null : SINCE });
  const channels = db().prepare("SELECT * FROM channels WHERE enabled = 1 ORDER BY id").all() as ChannelRow[];
  let okChannels = 0;
  let pubs = 0;

  await Promise.all(
    channels.map(async (ch) => {
      const base = { platform: ch.platform, channel: ch.handle, channel_url: ch.url };
      const c0 = Date.now();
      try {
        const st = await statOf(ch);
        out({ kind: "channel", ...base, at: now(), subscribers: st.subscribers, title: st.title, raw: st.raw });
      } catch (e) {
        out({ kind: "channel_error", ...base, at: now(), stage: "channel", not_configured: e instanceof NotConfigured, error: e instanceof Error ? e.message : String(e) });
      }
      try {
        const items = await pubsOf(ch);
        for (const p of items) {
          out({
            kind: "publication",
            ...base,
            at: now(),
            external_id: p.externalId,
            url: p.url,
            title: p.title,
            pub_kind: p.kind,
            published_at: p.publishedAt,
            duration_sec: p.durationSec,
            views: p.views,
            likes: p.likes,
            comments: p.comments,
            shares: p.shares,
            raw: p.raw ?? null,
          });
        }
        pubs += items.length;
        okChannels++;
        out({ kind: "channel_done", ...base, at: now(), publications: items.length, duration_ms: Date.now() - c0 });
      } catch (e) {
        out({ kind: "channel_error", ...base, at: now(), stage: "publications", not_configured: e instanceof NotConfigured, error: e instanceof Error ? e.message : String(e), duration_ms: Date.now() - c0 });
      }
    }),
  );

  // Справочник роликов завода и связи «публикация ↔ ролик» — чтобы витрины DWH и Metabase резали по рубрике, стилю, автору
  const d = db();
  const videos = d
    .prepare(
      `SELECT v.id, v.title, v.type, v.rubric, v.format, v.stage, v.status, v.speed, v.created_at, v.updated_at, v.deleted_at,
              u.name AS author, s.name AS style,
              (SELECT COALESCE(SUM(duration_sec), 0) FROM scenes sc WHERE sc.video_id = v.id) AS duration_sec,
              (SELECT COALESCE(SUM(e.cost), 0) FROM events e WHERE e.video_id = v.id) AS cost_rub,
              (SELECT COUNT(*) FROM scenes sc WHERE sc.video_id = v.id) AS scenes
       FROM videos v JOIN users u ON u.id = v.author_id LEFT JOIN styles s ON s.id = v.style_id`,
    )
    .all() as Record<string, unknown>[];
  for (const v of videos) out({ kind: "factory_video", at: now(), ...v, code: `R-${String(v.id).padStart(4, "0")}` });
  const links = d
    .prepare("SELECT platform, external_id, url, video_id, match_status FROM publications WHERE video_id IS NOT NULL OR match_status = 'rejected'")
    .all() as Record<string, unknown>[];
  for (const l of links) out({ kind: "factory_link", at: now(), source: "metrics", ...l });
  const posts = d.prepare("SELECT video_id, platform, format, status, url, scheduled_at, updated_at FROM posts WHERE enabled = 1").all() as Record<string, unknown>[];
  for (const p of posts) out({ kind: "factory_post", at: now(), ...p });

  out({ kind: "run_end", at: now(), mode: deepRun ? "deep" : "regular", channels: channels.length, channels_ok: okChannels, publications: pubs, videos: videos.length, duration_ms: Date.now() - t0 });
  console.error(`social collect ${runId}: каналов ${okChannels}/${channels.length}, публикаций ${pubs}, ${Math.round((Date.now() - t0) / 1000)} с`);
  if (channels.length && okChannels === 0) process.exit(1);
}

main().catch((e) => {
  console.error("social collect failed:", e instanceof Error ? e.stack : e);
  process.exit(1);
});
