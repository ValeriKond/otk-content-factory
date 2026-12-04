import { currentUser } from "@/lib/auth";
import { finishVkAuth, probeVkAccess } from "@/lib/vk-auth";
import { logApp } from "@/lib/applog";
import { db } from "@/lib/db";

/** Возврат из VK ID: обмен кода на ключ, проверка доступов без публикации, результат — в «Настройки» */
export async function GET(req: Request) {
  const user = await currentUser();
  if (!user) return new Response("Нужно войти", { status: 401 });
  const u = new URL(req.url);
  const back = (q: string) => Response.redirect(`https://content.otk.su/settings?vk=${q}`, 302);
  const err = u.searchParams.get("error");
  if (err) return back(encodeURIComponent(`Вход отменён: ${u.searchParams.get("error_description") ?? err}`));
  // VK ID возвращает code, state и device_id (в параметре payload в некоторых режимах)
  let code = u.searchParams.get("code");
  let state = u.searchParams.get("state");
  let deviceId = u.searchParams.get("device_id");
  const payload = u.searchParams.get("payload");
  if (payload && (!code || !deviceId)) {
    try {
      const p = JSON.parse(payload) as { code?: string; state?: string; device_id?: string };
      code ??= p.code ?? null;
      state ??= p.state ?? null;
      deviceId ??= p.device_id ?? null;
    } catch {
      /* ниже ответим ошибкой */
    }
  }
  if (!code || !state || !deviceId) return back(encodeURIComponent("VK не вернул код входа"));
  try {
    const t = await finishVkAuth({ code, state, deviceId, userId: user.id });
    const checks = await probeVkAccess(t);
    db().prepare("INSERT OR REPLACE INTO kv (k, v) VALUES ('vk_access_check', ?)").run(JSON.stringify({ at: new Date().toISOString(), checks }));
    logApp({ level: "info", source: "server", message: `VK подключён (${user.name}): ${checks.map((c) => `${c.check} — ${c.ok ? "да" : "нет"}`).join("; ")}` });
    return back("connected");
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    logApp({ level: "error", source: "server", message: `Подключение VK не удалось: ${msg}` });
    return back(encodeURIComponent(msg));
  }
}
