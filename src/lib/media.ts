import crypto from "node:crypto";
import { env } from "@/lib/env";

/**
 * Подписанные временные ссылки на файлы хранилища. Нужны песочнице превью:
 * у неё непрозрачный origin, cookie сессии туда не уходят, а аудио сцен проигрывать надо.
 */
const TTL_SECONDS = 6 * 3600;

function sign(key: string, exp: number) {
  return crypto.createHmac("sha256", env.sessionSecret()).update(`${key}|${exp}`).digest("base64url");
}

export function signedMediaUrl(key: string): string {
  const exp = Math.floor(Date.now() / 1000) + TTL_SECONDS;
  return `/api/media/${key}?exp=${exp}&sig=${sign(key, exp)}`;
}

export function verifyMedia(key: string, exp: string | null, sig: string | null): boolean {
  if (!exp || !sig) return false;
  const e = Number(exp);
  if (!Number.isFinite(e) || e < Date.now() / 1000) return false;
  const expected = sign(key, e);
  return expected.length === sig.length && crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(sig));
}
