import React from "react";
import Link from "next/link";
import { STAGES, STATUS_LABEL, type Stage, type VideoStatus } from "@/lib/types";
import { IconCheck, IconClock, IconSpinner, IconWarn } from "@/components/icons";

/** Статусы без цвета: форма, иконка и насыщенность серого. Цвет — только у ошибки (бордовый текст). */
export function StatusBadge({ status, note }: { status: VideoStatus; note?: string }) {
  const label = note && status === "generating" ? note : STATUS_LABEL[status];
  switch (status) {
    case "awaiting_approval":
      return (
        <span className="inline-flex items-center gap-2 font-semibold text-ink">
          <span className="h-2 w-2 rounded-full bg-ink" /> {label}
        </span>
      );
    case "generating":
      return (
        <span className="inline-flex items-center gap-2 text-ink-2">
          <IconSpinner /> {label}
        </span>
      );
    case "error":
      return (
        <span className="inline-flex items-center gap-2 font-medium text-accent" title={note}>
          <IconWarn /> {label}
        </span>
      );
    case "done":
      return (
        <span className="inline-flex items-center gap-2 text-ink-2">
          <IconCheck /> {label}
        </span>
      );
    case "cancelled":
      return <span className="text-ink-3 line-through">{label}</span>;
  }
}

/** Этапы, которые ещё не реализованы: ролик их пропускает, и степпер не должен показывать их пройденными. */
const NOT_YET: Stage[] = [];

export function Stepper({
  stage,
  status,
  videoId,
  viewing,
}: {
  stage: Stage;
  status: VideoStatus;
  videoId?: number;
  viewing?: Stage;
}) {
  const current = STAGES.findIndex((s) => s.key === stage);
  return (
    <ol className="flex items-start">
      {STAGES.filter((s) => s.key !== "publish").map((s) => {
        // «Выкладка» — не обязательный этап: ролик готов после финала, выкладка планируется отдельно (в «Очереди»)
        const i = STAGES.findIndex((x) => x.key === s.key);
        if (NOT_YET.includes(s.key)) {
          return (
            <li key={s.key} className="flex flex-1 flex-col items-center gap-2" title="Этап ещё не подключён — ролик его пропускает">
              <div className="flex w-full items-center">
                <span className="h-6 w-6 shrink-0 rounded-full border border-dashed border-ink-3" />
                <span className="mx-1 h-px flex-1 border-t border-dashed border-line" />
              </div>
              <span className="text-[12px] text-ink-3">{s.label} · скоро</span>
            </li>
          );
        }
        const passed = i < current || (i === current && status === "done");
        const active = i === current && status !== "done";
        const viewed = viewing === s.key && !active;
        // Пройденные этапы и текущий — ссылки: пройденные открываются в режиме просмотра.
        const href = videoId && (passed || active) ? `/videos/${videoId}${active ? "" : `?view=${s.key}`}` : null;
        const Wrap = ({ children }: { children: React.ReactNode }) =>
          href ? (
            <Link href={href} scroll={false} className="group flex flex-col items-center gap-2" title={active ? "Текущий этап" : "Посмотреть этап"}>
              {children}
            </Link>
          ) : (
            <div className="flex flex-col items-center gap-2">{children}</div>
          );
        return (
          <li key={s.key} className="flex flex-1 flex-col items-center gap-2 last:flex-none">
            <div className="flex w-full items-center">
              <Wrap>
                <span
                  className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full border ${
                    viewed
                      ? "border-ink bg-ink text-white"
                      : passed
                        ? "border-ink-3 text-ink-2 group-hover:border-ink group-hover:text-ink"
                        : active
                          ? "border-accent bg-accent"
                          : "border-line bg-surface"
                  }`}
                >
                  {passed ? <IconCheck size={14} /> : active ? <span className="h-2 w-2 rounded-full bg-white" /> : null}
                </span>
              </Wrap>
              {i < STAGES.length - 1 && <span className="mx-1 h-px flex-1 bg-line" />}
            </div>
            <Wrap>
              <span
                className={`text-[12px] ${
                  active || viewed ? "font-semibold text-ink" : passed ? "text-ink-2 group-hover:text-ink group-hover:underline" : "text-ink-3"
                }`}
              >
                {s.label}
              </span>
            </Wrap>
          </li>
        );
      })}
    </ol>
  );
}

export function Money({ value, currency }: { value: number; currency: string }) {
  return (
    <span className="num">
      {value.toLocaleString("ru-RU", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} {currency}
    </span>
  );
}

export function TypeBadge({ type }: { type: "marketing" | "training" }) {
  return (
    <span className="inline-flex h-6 items-center rounded-[4px] border border-line px-2 text-[12px] text-ink-2">
      {type === "marketing" ? "Маркетинг" : "Обучение"}
    </span>
  );
}

export function Section({ title, aside, children, className = "" }: { title: string; aside?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <section className={`card p-5 ${className}`}>
      <div className="mb-4 flex items-center justify-between gap-3">
        <h2 className="text-[17px] font-normal">{title}</h2>
        {aside}
      </div>
      {children}
    </section>
  );
}

export function relTime(iso: string) {
  const d = new Date(iso.includes("T") ? iso : iso.replace(" ", "T") + "Z");
  const diff = (Date.now() - d.getTime()) / 1000;
  if (diff < 60) return "только что";
  if (diff < 3600) return `${Math.floor(diff / 60)} мин назад`;
  if (diff < 86400) return `${Math.floor(diff / 3600)} ч назад`;
  return d.toLocaleDateString("ru-RU", { day: "numeric", month: "short" });
}

export function clock(iso: string) {
  const d = new Date(iso.includes("T") ? iso : iso.replace(" ", "T") + "Z");
  return d.toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit", second: "2-digit" });
}

export { IconClock };
