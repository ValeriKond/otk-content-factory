"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { PLATFORM_INFO, PLATFORMS, type Platform, type PostRow, type PostStatus } from "@/lib/publish-shared";
import { PlatformBadge, PostPanel, StatusMark, type PanelVideo } from "./PostPanel";

export interface QueueGroup {
  video: PanelVideo & { stage: string };
  posts: PostRow[];
}

const DAY = 86_400_000;
const STATUS_LABEL: Record<"all" | PostStatus, string> = {
  all: "Все статусы",
  draft: "Черновики",
  review: "На согласовании",
  scheduled: "Запланировано",
  publishing: "Публикуется",
  published: "Опубликовано",
  failed: "Ошибка",
  cancelled: "Снято",
};

function startOfWeek(d: Date) {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); // понедельник
  return x;
}
const hhmm = (d: Date) => d.toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" });

/** Очередь публикаций: календарь недели, список роликов со статусом по площадкам, панель просмотра и правки. */
export function QueueBoard({ groups, canEditIds, canPublish }: { groups: QueueGroup[]; canEditIds: number[]; canPublish: boolean }) {
  const [weekOffset, setWeekOffset] = useState(0);
  const [platform, setPlatform] = useState<"all" | Platform>("all");
  const [status, setStatus] = useState<"all" | PostStatus>("all");
  const [selected, setSelected] = useState<number | null>(groups[0]?.video.id ?? null);
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => setNow(new Date()), []); // местное время — только в браузере

  const visible = useMemo(
    () =>
      groups
        // Ролик в списке, если хоть одна включённая площадка проходит фильтр; выключенные площадки показываются серыми
        .filter((g) => g.posts.some((p) => p.enabled && (platform === "all" || p.platform === platform) && (status === "all" || p.status === status))),
    [groups, platform, status],
  );
  const sel = groups.find((g) => g.video.id === selected);

  const week = now ? startOfWeek(new Date(now.getTime() + weekOffset * 7 * DAY)) : null;
  const days = week ? Array.from({ length: 7 }, (_, i) => new Date(week.getTime() + i * DAY)) : [];

  return (
    <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1fr)_380px]">
      <div className="min-w-0">
        {/* Календарь недели */}
        <section className="card p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <button className="btn h-8 border border-line px-2" onClick={() => setWeekOffset((w) => w - 1)} aria-label="Прошлая неделя">‹</button>
              <button className="btn h-8 border border-line px-3 text-[13px]" onClick={() => setWeekOffset(0)}>Эта неделя</button>
              <button className="btn h-8 border border-line px-2" onClick={() => setWeekOffset((w) => w + 1)} aria-label="Следующая неделя">›</button>
              {week && (
                <span className="text-[13px] text-ink-2">
                  {days[0].toLocaleDateString("ru-RU", { day: "numeric", month: "long" })} — {days[6].toLocaleDateString("ru-RU", { day: "numeric", month: "long" })}
                </span>
              )}
            </div>
            <span className="text-[12px] text-ink-3">время — ваше местное</span>
          </div>
          <div className="mt-3 overflow-x-auto">
          <div className="grid min-w-[790px] grid-cols-7 gap-1.5">
            {days.map((d) => {
              const isToday = now && d.toDateString() === now.toDateString();
              const items = visible.flatMap((g) =>
                g.posts
                  .filter((p) => p.enabled && (platform === "all" || p.platform === platform) && p.scheduled_at && new Date(p.scheduled_at).toDateString() === d.toDateString())
                  .map((p) => ({ g, p, at: new Date(p.scheduled_at!) })),
              ).sort((a, b) => a.at.getTime() - b.at.getTime());
              return (
                <div key={d.toISOString()} className={`min-h-[140px] min-w-[110px] rounded-[8px] border p-2 ${isToday ? "border-accent" : "border-line"}`}>
                  <div className={`text-[12px] ${isToday ? "font-medium text-accent" : "text-ink-2"}`}>
                    {d.toLocaleDateString("ru-RU", { weekday: "short", day: "numeric", month: "numeric" })}
                  </div>
                  <div className="mt-1.5 flex flex-col gap-1">
                    {items.map(({ g, p, at }) => (
                      <button
                        key={p.id}
                        onClick={() => setSelected(g.video.id)}
                        className={`flex items-center gap-1 rounded-[6px] border px-1 py-0.5 text-left text-[11px] ${selected === g.video.id ? "border-accent bg-accent-soft" : "border-line hover:border-ink-3"}`}
                        title={`${g.video.code} · ${g.video.title} · ${PLATFORM_INFO[p.platform].label}`}
                      >
                        <span className="num text-ink-2">{hhmm(at)}</span>
                        <PlatformBadge platform={p.platform} />
                        <StatusMark post={p} />
                      </button>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
          </div>
        </section>

        {/* Фильтры */}
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <select className="input h-8 w-auto py-0 text-[13px]" value={platform} onChange={(e) => setPlatform(e.target.value as typeof platform)}>
            <option value="all">Все площадки</option>
            {PLATFORMS.map((p) => (
              <option key={p} value={p}>{PLATFORM_INFO[p].label}</option>
            ))}
          </select>
          <select className="input h-8 w-auto py-0 text-[13px]" value={status} onChange={(e) => setStatus(e.target.value as typeof status)}>
            {(Object.keys(STATUS_LABEL) as (keyof typeof STATUS_LABEL)[]).filter((k) => k !== "cancelled").map((k) => (
              <option key={k} value={k}>{STATUS_LABEL[k]}</option>
            ))}
          </select>
          <span className="text-[12px] text-ink-3">✓ вышло · 🕓 запланировано · ? на согласовании · ✎ черновик · ! ошибка</span>
        </div>

        {/* Список роликов */}
        <section className="card mt-3 divide-y divide-line">
          {visible.length === 0 ? (
            <p className="p-5 text-[13px] text-ink-2">
              Пока нечего выкладывать. Ролик попадает сюда, когда на странице готового ролика нажать «Спланировать выкладку» — агент сразу пишет подписи под каждую площадку.
            </p>
          ) : (
            visible.map((g) => {
              const next = g.posts.filter((p) => p.enabled && p.scheduled_at && p.status === "scheduled").sort((a, b) => a.scheduled_at!.localeCompare(b.scheduled_at!))[0];
              return (
                <button
                  key={g.video.id}
                  onClick={() => setSelected(g.video.id)}
                  className={`flex w-full flex-wrap items-center gap-3 p-3 text-left sm:flex-nowrap ${selected === g.video.id ? "bg-accent-soft" : "hover:bg-page"}`}
                >
                  <div className="h-16 w-9 shrink-0 overflow-hidden rounded-[6px] bg-page">
                    {g.video.coverUrl && (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={g.video.coverUrl} alt="" className="h-full w-full object-cover" />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[14px]">
                      <span className="num text-ink-2">{g.video.code}</span> {g.video.title}
                    </div>
                    <div className="num mt-0.5 text-[12px] text-ink-2">
                      {next && now ? `ближайший выход: ${new Date(next.scheduled_at!).toLocaleString("ru-RU", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}` : "время не назначено"}
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {PLATFORMS.map((pl) => {
                      const p = g.posts.find((x) => x.platform === pl);
                      if (!p) return null;
                      return (
                        <span
                          key={pl}
                          title={
                            !p.enabled
                              ? `${PLATFORM_INFO[pl].label}: выключено — включить можно в панели справа`
                              : `${PLATFORM_INFO[pl].label}: ${STATUS_LABEL[p.status]}${p.scheduled_at && now ? `, ${new Date(p.scheduled_at).toLocaleString("ru-RU")}` : ""}${PLATFORM_INFO[pl].autopublish === "soon" ? " · скоро, вручную" : ""}`
                          }
                          className={`flex items-center gap-1 ${p.enabled ? "" : "opacity-40"}`}
                        >
                          <PlatformBadge platform={pl} dim={!p.enabled || (PLATFORM_INFO[pl].autopublish === "soon" && p.status !== "published")} />
                          <StatusMark post={p} />
                        </span>
                      );
                    })}
                  </div>
                </button>
              );
            })
          )}
        </section>
      </div>

      {/* Панель просмотра */}
      <aside className="card h-fit p-4 xl:sticky xl:top-4">
        {sel ? (
          <>
            <div className="mb-3 flex items-start justify-between gap-2">
              <div className="min-w-0 text-[14px]">
                <span className="num text-ink-2">{sel.video.code}</span> {sel.video.title}
              </div>
              <Link href={`/videos/${sel.video.id}`} className="shrink-0 text-[12px] text-ink-2 hover:text-ink">Ролик →</Link>
            </div>
            <PostPanel key={sel.video.id} video={sel.video} posts={sel.posts} canEdit={canEditIds.includes(sel.video.id)} canPublish={canPublish} />
          </>
        ) : (
          <p className="text-[13px] text-ink-2">Выберите ролик в списке или календаре.</p>
        )}
      </aside>
    </div>
  );
}
