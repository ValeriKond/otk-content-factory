import { db } from "@/lib/db";
import type { Platform } from "@/lib/metrics/collectors";
import { PLATFORMS, defaultFormat, type PostRow } from "@/lib/publish-shared";

export * from "@/lib/publish-shared";

/**
 * Выкладка. Пока режим «планирования»: публикации планируются, просматриваются и переносятся в очереди,
 * выкладывает человек (кнопка «Выложил вручную — ссылка»). Автопубликация в Telegram/VK/MAX подготовлена,
 * но выключена до решения владельца (AUTOPUBLISH). YouTube и Rutube — «скоро», только вручную.
 */

export function getPosts(videoId: number): PostRow[] {
  const rows = db().prepare("SELECT * FROM posts WHERE video_id = ?").all(videoId) as PostRow[];
  return PLATFORMS.map((p) => rows.find((r) => r.platform === p)).filter(Boolean) as PostRow[];
}

export function getPost(id: number): PostRow | undefined {
  return db().prepare("SELECT * FROM posts WHERE id = ?").get(id) as PostRow | undefined;
}

/** Создать план публикации на все площадки (идемпотентно: уже существующие строки не трогаются) */
export function ensurePosts(videoId: number, v: { durationSec: number | null; vertical: boolean }) {
  const ins = db().prepare("INSERT OR IGNORE INTO posts (video_id, platform, format) VALUES (?, ?, ?)");
  for (const p of PLATFORMS) ins.run(videoId, p, defaultFormat(p, v));
}

export function updatePost(id: number, fields: Partial<Pick<PostRow, "enabled" | "format" | "title" | "caption" | "scheduled_at" | "status" | "url" | "publication_id" | "error" | "review_note">>, userId?: number) {
  const keys = Object.keys(fields);
  if (!keys.length) return;
  db()
    .prepare(`UPDATE posts SET ${keys.map((k) => `${k} = @${k}`).join(", ")}, updated_by = @__u, updated_at = datetime('now') WHERE id = @__id`)
    .run({ ...fields, __u: userId ?? null, __id: id });
}

/** Все публикации для очереди (включая выключенные площадки — их видно и можно включить обратно): с роликом, обложкой и MP4 */
export interface QueueItem extends PostRow {
  video_title: string;
  video_type: "marketing" | "training";
  video_format: "9:16" | "16:9";
  cover_path: string | null;
  final_key: string | null;
  final_meta: string;
  stage: string;
}

export function listQueue(): QueueItem[] {
  return db()
    .prepare(
      `SELECT p.*, v.title AS video_title, v.type AS video_type, v.format AS video_format, v.cover_path, v.final_key, v.final_meta, v.stage
       FROM posts p JOIN videos v ON v.id = p.video_id
       WHERE p.status != 'cancelled' AND v.status != 'cancelled' AND v.deleted_at IS NULL
       ORDER BY COALESCE(p.scheduled_at, '9999') ASC, p.video_id DESC`,
    )
    .all() as QueueItem[];
}

/* ---------- Ссылка на вышедший пост → связь с метриками ---------- */

/** Нормализация ссылки поста: http/https, vk.com → vk.ru, без хвоста и параметров (кроме YouTube ?v=) */
export function normalizeUrl(raw: string): string {
  const u = new URL(raw.trim());
  let host = u.hostname.replace(/^www\.|^m\./, "");
  if (host === "vk.com") host = "vk.ru";
  if (host === "youtu.be") return `youtube.com/watch?v=${u.pathname.slice(1)}`;
  if (host === "youtube.com") {
    const id = u.searchParams.get("v") ?? u.pathname.match(/\/shorts\/([^/?]+)/)?.[1];
    if (id) return `youtube.com/watch?v=${id}`;
  }
  return `${host}${u.pathname.replace(/\/+$/, "")}`;
}

/** Площадка по ссылке (чтобы «вставить ссылку» не перепутали канал) */
export function platformOfUrl(raw: string): Platform | null {
  const h = new URL(raw.trim()).hostname.replace(/^www\.|^m\./, "");
  if (h === "t.me" || h === "telegram.me") return "telegram";
  if (h === "vk.ru" || h === "vk.com" || h === "vkvideo.ru") return "vk";
  if (h === "max.ru") return "max";
  if (h === "youtube.com" || h === "youtu.be") return "youtube";
  if (h === "rutube.ru") return "rutube";
  return null;
}

/**
 * Связать опубликованные посты с публикациями из сборщика метрик (по ссылке) и наоборот —
 * если сборщик сам нашёл пост ролика (подтверждённое совпадение), пометить план как вышедший.
 * Идемпотентно, вызывается после каждого сбора и при вставке ссылки.
 */
export function linkPostsAndPublications() {
  const d = db();
  const pubs = d.prepare("SELECT id, platform, url, video_id, match_status, published_at FROM publications").all() as {
    id: number;
    platform: Platform;
    url: string;
    video_id: number | null;
    match_status: string;
    published_at: string | null;
  }[];
  const byUrl = new Map<string, (typeof pubs)[number]>();
  for (const p of pubs) {
    try {
      byUrl.set(normalizeUrl(p.url), p);
    } catch {
      /* битая ссылка — пропускаем */
    }
  }
  const posts = d.prepare("SELECT * FROM posts WHERE enabled = 1").all() as PostRow[];
  const setPub = d.prepare("UPDATE publications SET video_id = ?, match_status = 'confirmed' WHERE id = ?");
  for (const post of posts) {
    // 1) Ссылку вставили вручную → ищем публикацию сборщика с той же ссылкой
    if (post.url && !post.publication_id) {
      let key = "";
      try {
        key = normalizeUrl(post.url);
      } catch {
        continue;
      }
      const pub = byUrl.get(key);
      if (pub) {
        updatePost(post.id, { publication_id: pub.id, status: "published" });
        setPub.run(post.video_id, pub.id);
      }
      continue;
    }
    // 2) Сборщик нашёл подтверждённую публикацию ролика на этой площадке → план отмечается как вышедший
    if (!post.url && post.status !== "published") {
      const pub = pubs.find((p) => p.platform === post.platform && p.video_id === post.video_id && p.match_status === "confirmed");
      if (pub) updatePost(post.id, { publication_id: pub.id, url: pub.url, status: "published" });
    }
  }
}

