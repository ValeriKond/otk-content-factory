import { db } from "@/lib/db";

export interface StyleRow {
  id: number;
  name: string;
  description: string;
  source: "refs" | "video" | "preset";
  source_video_id: number | null;
  passport_json: string;
  examples_json: string;
  status: "analyzing" | "ready" | "error";
  status_note: string;
  created_by: number;
  total_cost: number;
  demo_code: string | null;
  demo_status: "none" | "generating" | "ready" | "error";
  demo_note: string;
  /** MP4 демо-сцены, отрендеренный в браузере пользователя */
  demo_video_key: string | null;
  /** Картинка-превью демо для библиотеки (кадр, снятый в браузере); demo_thumb_hash — от какого кода */
  demo_thumb_key: string | null;
  demo_thumb_hash: string | null;
  /** Набор готовых деталей в песочнице (например, "comic" — комикс ОТК); null — сцены пишутся с нуля */
  kit: "comic" | null;
  /** Набор анимированных фонов стиля (Bg.<set>.*) */
  bg_set: string | null;
  created_at: string;
  updated_at: string;
}

export function listStyles(): StyleRow[] {
  return db().prepare("SELECT * FROM styles ORDER BY id DESC").all() as StyleRow[];
}
export function readyStyles(): Pick<StyleRow, "id" | "name">[] {
  return db().prepare("SELECT id, name FROM styles WHERE status = 'ready' ORDER BY name").all() as Pick<StyleRow, "id" | "name">[];
}
export function getStyle(id: number): StyleRow | undefined {
  return db().prepare("SELECT * FROM styles WHERE id = ?").get(id) as StyleRow | undefined;
}
export function createStyle(s: { name: string; description: string; source: StyleRow["source"]; sourceVideoId?: number; examples?: string[]; createdBy: number }): number {
  const r = db()
    .prepare("INSERT INTO styles (name, description, source, source_video_id, examples_json, created_by) VALUES (?, ?, ?, ?, ?, ?)")
    .run(s.name, s.description, s.source, s.sourceVideoId ?? null, JSON.stringify(s.examples ?? []), s.createdBy);
  return Number(r.lastInsertRowid);
}
export function updateStyle(id: number, fields: Partial<StyleRow>) {
  const keys = Object.keys(fields);
  if (!keys.length) return;
  db()
    .prepare(`UPDATE styles SET ${keys.map((k) => `${k} = @${k}`).join(", ")}, updated_at = datetime('now') WHERE id = @id`)
    .run({ ...fields, id });
}
export function addStyleCost(id: number, cost: number) {
  if (cost) db().prepare("UPDATE styles SET total_cost = total_cost + ? WHERE id = ?").run(cost, id);
}
export function deleteStyle(id: number) {
  db().prepare("DELETE FROM styles WHERE id = ?").run(id);
}

/* ---- очередь анализа стилей ---- */
export function enqueueStyleJob(styleId: number, kind: "analyze" | "demo" = "analyze") {
  // Идемпотентно: тот же стиль и тип задачи не ставится повторно, пока предыдущая не завершилась
  db().prepare("INSERT OR IGNORE INTO style_jobs (style_id, kind, dedupe_key) VALUES (?, ?, ?)").run(styleId, kind, `${styleId}:${kind}`);
}
export function claimStyleJob(): { id: number; style_id: number; kind: "analyze" | "demo" } | undefined {
  return db()
    .prepare(
      `UPDATE style_jobs SET status = 'running', started_at = datetime('now')
       WHERE id = (SELECT id FROM style_jobs WHERE status = 'queued' ORDER BY id LIMIT 1) RETURNING id, style_id, kind`,
    )
    .get() as { id: number; style_id: number; kind: "analyze" | "demo" } | undefined;
}
export function finishStyleJob(id: number, error?: string) {
  db().prepare("UPDATE style_jobs SET status = ?, error = ?, finished_at = datetime('now') WHERE id = ?").run(error ? "failed" : "done", error ?? null, id);
}
