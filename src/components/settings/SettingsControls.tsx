"use client";

import { useState, useTransition } from "react";
import { disconnectTgBotAction, disconnectVkAction, saveTgBotAction } from "@/app/(app)/settings/actions";

export function TgBotForm({ connected }: { connected: boolean }) {
  const [token, setToken] = useState("");
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const run = (fn: () => Promise<unknown>) =>
    start(async () => {
      setError(null);
      try {
        await fn();
        setToken("");
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e));
      }
    });
  return (
    <div className="mt-2">
      <div className="flex gap-2">
        <input
          type="password"
          autoComplete="off"
          value={token}
          onChange={(e) => setToken(e.target.value)}
          placeholder={connected ? "Новый токен бота (заменит текущий)" : "Токен бота от @BotFather"}
          className="input h-9 flex-1 text-[12px]"
        />
        <button className="btn-secondary h-9 shrink-0 px-3 text-[12px]" disabled={pending || !token.trim()} onClick={() => run(() => saveTgBotAction(token))}>
          {pending ? "Проверяю…" : "Сохранить"}
        </button>
      </div>
      {connected && (
        <button className="btn-text mt-1 h-7 px-0 text-[12px] text-ink-2" disabled={pending} onClick={() => run(() => disconnectTgBotAction())}>
          Отключить бота
        </button>
      )}
      {error && <p className="mt-1 text-[12px] text-accent">{error}</p>}
    </div>
  );
}

export function DisconnectVk() {
  const [pending, start] = useTransition();
  return (
    <button className="btn-text h-7 px-0 text-[12px] text-ink-2" disabled={pending} onClick={() => start(() => disconnectVkAction())}>
      Отключить VK
    </button>
  );
}
