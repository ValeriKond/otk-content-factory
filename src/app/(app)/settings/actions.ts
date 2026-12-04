"use server";

import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth";
import { connectTgBot, disconnectTgBot } from "@/lib/integrations";
import { logApp } from "@/lib/applog";
import { db } from "@/lib/db";
import { adminCount, createInvite, listTeam, revokeInvite, setDisabled, setRole } from "@/lib/team";
import { ROLES, ROLE_INFO } from "@/lib/roles";
import type { Role } from "@/lib/types";

async function admin() {
  const user = await requireUser();
  if (user.role !== "admin") throw new Error("Только администратор");
  return user;
}

export async function saveTgBotAction(token: string) {
  const user = await admin();
  const s = await connectTgBot(token);
  logApp({ level: "info", source: "server", message: `Telegram-бот сохранён (${user.name})${s.username ? `: @${s.username}` : ""} — ${s.note ?? ""}` });
  revalidatePath("/settings");
}

export async function disconnectTgBotAction() {
  const user = await admin();
  disconnectTgBot();
  logApp({ level: "info", source: "server", message: `Telegram-бот отключён (${user.name})` });
  revalidatePath("/settings");
}

export async function disconnectVkAction() {
  const user = await admin();
  db().prepare("DELETE FROM kv WHERE k IN ('vk_user_token', 'vk_access_check')").run();
  logApp({ level: "info", source: "server", message: `VK отключён (${user.name})` });
  revalidatePath("/settings");
}

/* ---------- Команда ---------- */

/** Ссылка-приглашение с ролью. Возвращается один раз — в базе только хеш. */
export async function createInviteAction(role: Role, note: string): Promise<string> {
  const user = await admin();
  if (!ROLES.includes(role)) throw new Error("Неизвестная роль");
  const token = createInvite(role, note, user.id);
  logApp({ level: "info", source: "server", message: `Приглашение (${ROLE_INFO[role].label})${note.trim() ? ` для «${note.trim().slice(0, 60)}»` : ""} — ${user.name}` });
  revalidatePath("/settings");
  return `https://content.otk.su/invite/${token}`;
}

export async function revokeInviteAction(id: number) {
  await admin();
  revokeInvite(id);
  revalidatePath("/settings");
}

export async function changeRoleAction(userId: number, role: Role) {
  const user = await admin();
  if (!ROLES.includes(role)) throw new Error("Неизвестная роль");
  const target = listTeam().find((u) => u.id === userId);
  if (!target) throw new Error("Пользователь не найден");
  if (target.role === role) return;
  if (target.role === "admin" && adminCount() <= 1) throw new Error("Нельзя снять последнего администратора");
  setRole(userId, role);
  logApp({ level: "info", source: "server", message: `Роль ${target.name}: ${ROLE_INFO[target.role].label} → ${ROLE_INFO[role].label} — ${user.name}` });
  revalidatePath("/settings");
}

export async function setDisabledAction(userId: number, disabled: boolean) {
  const user = await admin();
  if (userId === user.id) throw new Error("Нельзя отключить себя");
  const target = listTeam().find((u) => u.id === userId);
  if (!target) throw new Error("Пользователь не найден");
  if (disabled && target.role === "admin" && adminCount() <= 1) throw new Error("Нельзя отключить последнего администратора");
  setDisabled(userId, disabled);
  logApp({ level: "info", source: "server", message: `${target.name}: доступ ${disabled ? "отключён" : "включён"} — ${user.name}` });
  revalidatePath("/settings");
}
