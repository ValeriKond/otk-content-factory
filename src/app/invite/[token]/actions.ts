"use server";

import { redirect } from "next/navigation";
import { acceptInvite } from "@/lib/team";
import { startSession } from "@/lib/auth";
import { logApp } from "@/lib/applog";
import { ROLE_INFO } from "@/lib/roles";
import { getUser } from "@/lib/repo";

export async function acceptInviteAction(token: string, _prev: { error: string }, form: FormData): Promise<{ error: string }> {
  const password = String(form.get("password") ?? "");
  if (password !== String(form.get("password2") ?? "")) return { error: "Пароли не совпадают" };
  let uid: number;
  try {
    uid = acceptInvite(token, { name: String(form.get("name") ?? ""), login: String(form.get("login") ?? ""), password });
  } catch (e) {
    return { error: e instanceof Error ? e.message : String(e) };
  }
  const u = getUser(uid)!;
  logApp({ level: "info", source: "server", message: `Новый участник по приглашению: ${u.name} (${u.login}), роль «${ROLE_INFO[u.role].label}»` });
  await startSession(uid);
  redirect("/videos");
}
