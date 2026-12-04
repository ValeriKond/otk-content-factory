import Link from "next/link";
import { LocalTime } from "@/components/LocalTime";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { listLogs, logCounts, type LogLevel, type LogSource } from "@/lib/applog";
import { videoCode } from "@/lib/types";

const SOURCES: { key: LogSource; label: string; hint: string }[] = [
  { key: "video", label: "Ролики", hint: "Задачи агентов: сценарий, озвучка, код сцен, проверка" },
  { key: "library", label: "Библиотека", hint: "Стили и персонажи" },
  { key: "metrics", label: "Сбор метрик", hint: "Автоматический сбор с площадок каждые 3 часа" },
  { key: "server", label: "Сайт", hint: "Серверные ошибки страниц и действий" },
  { key: "browser", label: "Браузер", hint: "Ошибки у пользователей в браузере" },
];
const LEVELS: { key: LogLevel | "all"; label: string }[] = [
  { key: "all", label: "Все" },
  { key: "warn", label: "Ошибки и предупреждения" },
  { key: "error", label: "Только ошибки" },
];

/** Ссылка на объект записи: ролик, стиль, персонаж, канал метрик, страница */
function refLink(ref: string | null): { href: string; label: string } | null {
  if (!ref) return null;
  const [kind, id] = ref.split(":");
  if (kind === "video") return { href: `/videos/${id}`, label: videoCode(Number(id)) };
  if (kind === "style") return { href: `/library/styles/${id}`, label: `стиль #${id}` };
  if (kind === "character") return { href: `/library?tab=characters`, label: `персонаж #${id}` };
  if (kind === "channel") return { href: `/metrics?p=${id}`, label: id };
  if (ref.startsWith("/")) return { href: ref, label: ref };
  return null;
}

export default async function LogsPage({ searchParams }: PageProps<"/logs">) {
  const user = await requireUser();
  if (user.role !== "admin") notFound();
  const { s, l = "warn" } = (await searchParams) as { s?: string; l?: string };
  const source = SOURCES.find((x) => x.key === s)?.key;
  const level = (["error", "warn"] as const).find((x) => x === l);
  const rows = listLogs({ source, level });
  const counts = logCounts();
  const q = (next: { s?: string; l?: string }) => {
    const p = new URLSearchParams();
    const ss = "s" in next ? next.s : source;
    const ll = "l" in next ? next.l : l;
    if (ss) p.set("s", ss);
    if (ll) p.set("l", ll);
    return `/logs${p.size ? `?${p}` : ""}`;
  };

  return (
    <div className="max-w-[1400px]">
      <h1 className="text-[26px] font-normal">Логи</h1>
      <p className="mt-1 text-[13px] text-ink-2">
        Что сломалось в заводе: ролики, библиотека, автоматический сбор метрик, сайт и браузеры пользователей. Хранятся 90 дней. Видно только администратору.
      </p>

      <div className="mt-4 grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
        {SOURCES.map((x) => {
          const c = counts[x.key];
          return (
            <Link key={x.key} href={q({ s: source === x.key ? undefined : x.key })} className={`card p-4 hover:border-ink-3 ${source === x.key ? "border-accent" : ""}`} title={x.hint}>
              <div className="text-[14px]">{x.label}</div>
              <div className="mt-2 flex items-baseline gap-3">
                <span className={`num text-[22px] ${c.error ? "text-accent" : ""}`}>{c.error}</span>
                <span className="text-[12px] text-ink-2">ошибок за сутки</span>
              </div>
              <div className="text-[12px] text-ink-3">{c.warn} предупр.</div>
            </Link>
          );
        })}
      </div>

      <div className="mt-4 flex flex-wrap gap-2">
        {LEVELS.map((x) => (
          <Link key={x.key} href={q({ l: x.key === "all" ? "" : x.key })} className={`btn h-8 px-3 text-[13px] ${(l || "all") === x.key ? "bg-ink text-white" : "border border-line"}`}>
            {x.label}
          </Link>
        ))}
        {source && (
          <Link href={q({ s: undefined })} className="btn h-8 border border-line px-3 text-[13px]">
            Все источники ✕
          </Link>
        )}
      </div>

      <section className="card mt-3 p-5">
        {rows.length === 0 ? (
          <p className="text-[13px] text-ink-2">Записей нет — ничего не ломалось.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[820px] text-[13px]">
              <thead className="border-b border-line text-left text-ink-2">
                <tr>
                  <th className="w-36 py-2 font-medium">Когда</th>
                  <th className="w-24 py-2 font-medium">Уровень</th>
                  <th className="w-28 py-2 font-medium">Где</th>
                  <th className="py-2 font-medium">Что случилось</th>
                  <th className="w-32 py-2 font-medium">Объект</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {rows.map((r) => {
                  const link = refLink(r.ref);
                  return (
                    <tr key={r.id} className="align-top">
                      <td className="num py-2 text-ink-2">
                        <LocalTime iso={r.last_ts ?? r.ts} format="datetime" />
                        {r.repeat > 1 && (
                          <div className="text-[11px] text-accent">
                            ×{r.repeat} раз, впервые <LocalTime iso={r.ts} format="datetime" />
                          </div>
                        )}
                      </td>
                      <td className="py-2">
                        <span
                          className={`rounded-[4px] px-1.5 py-0.5 text-[11px] ${
                            r.level === "error" ? "bg-accent text-white" : r.level === "warn" ? "border border-accent text-accent" : "border border-line text-ink-2"
                          }`}
                        >
                          {r.level === "error" ? "ошибка" : r.level === "warn" ? "предупр." : "инфо"}
                        </span>
                      </td>
                      <td className="py-2 text-ink-2">{SOURCES.find((x) => x.key === r.source)?.label ?? r.source}</td>
                      <td className="py-2">
                        <div className="line-clamp-3 whitespace-pre-wrap break-words">{r.message}</div>
                        {(r.data || r.message.length > 220 || r.message.includes("\n")) && (
                          <details className="mt-1 text-[12px] text-ink-2">
                            <summary className="cursor-pointer">подробности</summary>
                            <pre className="mt-1 max-h-72 overflow-auto whitespace-pre-wrap break-all rounded bg-page p-2 text-[11px]">
                              {r.message}
                              {r.data ? `\n\n${pretty(r.data)}` : ""}
                            </pre>
                          </details>
                        )}
                      </td>
                      <td className="py-2">{link ? <Link href={link.href} className="hover:underline">{link.label}</Link> : <span className="text-ink-3">—</span>}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}

function pretty(data: string) {
  try {
    return JSON.stringify(JSON.parse(data), null, 2);
  } catch {
    return data;
  }
}
