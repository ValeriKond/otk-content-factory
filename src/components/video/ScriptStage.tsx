"use client";

import { useState, useTransition } from "react";
import type { Checks, Hook, SceneRow } from "@/lib/types";
import {
  approveScriptAction,
  requestScriptChangesAction,
  saveSceneTextAction,
  selectHookAction,
} from "@/app/(app)/videos/actions";
import { IconCheck, IconWarn } from "@/components/icons";
import { VoiceLine } from "./VoiceLine";

export function ScriptStage(props: {
  videoId: number;
  hooks: Hook[];
  selectedHook: number;
  scenes: SceneRow[];
  checks: Checks;
  version: number;
  editable: boolean;
  busy: boolean;
  canApprove: boolean;
}) {
  const { videoId, hooks, scenes, checks, editable, busy } = props;
  const [pending, start] = useTransition();
  const [feedback, setFeedback] = useState("");
  const [ack, setAck] = useState(false);
  const overTime = checks.fit && !checks.fit.ok ? checks.fit : null;
  const missing = (checks.requirements ?? []).filter((r) => r.status === "warn");
  const needsAck = !!overTime || missing.length > 0;
  const mmss = (n: number) => `${Math.floor(n / 60)}:${String(Math.round(n % 60)).padStart(2, "0")}`;
  const disabled = !editable || busy || pending;
  const total = scenes.reduce((s, x) => s + x.duration_sec, 0);

  return (
    <div className="grid grid-cols-1 gap-4 xl:grid-cols-[280px_1fr_300px]">
      {needsAck && (
        <div className="xl:col-span-3 rounded-[8px] border border-accent bg-accent-soft p-4 text-[14px]">
          <div className="font-medium text-accent">Сценарий не укладывается в задание — нужно ваше решение</div>
          {overTime && (
            <p className="mt-1">
              Со всем, что требует идея, ролик длится <b className="num">{mmss(overTime.totalSec)}</b>, а выбрано{" "}
              <b className="num">{mmss(overTime.targetSec)}</b>. Либо согласитесь на новую длительность, либо в правках напишите, что убрать.
            </p>
          )}
          {missing.length > 0 && (
            <ul className="mt-1 list-disc pl-5">
              {missing.map((m, i) => (
                <li key={i}>{m.note}</li>
              ))}
            </ul>
          )}
          {editable && (
            <label className="mt-2 flex items-center gap-2 text-[13px]">
              <input type="checkbox" checked={ack} onChange={(e) => setAck(e.target.checked)} />
              {overTime ? `Согласен на ${mmss(overTime.totalSec)}` : "Понимаю, утверждаю без этого"}
              {overTime && missing.length ? " и на то, что выше" : ""}
            </label>
          )}
        </div>
      )}
      <section className="card p-5">
        <h2 className="text-[17px] font-normal">Хуки</h2>
        <div className="mt-3 space-y-2">
          {hooks.map((h, i) => {
            const active = i === props.selectedHook;
            return (
              <button
                key={i}
                disabled={disabled}
                onClick={() => start(() => selectHookAction(videoId, i))}
                className={`flex w-full gap-3 rounded-[8px] p-3 text-left ${active ? "bg-accent-soft" : "hover:bg-page"}`}
              >
                <span className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full border ${active ? "border-accent" : "border-ink-3"}`}>
                  {active && <span className="h-2 w-2 rounded-full bg-accent" />}
                </span>
                <span>
                  <span className="block text-[14px] leading-snug">{h.text}</span>
                  <span className="text-[12px] text-ink-2">Оценка: {h.score}%</span>
                </span>
              </button>
            );
          })}
        </div>
      </section>

      <section className="card p-5">
        <div className="flex items-center justify-between">
          <h2 className="text-[17px] font-normal">Сценарий</h2>
          <span className="text-[13px] text-ink-2">
            Длительность ≈ <span className="num">{Math.round(total)}</span> с · v{props.version}
          </span>
        </div>
        <ol className="mt-3 divide-y divide-line rounded-[8px] border border-line">
          {scenes.map((s) => (
            <li key={`${s.id}-${props.version}`} className="grid grid-cols-[72px_1fr] gap-3 p-3">
              <div className="text-[13px] text-ink-2">
                <div>{s.idx + 1}.</div>
                <input
                  type="number"
                  step="0.5"
                  min={1}
                  max={60}
                  defaultValue={s.duration_sec}
                  disabled={disabled}
                  onBlur={(e) => {
                    const v = Number(e.target.value);
                    if (v !== s.duration_sec) start(() => saveSceneTextAction(s.id, { duration_sec: v }));
                  }}
                  className="num mt-1 w-14 rounded border border-transparent bg-transparent px-1 hover:border-line focus:border-accent focus:outline-none"
                  title="Длительность, с"
                />
                <span className="text-[11px]">с</span>
              </div>
              <div>
                <textarea
                  defaultValue={s.text}
                  disabled={disabled}
                  rows={2}
                  onBlur={(e) => e.target.value !== s.text && start(() => saveSceneTextAction(s.id, { text: e.target.value }))}
                  className="w-full resize-none rounded border border-transparent bg-transparent text-[15px] leading-snug hover:border-line focus:border-accent focus:outline-none"
                />
                <VoiceLine voice={s.voice_text} text={s.text} />
                <textarea
                  defaultValue={s.visual}
                  disabled={disabled}
                  rows={2}
                  onBlur={(e) => e.target.value !== s.visual && start(() => saveSceneTextAction(s.id, { visual: e.target.value }))}
                  className="mt-1 w-full resize-none rounded border border-transparent bg-transparent text-[13px] text-ink-2 hover:border-line focus:border-accent focus:outline-none"
                />
              </div>
            </li>
          ))}
        </ol>
      </section>

      <section className="card p-5">
        <h2 className="text-[17px] font-normal">Проверки агента</h2>
        <ul className="mt-3 space-y-3 text-[13px]">
          {(checks.requirements ?? []).map((c, i) => (
            <CheckLine key={`r${i}`} status={c.status} text={`Требование: ${c.note}`} />
          ))}
          {(checks.facts ?? []).map((c, i) => (
            <CheckLine key={i} status={c.status} text={c.note} />
          ))}
          {checks.tone && <CheckLine status={checks.tone.status} text={`Тон: ${checks.tone.note}`} />}
          {checks.timing && <CheckLine status={checks.timing.status} text={`Хронометраж: ${checks.timing.note}`} />}
          {checks.adMarking && <CheckLine status={checks.adMarking.status} text={`Маркировка: ${checks.adMarking.note}`} />}
        </ul>
      </section>

      {editable && (
        <div className="card xl:col-span-3 flex items-center gap-3 p-3">
          <input
            value={feedback}
            onChange={(e) => setFeedback(e.target.value)}
            placeholder="Правки для агента: что изменить в сценарии…"
            className="input h-10 flex-1"
            disabled={disabled}
          />
          <button
            className="btn-secondary h-10"
            disabled={disabled || !feedback.trim()}
            onClick={() => start(async () => { await requestScriptChangesAction(videoId, feedback); setFeedback(""); })}
          >
            Запросить правки
          </button>
          <button
            className="btn-primary h-10"
            disabled={disabled || !props.canApprove || (needsAck && !ack)}
            title={!props.canApprove ? "Этап не готов к утверждению" : needsAck && !ack ? "Сначала решите вопрос с длительностью/требованиями выше" : ""}
            onClick={() => start(() => approveScriptAction(videoId, ack))}
          >
            Утвердить сценарий
          </button>
        </div>
      )}
    </div>
  );
}

function CheckLine({ status, text }: { status: "ok" | "warn"; text: string }) {
  return (
    <li className={`flex gap-2 ${status === "warn" ? "text-accent" : "text-ink"}`}>
      {status === "warn" ? <IconWarn className="mt-0.5 shrink-0" /> : <IconCheck className="mt-0.5 shrink-0 text-ink-2" />}
      <span>{text}</span>
    </li>
  );
}
