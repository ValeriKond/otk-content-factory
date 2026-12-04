"use client";

import { useEffect, useState } from "react";

const FORMATS: Record<"clock" | "datetime" | "date", Intl.DateTimeFormatOptions> = {
  clock: { hour: "2-digit", minute: "2-digit", second: "2-digit" },
  datetime: { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" },
  date: { day: "2-digit", month: "2-digit", year: "numeric" },
};

/** Из базы приходит UTC («2026-11-24 09:50:12» или ISO) */
function parse(iso: string) {
  return new Date(iso.includes("T") ? iso : iso.replace(" ", "T") + "Z");
}

/**
 * Время в часовом поясе того, кто смотрит (сервер живёт в UTC). Форматирует браузер после загрузки —
 * до этого пустое место той же ширины, чтобы не мелькало чужое время.
 */
export function LocalTime({ iso, format = "clock" }: { iso: string; format?: "clock" | "datetime" | "date" }) {
  const [text, setText] = useState<string | null>(null);
  const [title, setTitle] = useState<string | undefined>(undefined);
  useEffect(() => {
    const d = parse(iso);
    const full = d.toLocaleString("ru-RU", { dateStyle: "long", timeStyle: "medium" });
    setText(d.toLocaleString("ru-RU", FORMATS[format]));
    setTitle(full);
  }, [iso, format]);
  return (
    <time dateTime={parse(iso).toISOString()} title={title}>
      {text ?? <span className="invisible">{format === "clock" ? "00:00:00" : format === "date" ? "00.00.0000" : "00.00, 00:00:00"}</span>}
    </time>
  );
}
