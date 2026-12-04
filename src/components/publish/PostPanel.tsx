"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { PLATFORM_FORMATS, PLATFORM_INFO, PLATFORMS, formatBlocker, postChecks, type Platform, type PostRow } from "@/lib/publish-shared";
import { approvePostAction, markPublishedAction, regenerateCaptionsAction, rejectPostAction, savePostAction, scheduleAllAction } from "@/app/(app)/queue/actions";
import { IconCheck, IconWarn } from "@/components/icons";
import { PlatformIcon } from "./PlatformIcon";
import { FrameCoverButton } from "./FinalFileCard";

export interface PanelVideo {
  id: number;
  code: string;
  title: string;
  marketing: boolean;
  vertical: boolean;
  durationSec: number | null;
  mp4Url: string | null;
  coverUrl: string | null;
}

/** ISO (UTC) → значение для <input type="datetime-local"> в часовом поясе браузера */
function toLocalInput(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  const off = d.getTimezoneOffset() * 60_000;
  return new Date(d.getTime() - off).toISOString().slice(0, 16);
}
function fromLocalInput(v: string): string | null {
  return v ? new Date(v).toISOString() : null;
}

/** Значок площадки: чёрный — активна, серый — выключена или «скоро» */
export function PlatformBadge({ platform, dim = false, size = 20 }: { platform: Platform; dim?: boolean; size?: number }) {
  return (
    <span className={`inline-flex ${dim ? "text-ink-3" : "text-ink"}`} title={PLATFORM_INFO[platform].label}>
      <PlatformIcon platform={platform} size={size} />
    </span>
  );
}

export function StatusMark({ post }: { post: Pick<PostRow, "status" | "enabled" | "scheduled_at"> }) {
  if (!post.enabled) return <span className="text-[11px] text-ink-3">выкл.</span>;
  switch (post.status) {
    case "published":
      return <span className="text-[12px] text-ink" title="Опубликовано">✓</span>;
    case "scheduled":
      return <span className="text-[12px] text-accent" title="Запланировано">🕓</span>;
    case "review":
      return <span className="rounded border border-accent px-1 text-[11px] leading-none text-accent" title="На согласовании у ведущего каналы">?</span>;
    case "failed":
      return <span className="rounded bg-accent px-1 text-[11px] text-white" title="Ошибка публикации">!</span>;
    default:
      return <span className="text-[12px] text-ink-3" title="Черновик">✎</span>;
  }
}

/** Публикация ролика по площадкам: подписи, формат, время, «выложил вручную», проверки. */
/**
 * canEdit — может готовить публикацию (автор ролика, админ, ведущий каналы);
 * canPublish — ведущий каналы или админ: ставит выход, согласует, отмечает «выложил».
 */
export function PostPanel({ video, posts, canEdit, canPublish = false }: { video: PanelVideo; posts: PostRow[]; canEdit: boolean; canPublish?: boolean }) {
  const [active, setActive] = useState<Platform>(() => posts.find((p) => p.enabled)?.platform ?? "telegram");
  const post = posts.find((p) => p.platform === active);
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [caption, setCaption] = useState("");
  const [title, setTitle] = useState("");
  const [when, setWhen] = useState("");
  const [url, setUrl] = useState("");
  const [allWhen, setAllWhen] = useState("");
  const [rejectNote, setRejectNote] = useState("");
  const videoRef = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    setCaption(post?.caption ?? "");
    setTitle(post?.title ?? "");
    setWhen(toLocalInput(post?.scheduled_at ?? null));
    setUrl(post?.url ?? "");
    setError(null);
  }, [post?.id, post?.caption, post?.title, post?.scheduled_at, post?.url]);

  const run = (fn: () => Promise<unknown>) =>
    start(async () => {
      setError(null);
      try {
        await fn();
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e));
      }
    });

  if (!post) return <p className="text-[13px] text-ink-2">План публикации ещё не создан.</p>;
  const info = PLATFORM_INFO[active];
  const published = post.status === "published";
  const dirty = caption !== post.caption || title !== post.title;
  const checks = postChecks({ ...post, caption, title, scheduled_at: fromLocalInput(when) }, {
    durationSec: video.durationSec,
    vertical: video.vertical,
    marketing: video.marketing,
    hasCover: !!video.coverUrl,
    hasMp4: !!video.mp4Url,
  });

  return (
    <div className="flex flex-col gap-4">
      {video.mp4Url ? (
        <div>
          <video ref={videoRef} key={video.mp4Url} src={video.mp4Url} controls preload="metadata" poster={video.coverUrl ?? undefined} className="mx-auto max-h-[420px] w-full max-w-[260px] rounded-[8px] bg-[#1A1A1A]" />
          {canEdit && (
            <div className="mt-2">
              <FrameCoverButton videoId={video.id} videoRef={videoRef} />
            </div>
          )}
        </div>
      ) : (
        <div className="mx-auto flex aspect-[9/16] w-full max-w-[200px] items-center justify-center rounded-[8px] bg-page text-[12px] text-ink-3">MP4 не собран</div>
      )}

      {/* Площадки: включить/выключить и выбрать для правки */}
      <div className="flex flex-wrap gap-1.5">
        {PLATFORMS.map((pl) => {
          const p = posts.find((x) => x.platform === pl);
          if (!p) return null;
          return (
            <button
              key={pl}
              onClick={() => setActive(pl)}
              title={
                PLATFORM_INFO[pl].autopublish === "soon"
                  ? `${PLATFORM_INFO[pl].label}: автопубликация — скоро, пока выкладка вручную`
                  : PLATFORM_INFO[pl].label
              }
              className={`flex items-center gap-1.5 rounded-[8px] border px-2 py-1 text-[12px] focus:outline-none focus-visible:border-accent ${active === pl ? "border-accent bg-accent-soft" : "border-line"}`}
            >
              <PlatformBadge platform={pl} dim={!p.enabled || (PLATFORM_INFO[pl].autopublish === "soon" && p.status !== "published")} />
              {PLATFORM_INFO[pl].autopublish === "soon" && p.status !== "published" ? (
                <span className="text-[10px] leading-none text-ink-3">вручную</span>
              ) : (
                <StatusMark post={p} />
              )}
            </button>
          );
        })}
      </div>

      <div className="rounded-[8px] border border-line p-3 text-[13px]">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="flex items-center gap-2 text-[15px]"><PlatformIcon platform={active} size={20} /> {info.label}</span>
          {canEdit && !published && (
            <label className="flex items-center gap-2 text-[12px] text-ink-2">
              <input
                type="checkbox"
                className="accent-[#951817]"
                checked={!!post.enabled}
                disabled={pending}
                onChange={(e) => run(() => savePostAction(post.id, { enabled: e.target.checked }))}
              />
              публиковать здесь
            </label>
          )}
        </div>

        {published ? (
          <p className="mt-2">
            Опубликовано:{" "}
            <a href={post.url ?? "#"} target="_blank" rel="noreferrer" className="break-all underline">
              {post.url}
            </a>
            <span className="mt-1 block text-[12px] text-ink-2">Цифры появятся на «Метриках» после ближайшего сбора.</span>
          </p>
        ) : post.enabled ? (
          <>
            <div className="mt-3 flex flex-wrap gap-2 text-[12px]">
              {PLATFORM_FORMATS[active].map((f) => {
                const blocker = formatBlocker(active, f.format, { durationSec: video.durationSec, vertical: video.vertical });
                return (
                  <button
                    key={f.format}
                    disabled={!canEdit || pending || !!blocker || PLATFORM_FORMATS[active].length === 1}
                    onClick={() => run(() => savePostAction(post.id, { format: f.format }))}
                    title={blocker ? `Недоступно: ${blocker}` : f.note}
                    className={`btn h-auto min-h-7 flex-col items-start px-2 py-1 text-left ${post.format === f.format ? "bg-ink text-white" : "border border-line"} ${blocker ? "opacity-40" : ""}`}
                  >
                    <span>{f.label}</span>
                    <span className={`text-[10px] ${post.format === f.format ? "text-white/70" : "text-ink-3"}`}>{blocker ? `недоступно: ${blocker}` : f.note}</span>
                  </button>
                );
              })}
            </div>

            {info.titleMax && (
              <label className="mt-3 block">
                <span className="text-[12px] text-ink-2">Название</span>
                <input value={title} disabled={!canEdit} maxLength={info.titleMax} onChange={(e) => setTitle(e.target.value)} className="input mt-1 h-9 w-full text-[13px]" />
                <span className={`num block text-right text-[11px] ${title.length > info.titleMax ? "text-accent" : "text-ink-3"}`}>
                  {title.length} / {info.titleMax}
                </span>
              </label>
            )}
            <label className="mt-2 block">
              <span className="text-[12px] text-ink-2">{info.titleMax ? "Описание" : "Подпись"}</span>
              <textarea value={caption} disabled={!canEdit} rows={7} onChange={(e) => setCaption(e.target.value)} className="input mt-1 w-full resize-y py-2 text-[13px] leading-snug" />
              <span className={`num block text-right text-[11px] ${caption.length > info.captionMax ? "text-accent" : "text-ink-3"}`}>
                {caption.length} / {info.captionMax}
              </span>
            </label>
            {canEdit && dirty && (
              <button className="btn-secondary h-8 px-3 text-[12px]" disabled={pending} onClick={() => run(() => savePostAction(post.id, { caption, title }))}>
                Сохранить текст
              </button>
            )}

            <div className="mt-3 flex flex-wrap items-end gap-2">
              <label className="block">
                <span className="text-[12px] text-ink-2">Выход (ваше местное время)</span>
                <input type="datetime-local" value={when} disabled={!canEdit} onChange={(e) => setWhen(e.target.value)} className="input mt-1 h-9 text-[13px]" />
              </label>
              {canEdit && (
                <>
                  <button className="btn-secondary h-9 px-3 text-[12px]" disabled={pending || !when} onClick={() => run(() => savePostAction(post.id, { scheduledAt: fromLocalInput(when) }))}>
                    {!canPublish ? (post.status === "review" ? "Изменить время" : "Отправить на согласование") : post.status === "scheduled" ? "Перенести" : "Запланировать"}
                  </button>
                  {(post.status === "scheduled" || post.status === "review") && (
                    <button className="btn h-9 border border-line px-3 text-[12px]" disabled={pending} onClick={() => run(() => savePostAction(post.id, { scheduledAt: null }))}>
                      Снять
                    </button>
                  )}
                </>
              )}
            </div>

            {post.review_note && post.status === "draft" && (
              <p className="mt-3 rounded-[8px] border border-accent p-2 text-[12px] text-accent">Ведущий каналы вернул на доработку: {post.review_note}</p>
            )}
            {post.status === "review" && (
              <div className="mt-3 rounded-[8px] border border-accent p-3 text-[12px]">
                <div className="text-accent">На согласовании у ведущего каналы{post.scheduled_at ? " — предложенное время выше" : ""}.</div>
                {canPublish && (
                  <div className="mt-2 flex flex-wrap gap-2">
                    <button className="btn-primary h-8 px-3 text-[12px]" disabled={pending} onClick={() => run(() => approvePostAction(post.id))}>
                      Согласовать
                    </button>
                    <input value={rejectNote} onChange={(e) => setRejectNote(e.target.value)} placeholder="Что поправить" className="input h-8 min-w-[140px] flex-1 text-[12px]" />
                    <button className="btn h-8 border border-line px-3 text-[12px]" disabled={pending} onClick={() => run(() => rejectPostAction(post.id, rejectNote))}>
                      Вернуть
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* Выкладка: автопубликация выключена — выкладывает человек и вставляет ссылку */}
            <div className="mt-4 border-t border-line pt-3">
              <button className="btn-primary h-9 px-3 text-[12px] opacity-40" disabled title={info.autopublish === "soon" ? "Автопубликация на эту площадку — скоро" : "Автопубликация пока выключена"}>
                Опубликовать сейчас
              </button>
              <span className="ml-2 text-[11px] text-ink-3">{info.autopublish === "soon" ? "скоро · вручную" : "автопубликация выключена · вручную"}</span>
              {canPublish && (
                <div className="mt-2 flex gap-2">
                  <input value={url} onChange={(e) => setUrl(e.target.value)} placeholder={`Ссылка на пост в ${info.label}`} className="input h-9 flex-1 text-[12px]" />
                  <button className="btn-secondary h-9 shrink-0 px-3 text-[12px]" disabled={pending || !url.trim()} onClick={() => run(() => markPublishedAction(post.id, url))}>
                    Выложил вручную
                  </button>
                </div>
              )}
            </div>

            <ul className="mt-3 space-y-1 text-[12px]">
              {checks.map((c) => (
                <li key={c.label} className={`flex items-center gap-1.5 ${c.ok ? "text-ink-2" : "text-accent"}`}>
                  {c.ok ? <IconCheck size={13} /> : <IconWarn size={13} />} {c.label}
                </li>
              ))}
            </ul>
          </>
        ) : (
          <p className="mt-2 text-[12px] text-ink-3">На эту площадку ролик не выкладываем.</p>
        )}
        {error && <p className="mt-2 text-[12px] text-accent">{error}</p>}
      </div>

      {canEdit && (
        <div className="flex flex-wrap items-end gap-2 text-[12px]">
          <label className="block">
            <span className="text-ink-2">Одно время для всех площадок</span>
            <input type="datetime-local" value={allWhen} onChange={(e) => setAllWhen(e.target.value)} className="input mt-1 h-9 text-[13px]" />
          </label>
          <button className="btn-secondary h-9 px-3" disabled={pending || !allWhen} onClick={() => run(() => scheduleAllAction(video.id, fromLocalInput(allWhen)!))}>
            {canPublish ? "Запланировать всё" : "Всё на согласование"}
          </button>
          <button className="btn h-9 border border-line px-3" disabled={pending} onClick={() => run(() => regenerateCaptionsAction(video.id))} title="Агент перепишет подписи для всех площадок (≈0,1 ₽)">
            Переписать подписи
          </button>
        </div>
      )}
    </div>
  );
}
