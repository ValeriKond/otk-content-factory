"use server";

import { revalidatePath } from "next/cache";
import { canEditVideo, requireUser } from "@/lib/auth";
import { enqueue, getVideo, logEvent, setVideoState } from "@/lib/repo";
import { PLATFORM_FORMATS, PLATFORM_INFO, getPost, getPosts, linkPostsAndPublications, platformOfUrl, updatePost, type PostFormat, type PostRow } from "@/lib/publish";
import { requestMetricsSync } from "@/lib/metrics";
import { logApp } from "@/lib/applog";
import { canPublish } from "@/lib/roles";

async function editablePost(postId: number) {
  const user = await requireUser();
  const post = getPost(postId);
  if (!post) throw new Error("Публикация не найдена");
  const video = getVideo(post.video_id);
  // Публикацию готовит автор ролика (или админ); ведущий каналы может править и выкладывать любые
  if (!video || !(canEditVideo(user, video.author_id) || canPublish(user))) throw new Error("Недостаточно прав");
  if (video.stage !== "publish" && video.stage !== "done") throw new Error("Ролик ещё не дошёл до выкладки");
  return { user, post, video };
}

function done(videoId: number) {
  revalidatePath("/queue");
  revalidatePath(`/videos/${videoId}`);
}

/** Сохранить настройки публикации на площадке. Время приходит в UTC (ISO) — браузер переводит из местного. */
export async function savePostAction(
  postId: number,
  fields: { enabled?: boolean; format?: PostFormat; title?: string; caption?: string; scheduledAt?: string | null },
) {
  const { user, post } = await editablePost(postId);
  if (post.status === "published") throw new Error("Уже опубликовано — изменить нельзя");
  const info = PLATFORM_INFO[post.platform];
  const patch: Partial<PostRow> = {};
  if (fields.enabled !== undefined) patch.enabled = fields.enabled ? 1 : 0;
  if (fields.format) {
    if (!PLATFORM_FORMATS[post.platform].some((f) => f.format === fields.format)) throw new Error("Площадка не поддерживает этот формат");
    patch.format = fields.format;
  }
  if (fields.title !== undefined) patch.title = fields.title.slice(0, info.titleMax ?? 200);
  if (fields.caption !== undefined) patch.caption = fields.caption.slice(0, info.captionMax);
  if (fields.scheduledAt !== undefined) {
    if (fields.scheduledAt === null) {
      patch.scheduled_at = null;
      patch.status = "draft";
    } else {
      const d = new Date(fields.scheduledAt);
      if (Number.isNaN(d.getTime())) throw new Error("Неверное время");
      patch.scheduled_at = d.toISOString();
      // Команда обучения не ставит выход сама — время уходит на согласование ведущему каналы
      patch.status = canPublish(user) ? "scheduled" : "review";
      patch.review_note = null;
    }
  }
  updatePost(postId, patch, user.id);
  if (fields.enabled !== undefined && !!fields.enabled !== !!post.enabled) {
    logEvent({ videoId: post.video_id, stage: "publish", actor: user.name, message: `${info.label}: ${fields.enabled ? "включено в выкладку" : "исключено из выкладки"}` });
  }
  if (fields.scheduledAt !== undefined) {
    logEvent({
      videoId: post.video_id,
      stage: "publish",
      actor: user.name,
      message: !fields.scheduledAt ? `${info.label}: снято с расписания` : patch.status === "review" ? `${info.label}: отправлено на согласование` : `${info.label}: выход запланирован`,
      data: { at: patch.scheduled_at },
    });
  }
  done(post.video_id);
}

/** Одно время выхода для всех включённых площадок ролика */
export async function scheduleAllAction(videoId: number, scheduledAt: string) {
  const user = await requireUser();
  const video = getVideo(videoId);
  if (!video || !(canEditVideo(user, video.author_id) || canPublish(user))) throw new Error("Недостаточно прав");
  const d = new Date(scheduledAt);
  if (Number.isNaN(d.getTime())) throw new Error("Неверное время");
  const status = canPublish(user) ? "scheduled" : "review";
  for (const p of getPosts(videoId)) {
    if (p.enabled && p.status !== "published") updatePost(p.id, { scheduled_at: d.toISOString(), status, review_note: null }, user.id);
  }
  logEvent({ videoId, stage: "publish", actor: user.name, message: status === "review" ? "Выход на всех площадках отправлен на согласование" : "Выход запланирован на всех выбранных площадках", data: { at: d.toISOString() } });
  done(videoId);
}

/** «Выложил вручную» — ссылка на вышедший пост. Идемпотентно: та же ссылка повторно ничего не меняет. */
export async function markPublishedAction(postId: number, url: string) {
  const { user, post, video } = await editablePost(postId);
  if (!canPublish(user)) throw new Error("Выкладывает ведущий каналы — отправьте публикацию на согласование");
  const clean = url.trim();
  let platform;
  try {
    platform = platformOfUrl(clean);
  } catch {
    throw new Error("Это не ссылка");
  }
  if (platform !== post.platform) throw new Error(`Ссылка не на ${PLATFORM_INFO[post.platform].label}`);
  if (post.status === "published" && post.url === clean) return;
  updatePost(postId, { url: clean, status: "published", error: null }, user.id);
  logEvent({ videoId: post.video_id, stage: "publish", actor: user.name, message: `${PLATFORM_INFO[post.platform].label}: опубликовано вручную`, data: { url: clean } });
  logApp({ level: "info", source: "video", message: `${PLATFORM_INFO[post.platform].label}: опубликовано вручную — ${user.name}`, ref: `video:${post.video_id}` });
  linkPostsAndPublications();
  requestMetricsSync();
  // Все выбранные площадки вышли — ролик готов
  const rest = getPosts(post.video_id).filter((p) => p.enabled && p.status !== "published");
  if (!rest.length) {
    setVideoState(post.video_id, "done", "done", "Опубликован на всех выбранных площадках");
    logEvent({ videoId: post.video_id, stage: "publish", actor: "Система", message: "Ролик вышел на всех выбранных площадках" });
  }
  done(post.video_id);
}

/** Переписать подписи агентом (затирает текущие) */
export async function regenerateCaptionsAction(videoId: number) {
  const user = await requireUser();
  const video = getVideo(videoId);
  if (!video || !(canEditVideo(user, video.author_id) || canPublish(user))) throw new Error("Недостаточно прав");
  if (enqueue(videoId, "publish.captions", { overwrite: true })) {
    logEvent({ videoId, stage: "publish", actor: user.name, message: "Подписи пишутся заново" });
  }
  done(videoId);
}

/** Ведущий каналы согласовал: публикация встаёт в расписание на предложенное время */
export async function approvePostAction(postId: number) {
  const { user, post } = await editablePost(postId);
  if (!canPublish(user)) throw new Error("Согласует ведущий каналы");
  if (post.status !== "review") return; // идемпотентно: уже согласовано или снято
  updatePost(postId, { status: "scheduled", review_note: null }, user.id);
  logEvent({ videoId: post.video_id, stage: "publish", actor: user.name, message: `${PLATFORM_INFO[post.platform].label}: согласовано` });
  done(post.video_id);
}

/** Вернуть на доработку с комментарием */
export async function rejectPostAction(postId: number, note: string) {
  const { user, post } = await editablePost(postId);
  if (!canPublish(user)) throw new Error("Согласует ведущий каналы");
  if (post.status !== "review") return;
  const clean = note.trim().slice(0, 500) || "Нужна доработка";
  updatePost(postId, { status: "draft", review_note: clean }, user.id);
  logEvent({ videoId: post.video_id, stage: "publish", actor: user.name, message: `${PLATFORM_INFO[post.platform].label}: возвращено на доработку — «${clean.slice(0, 200)}»` });
  done(post.video_id);
}
