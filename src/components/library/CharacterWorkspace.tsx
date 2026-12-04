"use client";

import { useState, useTransition } from "react";
import type { CharacterStatus } from "@/lib/characters";
import {
  approveCharacterAction,
  chooseConceptAction,
  previewCharacterVoiceAction,
  redrawConceptsAction,
  requestCharacterChangesAction,
  setCharacterVoiceAction,
} from "@/app/(app)/library/actions";
import { PreviewFrame } from "@/components/video/PreviewFrame";
import { IconCheck, IconSpinner } from "@/components/icons";

export function CharacterWorkspace(props: {
  id: number;
  status: CharacterStatus;
  concepts: string[];
  chosen: string | null;
  code: string | null;
  codeVersion: number;
  demoScene: string;
  voiceId: string | null;
  voices: { id: string; name: string }[];
  editable: boolean;
}) {
  const [pending, start] = useTransition();
  const [feedback, setFeedback] = useState("");
  const canChoose = props.editable && props.status === "choose";

  return (
    <div className="space-y-4">
      <section className="card p-5">
        <div className="flex items-center justify-between">
          <h2 className="text-[17px] font-normal">Концепты</h2>
          {canChoose && (
            <button className="btn-text" disabled={pending} onClick={() => start(() => redrawConceptsAction(props.id))}>
              Нарисовать заново
            </button>
          )}
        </div>
        <div className="mt-3 grid grid-cols-4 gap-3">
          {Array.from({ length: 4 }).map((_, i) => {
            const key = props.concepts[i];
            const chosen = key && key === props.chosen;
            return (
              <div key={i} className={`overflow-hidden rounded-[8px] border ${chosen ? "border-accent" : "border-line"}`}>
                <div className="aspect-square bg-page">
                  {key ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={`/api/files/${key}`} alt={`Концепт ${i + 1}`} className="h-full w-full object-cover" />
                  ) : (
                    <div className="flex h-full items-center justify-center text-ink-3">
                      {props.status === "concepts" ? <IconSpinner size={20} /> : "—"}
                    </div>
                  )}
                </div>
                {key && (canChoose || chosen) && (
                  <div className="p-2">
                    {chosen ? (
                      <span className="flex items-center justify-center gap-1 text-[12px] font-medium text-accent">
                        <IconCheck size={14} /> Выбран
                      </span>
                    ) : (
                      <button
                        className="btn-secondary h-8 w-full text-[12px]"
                        disabled={pending}
                        onClick={() => start(() => chooseConceptAction(props.id, key))}
                      >
                        Выбрать этот
                      </button>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {(props.status === "coding" || props.code) && (
        <section className="card grid grid-cols-1 gap-6 p-5 lg:grid-cols-[minmax(0,420px)_1fr]">
          <div>
            {props.code ? (
              <PreviewFrame
                scenes={[{ id: 1, idx: 0, code: props.demoScene, durationInFrames: 300 }]}
                width={1080}
                height={1080}
                fps={30}
                focusSceneId={null}
                overlays={[]}
                logoSources={{}}
                mascotCode={props.code}
                className="w-full"
              />
            ) : (
              <div className="flex aspect-square items-center justify-center rounded-[8px] bg-page text-ink-2">
                <IconSpinner /> <span className="ml-2">Opus рисует персонажа кодом…</span>
              </div>
            )}
          </div>
          <div className="text-[13px]">
            <h2 className="text-[17px] font-normal">Анимированный персонаж {props.codeVersion ? `· v${props.codeVersion}` : ""}</h2>
            <p className="mt-2 text-ink-2">
              Превью перебирает позы: спокойный, указывает, радуется, тревожится, думает. Рот двигается — так он будет «говорить» под озвучку.
              Этот компонент переиспользуется во всех роликах, повторно его не генерируем.
            </p>
            {props.editable && props.status === "review" && (
              <div className="mt-4 space-y-2">
                <textarea
                  value={feedback}
                  onChange={(e) => setFeedback(e.target.value)}
                  rows={3}
                  className="input resize-none"
                  placeholder="Что поправить: «глаза крупнее», «рука в позе pointing выше»…"
                  disabled={pending}
                />
                <div className="flex gap-2">
                  <button
                    className="btn-secondary"
                    disabled={pending || !feedback.trim()}
                    onClick={() => start(async () => { await requestCharacterChangesAction(props.id, feedback); setFeedback(""); })}
                  >
                    Запросить правки
                  </button>
                  <button className="btn-primary" disabled={pending} onClick={() => start(() => approveCharacterAction(props.id))}>
                    Утвердить персонажа
                  </button>
                </div>
              </div>
            )}
            {props.status === "ready" && (
              <p className="mt-4 flex items-center gap-2 font-medium"><IconCheck /> Утверждён и доступен в бренд-ките</p>
            )}

            <VoicePicker
              characterId={props.id}
              voices={props.voices}
              current={props.voiceId}
              editable={props.editable}
            />
          </div>
        </section>
      )}
    </div>
  );
}

/** Голоса карточками: послушать сэмпл от лица персонажа и выбрать. */
function VoicePicker(props: { characterId: number; voices: { id: string; name: string }[]; current: string | null; editable: boolean }) {
  const [pending, start] = useTransition();
  const [loading, setLoading] = useState<string | null>(null);
  const [urls, setUrls] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);

  const listen = async (voiceId: string) => {
    setError(null);
    if (urls[voiceId]) {
      void new Audio(urls[voiceId]).play();
      return;
    }
    setLoading(voiceId);
    try {
      const { url } = await previewCharacterVoiceAction(props.characterId, voiceId);
      setUrls((u) => ({ ...u, [voiceId]: url }));
      void new Audio(url).play();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Не удалось озвучить");
    } finally {
      setLoading(null);
    }
  };

  return (
    <div className="mt-6 border-t border-line pt-4">
      <div className="label">Голос персонажа</div>
      <div className="grid grid-cols-2 gap-2">
        {props.voices.map((v) => {
          const chosen = props.current === v.id;
          return (
            <div key={v.id} className={`flex items-center gap-2 rounded-[8px] border p-2.5 ${chosen ? "border-accent bg-accent-soft" : "border-line"}`}>
              <button
                type="button"
                className="btn-secondary h-8 w-8 shrink-0 px-0"
                title="Послушать"
                disabled={loading !== null}
                onClick={() => listen(v.id)}
              >
                {loading === v.id ? <IconSpinner size={14} /> : "▶"}
              </button>
              <span className="flex-1 text-[13px] leading-tight">{v.name}</span>
              {chosen ? (
                <span className="flex items-center gap-1 text-[12px] font-medium text-accent"><IconCheck size={14} /> Выбран</span>
              ) : (
                props.editable && (
                  <button
                    type="button"
                    className="btn-text h-8 text-[12px]"
                    disabled={pending}
                    onClick={() => start(() => setCharacterVoiceAction(props.characterId, v.id))}
                  >
                    Выбрать
                  </button>
                )
              )}
            </div>
          );
        })}
      </div>
      {urls && Object.keys(urls).length > 0 && (
        <p className="mt-2 text-[12px] text-ink-3">Сэмплы кешируются — повторное прослушивание бесплатно.</p>
      )}
      {error && <p className="mt-2 text-[12px] text-accent">{error}</p>}
    </div>
  );
}
