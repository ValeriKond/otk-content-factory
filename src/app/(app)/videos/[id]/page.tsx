import Link from "next/link";
import { LocalTime } from "@/components/LocalTime";
import { notFound } from "next/navigation";
import { canEditVideo, requireUser } from "@/lib/auth";
import { env } from "@/lib/env";
import { enqueue, getEvents, getScenes, getVideo, getUser, hasPendingJob } from "@/lib/repo";
import { FPS, formatSize } from "@/lib/prompts/scene-code";
import { STAGES, videoCode, type Checks, type Hook, type Stage, type VoiceSample } from "@/lib/types";
import { AutoRefresh } from "@/components/AutoRefresh";
import { AttentionBell } from "@/components/Attention";
import { Money, StatusBadge, Stepper, TypeBadge } from "@/components/ui";
import { IconArrowLeft, IconSpinner } from "@/components/icons";
import { ScriptStage } from "@/components/video/ScriptStage";
import { VisualStage } from "@/components/video/VisualStage";
import { FinalStage } from "@/components/video/FinalStage";
import { PostPanel } from "@/components/publish/PostPanel";
import { getPosts } from "@/lib/publish";
import { FinalFileCard } from "@/components/publish/FinalFileCard";
import { canPublish } from "@/lib/roles";
import { RestoreButton, TrashButton } from "@/components/video/TrashControls";
import { CoverPanel } from "@/components/video/CoverPanel";
import { VoiceStage, VoiceoverStage } from "@/components/video/VoiceStages";
import { voiceName } from "@/lib/voices";
import { signedMediaUrl } from "@/lib/media";
import { BUILTIN_LOGO, listLogos } from "@/lib/logos";
import type { OverlayItem } from "@/remotion/sandbox-protocol";
import { listRefs } from "@/lib/refs";
import { parseSubtitles } from "@/lib/subtitles";
import { getCharacter, readyCharacters } from "@/lib/characters";
import { getStyle } from "@/lib/styles";
import { PASSPORT_FIELDS, parsePassport } from "@/lib/prompts/style";
import { SaveStyleButton } from "@/components/video/SaveStyleButton";
import { cancelVideoAction, restartStageAction } from "../actions";

export default async function VideoPage({ params, searchParams }: PageProps<"/videos/[id]">) {
  const user = await requireUser();
  const { id } = await params;
  const video = getVideo(Number(id));
  if (!video) notFound();

  const scenes = getScenes(video.id);
  const events = getEvents(video.id);
  const author = getUser(video.author_id);
  const editable = canEditVideo(user, video.author_id) && video.status !== "cancelled" && !video.deleted_at;
  const hooks = JSON.parse(video.hooks_json) as Hook[];
  const checks = JSON.parse(video.checks_json) as Checks;
  const { width, height } = formatSize(video.format);
  const coverPending = hasPendingJob(video.id, "cover.generate");
  const busy = video.status === "generating";
  // Просмотр пройденного этапа: ?view=<этап>. Только чтение — изменить прошлое нельзя.
  const { view } = (await searchParams) as { view?: string };
  const currentIdx = STAGES.findIndex((x) => x.key === video.stage);
  const viewIdx = STAGES.findIndex((x) => x.key === view);
  const readOnly = viewIdx >= 0 && viewIdx < currentIdx;
  const shown: Stage = readOnly ? (view as Stage) : video.stage;
  const canEdit = editable && !readOnly;
  const stageEvents = events.filter((e) => e.stage === shown);
  // Логотипы: встроенный щит + библиотека. Песочнице — подписанные ссылки (у неё нет cookie).
  const libraryLogos = listLogos();
  const logoOptions = [
    { id: "otk" as const, name: BUILTIN_LOGO.name, thumbUrl: null, aspect: BUILTIN_LOGO.aspect },
    ...libraryLogos.map((l) => ({ id: l.id, name: l.name, thumbUrl: `/api/files/${l.key}`, aspect: l.height / l.width })),
  ];
  const logoSources = Object.fromEntries([
    ["otk", { url: null, aspect: BUILTIN_LOGO.aspect }],
    ...libraryLogos.map((l) => [String(l.id), { url: signedMediaUrl(l.key), aspect: l.height / l.width }]),
  ]);
  const refs = listRefs("video", video.id);
  const passport = parsePassport(video.passport_json);
  const style = video.style_id ? getStyle(video.style_id) : undefined;
  const overlaysEditable = canEdit && ["script", "voice", "voiceover", "visual", "final"].includes(video.stage);
  const visualProps = {
    videoId: video.id,
    scenes,
    width,
    height,
    fps: FPS,
    editable: canEdit && shown === "visual",
    canApprove: !readOnly && video.status === "awaiting_approval",
    audioUrls: Object.fromEntries(scenes.filter((s) => s.audio_key).map((s) => [s.id, signedMediaUrl(s.audio_key!)])),
    overlays: JSON.parse(video.overlays_json) as OverlayItem[],
    logos: logoOptions,
    logoSources,
    overlaysEditable,
    subtitles: parseSubtitles(video.subtitles_json),
    bgTone: video.bg_tone,
    kit: video.style_id ? getStyle(video.style_id)?.kit ?? null : null,
    mascotCode: video.character_id ? getCharacter(video.character_id)?.code ?? null : null,
    characters: readyCharacters().map((c) => ({ id: c.id, name: c.name })),
    characterId: video.character_id,
  };
  const finalMeta = (() => {
    try {
      return JSON.parse(video.final_meta || "null") as { bytes: number; durationSec: number; speed: number } | null;
    } catch {
      return null;
    }
  })();
  const finalInfo = video.final_key && finalMeta ? { url: `/api/files/${video.final_key}`, ...finalMeta } : null;
  const posts = getPosts(video.id);
  const lightInfo = (() => {
    try {
      const m = JSON.parse(video.light_meta || "null") as import("@/components/publish/FinalFileCard").LightState | null;
      return m ? { ...m, url: video.light_key ? `/api/files/${video.light_key}` : null } : null;
    } catch {
      return null;
    }
  })();
  const cancelAction = cancelVideoAction.bind(null, video.id);
  const restartAction = restartStageAction.bind(null, video.id);

  return (
    <div className="max-w-[1500px]">
      <AttentionBell
        trigger={video.status === "awaiting_approval" ? `ждёт:${video.stage}` : video.status === "error" ? `ошибка:${video.stage}:${video.status_note ?? ""}` : null}
        title={video.status === "error" ? "Ролик остановлен — нужна помощь" : "Ролик ждёт вашего решения"}
      />
      <AutoRefresh active={busy || coverPending || lightInfo?.status === "working" || hasPendingJob(video.id, "publish.captions")} />
      <Link href="/videos" className="inline-flex items-center gap-2 text-[13px] text-ink-2 hover:text-ink">
        <IconArrowLeft /> Ролики / <span className="num">{videoCode(video.id)}</span>
      </Link>

      <div className="mt-3 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between sm:gap-6">
        <div className="min-w-0">
          <h1 className="text-[20px] font-normal leading-tight sm:text-[26px]">
            <span className="num text-ink-2">{videoCode(video.id)}</span> · {video.title || "Новый ролик"}
          </h1>
          <div className="mt-3 flex flex-wrap items-center gap-2 text-[12px]">
            <TypeBadge type={video.type} />
            {video.rubric && <span className="rounded-[4px] border border-line px-2 py-0.5 text-ink-2">{video.rubric}</span>}
            <span className="rounded-[4px] border border-line px-2 py-0.5 text-ink-2">{video.format}</span>
            {video.target_sec && (
              <span className="rounded-[4px] border border-line px-2 py-0.5 text-ink-2">
                цель ≈ {video.target_sec} с{scenes.length ? ` · сейчас ${Math.round(scenes.reduce((a, s) => a + s.duration_sec, 0))} с` : ""}
              </span>
            )}
            <span className="rounded-[4px] border border-line px-2 py-0.5 text-ink-2">Автор: {author?.name}</span>
            {style && (
              <Link href={`/library/styles/${style.id}`} className="rounded-[4px] border border-line px-2 py-0.5 text-ink-2 hover:text-ink">Стиль: {style.name}</Link>
            )}
            {refs.length > 0 && (
              <Link href={`/videos/${video.id}?view=input`} className="rounded-[4px] border border-line px-2 py-0.5 text-ink-2 hover:text-ink">Референсы: {refs.length}</Link>
            )}
            <span className="ml-2 text-[13px]"><StatusBadge status={video.status} note={video.status_note} /></span>
          </div>
        </div>
        <div className="shrink-0 text-[13px] text-ink-2 sm:text-right">
          Затраты: <Money value={video.total_cost} currency={env.costCurrency} />
          {editable && video.status !== "done" && !video.deleted_at && (
            <form action={cancelAction} className="mt-2">
              <button className="btn-text h-7 text-[12px] hover:text-accent">Отменить ролик</button>
            </form>
          )}
          {canEditVideo(user, video.author_id) && !video.deleted_at && (
            <div className="mt-1">
              <TrashButton videoId={video.id} after="/videos" />
            </div>
          )}
        </div>
      </div>

      {video.deleted_at && (
        <div className="card mt-4 flex flex-wrap items-center gap-4 border-l-[3px] border-l-accent p-4 text-[13px]">
          <div className="flex-1">
            Ролик в корзине с <LocalTime iso={video.deleted_at} format="datetime" />. Через 30 дней он будет удалён окончательно вместе с файлами.
          </div>
          {canEditVideo(user, video.author_id) && <RestoreButton videoId={video.id} />}
        </div>
      )}

      <div className="card mt-5 overflow-x-auto px-4 py-4 sm:px-6">
        <div className="min-w-[680px]"><Stepper stage={video.stage} status={video.status} videoId={video.id} viewing={shown} /></div>
      </div>

      {readOnly && (
        <div className="card mt-4 flex items-center gap-4 border-l-[3px] border-l-ink p-4 text-[13px]">
          <div className="flex-1">
            <div className="font-medium">Просмотр этапа «{STAGES[viewIdx].label}»</div>
            <div className="mt-1 text-ink-2">Этап пройден — данные можно посмотреть и послушать, изменения недоступны.</div>
          </div>
          <Link href={`/videos/${video.id}`} className="btn-secondary">К текущему этапу</Link>
        </div>
      )}

      {!readOnly && video.status === "error" && (
        <div className="card mt-4 flex items-center gap-4 border-l-[3px] border-l-accent p-4">
          <div className="flex-1 text-[13px]">
            <div className="font-medium text-accent">Ролик остановлен из-за ошибки</div>
            <div className="mt-1 text-ink-2">{video.status_note || "Подробности — в хронологии ниже."}</div>
          </div>
          {editable && (
            <form action={restartAction}>
              <button className="btn-primary">Перезапустить этап</button>
            </form>
          )}
        </div>
      )}

      <div className="mt-4">
        {shown === "input" && (
          <section className="card grid grid-cols-1 gap-6 p-5 text-[14px] md:grid-cols-2">
            <div>
              <h2 className="text-[17px] font-normal">Идея</h2>
              <p className="mt-2 whitespace-pre-wrap">{video.idea}</p>
            </div>
            <div>
              <h2 className="text-[17px] font-normal">Материалы</h2>
              <p className="mt-2 max-h-[320px] overflow-auto whitespace-pre-wrap text-ink-2">{video.materials || "— не приложены —"}</p>
            </div>
          </section>
        )}
        {(shown === "input" || (shown === "script" && video.refs_status === "analyzing")) && refs.length > 0 && (
          <section className="card mt-4 p-5 text-[13px]">
            <h2 className="text-[17px] font-normal">Референсы и стилевой паспорт</h2>
            <div className="mt-3 flex flex-wrap gap-2">
              {refs.map((r) => (
                // eslint-disable-next-line @next/next/no-img-element
                <img key={r.id} src={`/api/files/${r.key}`} alt="" title={r.source_name} className="h-20 rounded border border-line object-cover" />
              ))}
            </div>
            {passport ? (
              <dl className="mt-4 grid grid-cols-1 gap-x-6 gap-y-2 md:grid-cols-2">
                {PASSPORT_FIELDS.map(([k, label]) => (
                  <div key={k}>
                    <dt className="text-ink-2">{label}</dt>
                    <dd>{Array.isArray(passport[k]) ? (passport[k] as string[]).join(" · ") : (passport[k] as string)}</dd>
                  </div>
                ))}
              </dl>
            ) : (
              <p className="mt-3 flex items-center gap-2 text-ink-2">{video.refs_status === "analyzing" ? <><IconSpinner /> Агент изучает референсы…</> : "Паспорт ещё не составлен."}</p>
            )}
          </section>
        )}
        {shown === "script" && scenes.length === 0 && video.status === "generating" && (
          <div className="card flex items-center gap-3 p-8 text-ink-2">
            <IconSpinner /> Агент пишет хуки и сценарий. Обычно это занимает до минуты.
          </div>
        )}
        {shown === "script" && scenes.length > 0 && (
          <ScriptStage
            videoId={video.id}
            hooks={hooks}
            selectedHook={video.selected_hook ?? 0}
            scenes={scenes}
            checks={checks}
            version={video.script_version}
            editable={canEdit}
            busy={busy}
            canApprove={video.status === "awaiting_approval"}
          />
        )}
        {shown === "voice" &&
          (readOnly && JSON.parse(video.voice_samples_json).length === 0 ? (
            <div className="card p-6 text-[13px] text-ink-2">Этот ролик создан до подключения озвучки — этап «Голос» не проходился.</div>
          ) : (
            <VoiceStage
              videoId={video.id}
              samples={JSON.parse(video.voice_samples_json) as VoiceSample[]}
              phrase={scenes[0]?.text ?? ""}
              currentVoiceId={video.voice_id}
              editable={canEdit}
              busy={busy && !readOnly}
            />
          ))}
        {shown === "voiceover" &&
          (readOnly && !scenes.some((x) => x.audio_key) ? (
            <div className="card p-6 text-[13px] text-ink-2">Этот ролик создан до подключения озвучки — этап «Озвучка» не проходился.</div>
          ) : (
            <VoiceoverStage
              videoId={video.id}
              scenes={scenes}
              voiceName={voiceName(video.voice_id)}
              editable={canEdit}
              busy={busy && !readOnly}
            />
          ))}
        {shown === "visual" && <VisualStage {...visualProps} />}
        {shown === "final" && (
          <FinalStage
            visual={visualProps}
            videoId={video.id}
            code={videoCode(video.id)}
            title={video.title}
            speed={video.speed}
            editable={canEdit}
            canApprove={!readOnly && video.status === "awaiting_approval"}
            final={finalInfo}
          />
        )}
        {(shown === "visual" || shown === "final") && canEdit && scenes.filter((s) => s.code_status === "ready").length >= 2 && (
          <div className="mt-4 flex justify-end">
            <SaveStyleButton videoId={video.id} defaultName={video.rubric || video.title} />
          </div>
        )}
        {(shown === "publish" || shown === "done") && (
          <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1fr)_360px]">
            {posts.length > 0 ? (
              <section className="card p-5">
                <h2 className="text-[17px] font-normal">Выкладка по площадкам</h2>
                <p className="mt-1 text-[12px] text-ink-2">
                  Подписи под каждую площадку пишет агент — поправьте при необходимости, назначьте время. Автопубликация пока выключена:
                  выкладываете вручную и вставляете ссылку — ролик сразу связывается с «Метриками». Все ролики и время выхода — в <Link href="/queue" className="underline">«Очереди»</Link>.
                </p>
                <div className="mt-4">
                  <PostPanel
                    video={{
                      id: video.id,
                      code: videoCode(video.id),
                      title: video.title,
                      marketing: video.type === "marketing",
                      vertical: video.format === "9:16",
                      durationSec: finalInfo?.durationSec ?? null,
                      mp4Url: finalInfo?.url ?? null,
                      coverUrl: video.cover_path ? `/api/files/${video.cover_path}` : null,
                    }}
                    posts={posts}
                    canEdit={canEdit || (!readOnly && canPublish(user))}
                    canPublish={!readOnly && canPublish(user)}
                  />
                </div>
              </section>
            ) : (
              <section className="card p-5">
                <h2 className="text-[17px] font-normal">Ролик готов</h2>
                <p className="mt-2 text-[13px] text-ink-2">
                  Скачайте MP4 справа. Выкладка не обязательна — если понадобится, нажмите «Спланировать выкладку»: агент напишет подписи под каждую площадку.
                </p>
              </section>
            )}
            <FinalFileCard
              videoId={video.id}
              code={videoCode(video.id)}
              title={video.title}
              canEdit={canEdit}
              main={finalInfo}
              light={lightInfo}
              coverUrl={video.cover_path ? `/api/files/${video.cover_path}` : null}
              hasPlan={posts.length > 0}
            />
          </div>
        )}
        {readOnly && (
          <section className="card mt-4 p-5">
            <h2 className="text-[17px] font-normal">Кто и что делал на этапе</h2>
            {stageEvents.length === 0 ? (
              <p className="mt-2 text-[13px] text-ink-2">Событий нет.</p>
            ) : (
              <ul className="mt-3 divide-y divide-line text-[13px]">
                {stageEvents.slice().reverse().map((e) => (
                  <li key={e.id} className="flex gap-4 py-2">
                    <span className="num w-20 text-ink-2"><LocalTime iso={e.ts} /></span>
                    <span className="w-28 shrink-0 font-medium">{e.actor}</span>
                    <span className="flex-1">{e.message}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}
      </div>

      <div className="mt-4 grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1fr)_320px]">
        <section className="card p-5">
          <h2 className="text-[17px] font-normal">Хронология</h2>
          <div className="overflow-x-auto"><table className="mt-3 w-full text-[13px]">
            <tbody className="divide-y divide-line">
              {events.map((e) => (
                <tr key={e.id}>
                  <td className="num w-24 py-2 text-ink-2"><LocalTime iso={e.ts} /></td>
                  <td className="w-24 py-2 text-ink-2">{e.stage}</td>
                  <td className="py-2">{e.message}</td>
                  <td className="w-28 py-2">
                    <span className={`rounded-[4px] px-2 py-0.5 text-[12px] ${e.actor === "Агент" || e.actor === "Система" ? "bg-page text-ink-2" : "text-ink"}`}>
                      {e.actor}
                    </span>
                  </td>
                  <td className="num w-20 py-2 text-right text-ink-2">{e.duration_ms ? `${(e.duration_ms / 1000).toFixed(1)} с` : ""}</td>
                  <td className="w-24 py-2 text-right text-ink-2">{e.cost ? <Money value={e.cost} currency={env.costCurrency} /> : ""}</td>
                </tr>
              ))}
            </tbody>
          </table></div>
        </section>
        <CoverPanel
          videoId={video.id}
          coverKey={video.cover_path}
          defaultHeadline={video.title}
          vertical={video.format === "9:16"}
          editable={canEdit && hooks.length > 0}
          waiting={coverPending}
        />
      </div>
    </div>
  );
}
