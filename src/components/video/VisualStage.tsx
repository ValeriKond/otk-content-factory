"use client";

import { useRef, useState, useTransition } from "react";
import type { SceneRow } from "@/lib/types";
import {
  approveVisualAction,
  regenerateSceneAction,
  reportSceneErrorAction,
  requestSceneChangesAction,
  saveOverlaysAction,
  saveSubtitlesAction,
  reportSceneQaAction,
  setBgToneAndRegenerateAction,
  queueQaAction,
} from "@/app/(app)/videos/actions";
import { QaRunner } from "./QaRunner";
import { buildCues, type SubtitleSettings } from "@/lib/subtitles";
import { PreviewFrame } from "./PreviewFrame";
import { OverlayCanvas, OverlayPanel, SubtitleBox, SubtitlePanel, type LogoOption } from "./OverlayEditor";
import type { OverlayItem, ToSandbox } from "@/remotion/sandbox-protocol";
import { IconCheck, IconSpinner, IconWarn } from "@/components/icons";

export function VisualStage(props: {
  videoId: number;
  scenes: SceneRow[];
  width: number;
  height: number;
  fps: number;
  editable: boolean;
  canApprove: boolean;
  /** Подписанные ссылки на озвучку сцен — песочница проигрывает звук вместе с анимацией. */
  audioUrls: Record<number, string>;
  overlays: OverlayItem[];
  logos: LogoOption[];
  logoSources: ToSandbox["logoSources"];
  /** Логотипы можно двигать и после утверждения визуала — это наложение, генерацию не трогает */
  overlaysEditable: boolean;
  subtitles: SubtitleSettings;
  bgTone: "light" | "dark" | "any";
  mascotCode: string | null;
  kit: "comic" | null;
  characters: { id: number; name: string }[];
  characterId: number | null;
  /** Финал: скорость ролика и доступ к рендеру MP4 через основное превью */
  speed?: number;
  renderRef?: React.MutableRefObject<((opts: { scale?: number; onProgress?: (p: number) => void }) => Promise<Blob>) | null>;
}) {
  const { scenes, editable } = props;
  const [overlays, setOverlays] = useState<OverlayItem[]>(props.overlays);
  const [selectedOverlay, setSelectedOverlay] = useState<string | null>(null);
  const [editLogos, setEditLogos] = useState(false);
  const [subs, setSubs] = useState<SubtitleSettings>(props.subtitles);
  const [subsSelected, setSubsSelected] = useState(false);
  const changeSubs = (next: SubtitleSettings, commit: boolean) => {
    setSubs(next);
    if (commit) start(() => saveSubtitlesAction(props.videoId, next));
  };
  const changeOverlays = (next: OverlayItem[], commit: boolean) => {
    setOverlays(next);
    if (commit) start(() => saveOverlaysAction(props.videoId, next));
  };
  const [focus, setFocus] = useState<number | null>(null);
  const [feedback, setFeedback] = useState<Record<number, string>>({});
  const [pending, start] = useTransition();
  const reported = useRef(new Set<string>());

  const sandboxScenes = scenes.map((s) => ({
    id: s.id,
    idx: s.idx,
    code: s.code_status === "ready" ? s.code : null,
    durationInFrames: Math.round(s.duration_sec * props.fps),
    audioUrl: props.audioUrls[s.id] ?? null,
    // Субтитры: текст сцены, тайминг по длительности озвучки (без паузы после фразы)
    cues: buildCues(s.text, s.audio_duration ?? Math.max(0.5, s.duration_sec - 0.4), props.height > props.width ? 22 : 38),
  }));

  const onSceneError = (sceneId: number, message: string) => {
    const scene = scenes.find((s) => s.id === sceneId);
    if (!scene || !editable) return;
    const k = `${sceneId}:${scene.code_version}`;
    if (reported.current.has(k)) return;
    reported.current.add(k);
    start(() => reportSceneErrorAction(sceneId, scene.code_version, message).then(() => undefined));
  };

  const vertical = props.height > props.width;

  return (
    <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1fr)_420px]">
      <section className="card p-4">
        <div className="mb-3 flex flex-wrap items-center gap-1.5 text-[13px]">
          <button className={`btn h-8 whitespace-nowrap ${focus === null ? "bg-accent text-white" : "border border-line"}`} onClick={() => setFocus(null)}>
            Весь ролик
          </button>
          {scenes.map((s) => (
            <button
              key={s.id}
              className={`btn h-8 min-w-8 px-2 ${focus === s.id ? "bg-accent text-white" : "border border-line"}`}
              onClick={() => setFocus(s.id)}
            >
              {s.idx + 1}
            </button>
          ))}
          {props.overlaysEditable && (
            <button
              className={`btn ml-auto h-8 whitespace-nowrap ${editLogos ? "bg-ink text-white" : "border border-line"}`}
              onClick={() => setEditLogos(!editLogos)}
              title="Перетаскивать логотипы на превью"
            >
              {editLogos ? "Готово" : "Двигать логотипы и субтитры"}
            </button>
          )}
        </div>
        <div className="mx-auto w-full" style={{ maxWidth: vertical ? "min(420px, calc(72vh * 9 / 16))" : "min(100%, calc(72vh * 16 / 9))" }}>
          <div className="relative">
            <PreviewFrame
              scenes={sandboxScenes}
              width={props.width}
              height={props.height}
              fps={props.fps}
              focusSceneId={focus}
              overlays={overlays}
              logoSources={props.logoSources}
              subtitles={subs}
              mascotCode={props.mascotCode}
              kit={props.kit}
              speed={props.speed}
              renderRef={props.renderRef}
              onSceneError={onSceneError}
              className="w-full"
            />
            {editLogos && subs.enabled && (
              <div className="pointer-events-none absolute inset-0">
                <SubtitleBox
                  s={subs}
                  frameAspect={props.height / props.width}
                  selected={subsSelected}
                  onSelect={() => { setSubsSelected(true); setSelectedOverlay(null); }}
                  onChange={changeSubs}
                />
              </div>
            )}
            {editLogos && (
              <OverlayCanvas
                overlays={overlays}
                logos={props.logos}
                frameAspect={props.height / props.width}
                selectedId={selectedOverlay}
                focusSceneId={focus}
                onSelect={setSelectedOverlay}
                onChange={changeOverlays}
              />
            )}
          </div>
        </div>
        <div className="mt-4 border-t border-line pt-4">
          <OverlayPanel
            overlays={overlays}
            logos={props.logos}
            scenes={scenes.map((s) => ({ id: s.id, idx: s.idx }))}
            selectedId={selectedOverlay}
            editable={props.overlaysEditable}
            onSelect={(id) => {
              setSelectedOverlay(id);
              if (id) setEditLogos(true);
            }}
            onChange={changeOverlays}
          />
          <SubtitlePanel
            s={subs}
            scenes={scenes.map((s) => ({ id: s.id, idx: s.idx }))}
            editable={props.overlaysEditable}
            hasAudio={scenes.some((s) => s.audio_duration)}
            onChange={(next, c) => {
              changeSubs(next, c);
              if (next.enabled && !subs.enabled) setEditLogos(true);
            }}
          />
        </div>
        {editable && (
          <QaRunner
            scenes={sandboxScenes}
            pending={scenes.filter((s) => s.code_status === "ready" && s.qa_status === "pending").map((s) => ({ id: s.id, version: s.code_version }))}
            width={props.width}
            height={props.height}
            fps={props.fps}
            mascotCode={props.mascotCode}
            kit={props.kit}
            onResult={(sceneId, version, r) =>
              start(() =>
                reportSceneQaAction(sceneId, version, r.issues, {
                  sheet: r.sheet ? toBase64(r.sheet) : undefined,
                  sheetAt: r.sheetAt,
                  sheetError: r.sheetError,
                  noStable: r.noStable,
                  layout: r.layout,
                }),
              )
            }
          />
        )}
        {editable &&
          scenes.length > 0 &&
          scenes.every((s) => s.code_status === "ready" && s.qa_status !== "pending" && s.qa_status !== "reviewing") && (
            <button
              className="btn-secondary mt-3 h-8 text-[12px]"
              disabled={pending}
              title="Текст меряется в браузере, ключевые кадры смотрит модель со зрением; найденные проблемы Opus исправит сам"
              onClick={() => start(() => queueQaAction(props.videoId, true))}
            >
              Проверить все сцены заново (≈1 ₽ за сцену)
            </button>
          )}
        <p className="mt-3 text-[12px] text-ink-2">
          Превью собирается в вашем браузере, сервер не тратит ресурсы. Если сцена не собирается, ролик останавливается — перезапустите этап или поправьте сцену.
        </p>
      </section>

      <section className="card flex flex-col p-5">
        <h2 className="text-[17px] font-normal">Сцены</h2>
        <div className="mt-2">
          {editable && (
            <RemakeControl
              videoId={props.videoId}
              tone={props.bgTone}
              count={scenes.length}
              characters={props.characters}
              characterId={props.characterId}
            />
          )}
        </div>
        <ol className="mt-3 flex-1 space-y-3 overflow-auto">
          {scenes.map((s) => (
            <li key={s.id} className={`rounded-[8px] border p-3 ${focus === s.id ? "border-accent" : "border-line"}`}>
              <div className="flex items-start gap-2">
                <span className="num text-[12px] text-ink-2">{s.idx + 1}</span>
                <button className="flex-1 text-left text-[13px] leading-snug" onClick={() => setFocus(s.id)}>
                  {s.text}
                </button>
                <SceneStatus s={s} />
              </div>
              {s.code_status === "error" && s.code_error && (
                <p className="mt-2 line-clamp-3 text-[12px] text-accent">{s.code_error}</p>
              )}
              {s.code_status === "ready" && s.qa_status === "failed" && (
                <p className="mt-2 line-clamp-4 text-[12px] text-accent">Автопроверка: {s.qa_notes}</p>
              )}
              {editable && (
                <div className="mt-2 flex gap-2">
                  <input
                    value={feedback[s.id] ?? ""}
                    onChange={(e) => setFeedback({ ...feedback, [s.id]: e.target.value })}
                    placeholder="Что поправить в сцене…"
                    className="input h-8 flex-1 py-1 text-[12px]"
                    disabled={pending || s.code_status === "generating"}
                  />
                  <button
                    className="btn-secondary h-8 px-3 text-[12px]"
                    disabled={pending || s.code_status === "generating" || !(feedback[s.id] ?? "").trim()}
                    onClick={() =>
                      start(async () => {
                        await requestSceneChangesAction(s.id, feedback[s.id]);
                        setFeedback({ ...feedback, [s.id]: "" });
                      })
                    }
                  >
                    Править
                  </button>
                  {s.code_status === "error" && (
                    <button className="btn-text h-8 px-2 text-[12px]" disabled={pending} onClick={() => start(() => regenerateSceneAction(s.id))}>
                      Заново
                    </button>
                  )}
                </div>
              )}
            </li>
          ))}
        </ol>
        {editable && (
          <button
            className="btn-primary mt-4 h-10"
            disabled={pending || !props.canApprove}
            title={props.canApprove ? "" : "Дождитесь готовности всех сцен"}
            onClick={() => start(() => approveVisualAction(props.videoId))}
          >
            Утвердить визуал
          </button>
        )}
      </section>
    </div>
  );
}

function visualTitle(s: SceneRow): string {
  const base = s.qa_rounds ? `Исправлено автопроверкой: ${s.qa_rounds}` : "Автопроверка пройдена";
  try {
    const v = JSON.parse(s.qa_visual || "null") as { min?: Record<string, number> } | null;
    if (!v?.min) return base;
    const m = v.min;
    return `${base}. Оценка кадров (мин. из 4): стиль ${m.style}/10, соответствие ${m.brief}/10, читаемость ${m.readability}/10, композиция ${m.composition}/10`;
  } catch {
    return base;
  }
}

function toBase64(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

function SceneStatus({ s }: { s: SceneRow }) {
  if (s.code_status === "generating")
    return (
      <span className="flex items-center gap-1 text-[12px] text-ink-2">
        <IconSpinner size={14} /> пишет
      </span>
    );
  if (s.code_status === "error") return <IconWarn className="text-accent" />;
  if (s.code_status === "ready" && s.qa_status === "pending")
    return (
      <span className="flex items-center gap-1 text-[12px] text-ink-2">
        <IconSpinner size={14} /> проверка
      </span>
    );
  if (s.code_status === "ready" && s.qa_status === "reviewing")
    return (
      <span className="flex items-center gap-1 text-[12px] text-ink-2">
        <IconSpinner size={14} /> смотрит кадры
      </span>
    );
  if (s.code_status === "ready" && s.qa_status === "failed") return <IconWarn className="text-accent" />;
  if (s.code_status === "ready")
    return (
      <span className="flex items-center gap-1 text-[12px] text-ink-2" title={visualTitle(s)}>
        <IconCheck size={14} /> v{s.code_version}
      </span>
    );
  return null;
}

/** Фон и персонаж для всех сцен: смена = перегенерация кода всех сцен (платно, ≈8 ₽ за сцену). */
function RemakeControl(props: {
  videoId: number;
  tone: "light" | "dark" | "any";
  count: number;
  characters: { id: number; name: string }[];
  characterId: number | null;
}) {
  const [pending, start] = useTransition();
  const [tone, setTone] = useState(props.tone);
  const [character, setCharacter] = useState<number | null>(props.characterId);
  const changed = tone !== props.tone || character !== props.characterId;
  return (
    <div className="flex flex-wrap items-center gap-1.5 text-[12px]">
      <span className="text-ink-2">Фон</span>
      <select value={tone} onChange={(e) => setTone(e.target.value as typeof tone)} className="input h-8 w-[112px] py-0 text-[12px]" disabled={pending}>
        <option value="light">светлый</option>
        <option value="dark">тёмный</option>
        <option value="any">как в стиле</option>
      </select>
      <span className="ml-1 text-ink-2">Персонаж</span>
      <select
        value={character ?? ""}
        onChange={(e) => setCharacter(e.target.value ? Number(e.target.value) : null)}
        className="input h-8 w-[130px] py-0 text-[12px]"
        disabled={pending}
      >
        <option value="">без персонажа</option>
        {props.characters.map((c) => (
          <option key={c.id} value={c.id}>{c.name}</option>
        ))}
      </select>
      {changed && (
        <button
          className="btn-primary h-8 px-2.5 text-[12px]"
          disabled={pending}
          title={`Код всех ${props.count} сцен будет написан заново (≈${props.count * 8} ₽)`}
          onClick={() => start(() => setBgToneAndRegenerateAction(props.videoId, tone, character))}
        >
          Переделать сцены
        </button>
      )}
    </div>
  );
}
