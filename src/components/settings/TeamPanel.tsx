"use client";

import { useState, useTransition } from "react";
import { changeRoleAction, createInviteAction, revokeInviteAction, setDisabledAction } from "@/app/(app)/settings/actions";
import { ROLE_INFO, ROLES } from "@/lib/roles";
import type { Role } from "@/lib/types";
import { LocalTime } from "@/components/LocalTime";

interface Member {
  id: number;
  login: string;
  name: string;
  role: Role;
  disabled: number;
}
interface Invite {
  id: number;
  role: Role;
  note: string;
  expires_at: string;
  used_at: string | null;
  used_name: string | null;
}

/** Команда: участники и роли, приглашения по ссылке */
export function TeamPanel({ members, invites, meId }: { members: Member[]; invites: Invite[]; meId: number }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [role, setRole] = useState<Role>("training");
  const [note, setNote] = useState("");
  const [link, setLink] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const run = (fn: () => Promise<unknown>) =>
    start(async () => {
      setError(null);
      try {
        await fn();
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e));
      }
    });

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_380px]">
      <section className="card p-5">
        <h2 className="text-[17px] font-normal">Участники</h2>
        <ul className="mt-3 divide-y divide-line">
          {members.map((m) => (
            <li key={m.id} className={`flex flex-wrap items-center gap-3 py-3 text-[13px] ${m.disabled ? "opacity-50" : ""}`}>
              <div className="min-w-0 flex-1">
                <div>
                  {m.name} {m.id === meId && <span className="text-ink-3">· это вы</span>}
                </div>
                <div className="text-[12px] text-ink-3">{m.login}{m.disabled ? " · доступ отключён" : ""}</div>
              </div>
              <select
                className="input h-8 w-auto py-0 text-[12px]"
                value={m.role}
                disabled={pending || !!m.disabled}
                onChange={(e) => run(() => changeRoleAction(m.id, e.target.value as Role))}
                title={ROLE_INFO[m.role].hint}
              >
                {ROLES.map((r) => (
                  <option key={r} value={r}>{ROLE_INFO[r].label}</option>
                ))}
              </select>
              {m.id !== meId && (
                <button className="btn-text h-8 px-0 text-[12px] text-ink-2" disabled={pending} onClick={() => run(() => setDisabledAction(m.id, !m.disabled))}>
                  {m.disabled ? "Вернуть доступ" : "Отключить"}
                </button>
              )}
            </li>
          ))}
        </ul>

        <h3 className="mt-6 text-[14px]">Роли</h3>
        <ul className="mt-2 space-y-1.5 text-[12px] text-ink-2">
          {ROLES.map((r) => (
            <li key={r}><span className="text-ink">{ROLE_INFO[r].label}</span> — {ROLE_INFO[r].hint}</li>
          ))}
        </ul>
        {error && <p className="mt-3 text-[12px] text-accent">{error}</p>}
      </section>

      <section className="card h-fit p-5">
        <h2 className="text-[17px] font-normal">Пригласить</h2>
        <p className="mt-1 text-[12px] text-ink-2">Ссылка на регистрацию с выбранной ролью. Одноразовая, действует 7 дней. Видно её один раз — скопируйте и отправьте человеку.</p>
        <div className="mt-3 space-y-2">
          <select className="input h-9 text-[13px]" value={role} onChange={(e) => setRole(e.target.value as Role)}>
            {ROLES.map((r) => (
              <option key={r} value={r}>{ROLE_INFO[r].label}</option>
            ))}
          </select>
          <input className="input h-9 text-[13px]" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Для кого (необязательно): «Ирина, обучение»" maxLength={120} />
          <button
            className="btn-primary h-9 w-full"
            disabled={pending}
            onClick={() =>
              run(async () => {
                const l = await createInviteAction(role, note);
                setLink(l);
                setCopied(false);
                setNote("");
              })
            }
          >
            Создать ссылку
          </button>
        </div>
        {link && (
          <div className="mt-3 rounded-[8px] border border-accent p-3">
            <div className="break-all text-[12px]">{link}</div>
            <button
              className="btn-secondary mt-2 h-8 px-3 text-[12px]"
              onClick={async () => {
                await navigator.clipboard.writeText(link);
                setCopied(true);
              }}
            >
              {copied ? "Скопировано ✓" : "Скопировать"}
            </button>
          </div>
        )}

        {invites.length > 0 && (
          <>
            <h3 className="mt-5 text-[14px]">Приглашения</h3>
            <ul className="mt-2 divide-y divide-line text-[12px]">
              {invites.map((i) => (
                <li key={i.id} className="flex items-center gap-2 py-2">
                  <div className="min-w-0 flex-1">
                    <div>{ROLE_INFO[i.role].label}{i.note ? ` · ${i.note}` : ""}</div>
                    <div className="text-ink-3">
                      {i.used_at ? (
                        <>принято: {i.used_name}</>
                      ) : (
                        <>действует до <LocalTime iso={i.expires_at} format="datetime" /></>
                      )}
                    </div>
                  </div>
                  {!i.used_at && (
                    <button className="btn-text h-7 px-0 text-[12px] text-ink-2" disabled={pending} onClick={() => run(() => revokeInviteAction(i.id))}>
                      Отозвать
                    </button>
                  )}
                </li>
              ))}
            </ul>
          </>
        )}
      </section>
    </div>
  );
}
