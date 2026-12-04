"use client";

import { useState, useTransition } from "react";
import type { SceneRow, VoiceSample } from "@/lib/types";
import {
  approveVoiceoverAction,
  changeVoiceAction,
  chooseVoiceAction,
  revoiceSegmentAction,
  reviseVoiceAction,
} from "@/app/(app)/videos/actions";
import { VoiceLine } from "./VoiceLine";
import { IconCheck, IconSpinner, IconWarn } from "@/components/icons";

const fileUrl = (key: string) => `/api/files/${key}`;

/* ---------- Голос: выбор из сэмплов ---------- */

export function VoiceStage(props: {
  videoId: number;
  samples: VoiceSample[];
  phrase: string;
  currentVoiceId: string | null;
  editable: boolean;
  busy: boolean;
}) {
  const [pending, start] = useTransition();
  const [selected, setSelected] = useState<string | null>(props.currentVoiceId);

  if (props.busy && props.samples.length === 0) {
    return (
      <div className="card flex items-center gap-3 p-8 text-ink-2">
        <IconSpinner /> Агент озвучивает хук разными голосами — это около минуты.
      </div>
    );
  }

  return (
    <section className="card p-5">
      <div className="flex items-baseline justify-between gap-4">
        <h2 className="text-[17px] font-normal">Выбор голоса</h2>
        <span className="text-[13px] text-ink-2">Фраза: «{props.phrase}»</span>
      </div>
      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
        {props.samples.map((s) => {
          const active = selected === s.voiceId;
          return (
            <label
              key={s.voiceId}
              className={`cursor-pointer rounded-[8px] border p-4 ${active ? "border-accent bg-accent-soft" : "border-line hover:bg-page"}`}
            >
              <div className="flex items-center gap-2">
                <input
                  type="radio"
                  name="voice"
                  checked={active}
                  onChange={() => setSelected(s.voiceId)}
                  disabled={!props.editable || pending}
                  className="accent-[#951817]"
                />
                <span className="text-[14px]">{s.name}</span>
                <span className="num ml-auto text-[12px] text-ink-2">{s.duration.toFixed(1)} с</span>
              </div>
              <audio controls preload="none" src={fileUrl(s.key)} className="mt-3 h-8 w-full" />
            </label>
          );
        })}
      </div>
      {props.editable && (
        <div className="mt-4 flex justify-end">
          <button
            className="btn-primary h-10"
            disabled={!selected || pending || props.busy}
            onClick={() => selected && start(() => chooseVoiceAction(props.videoId, selected))}
          >
            Выбрать голос и озвучить сцены
          </button>
        </div>
      )}
    </section>
  );
}

/* ---------- Озвучка: сегменты по сценам ---------- */

export function VoiceoverStage(props: {
  videoId: number;
  scenes: SceneRow[];
  voiceName: string;
  editable: boolean;
  busy: boolean;
}) {
  const [pending, start] = useTransition();
  const [edits, setEdits] = useState<Record<number, string>>({});
  const [notes, setNotes] = useState<Record<number, string>>({});
  const total = props.scenes.reduce((s, x) => s + (x.audio_duration ?? 0), 0);
  const allReady = props.scenes.every((s) => s.audio_status === "ready");
  const cached = props.scenes.filter((s) => s.audio_cached).length;

  return (
    <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1fr)_300px]">
      <section className="card p-5">
        <div className="flex items-center justify-between">
          <h2 className="text-[17px] font-normal">Сегменты озвучки</h2>
          <span className="text-[13px] text-ink-2">Голос: {props.voiceName}</span>
        </div>
        <div className="overflow-x-auto"><table className="mt-3 w-full min-w-[640px] text-[13px]">
          <thead className="border-b border-line text-left text-ink-2">
            <tr>
              <th className="w-8 py-2 font-medium">№</th>
              <th className="py-2 font-medium">Текст сегмента</th>
              <th className="w-[260px] py-2 font-medium">Аудио</th>
              <th className="w-16 py-2 text-right font-medium">Длит.</th>
              <th className="w-28 py-2 pl-3 font-medium">Действия</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {props.scenes.map((s) => {
              const text = edits[s.id] ?? s.text;
              const changed = text.trim() !== s.text;
              return (
                <tr key={s.id} className="align-top">
                  <td className="num py-3 text-ink-2">{s.idx + 1}</td>
                  <td className="py-2 pr-3">
                    <textarea
                      value={text}
                      onChange={(e) => setEdits({ ...edits, [s.id]: e.target.value })}
                      disabled={!props.editable || pending || s.audio_status === "generating"}
                      rows={2}
                      className="w-full resize-none rounded border border-transparent bg-transparent leading-snug hover:border-line focus:border-accent focus:outline-none"
                    />
                    {!changed && <VoiceLine voice={s.voice_text} text={s.text} />}
                    {props.editable && !changed && s.audio_status !== "generating" && (
                      <div className="mt-1.5 flex gap-2">
                        <input
                          value={notes[s.id] ?? ""}
                          onChange={(e) => setNotes({ ...notes, [s.id]: e.target.value })}
                          placeholder="Как сказать иначе: грустнее, пауза перед «ничего», ударение в «звонят»…"
                          className="input h-8 flex-1 py-1 text-[12px]"
                          disabled={pending}
                        />
                        <button
                          className="btn-secondary h-8 shrink-0 px-3 text-[12px]"
                          disabled={pending || !(notes[s.id] ?? "").trim()}
                          title="Модель переставит интонационные теги и ударения, затем сегмент переозвучится (≈0,5 ₽)"
                          onClick={() =>
                            start(async () => {
                              await reviseVoiceAction(s.id, notes[s.id] ?? "");
                              setNotes((n) => {
                                const x = { ...n };
                                delete x[s.id];
                                return x;
                              });
                            })
                          }
                        >
                          Поправить голос
                        </button>
                      </div>
                    )}
                    {s.audio_status === "error" && s.audio_error && (
                      <div className="mt-1 flex gap-1 text-[12px] text-accent">
                        <IconWarn size={14} /> {s.audio_error}
                      </div>
                    )}
                  </td>
                  <td className="py-2">
                    {s.audio_status === "generating" ? (
                      <span className="flex items-center gap-2 text-ink-2">
                        <IconSpinner /> озвучивает…
                      </span>
                    ) : s.audio_key ? (
                      <div className="flex items-center gap-2">
                        <audio controls preload="none" src={fileUrl(s.audio_key)} className="h-8 w-[200px]" />
                        {s.audio_cached ? <span className="rounded-[4px] border border-line px-1.5 text-[11px] text-ink-2">кеш</span> : null}
                      </div>
                    ) : (
                      <span className="text-ink-3">—</span>
                    )}
                  </td>
                  <td className="num py-3 text-right text-ink-2">{s.audio_duration ? `${s.audio_duration.toFixed(1)} с` : ""}</td>
                  <td className="py-2 pl-3">
                    {props.editable && (
                      <button
                        className="btn-secondary h-8 px-3 text-[12px]"
                        disabled={pending || s.audio_status === "generating"}
                        onClick={() =>
                          start(async () => {
                            await revoiceSegmentAction(s.id, text);
                            setEdits((e) => {
                              const n = { ...e };
                              delete n[s.id];
                              return n;
                            });
                          })
                        }
                      >
                        {changed ? "Сохранить и озвучить" : "Переозвучить"}
                      </button>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table></div>
      </section>

      <aside className="card h-fit p-5 text-[13px]">
        <h2 className="text-[17px] font-normal">Итог</h2>
        <dl className="mt-3 space-y-3">
          <div>
            <dt className="text-ink-2">Общая длительность</dt>
            <dd className="num text-[20px]">{total.toFixed(1)} с</dd>
          </div>
          <div>
            <dt className="text-ink-2">Из кеша</dt>
            <dd className="num">{cached} из {props.scenes.length} сегментов</dd>
          </div>
        </dl>
        <p className="mt-4 text-[12px] text-ink-2">
          Длительность каждой сцены станет равна длительности её озвучки — анимация будет написана точно под звук.
        </p>
        {props.editable && (
          <div className="mt-5 flex flex-col gap-2">
            <button
              className="btn-primary h-10"
              disabled={!allReady || pending || props.busy}
              onClick={() => start(() => approveVoiceoverAction(props.videoId))}
            >
              <IconCheck /> Утвердить озвучку
            </button>
            <button className="btn-text" disabled={pending || props.busy} onClick={() => start(() => changeVoiceAction(props.videoId))}>
              Сменить голос
            </button>
          </div>
        )}
      </aside>
    </div>
  );
}
