import crypto from "node:crypto";
import bcrypt from "bcryptjs";
import { db } from "@/lib/db";
import type { Role } from "@/lib/types";

/**
 * Команда и приглашения по ссылке. В базе — только хеш токена: ссылку видно один раз, при создании.
 * Приглашение одноразовое и с ограниченным сроком; принятие атомарное (двойной клик не создаст двух пользователей).
 */

export const INVITE_DAYS = 7;
const hashToken = (t: string) => crypto.createHash("sha256").update(t).digest("hex");

export interface TeamUser {
  id: number;
  login: string;
  name: string;
  role: Role;
  disabled: number;
  created_at: string;
}
export interface InviteRow {
  id: number;
  role: Role;
  note: string;
  created_by: number;
  created_at: string;
  expires_at: string;
  used_by: number | null;
  used_at: string | null;
  revoked: number;
}

export function listTeam(): TeamUser[] {
  return db().prepare("SELECT id, login, name, role, disabled, created_at FROM users ORDER BY disabled, id").all() as TeamUser[];
}

export function listInvites(): (InviteRow & { used_name: string | null })[] {
  return db()
    .prepare(
      `SELECT i.*, u.name AS used_name FROM invites i LEFT JOIN users u ON u.id = i.used_by
       WHERE i.revoked = 0 AND (i.used_at IS NOT NULL OR i.expires_at > datetime('now'))
       ORDER BY i.id DESC LIMIT 50`,
    )
    .all() as (InviteRow & { used_name: string | null })[];
}

export function createInvite(role: Role, note: string, createdBy: number): string {
  const token = crypto.randomBytes(24).toString("base64url");
  db()
    .prepare(`INSERT INTO invites (token_hash, role, note, created_by, expires_at) VALUES (?, ?, ?, ?, datetime('now', '+${INVITE_DAYS} days'))`)
    .run(hashToken(token), role, note.trim().slice(0, 120), createdBy);
  return token;
}

export function revokeInvite(id: number) {
  db().prepare("UPDATE invites SET revoked = 1 WHERE id = ? AND used_at IS NULL").run(id);
}

/** Действующее приглашение по токену (или причина, почему нет) */
export function checkInvite(token: string): { ok: true; invite: InviteRow } | { ok: false; reason: string } {
  const inv = db().prepare("SELECT * FROM invites WHERE token_hash = ?").get(hashToken(token)) as InviteRow | undefined;
  if (!inv || inv.revoked) return { ok: false, reason: "Приглашение не найдено или отозвано" };
  if (inv.used_at) return { ok: false, reason: "Приглашение уже использовано — войдите со своим логином" };
  if (new Date(inv.expires_at.replace(" ", "T") + "Z").getTime() < Date.now()) return { ok: false, reason: "Срок приглашения истёк — попросите новое" };
  return { ok: true, invite: inv };
}

/** Принять приглашение: создать пользователя с ролью из приглашения. Атомарно и одноразово. */
export function acceptInvite(token: string, f: { name: string; login: string; password: string }): number {
  const name = f.name.trim().slice(0, 60);
  const login = f.login.trim().toLowerCase();
  if (name.length < 2) throw new Error("Укажите имя");
  if (!/^[a-z0-9._-]{3,32}$/.test(login)) throw new Error("Логин: 3–32 символа, латиница, цифры, точка, дефис");
  if (f.password.length < 10) throw new Error("Пароль — минимум 10 символов");
  const d = db();
  return d.transaction(() => {
    const c = checkInvite(token);
    if (!c.ok) throw new Error(c.reason);
    if (d.prepare("SELECT 1 FROM users WHERE login = ?").get(login)) throw new Error("Такой логин уже занят");
    const r = d
      .prepare("INSERT INTO users (login, name, role, password_hash) VALUES (?, ?, ?, ?)")
      .run(login, name, c.invite.role, bcrypt.hashSync(f.password, 10));
    const uid = Number(r.lastInsertRowid);
    // Одноразовость: помечаем только если ещё не использовано (защита от гонки двух запросов)
    const claimed = d.prepare("UPDATE invites SET used_by = ?, used_at = datetime('now') WHERE id = ? AND used_at IS NULL").run(uid, c.invite.id);
    if (!claimed.changes) throw new Error("Приглашение уже использовано");
    return uid;
  })();
}

export function setRole(userId: number, role: Role) {
  db().prepare("UPDATE users SET role = ? WHERE id = ?").run(role, userId);
}
export function setDisabled(userId: number, disabled: boolean) {
  db().prepare("UPDATE users SET disabled = ? WHERE id = ?").run(disabled ? 1 : 0, userId);
}
export function adminCount(): number {
  return (db().prepare("SELECT COUNT(*) n FROM users WHERE role = 'admin' AND disabled = 0").get() as { n: number }).n;
}
