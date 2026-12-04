import Link from "next/link";
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { PLATFORM_LABEL, listPublications, type Platform, type PublicationView } from "@/lib/metrics";
import type { Bench } from "@/lib/metrics/benchmarks";
import { videoCode } from "@/lib/types";
import { Money } from "@/components/ui";
import { IndexBadge, PctCell, erText } from "@/components/metrics/IndexBadge";
import { LocalTime } from "@/components/LocalTime";

const PLATFORMS: Platform[] = ["youtube", "rutube", "vk", "telegram", "max"];
const KIND: Record<string, string> = { clip: "клип", video: "видео", post: "пост" };
const n = (v: number | null | undefined) => (v === null || v === undefined ? "—" : v.toLocaleString("ru-RU"));

interface VideoMeta {
  id: number;
  title: string;
  rubric: string;
  type: string;
  speed: number;
  author: string;
  duration: number;
  cost: number;
}

/**
 * «Единица контента»: один ролик завода × все площадки, где он вышел. Просмотры между площадками несопоставимы,
 * поэтому главное — индекс к медиане своего канала и место среди своих публикаций; итог — среднее место.
 */
/** Нормализованное название: одна и та же публикация на разных площадках (без эмодзи, регистра, пунктуации) */
const norm = (t: string) =>
  t
    .toLowerCase()
    .replace(/ё/g, "е")
    .replace(/[^a-zа-я0-9 ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 60);

export function ContentUnits({ bench }: { bench: Map<number, Bench> }) {
  const everything = listPublications();
  const pubs = everything.filter((p) => p.match_status === "confirmed" && p.video_id);
  const byVideo = new Map<number, PublicationView[]>();
  for (const p of pubs) byVideo.set(p.video_id!, [...(byVideo.get(p.video_id!) ?? []), p]);
  const suggested = listPublications().filter((p) => p.match_status === "suggested").length;

  // Кросс-посты не из завода: одинаковое название (≥ 12 символов) на 2+ площадках — тоже единица контента
  const groups = new Map<string, PublicationView[]>();
  for (const p of everything) {
    if (p.match_status === "confirmed") continue;
    const k = norm(p.title);
    if (k.length < 12) continue;
    groups.set(k, [...(groups.get(k) ?? []), p]);
  }
  const cross = [...groups.values()]
    .filter((g) => new Set(g.map((p) => p.platform)).size >= 2)
    .map((list) => {
      const pcts = list.map((p) => bench.get(p.id)?.pct).filter((x): x is number => x !== null && x !== undefined);
      return { list, avgPct: pcts.length ? Math.round(pcts.reduce((a, b) => a + b, 0) / pcts.length) : null };
    })
    .sort((a, b) => (b.avgPct ?? -1) - (a.avgPct ?? -1));
  const crossBlock = cross.length > 0 && (
    <section className="card p-5">
      <h2 className="text-[17px] font-normal">Один ролик — несколько площадок</h2>
      <p className="mt-1 text-[12px] text-ink-2">
        Публикации каналов ОТК с одинаковым названием на разных площадках (не из завода). Видно, где один и тот же ролик заходит лучше.
      </p>
      <div className="overflow-x-auto">
        <table className="mt-3 w-full min-w-[860px] text-[13px]">
          <thead className="border-b border-line text-left text-ink-2">
            <tr>
              <th className="py-2 font-medium">Ролик</th>
              <th className="px-2 py-2 text-right font-medium" title="Среднее место по площадкам">Ср. место</th>
              {PLATFORMS.map((pl) => (
                <th key={pl} className="px-2 py-2 text-right font-medium">{PLATFORM_LABEL[pl]}</th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {cross.slice(0, 40).map(({ list, avgPct }) => (
              <tr key={list[0].id}>
                <td className="max-w-[300px] py-2"><span className="line-clamp-2">{list[0].title}</span></td>
                <td className="num px-2 py-2 text-right">{avgPct === null ? "—" : `${avgPct}%`}</td>
                {PLATFORMS.map((pl) => {
                  const p = list.find((x) => x.platform === pl);
                  return (
                    <td key={pl} className="px-2 py-2 text-right">
                      {p ? (
                        <a href={p.url} target="_blank" rel="noreferrer" className="inline-flex flex-col items-end gap-0.5 hover:underline">
                          <IndexBadge b={bench.get(p.id)} />
                          <span className="num text-[11px] text-ink-2">{n(p.views)}</span>
                        </a>
                      ) : (
                        <span className="text-ink-3">—</span>
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );

  if (!byVideo.size) {
    return (
      <div className="mt-4 space-y-4">
      <section className="card p-6 text-[13px] text-ink-2">
        <h2 className="text-[17px] font-normal text-ink">Ролики завода пока не связаны с публикациями</h2>
        <p className="mt-2 max-w-[720px]">
          Единица контента — это ролик завода и все его публикации на площадках. Связь появляется, когда в «Очереди» отмечаете ролик опубликованным со ссылкой
          или подтверждаете совпадение во вкладке «Обзор» (колонка «Ролик завода»).
        </p>
        {suggested > 0 && (
          <p className="mt-2">
            Ждут подтверждения: {suggested}.{" "}
            <Link href="/metrics" className="text-accent hover:underline">Открыть обзор</Link>
          </p>
        )}
      </section>
      {crossBlock}
      </div>
    );
  }

  const ids = [...byVideo.keys()];
  const meta = new Map(
    (
      db()
        .prepare(
          `SELECT v.id, v.title, v.rubric, v.type, v.speed, u.name AS author,
                  (SELECT COALESCE(SUM(duration_sec), 0) FROM scenes s WHERE s.video_id = v.id) AS duration,
                  (SELECT COALESCE(SUM(e.cost), 0) FROM events e WHERE e.video_id = v.id) AS cost
           FROM videos v JOIN users u ON u.id = v.author_id WHERE v.id IN (${ids.map(() => "?").join(",")}) AND v.deleted_at IS NULL`,
        )
        .all(...ids) as VideoMeta[]
    ).map((m) => [m.id, m]),
  );

  const units = ids
    .filter((id) => meta.has(id))
    .map((id) => {
      const list = byVideo.get(id)!;
      const pcts = list.map((p) => bench.get(p.id)?.pct).filter((x): x is number => x !== null && x !== undefined);
      const best = [...list].sort((a, b) => (bench.get(b.id)?.index ?? -1) - (bench.get(a.id)?.index ?? -1))[0];
      const views = list.reduce((s, p) => s + (p.views ?? 0), 0);
      return { m: meta.get(id)!, list, avgPct: pcts.length ? Math.round(pcts.reduce((a, b) => a + b, 0) / pcts.length) : null, best, views };
    })
    .sort((a, b) => (b.avgPct ?? -1) - (a.avgPct ?? -1));

  return (
    <div className="mt-4 space-y-4">
      <p className="text-[12px] text-ink-2">
        Ролики отсортированы по среднему месту в своих каналах. «Лучше 70%» — в среднем по площадкам ролик обогнал 70% обычных публикаций канала того же формата.
        Сумма просмотров — ориентир: площадки считают просмотр по-разному.
      </p>
      {units.map(({ m, list, avgPct, best, views }) => (
        <section key={m.id} className="card p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <Link href={`/videos/${m.id}`} className="text-[16px] hover:underline">
                <span className="num text-ink-2">{videoCode(m.id)}</span> {m.title || "без названия"}
              </Link>
              <div className="mt-1 text-[12px] text-ink-2">
                {m.type === "marketing" ? "Маркетинг" : "Обучение"}
                {m.rubric ? ` · ${m.rubric}` : ""} · {Math.round(m.duration / (m.speed || 1))} с · {m.author}
              </div>
            </div>
            <div className="flex flex-wrap gap-6 text-right">
              <div>
                <div className="num text-[22px]">{avgPct === null ? "—" : `${avgPct}%`}</div>
                <div className="text-[11px] text-ink-2" title="Среднее место по площадкам: лучше какой доли публикаций своих каналов">среднее место</div>
              </div>
              <div>
                <div className="text-[15px]">{best ? PLATFORM_LABEL[best.platform] : "—"}</div>
                <div className="text-[11px] text-ink-2">лучшая площадка</div>
              </div>
              <div>
                <div className="num text-[15px]">{n(views)}</div>
                <div className="text-[11px] text-ink-2" title="Сумма несопоставимых счётчиков — только ориентир">просмотров всего</div>
              </div>
              <div>
                <div className="text-[15px]"><Money value={m.cost} currency={env.costCurrency} /></div>
                <div className="num text-[11px] text-ink-2">{views ? `${((m.cost / views) * 1000).toFixed(2)} за 1000` : "затраты"}</div>
              </div>
            </div>
          </div>

          <div className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-5">
            {PLATFORMS.map((pl) => {
              const ps = list.filter((p) => p.platform === pl);
              if (!ps.length)
                return (
                  <div key={pl} className="rounded-[8px] border border-dashed border-line p-3 text-[12px] text-ink-3">
                    <div className="text-[13px] text-ink-2">{PLATFORM_LABEL[pl]}</div>
                    не опубликовано или не связано
                  </div>
                );
              return ps.map((p) => {
                const b = bench.get(p.id);
                return (
                  <div key={p.id} className="rounded-[8px] border border-line p-3 text-[12px]">
                    <div className="flex items-center justify-between gap-2">
                      <a href={p.url} target="_blank" rel="noreferrer" className="text-[13px] hover:underline">
                        {PLATFORM_LABEL[pl]} <span className="text-ink-3">{KIND[p.kind]}</span>
                      </a>
                      <IndexBadge b={b} />
                    </div>
                    <div className="num mt-1 text-[18px]">{n(p.views)}</div>
                    <div className="mt-1 grid grid-cols-2 gap-x-2 text-ink-2">
                      <span>место</span><span className="text-right text-ink"><PctCell b={b} /></span>
                      <span>вовлеч.</span><span className="num text-right text-ink">{erText(b)}</span>
                      <span>реакции</span><span className="num text-right text-ink" title={p.reactions_breakdown ?? undefined}>{n(p.likes)}{p.comments ? ` · 💬${p.comments}` : ""}</span>
                      <span>обычно</span><span className="num text-right">{b?.median ? Math.round(b.median).toLocaleString("ru-RU") : "—"}</span>
                    </div>
                    {p.published_at && (
                      <div className="mt-1 text-[11px] text-ink-3">
                        вышло <LocalTime iso={p.published_at} format="date" />
                      </div>
                    )}
                  </div>
                );
              });
            })}
          </div>
        </section>
      ))}
      {crossBlock}
    </div>
  );
}
