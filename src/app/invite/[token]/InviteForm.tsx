"use client";

import { useActionState } from "react";
import { acceptInviteAction } from "./actions";

export function InviteForm({ token }: { token: string }) {
  const [state, action, pending] = useActionState(acceptInviteAction.bind(null, token), { error: "" });
  return (
    <form action={action} className="mt-4 space-y-3">
      <label className="block text-[13px]">
        <span className="text-ink-2">Имя и фамилия</span>
        <input name="name" required minLength={2} maxLength={60} autoComplete="name" className="input mt-1" />
      </label>
      <label className="block text-[13px]">
        <span className="text-ink-2">Логин (латиница)</span>
        <input name="login" required pattern="[a-zA-Z0-9._-]{3,32}" autoComplete="username" className="input mt-1" />
      </label>
      <label className="block text-[13px]">
        <span className="text-ink-2">Пароль — минимум 10 символов</span>
        <input name="password" type="password" required minLength={10} autoComplete="new-password" className="input mt-1" />
      </label>
      <label className="block text-[13px]">
        <span className="text-ink-2">Пароль ещё раз</span>
        <input name="password2" type="password" required minLength={10} autoComplete="new-password" className="input mt-1" />
      </label>
      {state.error && <p className="text-[12px] text-accent">{state.error}</p>}
      <button className="btn-primary h-10 w-full" disabled={pending}>
        {pending ? "Создаю…" : "Зарегистрироваться"}
      </button>
    </form>
  );
}
