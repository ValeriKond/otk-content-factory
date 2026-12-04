import { db } from "@/lib/db";
import { hash, stableJson } from "@/lib/idempotency";

/**
 * Персонажи (маскоты). Жизненный цикл:
 * concepts (рисуются варианты) → choose (выбор концепта) → coding (Opus пишет компонент) → review (превью, правки) → ready.
 * Любая ошибка — status=error, продолжение вручную.
 */
export type CharacterStatus = "concepts" | "choose" | "coding" | "review" | "ready" | "error";

export interface CharacterRow {
  id: number;
  name: string;
  description: string;
  created_by: number;
  status: CharacterStatus;
  status_note: string;
  concepts_json: string;
  chosen_concept: string | null;
  code: string | null;
  code_version: number;
  voice_id: string | null;
  total_cost: number;
  created_at: string;
  updated_at: string;
}

export interface CharacterEvent {
  id: number;
  ts: string;
  actor: string;
  message: string;
  cost: number;
}

export type CharacterJobKind = "character.concepts" | "character.code";

export const CHARACTER_STATUS_LABEL: Record<CharacterStatus, string> = {
  concepts: "Рисуются концепты",
  choose: "Выберите концепт",
  coding: "Opus пишет персонажа",
  review: "Ждёт утверждения",
  ready: "Готов",
  error: "Ошибка",
};

export function listCharacters(): CharacterRow[] {
  return db().prepare("SELECT * FROM characters ORDER BY id DESC").all() as CharacterRow[];
}

export function getCharacter(id: number): CharacterRow | undefined {
  return db().prepare("SELECT * FROM characters WHERE id = ?").get(id) as CharacterRow | undefined;
}

export function createCharacter(name: string, description: string, userId: number): number {
  const r = db()
    .prepare("INSERT INTO characters (name, description, created_by) VALUES (?, ?, ?)")
    .run(name, description, userId);
  return Number(r.lastInsertRowid);
}

export function updateCharacter(id: number, fields: Partial<CharacterRow>) {
  const keys = Object.keys(fields);
  if (!keys.length) return;
  db()
    .prepare(`UPDATE characters SET ${keys.map((k) => `${k} = @${k}`).join(", ")}, updated_at = datetime('now') WHERE id = @id`)
    .run({ ...fields, id });
}

export function logCharacterEvent(characterId: number, actor: string, message: string, cost = 0) {
  const d = db();
  d.transaction(() => {
    d.prepare("INSERT INTO character_events (character_id, actor, message, cost) VALUES (?, ?, ?, ?)").run(characterId, actor, message, cost);
    if (cost) d.prepare("UPDATE characters SET total_cost = total_cost + ? WHERE id = ?").run(cost, characterId);
  })();
}

export function getCharacterEvents(characterId: number): CharacterEvent[] {
  return db()
    .prepare("SELECT id, ts, actor, message, cost FROM character_events WHERE character_id = ? ORDER BY id DESC LIMIT 100")
    .all(characterId) as CharacterEvent[];
}

/* ---- очередь задач персонажей ---- */

export interface CharacterJobRow {
  id: number;
  character_id: number;
  kind: CharacterJobKind;
  payload: string;
}

export function enqueueCharacterJob(characterId: number, kind: CharacterJobKind, payload: object = {}) {
  // Идемпотентно: та же задача персонажа (тип + параметры) не ставится повторно, пока предыдущая не завершилась
  const json = stableJson(payload);
  db()
    .prepare("INSERT OR IGNORE INTO character_jobs (character_id, kind, payload, dedupe_key) VALUES (?, ?, ?, ?)")
    .run(characterId, kind, json, `${characterId}:${kind}:${hash(json)}`);
}

export function claimCharacterJob(): CharacterJobRow | undefined {
  return db()
    .prepare(
      `UPDATE character_jobs SET status = 'running', started_at = datetime('now')
       WHERE id = (SELECT id FROM character_jobs WHERE status = 'queued' ORDER BY id LIMIT 1)
       RETURNING *`,
    )
    .get() as CharacterJobRow | undefined;
}

export function finishCharacterJob(id: number, error?: string) {
  db()
    .prepare("UPDATE character_jobs SET status = ?, error = ?, finished_at = datetime('now') WHERE id = ?")
    .run(error ? "failed" : "done", error ?? null, id);
}

export function characterJobPending(characterId: number) {
  return !!db()
    .prepare("SELECT 1 FROM character_jobs WHERE character_id = ? AND status IN ('queued','running') LIMIT 1")
    .get(characterId);
}

/** Готовые персонажи для выбора в ролике. */
export function readyCharacters(): Pick<CharacterRow, "id" | "name" | "chosen_concept">[] {
  return db().prepare("SELECT id, name, chosen_concept FROM characters WHERE status = 'ready' ORDER BY name").all() as Pick<
    CharacterRow,
    "id" | "name" | "chosen_concept"
  >[];
}
