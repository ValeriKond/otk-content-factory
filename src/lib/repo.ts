import { hash, stableJson } from "@/lib/idempotency";
import { db } from "@/lib/db";
import type {
  EventRow,
  JobKind,
  SceneRow,
  Stage,
  User,
  VideoRow,
  VideoStatus,
} from "@/lib/types";

/* ---------- Ролики ---------- */

export function getVideo(id: number): VideoRow | undefined {
  return db().prepare("SELECT * FROM videos WHERE id = ?").get(id) as VideoRow | undefined;
}

export interface VideoListItem extends VideoRow {
  author_name: string;
}

/** Ролики (без корзины); trash — только удалённые */
export function listVideos(opts: { trash?: boolean } = {}): VideoListItem[] {
  return db()
    .prepare(
      `SELECT v.*, u.name AS author_name FROM videos v JOIN users u ON u.id = v.author_id
       WHERE v.deleted_at IS ${opts.trash ? "NOT NULL" : "NULL"}
       ORDER BY ${opts.trash ? "v.deleted_at" : "v.updated_at"} DESC LIMIT 200`,
    )
    .all() as VideoListItem[];
}

export const TRASH_DAYS = 30;

/** В корзину: задачи ролика снимаются (ничего не оплачивается дальше), сам ролик и файлы пока целы */
export function trashVideo(id: number, userId: number) {
  const d = db();
  d.transaction(() => {
    d.prepare("UPDATE videos SET deleted_at = datetime('now'), deleted_by = ? WHERE id = ? AND deleted_at IS NULL").run(userId, id);
    d.prepare("UPDATE jobs SET status = 'failed', error = 'Ролик удалён в корзину', finished_at = datetime('now') WHERE video_id = ? AND status = 'queued'").run(id);
    d.prepare("UPDATE posts SET status = 'cancelled' WHERE video_id = ? AND status IN ('draft','review','scheduled')").run(id);
  })();
}

export function restoreVideo(id: number) {
  const d = db();
  d.transaction(() => {
    d.prepare("UPDATE videos SET deleted_at = NULL, deleted_by = NULL WHERE id = ?").run(id);
    d.prepare("UPDATE posts SET status = 'draft' WHERE video_id = ? AND status = 'cancelled'").run(id);
  })();
}

/** Окончательно удалить ролики из корзины старше 30 дней: строки (каскадом сцены, задачи, публикации) и папку файлов */
export function purgeTrash(): number[] {
  const d = db();
  const ids = (d.prepare(`SELECT id FROM videos WHERE deleted_at < datetime('now', '-${TRASH_DAYS} days')`).all() as { id: number }[]).map((r) => r.id);
  for (const id of ids) {
    d.prepare("UPDATE publications SET video_id = NULL, match_status = 'none' WHERE video_id = ?").run(id);
    d.prepare("DELETE FROM ref_assets WHERE owner_type = 'video' AND owner_id = ?").run(id);
    d.prepare("DELETE FROM videos WHERE id = ?").run(id);
  }
  return ids;
}

export function createVideo(input: {
  type: VideoRow["type"];
  rubric: string;
  format: VideoRow["format"];
  idea: string;
  materials: string;
  authorId: number;
  logoMode: VideoRow["logo_mode"];
  targetSec?: number | null;
}): number {
  const r = db()
    .prepare(
      `INSERT INTO videos (type, rubric, format, idea, materials, author_id, logo_mode, target_sec, stage, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'script', 'generating')`,
    )
    .run(input.type, input.rubric, input.format, input.idea, input.materials, input.authorId, input.logoMode, input.targetSec ?? null);
  return Number(r.lastInsertRowid);
}

export function setVideoState(id: number, stage: Stage, status: VideoStatus, note = "") {
  db()
    .prepare(
      "UPDATE videos SET stage = ?, status = ?, status_note = ?, updated_at = datetime('now') WHERE id = ?",
    )
    .run(stage, status, note, id);
}

export function updateVideo(id: number, fields: Partial<VideoRow>) {
  const keys = Object.keys(fields);
  if (!keys.length) return;
  const sql = `UPDATE videos SET ${keys.map((k) => `${k} = @${k}`).join(", ")}, updated_at = datetime('now') WHERE id = @id`;
  db().prepare(sql).run({ ...fields, id });
}

/* ---------- Сцены ---------- */

export function getScenes(videoId: number): SceneRow[] {
  return db()
    .prepare("SELECT * FROM scenes WHERE video_id = ? ORDER BY idx")
    .all(videoId) as SceneRow[];
}

export function getScene(id: number): SceneRow | undefined {
  return db().prepare("SELECT * FROM scenes WHERE id = ?").get(id) as SceneRow | undefined;
}

export function replaceScenes(
  videoId: number,
  scenes: { text: string; visual: string; durationSec: number; voice?: string }[],
) {
  const d = db();
  d.transaction(() => {
    d.prepare("DELETE FROM scenes WHERE video_id = ?").run(videoId);
    const ins = d.prepare(
      "INSERT INTO scenes (video_id, idx, text, visual, duration_sec, voice_text) VALUES (?, ?, ?, ?, ?, ?)",
    );
    scenes.forEach((s, i) => ins.run(videoId, i, s.text, s.visual, s.durationSec, s.voice?.trim() ?? ""));
  })();
}

export function updateScene(id: number, fields: Partial<SceneRow>) {
  const keys = Object.keys(fields);
  if (!keys.length) return;
  const sql = `UPDATE scenes SET ${keys.map((k) => `${k} = @${k}`).join(", ")}, updated_at = datetime('now') WHERE id = @id`;
  db().prepare(sql).run({ ...fields, id });
}

/* ---------- Журнал событий и затраты ---------- */

export function logEvent(e: {
  videoId: number;
  stage: string;
  actor: string;
  message: string;
  cost?: number;
  durationMs?: number;
  data?: unknown;
}) {
  const d = db();
  d.transaction(() => {
    d.prepare(
      "INSERT INTO events (video_id, stage, actor, message, cost, duration_ms, data) VALUES (?, ?, ?, ?, ?, ?, ?)",
    ).run(
      e.videoId,
      e.stage,
      e.actor,
      e.message,
      e.cost ?? 0,
      e.durationMs ?? null,
      e.data === undefined ? null : JSON.stringify(e.data),
    );
    if (e.cost) {
      d.prepare("UPDATE videos SET total_cost = total_cost + ? WHERE id = ?").run(e.cost, e.videoId);
    }
  })();
}

export function getEvents(videoId: number): EventRow[] {
  return db()
    .prepare("SELECT * FROM events WHERE video_id = ? ORDER BY id DESC LIMIT 300")
    .all(videoId) as EventRow[];
}

/* ---------- Очередь задач ---------- */

export interface JobRow {
  id: number;
  video_id: number;
  kind: JobKind;
  payload: string;
  status: string;
}

/** Полные правки автора, включая запросы, после которых генерация упала. */
export function scriptFeedback(videoId: number, throughJob: number): string[] {
  const rows = db().prepare(
    "SELECT payload FROM jobs WHERE video_id = ? AND kind = 'script.generate' AND id <= ? ORDER BY id",
  ).all(videoId, throughJob) as { payload: string }[];
  return rows.flatMap(({ payload }) => {
    const { feedback } = JSON.parse(payload);
    return typeof feedback === "string" && feedback.trim() ? [feedback.trim()] : [];
  });
}

/**
 * Поставить задачу ролика. Идемпотентно: та же задача (ролик + тип + параметры) не ставится повторно,
 * пока предыдущая в очереди или выполняется — двойной клик или повтор запроса не оплачивают модель дважды.
 * Возвращает false, если такая задача уже есть.
 */
export function enqueue(videoId: number, kind: JobKind, payload: object = {}): boolean {
  const json = stableJson(payload);
  const key = `${videoId}:${kind}:${hash(json)}`;
  const r = db()
    .prepare("INSERT OR IGNORE INTO jobs (video_id, kind, payload, dedupe_key) VALUES (?, ?, ?, ?)")
    .run(videoId, kind, json, key);
  return r.changes > 0;
}



/** Атомарно забирает следующую задачу. Безопасно при нескольких воркерах. */
export function claimJob(): JobRow | undefined {
  return db()
    .prepare(
      `UPDATE jobs SET status = 'running', started_at = datetime('now')
       WHERE id = (SELECT id FROM jobs WHERE status = 'queued' ORDER BY id LIMIT 1)
       RETURNING *`,
    )
    .get() as JobRow | undefined;
}

export function finishJob(id: number, error?: string) {
  db()
    .prepare("UPDATE jobs SET status = ?, error = ?, finished_at = datetime('now') WHERE id = ?")
    .run(error ? "failed" : "done", error ?? null, id);
}

/** Задачи, зависшие в running после падения воркера, возвращаются в очередь. */
export function requeueStale() {
  const d = db();
  d.prepare("UPDATE jobs SET status = 'queued' WHERE status = 'running' AND started_at < datetime('now', '-20 minutes')").run();
  d.prepare("UPDATE character_jobs SET status = 'queued' WHERE status = 'running' AND started_at < datetime('now', '-20 minutes')").run();
}

/**
 * Старт воркера: всё, что числится «выполняется», осталось от прошлого процесса (воркер один) — возвращаем в очередь.
 * Это не повтор после ошибки, а восстановление после перезапуска сервера.
 */
export function requeueOrphanedOnStartup(): { videoIds: number[]; characterIds: number[] } {
  const d = db();
  const videoIds = (d.prepare("SELECT DISTINCT video_id FROM jobs WHERE status = 'running'").all() as { video_id: number }[]).map((r) => r.video_id);
  const characterIds = (d.prepare("SELECT DISTINCT character_id FROM character_jobs WHERE status = 'running'").all() as { character_id: number }[]).map(
    (r) => r.character_id,
  );
  d.prepare("UPDATE jobs SET status = 'queued' WHERE status = 'running'").run();
  d.prepare("UPDATE character_jobs SET status = 'queued' WHERE status = 'running'").run();
  d.prepare("UPDATE style_jobs SET status = 'queued' WHERE status = 'running'").run();
  return { videoIds, characterIds };
}

/** Остановка ролика: снять из очереди все его задачи, незавершённые сцены перевести в «не готово». */
export function haltVideoJobs(videoId: number, reason: string) {
  const d = db();
  d.transaction(() => {
    d.prepare(
      "UPDATE jobs SET status = 'failed', error = ?, finished_at = datetime('now') WHERE video_id = ? AND status = 'queued'",
    ).run(reason, videoId);
    d.prepare(
      "UPDATE scenes SET code_status = 'none', updated_at = datetime('now') WHERE video_id = ? AND code_status = 'generating'",
    ).run(videoId);
  })();
  releaseStuckQa(videoId);
}

/**
 * Сцена «на проверке кадров», а задачи проверки уже нет (ролик остановили, задачу сняли) — иначе проверка
 * висит вечно. Возвращаем сцену в «ждёт браузер»: после перезапуска проверка пройдёт заново.
 */
export function releaseStuckQa(videoId?: number): number {
  return db()
    .prepare(
      `UPDATE scenes SET qa_status = 'pending'
       WHERE qa_status = 'reviewing' ${videoId ? "AND video_id = @v" : ""}
         AND NOT EXISTS (SELECT 1 FROM jobs j WHERE j.video_id = scenes.video_id AND j.kind = 'scene.vqa'
                         AND j.status IN ('queued','running') AND json_extract(j.payload, '$.sceneId') = scenes.id)`,
    )
    .run(videoId ? { v: videoId } : {}).changes;
}

export function videoStatus(videoId: number): string | undefined {
  return (db().prepare("SELECT status FROM videos WHERE id = ?").get(videoId) as { status: string } | undefined)?.status;
}

export function hasPendingJob(videoId: number, kind: JobKind) {
  return !!db()
    .prepare("SELECT 1 FROM jobs WHERE video_id = ? AND kind = ? AND status IN ('queued','running') LIMIT 1")
    .get(videoId, kind);
}

export function queueStats() {
  return db()
    .prepare("SELECT status, COUNT(*) AS n FROM jobs WHERE status IN ('queued','running') GROUP BY status")
    .all() as { status: string; n: number }[];
}

/* ---------- Пользователи ---------- */

export function getUserByLogin(login: string) {
  return db().prepare("SELECT * FROM users WHERE login = ?").get(login) as
    | (User & { password_hash: string })
    | undefined;
}

export function getUser(id: number): User | undefined {
  return db().prepare("SELECT id, login, name, role, disabled FROM users WHERE id = ?").get(id) as
    | User
    | undefined;
}
