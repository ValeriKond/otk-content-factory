import { db } from "@/lib/db";
import { withConnectRetry } from "@/lib/llm";

/**
 * Подключения площадок для публикации. Ключи хранятся только на сервере (kv), наружу — лишь статусы.
 * Telegram — только через корпоративный шлюз telegram.otk.su (TELEGRAM_GATEWAY_KEY в .env завода).
 */

const kvGet = <T>(k: string): T | null => {
  const r = db().prepare("SELECT v FROM kv WHERE k = ?").get(k) as { v: string } | undefined;
  return r ? (JSON.parse(r.v) as T) : null;
};
const kvSet = (k: string, v: unknown) => db().prepare("INSERT OR REPLACE INTO kv (k, v) VALUES (?, ?)").run(k, JSON.stringify(v));
const kvDel = (k: string) => db().prepare("DELETE FROM kv WHERE k = ?").run(k);

/* ---------- Telegram ---------- */

export const TG_CHANNEL = "@otknews";
const gateway = () => ({ host: process.env.TELEGRAM_GATEWAY_HOST || "https://telegram.otk.su", key: process.env.TELEGRAM_GATEWAY_KEY || "" });
export const hasTgGateway = () => !!gateway().key;

export async function tgApi<T>(token: string, method: string, params: Record<string, string> = {}): Promise<T> {
  const g = gateway();
  if (!g.key) throw new Error("Нет ключа Telegram-шлюза (TELEGRAM_GATEWAY_KEY)");
  const res = await fetch(`${g.host}/${g.key}/bot${token}/${method}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(params),
    signal: AbortSignal.timeout(30_000),
  });
  const j = (await res.json().catch(() => ({}))) as { ok?: boolean; result?: T; description?: string };
  if (!j.ok) throw new Error(`Telegram: ${j.description ?? res.status}`);
  return j.result as T;
}

export interface TgBotState {
  token: string;
  username?: string;
  checkedAt?: string;
  canPost?: boolean;
  note?: string;
}
export const getTgBot = () => kvGet<TgBotState>("tg_bot");

/** Сохранить токен бота и проверить: бот существует и может публиковать в канале */
export async function connectTgBot(token: string): Promise<TgBotState> {
  if (!/^\d{6,}:[A-Za-z0-9_-]{30,}$/.test(token.trim())) throw new Error("Это не похоже на токен бота (формат 123456789:AAE…)");
  const state: TgBotState = { token: token.trim() };
  if (hasTgGateway()) {
    const me = await tgApi<{ id: number; username: string }>(state.token, "getMe");
    state.username = me.username;
    try {
      const m = await tgApi<{ status: string; can_post_messages?: boolean }>(state.token, "getChatMember", { chat_id: TG_CHANNEL, user_id: String(me.id) });
      state.canPost = m.status === "creator" || (m.status === "administrator" && m.can_post_messages !== false);
      state.note = state.canPost ? "Может публиковать в канале" : "Бот в канале, но без права «Публикация сообщений»";
    } catch (e) {
      state.canPost = false;
      state.note = `Бота нет в администраторах ${TG_CHANNEL}: ${e instanceof Error ? e.message : e}`;
    }
  } else {
    state.note = "Токен сохранён. Проверка — когда в настройки завода добавят ключ Telegram-шлюза";
  }
  state.checkedAt = new Date().toISOString();
  kvSet("tg_bot", state);
  return state;
}
export const disconnectTgBot = () => kvDel("tg_bot");

/* ---------- MAX ---------- */

export const MAX_CHANNEL_ID = "-73307075659074";

/** Права бота MAX в канале ОТК (без публикации) */
export async function maxBotStatus(): Promise<{ ok: boolean; note: string }> {
  const token = process.env.MAX_BOT_TOKEN;
  if (!token) return { ok: false, note: "Нет токена бота MAX" };
  try {
    // Соединение с API MAX с нашего сервера иногда не устанавливается — повтор только на этапе соединения
    const res = await withConnectRetry(() => fetch(`https://platform-api.max.ru/chats/${MAX_CHANNEL_ID}/members/me`, { headers: { Authorization: token }, signal: AbortSignal.timeout(20_000) }));
    const j = (await res.json()) as { is_admin?: boolean; permissions?: string[]; message?: string };
    if (!res.ok) return { ok: false, note: j.message ?? `HTTP ${res.status}` };
    const canWrite = !!j.is_admin && (!j.permissions || j.permissions.includes("write"));
    return { ok: canWrite, note: canWrite ? "Бот — администратор канала, может публиковать" : `Права: ${(j.permissions ?? []).join(", ") || "нет"}` };
  } catch (e) {
    const cause = (e as { cause?: { code?: string } })?.cause?.code;
    return { ok: false, note: cause === "UND_ERR_CONNECT_TIMEOUT" ? "MAX не ответил (сбой связи), обновите страницу" : e instanceof Error ? e.message : String(e) };
  }
}
