"use client";

import { useEffect } from "react";

/** Отправляет необработанные ошибки браузера в журнал администратора (без повторов одной и той же). */
export function ErrorReporter() {
  useEffect(() => {
    const seen = new Set<string>();
    const send = (message: string, stack?: string) => {
      // Шум браузерных расширений и обрывы сети при уходе со страницы не нужны
      if (!message || /ResizeObserver|chrome-extension|Script error\.?$|Load failed|NetworkError when attempting/.test(message)) return;
      const key = message.slice(0, 200);
      if (seen.has(key)) return;
      seen.add(key);
      void fetch("/api/logs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message, stack, page: location.pathname }),
        keepalive: true,
      }).catch(() => {});
    };
    const onError = (e: ErrorEvent) => send(e.message, e.error?.stack);
    const onRejection = (e: PromiseRejectionEvent) => {
      const r = e.reason as { message?: string; stack?: string } | string;
      send(typeof r === "string" ? r : r?.message ?? String(r), typeof r === "string" ? undefined : r?.stack);
    };
    window.addEventListener("error", onError);
    window.addEventListener("unhandledrejection", onRejection);
    return () => {
      window.removeEventListener("error", onError);
      window.removeEventListener("unhandledrejection", onRejection);
    };
  }, []);
  return null;
}
