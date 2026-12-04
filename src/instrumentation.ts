import type { Instrumentation } from "next";

export function register() {}

/**
 * Любая серверная ошибка сайта (страница, API, серверное действие) — в журнал администратора.
 * Только Node-рантайм: журнал пишется в SQLite.
 */
export const onRequestError: Instrumentation.onRequestError = async (err, request, context) => {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { logApp } = await import("@/lib/applog");
  const e = err as Error & { digest?: string };
  // Ожидаемые отказы (нет прав, этап пройден, валидация) — предупреждение, а не поломка
  const expected = /Недостаточно прав|Этап уже пройден|Ролик не найден|Опишите идею|Этап ещё не готов|Сначала соберите|уже переделываются|дождитесь|другой скоростью/.test(e.message ?? "");
  logApp({
    level: expected ? "warn" : "error",
    source: "server",
    message: `${request.method} ${request.path}: ${e.message ?? String(err)}`,
    ref: request.path,
    data: { kind: context.routeType, route: context.routePath, digest: e.digest, stack: e.stack?.split("\n").slice(0, 6).join("\n") },
  });
};
