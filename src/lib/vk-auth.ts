import crypto from "node:crypto";
import { db } from "@/lib/db";
import { withConnectRetry } from "@/lib/llm";

/**
 * Подключение VK для публикации: вход через VK ID (OAuth 2.1 + PKCE) под администратором группы.
 * Запрашиваем доступы к API: видео, стена, группы. Выдаст ли их VK ID бизнес-приложению — проверяется по ответу.
 * Ключи хранятся только в базе на сервере (kv), в интерфейс не выводятся.
 */
export const VK_APP_ID = process.env.VK_APP_ID || "54918999";
export const VK_REDIRECT = "https://content.otk.su/api/vk/callback";
export const VK_SCOPES = "vkid.personal_info video wall groups";

const b64url = (b: Buffer) => b.toString("base64url");

export function startVkAuth(userId: number): string {
  const verifier = b64url(crypto.randomBytes(48));
  const challenge = b64url(crypto.createHash("sha256").update(verifier).digest());
  const state = b64url(crypto.randomBytes(24));
  const d = db();
  d.prepare("DELETE FROM kv WHERE k LIKE 'vk_oauth_state:%' AND json_extract(v, '$.at') < ?").run(Date.now() - 15 * 60_000);
  d.prepare("INSERT OR REPLACE INTO kv (k, v) VALUES (?, ?)").run(`vk_oauth_state:${state}`, JSON.stringify({ verifier, userId, at: Date.now() }));
  const q = new URLSearchParams({
    response_type: "code",
    client_id: VK_APP_ID,
    redirect_uri: VK_REDIRECT,
    state,
    code_challenge: challenge,
    code_challenge_method: "S256",
    scope: VK_SCOPES,
  });
  return `https://id.vk.ru/authorize?${q}`;
}

export interface VkToken {
  access_token: string;
  refresh_token?: string;
  expires_at: number;
  scope: string;
  user_id: number;
  device_id: string;
  connected_by: number;
  at: string;
}

/** Обмен кода на ключ. Состояние одноразовое (повторный вызов с тем же state отклоняется). */
export async function finishVkAuth(p: { code: string; state: string; deviceId: string; userId: number }): Promise<VkToken> {
  const d = db();
  const row = d.prepare("DELETE FROM kv WHERE k = ? RETURNING v").get(`vk_oauth_state:${p.state}`) as { v: string } | undefined;
  if (!row) throw new Error("Сессия входа устарела — нажмите «Подключить VK» ещё раз");
  const st = JSON.parse(row.v) as { verifier: string; userId: number; at: number };
  if (st.userId !== p.userId || Date.now() - st.at > 15 * 60_000) throw new Error("Сессия входа устарела — нажмите «Подключить VK» ещё раз");
  const body = new URLSearchParams({
    grant_type: "authorization_code",
    code: p.code,
    code_verifier: st.verifier,
    client_id: VK_APP_ID,
    device_id: p.deviceId,
    redirect_uri: VK_REDIRECT,
    state: p.state,
  });
  // Повтор только если соединение не установилось (код входа одноразовый — до VK запрос не дошёл, код цел)
  const res = await withConnectRetry(() => fetch("https://id.vk.ru/oauth2/auth", { method: "POST", body, headers: { "Content-Type": "application/x-www-form-urlencoded" }, signal: AbortSignal.timeout(30_000) }));
  const j = (await res.json()) as { access_token?: string; refresh_token?: string; expires_in?: number; scope?: string; user_id?: number; error?: string; error_description?: string };
  if (!res.ok || !j.access_token) throw new Error(`VK ID: ${j.error_description || j.error || res.status}`);
  const token: VkToken = {
    access_token: j.access_token,
    refresh_token: j.refresh_token,
    expires_at: Date.now() + (j.expires_in ?? 3600) * 1000,
    scope: j.scope ?? "",
    user_id: j.user_id ?? 0,
    device_id: p.deviceId,
    connected_by: p.userId,
    at: new Date().toISOString(),
  };
  d.prepare("INSERT OR REPLACE INTO kv (k, v) VALUES ('vk_user_token', ?)").run(JSON.stringify(token));
  return token;
}

export function getVkToken(): VkToken | null {
  const r = db().prepare("SELECT v FROM kv WHERE k = 'vk_user_token'").get() as { v: string } | undefined;
  return r ? (JSON.parse(r.v) as VkToken) : null;
}

/** Без публикации: проверить, какие методы реально доступны с выданным ключом */
export async function probeVkAccess(t: VkToken): Promise<{ check: string; ok: boolean; note: string }[]> {
  const call = async (method: string, params: Record<string, string>) => {
    const q = new URLSearchParams({ ...params, access_token: t.access_token, v: "5.199" });
    const r = (await (await fetch(`https://api.vk.ru/method/${method}?${q}`, { signal: AbortSignal.timeout(20_000) })).json()) as { error?: { error_code: number; error_msg: string }; response?: unknown };
    return r.error ? { ok: false, note: `${r.error.error_code}: ${r.error.error_msg}` } : { ok: true, note: "доступно" };
  };
  const out: { check: string; ok: boolean; note: string }[] = [];
  out.push({ check: "Права ключа (scope)", ok: /video/.test(t.scope) && /wall/.test(t.scope), note: t.scope || "пусто" });
  out.push({ check: "Видео группы (video.get)", ...(await call("video.get", { owner_id: "-229108333", count: "1" })) });
  out.push({ check: "Админ группы (groups.getById)", ...(await call("groups.getById", { group_id: "229108333", fields: "can_upload_video,can_post" })) });
  return out;
}
