import { db } from "@/lib/db";

/**
 * Журнал администратора. Источники:
 *  video — ролики (задачи агентов, автопроверка), library — стили и персонажи, metrics — сбор метрик,
 *  server — ошибки сайта (серверные исключения), browser — ошибки в браузере пользователей.
 * ref — на что ссылается запись: "video:5", "style:3", "character:2", "channel:telegram", путь страницы.
 */
export type LogLevel = "error" | "warn" | "info";
export type LogSource = "video" | "library" | "metrics" | "server" | "browser";

export interface AppLogRow {
  id: number;
  ts: string;
  level: LogLevel;
  source: LogSource;
  message: string;
  ref: string | null;
  data: string | null;
  repeat: number;
  last_ts: string | null;
}

let writes = 0;

export function logApp(e: { level: LogLevel; source: LogSource; message: string; ref?: string | null; data?: unknown }) {
  try {
    const d = db();
    const message = e.message.slice(0, 1000);
    const data = e.data === undefined ? null : JSON.stringify(e.data).slice(0, 8000);
    // Та же запись за последние 30 минут — не новая строка, а +1 к счётчику (поток одинаковых ошибок не забивает журнал)
    const same = d
      .prepare(
        "SELECT id FROM app_logs WHERE level = ? AND source = ? AND message = ? AND COALESCE(ref,'') = COALESCE(?, '') AND COALESCE(last_ts, ts) >= datetime('now', '-30 minutes') ORDER BY id DESC LIMIT 1",
      )
      .get(e.level, e.source, message, e.ref ?? null) as { id: number } | undefined;
    if (same) {
      d.prepare("UPDATE app_logs SET repeat = repeat + 1, last_ts = datetime('now'), data = COALESCE(?, data) WHERE id = ?").run(data, same.id);
    } else {
      d.prepare("INSERT INTO app_logs (level, source, message, ref, data) VALUES (?, ?, ?, ?, ?)").run(e.level, e.source, message, e.ref ?? null, data);
    }
    // Храним 90 дней — чистим изредка
    if (++writes % 200 === 0) d.prepare("DELETE FROM app_logs WHERE ts < datetime('now', '-90 days')").run();
  } catch (err) {
    // Журнал не должен ронять основную работу
    console.error("applog write failed", err);
  }
}

export function listLogs(f: { level?: LogLevel; source?: LogSource; limit?: number } = {}): AppLogRow[] {
  const where: string[] = [];
  const args: unknown[] = [];
  if (f.level) {
    where.push(f.level === "warn" ? "level IN ('error','warn')" : "level = ?");
    if (f.level !== "warn") args.push(f.level);
  }
  if (f.source) {
    where.push("source = ?");
    args.push(f.source);
  }
  return db()
    .prepare(`SELECT * FROM app_logs ${where.length ? "WHERE " + where.join(" AND ") : ""} ORDER BY COALESCE(last_ts, ts) DESC LIMIT ?`)
    .all(...args, f.limit ?? 300) as AppLogRow[];
}

/** Сколько ошибок за последние сутки — для значка в меню */
export function recentErrorCount(): number {
  return (db().prepare("SELECT COUNT(*) n FROM app_logs WHERE level = 'error' AND COALESCE(last_ts, ts) >= datetime('now', '-1 day')").get() as { n: number }).n;
}

export function logCounts(): Record<LogSource, { error: number; warn: number }> {
  const rows = db()
    .prepare("SELECT source, level, SUM(repeat) n FROM app_logs WHERE COALESCE(last_ts, ts) >= datetime('now', '-1 day') AND level != 'info' GROUP BY source, level")
    .all() as { source: LogSource; level: "error" | "warn"; n: number }[];
  const out = { video: { error: 0, warn: 0 }, library: { error: 0, warn: 0 }, metrics: { error: 0, warn: 0 }, server: { error: 0, warn: 0 }, browser: { error: 0, warn: 0 } };
  for (const r of rows) out[r.source][r.level] = r.n;
  return out;
}
