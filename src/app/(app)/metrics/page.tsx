import Link from "next/link";
import { LocalTime } from "@/components/LocalTime";
import { requireUser } from "@/lib/auth";
import { env } from "@/lib/env";
import { listVideos } from "@/lib/repo";
import { videoCode } from "@/lib/types";
import { Money, relTime } from "@/components/ui";
import { PLATFORM_LABEL, factoryTotals, listChannels, listPublications, type Platform } from "@/lib/metrics";
import { PublicationLink, SyncButton } from "@/components/metrics/PublicationLink";
import { requestSyncAction } from "./actions";
import { benchmarks, channelMedians } from "@/lib/metrics/benchmarks";
import { IndexBadge, PctCell, erText } from "@/components/metrics/IndexBadge";
import { ContentUnits } from "./ContentUnits";

const KIND: Record<string, string> = { clip: "клип", video: "видео", post: "пост" };
const n = (v: number | null | undefined) => (v === null || v === undefined ? "—" : v.toLocaleString("ru-RU"));

export default async function MetricsPage({ searchParams }: PageProps<"/metrics">) {
  await requireUser();
  const { p, t, sort, linked } = (await searchParams) as { p?: string; t?: string; sort?: string; linked?: string };
  const tab = t === "units" ? "units" : "overview";
  const platform = (["youtube", "rutube", "vk", "telegram", "max"] as const).find((x) => x === p);
  const channels = listChannels();
  const all = listPublications();
  const bench = benchmarks();
  const medians = channelMedians();
  let pubs = platform ? all.filter((x) => x.platform === platform) : all;
  if (linked === "1") pubs = pubs.filter((x) => x.match_status === "confirmed");
  if (sort === "index") pubs = [...pubs].sort((a, b) => (bench.get(b.id)?.index ?? -1) - (bench.get(a.id)?.index ?? -1));
  const q = (next: Record<string, string | undefined>) => {
    const sp = new URLSearchParams();
    const cur = { p: platform, sort, linked, ...next };
    for (const [k, v] of Object.entries(cur)) if (v) sp.set(k, v);
    return `/metrics${sp.size ? `?${sp}` : ""}`;
  };
  const totals = factoryTotals();
  const videos = listVideos().map((v) => ({ id: v.id, label: `${videoCode(v.id)} · ${v.title || "без названия"}`.slice(0, 60) }));
  const suggested = all.filter((x) => x.match_status === "suggested");

  const byPlatform = (pl: Platform) => {
    const rows = all.filter((x) => x.platform === pl);
    return {
      count: rows.length,
      views: rows.reduce((s, x) => s + (x.views ?? 0), 0),
      react24: rows.reduce((s, x) => s + (x.likes_last_24h ?? 0) + (x.comments_last_24h ?? 0), 0),
    };
  };

  return (
    <div className="max-w-[1400px]">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[26px] font-normal">Метрики</h1>
          <p className="mt-1 text-[13px] text-ink-2">
            Публичные цифры каналов ОТК из хранилища данных (DWH): сбор каждый час, вся история каналов. Подробные графики и фильтры —{" "}
            <a href="https://metabase.otk.su/dashboard/124" target="_blank" rel="noreferrer" className="text-accent hover:underline">дашборд в Metabase</a>.
          </p>
        </div>
        <SyncButton action={requestSyncAction} />
      </div>

      <div className="mt-3 flex gap-1 border-b border-line">
        {[
          ["overview", "Обзор", "/metrics"],
          ["units", "Единица контента", "/metrics?t=units"],
        ].map(([k, l, href]) => (
          <Link key={k} href={href} className={`-mb-px border-b-2 px-3 py-2 text-[14px] ${tab === k ? "border-accent text-accent" : "border-transparent text-ink-2 hover:text-ink"}`}>
            {l}
          </Link>
        ))}
      </div>

      {tab === "units" ? (
        <ContentUnits bench={bench} />
      ) : (
      <>

      {/* Каналы */}
      <div className="mt-4 grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
        {channels.map((c) => {
          const s = byPlatform(c.platform);
          const needs = c.last_error?.startsWith("⚙");
          return (
            <Link
              key={c.id}
              href={q({ p: platform === c.platform ? undefined : c.platform })}
              className={`card p-4 hover:border-ink-3 ${platform === c.platform ? "border-accent" : ""}`}
            >
              <div className="flex items-center justify-between">
                <span className="text-[15px]">{PLATFORM_LABEL[c.platform]}</span>
                <span className={`h-2 w-2 rounded-full ${c.last_error ? (needs ? "bg-ink-3" : "bg-accent") : c.last_sync ? "bg-ink" : "bg-ink-3"}`} />
              </div>
              <div className="num mt-2 text-[22px]">{n(s.views)}</div>
              <div className="text-[12px] text-ink-2">просмотров · {s.count} публ.{c.subscribers ? ` · ${c.subscribers.toLocaleString("ru-RU")} подп.` : ""}</div>
              <div className="text-[12px] text-ink-2" title="Новых лайков/реакций и комментариев за последние 24 часа">
                {s.react24 ? `+${s.react24.toLocaleString("ru-RU")} реакций за 24 ч` : "реакций за 24 ч нет"}
              </div>
              <div className="mt-1 text-[11px] text-ink-2" title="Обычный результат канала: медиана просмотров публикаций старше 7 дней — с ней сравнивается индекс">
                {medians
                  .filter((m) => m.channel_id === c.id && m.n >= 3)
                  .map((m) => `${KIND[m.kind]} ≈ ${Math.round(m.median).toLocaleString("ru-RU")}`)
                  .join(" · ") || "медиана — мало данных"}
              </div>
              <div className={`mt-2 line-clamp-2 text-[11px] ${c.last_error && !needs ? "text-accent" : "text-ink-3"}`}>
                {c.last_error ? c.last_error.replace(/^⚙ /, "Не подключено: ") : c.last_sync ? `обновлено ${relTime(c.last_sync)}` : "ещё не собиралось"}
              </div>
            </Link>
          );
        })}
      </div>

      {/* Предложенные совпадения */}
      {suggested.length > 0 && (
        <section className="card mt-4 p-5">
          <h2 className="text-[17px] font-normal">Похоже на ролики завода — подтвердите</h2>
          <ul className="mt-3 divide-y divide-line text-[13px]">
            {suggested.map((x) => (
              <li key={x.id} className="flex flex-wrap items-center gap-3 py-2">
                <span className="w-20 text-ink-2">{PLATFORM_LABEL[x.platform]}</span>
                <a href={x.url} target="_blank" rel="noreferrer" className="min-w-0 flex-1 truncate hover:underline">{x.title}</a>
                <PublicationLink pubId={x.id} videoId={x.video_id} status={x.match_status} suggestedTitle={x.video_title} videos={videos} />
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* Ролики завода */}
      <section className="card mt-4 p-5">
        <h2 className="text-[17px] font-normal">Ролики завода</h2>
        {totals.length === 0 ? (
          <p className="mt-2 text-[13px] text-ink-2">
            Пока ни одна публикация не связана с роликом завода. Выберите ролик в колонке «Ролик завода» ниже — или подтвердите предложенное совпадение.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="mt-3 w-full min-w-[640px] text-[13px]">
              <thead className="border-b border-line text-left text-ink-2">
                <tr>
                  <th className="py-2 font-medium">Ролик</th>
                  <th className="py-2 font-medium">Площадки</th>
                  <th className="py-2 text-right font-medium">Просмотры</th>
                  <th className="px-2 py-2 text-right font-medium" title="Лайки (YouTube, VK, Rutube) или сумма реакций (Telegram). MAX реакции не отдаёт. Наведите на число — разбивка по эмодзи (Telegram)">Лайки / реакции</th>
                  <th className="whitespace-nowrap px-2 py-2 text-right font-medium" title="Новых лайков/реакций и комментариев за последние 24 часа">+24 ч</th>
                  <th className="py-2 text-right font-medium">Стоимость</th>
                  <th className="py-2 text-right font-medium">₽ за 1000 просм.</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {totals.map((t) => (
                  <tr key={t.video_id}>
                    <td className="py-2"><Link href={`/videos/${t.video_id}`} className="hover:underline"><span className="num text-ink-2">{videoCode(t.video_id)}</span> {t.title}</Link></td>
                    <td className="py-2 text-ink-2">{t.platforms.split(",").map((x) => PLATFORM_LABEL[x as Platform]).join(", ")}</td>
                    <td className="num py-2 text-right">{n(t.views)}</td>
                    <td className="num py-2 text-right">{n(t.likes)}</td>
                    <td className="py-2 text-right"><Money value={t.cost} currency={env.costCurrency} /></td>
                    <td className="num py-2 text-right">{t.views ? ((t.cost / t.views) * 1000).toFixed(2) : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Публикации */}
      <section className="card mt-4 p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-[17px] font-normal">Публикации{platform ? ` · ${PLATFORM_LABEL[platform]}` : ""}</h2>
          <div className="flex flex-wrap items-center gap-2 text-[13px]">
            <Link href={q({ sort: sort === "index" ? undefined : "index" })} className={`btn h-8 px-3 ${sort === "index" ? "bg-ink text-white" : "border border-line"}`}>
              Сначала лучшие
            </Link>
            <Link href={q({ linked: linked === "1" ? undefined : "1" })} className={`btn h-8 px-3 ${linked === "1" ? "bg-ink text-white" : "border border-line"}`}>
              Только ролики завода
            </Link>
            {platform && <Link href={q({ p: undefined })} className="text-ink-2 hover:text-ink">Все площадки</Link>}
          </div>
        </div>
        <p className="mt-1 text-[12px] text-ink-2">
          «Индекс» — во сколько раз больше обычного для своего канала и формата (×1 — как обычно, ×2 — вдвое лучше). Между площадками сравнивайте индекс и место, не просмотры: площадки считают просмотр по-разному. * — публикации меньше 7 дней, ещё набирает.
        </p>
        {pubs.length === 0 ? (
          <p className="mt-2 text-[13px] text-ink-2">Пока пусто — данные подтягиваются из DWH раз в 15 минут.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="mt-3 w-full min-w-[1240px] text-[13px]">
              <thead className="border-b border-line text-left text-ink-2">
                <tr>
                  <th className="w-24 py-2 font-medium">Дата</th>
                  <th className="w-24 py-2 font-medium">Площадка</th>
                  <th className="py-2 font-medium">Публикация</th>
                  <th className="py-2 text-right font-medium">Просмотры</th>
                  <th className="whitespace-nowrap px-2 py-2 text-right font-medium" title="Прирост просмотров за последние 24 часа">+24 ч</th>
                  <th className="px-2 py-2 text-right font-medium" title="Просмотры ÷ медиана канала того же формата">Индекс</th>
                  <th className="px-2 py-2 text-right font-medium" title="Лучше какой доли публикаций своего канала">Место</th>
                  <th className="px-2 py-2 text-right font-medium" title="(лайки + комментарии + репосты) ÷ просмотры">Вовлеч.</th>
                  <th className="py-2 text-right font-medium">Лайки</th>
                  <th className="px-2 py-2 text-right font-medium" title="Комментарии: VK и Rutube. В Telegram у канала нет обсуждения, YouTube — нужен ключ API">Комм.</th>
                  <th className="px-2 py-2 text-right font-medium" title="Репосты: публично только у VK">Репосты</th>
                  <th className="py-2 pl-4 font-medium">Ролик завода</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {pubs.map((x) => (
                  <tr key={x.id} className="align-top">
                    <td className="num py-2 text-ink-2">{x.published_at ? <LocalTime iso={x.published_at} format="date" /> : "—"}</td>
                    <td className="whitespace-nowrap py-2 pr-2 text-ink-2">
                      {PLATFORM_LABEL[x.platform]} <span className="text-[11px] text-ink-3">{KIND[x.kind]}</span>
                    </td>
                    <td className="max-w-[420px] py-2">
                      <a href={x.url} target="_blank" rel="noreferrer" className="line-clamp-2 hover:underline">{x.title}</a>
                    </td>
                    <td className="num py-2 text-right">{n(x.views)}</td>
                    <td className="num py-2 text-right text-ink-2">{x.views_24h ? `+${n(x.views_24h)}` : "—"}</td>
                    <td className="px-2 py-2 text-right"><IndexBadge b={bench.get(x.id)} /></td>
                    <td className="px-2 py-2 text-right"><PctCell b={bench.get(x.id)} /></td>
                    <td className="num px-2 py-2 text-right text-ink-2">{erText(bench.get(x.id))}</td>
                    <td className="num px-2 py-2 text-right" title={x.reactions_breakdown ?? undefined}>
                      {n(x.likes)}
                      {x.reactions_breakdown && <div className="text-[11px] font-normal text-ink-3">{x.reactions_breakdown}</div>}
                    </td>
                    <td className="num px-2 py-2 text-right text-ink-2" title="лайков/реакций · комментариев за 24 ч">
                      {x.likes_last_24h || x.comments_last_24h ? `+${x.likes_last_24h ?? 0}${x.comments_last_24h ? ` · 💬${x.comments_last_24h}` : ""}` : "—"}
                    </td>
                    <td className="num px-2 py-2 text-right">{n(x.comments)}</td>
                    <td className="num px-2 py-2 text-right">{n(x.shares)}</td>
                    <td className="py-2 pl-4">
                      <PublicationLink pubId={x.id} videoId={x.video_id} status={x.match_status} suggestedTitle={x.video_title} videos={videos} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
      </>
      )}
    </div>
  );
}
