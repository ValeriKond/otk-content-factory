import Link from "next/link";
import { canEditVideo, requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { listQueue, type PostRow } from "@/lib/publish";
import { videoCode } from "@/lib/types";
import { AutoRefresh } from "@/components/AutoRefresh";
import { LocalTime } from "@/components/LocalTime";
import { QueueBoard, type QueueGroup } from "@/components/publish/QueueBoard";
import { canPublish } from "@/lib/roles";

const JOB_LABEL: Record<string, string> = {
  "script.generate": "Сценарий",
  "scene.code": "Код сцены",
  "scene.vqa": "Проверка кадров",
  "cover.generate": "Обложка",
  "voice.samples": "Пробы голоса",
  "voice.segment": "Озвучка",
  "voice.revise": "Правка голоса",
  "refs.analyze": "Анализ референсов",
  "publish.captions": "Подписи к публикации",
  "video.lighten": "Облегчение MP4",
  analyze: "Анализ стиля",
  demo: "Пример сцены стиля",
};

interface JobView {
  kind: string;
  status: string;
  created_at: string;
  started_at: string | null;
  finished_at: string | null;
  error: string | null;
  owner: string;
  href: string;
  scene: number | null;
}

function agentJobs(): JobView[] {
  const d = db();
  const video = d
    .prepare(
      `SELECT j.kind, j.status, j.created_at, j.started_at, j.finished_at, j.error, j.payload, v.id AS vid, v.title
       FROM jobs j JOIN videos v ON v.id = j.video_id
       WHERE j.status IN ('queued','running') OR (j.status = 'failed' AND j.finished_at >= datetime('now', '-1 day'))
       ORDER BY CASE j.status WHEN 'running' THEN 0 WHEN 'queued' THEN 1 ELSE 2 END, j.id DESC LIMIT 200`,
    )
    .all() as { kind: string; status: string; created_at: string; started_at: string | null; finished_at: string | null; error: string | null; payload: string; vid: number; title: string }[];
  const sceneIdx = d.prepare("SELECT idx FROM scenes WHERE id = ?");
  const styles = d
    .prepare(
      `SELECT j.kind, j.status, j.created_at, j.started_at, j.finished_at, j.error, s.id AS sid, s.name
       FROM style_jobs j JOIN styles s ON s.id = j.style_id
       WHERE j.status IN ('queued','running') OR (j.status = 'failed' AND j.finished_at >= datetime('now', '-1 day'))`,
    )
    .all() as { kind: string; status: string; created_at: string; started_at: string | null; finished_at: string | null; error: string | null; sid: number; name: string }[];
  const chars = d
    .prepare(
      `SELECT j.kind, j.status, j.created_at, j.started_at, j.finished_at, j.error, c.id AS cid, c.name
       FROM character_jobs j JOIN characters c ON c.id = j.character_id
       WHERE j.status IN ('queued','running') OR (j.status = 'failed' AND j.finished_at >= datetime('now', '-1 day'))`,
    )
    .all() as { kind: string; status: string; created_at: string; started_at: string | null; finished_at: string | null; error: string | null; cid: number; name: string }[];
  return [
    ...video.map((j) => {
      const sid = Number((JSON.parse(j.payload || "{}") as { sceneId?: number }).sceneId);
      const sc = sid ? (sceneIdx.get(sid) as { idx: number } | undefined) : undefined;
      return { ...j, owner: `${videoCode(j.vid)} · ${j.title || "без названия"}`, href: `/videos/${j.vid}`, scene: sc ? sc.idx + 1 : null };
    }),
    ...styles.map((j) => ({ ...j, owner: `Стиль «${j.name}»`, href: `/library/styles/${j.sid}`, scene: null })),
    ...chars.map((j) => ({ ...j, kind: `Персонаж: ${j.kind}`, owner: `Персонаж «${j.name}»`, href: `/library/characters/${j.cid}`, scene: null })),
  ];
}

export default async function QueuePage({ searchParams }: PageProps<"/queue">) {
  const user = await requireUser();
  const { t } = (await searchParams) as { t?: string };
  const tab = t === "jobs" ? "jobs" : "posts";

  // Публикации, сгруппированные по ролику
  const rows = tab === "posts" ? listQueue() : [];
  const groups = new Map<number, QueueGroup>();
  const canEditIds: number[] = [];
  for (const r of rows) {
    if (!groups.has(r.video_id)) {
      const meta = (() => {
        try {
          return JSON.parse(r.final_meta || "null") as { durationSec?: number } | null;
        } catch {
          return null;
        }
      })();
      groups.set(r.video_id, {
        video: {
          id: r.video_id,
          code: videoCode(r.video_id),
          title: r.video_title,
          marketing: r.video_type === "marketing",
          vertical: r.video_format === "9:16",
          durationSec: meta?.durationSec ?? null,
          mp4Url: r.final_key ? `/api/files/${r.final_key}` : null,
          coverUrl: r.cover_path ? `/api/files/${r.cover_path}` : null,
          stage: r.stage,
        },
        posts: [],
      });
      const author = db().prepare("SELECT author_id FROM videos WHERE id = ?").get(r.video_id) as { author_id: number };
      if (canEditVideo(user, author.author_id) || canPublish(user)) canEditIds.push(r.video_id);
    }
    const { video_title: _t, video_type: _ty, video_format: _vf, cover_path: _c, final_key: _f, final_meta: _m, stage: _s, ...post } = r;
    groups.get(r.video_id)!.posts.push(post as PostRow);
  }
  const jobs = tab === "jobs" ? agentJobs() : [];

  return (
    <div className="max-w-[1500px]">
      <AutoRefresh active={tab === "jobs" && jobs.some((j) => j.status !== "failed")} />
      <h1 className="text-[26px] font-normal">Очередь</h1>
      <div className="mt-3 flex gap-1 border-b border-line">
        {[
          ["posts", "Публикации"],
          ["jobs", "Задачи агентов"],
        ].map(([k, l]) => (
          <Link key={k} href={k === "posts" ? "/queue" : "/queue?t=jobs"} className={`-mb-px border-b-2 px-3 py-2 text-[14px] ${tab === k ? "border-accent text-accent" : "border-transparent text-ink-2 hover:text-ink"}`}>
            {l}
          </Link>
        ))}
      </div>

      <div className="mt-4">
        {tab === "posts" ? (
          <QueueBoard groups={[...groups.values()]} canEditIds={canEditIds} canPublish={canPublish(user)} />
        ) : (
          <section className="card p-5">
            <p className="text-[13px] text-ink-2">Что делают модели прямо сейчас по всем роликам и библиотеке, плюс ошибки за сутки. Обновляется само.</p>
            {jobs.length === 0 ? (
              <p className="mt-3 text-[13px] text-ink-2">Агенты свободны — задач нет.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="mt-3 w-full min-w-[760px] text-[13px]">
                  <thead className="border-b border-line text-left text-ink-2">
                    <tr>
                      <th className="w-28 py-2 font-medium">Статус</th>
                      <th className="py-2 font-medium">Задача</th>
                      <th className="py-2 font-medium">Чей</th>
                      <th className="w-36 py-2 font-medium">Поставлена</th>
                      <th className="w-36 py-2 font-medium">Начата / ошибка</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {jobs.map((j, i) => (
                      <tr key={i} className="align-top">
                        <td className="py-2">
                          <span className={`rounded-[4px] px-1.5 py-0.5 text-[11px] ${j.status === "running" ? "bg-ink text-white" : j.status === "failed" ? "bg-accent text-white" : "border border-line text-ink-2"}`}>
                            {j.status === "running" ? "выполняется" : j.status === "failed" ? "ошибка" : "в очереди"}
                          </span>
                        </td>
                        <td className="py-2">
                          {JOB_LABEL[j.kind] ?? j.kind}
                          {j.scene ? <span className="text-ink-2"> · сцена {j.scene}</span> : null}
                          {j.error && j.status === "failed" && <div className="mt-0.5 line-clamp-2 text-[12px] text-accent">{j.error}</div>}
                        </td>
                        <td className="py-2"><Link href={j.href} className="hover:underline">{j.owner}</Link></td>
                        <td className="num py-2 text-ink-2"><LocalTime iso={j.created_at} format="datetime" /></td>
                        <td className="num py-2 text-ink-2">{j.started_at ? <LocalTime iso={j.finished_at ?? j.started_at} format="datetime" /> : "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        )}
      </div>
    </div>
  );
}
