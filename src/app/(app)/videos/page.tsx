import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { env } from "@/lib/env";
import { listVideos, queueStats } from "@/lib/repo";
import { STAGES, videoCode, type VideoStatus } from "@/lib/types";
import { AutoRefresh } from "@/components/AutoRefresh";
import { Money, StatusBadge, TypeBadge, relTime } from "@/components/ui";
import { IconPlay } from "@/components/icons";
import { RestoreButton, TrashButton } from "@/components/video/TrashControls";

const FILTERS: { key: string; label: string; test: (s: VideoStatus, mine: boolean) => boolean }[] = [
  { key: "all", label: "Все", test: () => true },
  { key: "mine", label: "Ждут меня", test: (s, mine) => s === "awaiting_approval" && mine },
  { key: "work", label: "В работе", test: (s) => s === "generating" },
  { key: "error", label: "С ошибкой", test: (s) => s === "error" },
  { key: "done", label: "Готовы", test: (s) => s === "done" },
  { key: "cancelled", label: "Отменены", test: (s) => s === "cancelled" },
];

export default async function VideosPage({ searchParams }: PageProps<"/videos">) {
  const user = await requireUser();
  const { f = "all", s: scopeParam } = (await searchParams) as { f?: string; s?: string };
  // По умолчанию — только свои ролики; «Все» — по переключателю (видимость общая, менять может автор и админ)
  const scope = scopeParam === "all" ? "all" : scopeParam === "trash" ? "trash" : "mine";
  const everything = listVideos();
  const trash = listVideos({ trash: true }).filter((v) => user.role === "admin" || v.author_id === user.id);
  const all = scope === "trash" ? trash : scope === "all" ? everything : everything.filter((v) => v.author_id === user.id);
  const isMine = (authorId: number) => authorId === user.id;
  const href = (next: { f?: string; s?: string }) => {
    const p = new URLSearchParams();
    const ff = next.f ?? f;
    const ss = next.s ?? scope;
    if (ff !== "all") p.set("f", ff);
    if (ss === "all" || ss === "trash") p.set("s", ss);
    return `/videos${p.size ? `?${p}` : ""}`;
  };
  const filter = FILTERS.find((x) => x.key === f) ?? FILTERS[0];
  const rows = all.filter((v) => filter.test(v.status, isMine(v.author_id)));
  const waiting = all.filter((v) => v.status === "awaiting_approval" && isMine(v.author_id)).slice(0, 5);
  const q = Object.fromEntries(queueStats().map((s) => [s.status, s.n]));

  return (
    <div className="max-w-[1400px]">
      <AutoRefresh active={all.some((v) => v.status === "generating")} intervalMs={5000} />
      <h1 className="text-[28px] font-normal">Ролики</h1>

      <div className="mt-5 flex flex-wrap items-center gap-2">
        <div className="mr-2 inline-flex rounded-[8px] border border-line bg-surface p-0.5">
          {[
            ["mine", "Мои"],
            ["all", "Все"],
            ...(trash.length ? [["trash", "Корзина"]] : []),
          ].map(([k, l]) => (
            <Link
              key={k}
              href={href({ s: k })}
              className={`rounded-[6px] px-3 py-1.5 text-[13px] ${scope === k ? "bg-ink text-white" : "text-ink-2 hover:text-ink"}`}
              title={k === "mine" ? "Ролики, где вы автор" : "Ролики всей команды (менять может автор и админ)"}
            >
              {l}
              <span className="num ml-1 opacity-70">{k === "mine" ? everything.filter((v) => v.author_id === user.id).length : k === "trash" ? trash.length : everything.length}</span>
            </Link>
          ))}
        </div>
        {FILTERS.map((x) => {
          const n = all.filter((v) => x.test(v.status, isMine(v.author_id))).length;
          const active = x.key === filter.key;
          return (
            <Link
              key={x.key}
              href={href({ f: x.key })}
              className={`btn h-9 ${active ? "bg-accent text-white" : "border border-line bg-surface text-ink hover:bg-page"}`}
            >
              {x.label}
              {x.key !== "all" && n > 0 ? ` · ${n}` : ""}
            </Link>
          );
        })}
      </div>

      {waiting.length > 0 && (
        <section className="card mt-5 border-l-[3px] border-l-accent p-5">
          <h2 className="text-[18px] font-normal">Ждут вашего аппрува</h2>
          <ul className="mt-3 divide-y divide-line">
            {waiting.map((v) => (
              <li key={v.id} className="flex items-center gap-4 py-2.5">
                <IconPlay className="text-ink-2" />
                <span className="flex-1 truncate text-[15px]">{v.title || v.idea.slice(0, 80)}</span>
                <span className="rounded-full border border-line px-3 py-0.5 text-[12px] text-ink-2">
                  {STAGES.find((s) => s.key === v.stage)?.label}
                </span>
                <span className="w-28 text-[13px] text-ink-2">{relTime(v.updated_at)}</span>
                <Link href={`/videos/${v.id}`} className="btn-primary h-8">Открыть</Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {scope === "trash" && (
        <p className="mt-4 text-[13px] text-ink-2">Удалённые ролики хранятся 30 дней — их можно восстановить. Потом корзина очищается вместе с файлами.</p>
      )}
      <section className="card mt-5 overflow-hidden">
        {rows.length === 0 ? (
          <div className="p-10 text-center text-ink-2">
            {scope === "mine" && everything.length > 0 ? (
              <>
                У вас здесь пока нет роликов.{" "}
                <Link href={href({ s: "all" })} className="text-accent underline-offset-2 hover:underline">Показать ролики команды</Link>
                {" · "}
              </>
            ) : (
              <>Пока пусто. </>
            )}
            <Link href="/videos/new" className="text-accent underline-offset-2 hover:underline">
              Создать ролик
            </Link>
          </div>
        ) : (
          <div className="overflow-x-auto"><table className="w-full min-w-[640px] text-[13px]">
            <thead className="border-b border-line text-left text-ink-2">
              <tr>
                <th className="px-4 py-3 font-medium">ID</th>
                <th className="px-4 py-3 font-medium">Название</th>
                <th className="px-4 py-3 font-medium">Тип</th>
                <th className="px-4 py-3 font-medium">Рубрика</th>
                <th className="px-4 py-3 font-medium">Этап</th>
                <th className="px-4 py-3 font-medium">Статус</th>
                <th className="px-4 py-3 font-medium">Автор</th>
                <th className="px-4 py-3 text-right font-medium">Стоимость</th>
                <th className="px-4 py-3 font-medium">{scope === "trash" ? "Удалён" : "Обновлён"}</th>
                <th className="px-4 py-3" />
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {rows.map((v) => {
                const si = STAGES.findIndex((s) => s.key === v.stage);
                return (
                  <tr key={v.id} className="hover:bg-page">
                    <td className="num whitespace-nowrap px-4 py-3 text-ink-2">
                      <Link href={`/videos/${v.id}`}>{videoCode(v.id)}</Link>
                    </td>
                    <td className="max-w-[320px] px-4 py-3">
                      <Link href={`/videos/${v.id}`} className="line-clamp-2 hover:underline">
                        {v.title || v.idea.slice(0, 80)}
                      </Link>
                    </td>
                    <td className="px-4 py-3"><TypeBadge type={v.type} /></td>
                    <td className="px-4 py-3 text-ink-2">{v.rubric || "—"}</td>
                    <td className="px-4 py-3">
                      <div className="flex gap-0.5">
                        {STAGES.slice(0, 7).map((s, i) => (
                          <span key={s.key} className={`h-1.5 w-3.5 rounded-sm ${i <= si ? "bg-ink" : "bg-line"}`} />
                        ))}
                      </div>
                      <div className="mt-1 text-[12px] text-ink-2">{STAGES[si]?.label}</div>
                    </td>
                    <td className="px-4 py-3"><StatusBadge status={v.status} note={v.status_note} /></td>
                    <td className="whitespace-nowrap px-4 py-3">{v.author_name}</td>
                    <td className="px-4 py-3 text-right"><Money value={v.total_cost} currency={env.costCurrency} /></td>
                    <td className="whitespace-nowrap px-4 py-3 text-ink-2">{relTime(scope === "trash" && v.deleted_at ? v.deleted_at : v.updated_at)}</td>
                    <td className="px-4 py-3 text-right">
                      {(user.role === "admin" || v.author_id === user.id) &&
                        (scope === "trash" ? <RestoreButton videoId={v.id} /> : <TrashButton videoId={v.id} compact />)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table></div>
        )}
        <div className="border-t border-line px-4 py-2.5 text-[12px] text-ink-2">
          Очередь: {q.running ?? 0} в работе, {q.queued ?? 0} ждут · параллельность {env.workerConcurrency}
        </div>
      </section>
    </div>
  );
}
