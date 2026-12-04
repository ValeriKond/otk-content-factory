import { indexTone, type Bench } from "@/lib/metrics/benchmarks";

const fmt = (x: number) => (x >= 10 ? Math.round(x).toString() : x.toFixed(1).replace(".", ","));

/** Индекс к медиане канала: «×1,8» — в 1,8 раза больше обычного. Цвет — хуже (<0,7) / лучше (>1,3) обычного */
export function IndexBadge({ b }: { b: Bench | undefined }) {
  if (!b || b.index === null) return <span className="text-ink-3">—</span>;
  const tone = indexTone(b.index);
  const title =
    `Просмотры ÷ медиана канала (${Math.round(b.median ?? 0).toLocaleString("ru-RU")}) по ${b.n} публикациям того же формата старше 7 дней.` +
    (b.young ? " Публикации меньше 7 дней — ещё набирает, индекс предварительный." : b.n < 8 ? " Мало публикаций для сравнения — предварительно." : "");
  return (
    <span
      title={title}
      className={`num inline-block rounded-[4px] px-1.5 py-0.5 text-[12px] ${
        tone === "high" ? "bg-ink text-white" : tone === "low" ? "bg-accent-soft text-accent" : "border border-line text-ink"
      } ${b.preliminary ? "opacity-60" : ""}`}
    >
      ×{fmt(b.index)}
      {b.preliminary ? "*" : ""}
    </span>
  );
}

/** Место в канале: «лучше 80% публикаций» */
export function PctCell({ b }: { b: Bench | undefined }) {
  if (!b || b.pct === null) return <span className="text-ink-3">—</span>;
  return (
    <span className="num" title={`Лучше ${b.pct}% публикаций своего канала того же формата (по ${b.n})`}>
      {b.pct}%
    </span>
  );
}

export const erText = (b: Bench | undefined) => (b?.er === null || b?.er === undefined ? "—" : `${(b.er * 100).toFixed(1).replace(".", ",")}%`);
