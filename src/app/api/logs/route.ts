import { currentUser } from "@/lib/auth";
import { logApp } from "@/lib/applog";

/** Ошибки из браузера пользователей (интерфейс, превью, сборка MP4). Не чаще 20 в минуту с одного пользователя. */
const recent = new Map<number, number[]>();

export async function POST(req: Request) {
  const user = await currentUser();
  if (!user) return new Response(null, { status: 401 });
  const now = Date.now();
  const list = (recent.get(user.id) ?? []).filter((t) => now - t < 60_000);
  if (list.length >= 20) return new Response(null, { status: 429 });
  list.push(now);
  recent.set(user.id, list);
  const b = (await req.json().catch(() => ({}))) as { message?: string; page?: string; stack?: string; kind?: string };
  if (!b.message) return new Response(null, { status: 400 });
  logApp({
    level: b.kind === "warn" ? "warn" : "error",
    source: "browser",
    message: `${user.name}: ${String(b.message).slice(0, 500)}`,
    ref: String(b.page ?? "").slice(0, 200),
    data: { stack: String(b.stack ?? "").slice(0, 2000), ua: req.headers.get("user-agent")?.slice(0, 200) },
  });
  return new Response(null, { status: 204 });
}
