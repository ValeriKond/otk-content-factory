"use client";

import { useRef, useState, useTransition, type RefObject } from "react";
import { useRouter } from "next/navigation";
import { lightenAction, planPublishAction } from "@/app/(app)/videos/actions";
import { IconSpinner, IconWarn } from "@/components/icons";

export interface LightState {
  status?: "working" | "ready" | "error";
  targetMB?: number;
  bytes?: number;
  error?: string;
}

const mb = (b: number) => `${(b / 1024 / 1024).toFixed(1)} МБ`;

/** Снять текущий кадр с <video> и сделать его обложкой ролика */
export function FrameCoverButton({ videoId, videoRef }: { videoId: number; videoRef: RefObject<HTMLVideoElement | null> }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const take = async () => {
    const v = videoRef.current;
    if (!v || !v.videoWidth) return setNote("Видео ещё не загрузилось — нажмите ▶ и поставьте на паузу на нужном кадре");
    setBusy(true);
    setNote(null);
    try {
      const c = document.createElement("canvas");
      c.width = v.videoWidth;
      c.height = v.videoHeight;
      c.getContext("2d")!.drawImage(v, 0, 0);
      const blob = await new Promise<Blob>((ok, fail) => c.toBlob((b) => (b ? ok(b) : fail(new Error("Не удалось снять кадр"))), "image/jpeg", 0.9));
      const r = await fetch(`/api/videos/${videoId}/cover`, { method: "POST", body: blob, headers: { "x-frame-sec": String(v.currentTime) } });
      if (!r.ok) throw new Error(((await r.json().catch(() => ({}))) as { error?: string }).error ?? `Ошибка ${r.status}`);
      setNote("Обложка сохранена");
      router.refresh();
    } catch (e) {
      setNote(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="text-center">
      <button className="btn-secondary h-8 px-3 text-[12px]" disabled={busy} onClick={take} title="Поставьте видео на нужный кадр и нажмите">
        {busy ? <IconSpinner size={14} /> : null} Этот кадр — обложкой
      </button>
      {note && <p className="mt-1 text-[11px] text-ink-2">{note}</p>}
    </div>
  );
}

/** Готовый ролик: скачать, облегчить под лимит веса, обложка из кадра, спланировать выкладку */
export function FinalFileCard(props: {
  videoId: number;
  code: string;
  title: string;
  canEdit: boolean;
  main: { url: string; bytes: number; durationSec: number; speed: number } | null;
  light: (LightState & { url: string | null }) | null;
  coverUrl: string | null;
  hasPlan: boolean;
}) {
  const [pending, start] = useTransition();
  const [target, setTarget] = useState("45");
  const [error, setError] = useState<string | null>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const name = `${props.code} ${props.title}`;
  const working = props.light?.status === "working";

  const run = (fn: () => Promise<unknown>) =>
    start(async () => {
      setError(null);
      try {
        await fn();
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e));
      }
    });

  if (!props.main) return <section className="card p-5 text-[13px] text-ink-2">MP4 не найден.</section>;
  return (
    <section className="card h-fit p-5 text-[13px]">
      <h2 className="text-[17px] font-normal">Готовый ролик</h2>

      <video ref={videoRef} src={props.main.url} controls preload="metadata" poster={props.coverUrl ?? undefined} className="mx-auto mt-3 max-h-[380px] w-full max-w-[220px] rounded-[8px] bg-[#1A1A1A]" />
      {props.canEdit && (
        <div className="mt-2">
          <FrameCoverButton videoId={props.videoId} videoRef={videoRef} />
        </div>
      )}

      <div className="mt-4 flex items-center justify-between gap-2 border-t border-line pt-3">
        <div>
          <div>Основной файл</div>
          <div className="num text-[12px] text-ink-2">
            {mb(props.main.bytes)} · {Math.round(props.main.durationSec)} с · {String(props.main.speed).replace(".", ",")}×
          </div>
        </div>
        <a className="btn-secondary h-9 shrink-0 px-3" href={props.main.url} download={`${name}.mp4`}>Скачать</a>
      </div>

      <div className="mt-3 border-t border-line pt-3">
        <div className="flex items-center justify-between gap-2">
          <div>
            <div>Облегчённая версия</div>
            <div className="text-[12px] text-ink-2">
              {working ? (
                <span className="flex items-center gap-1"><IconSpinner size={12} /> пережимаю на сервере до {props.light?.targetMB} МБ (несколько минут)…</span>
              ) : props.light?.status === "ready" && props.light.bytes ? (
                <span className="num">{mb(props.light.bytes)} · цель {props.light.targetMB} МБ</span>
              ) : props.light?.status === "error" ? (
                <span className="text-accent">{props.light.error}</span>
              ) : (
                "для площадок с лимитом веса (бот Telegram — 50 МБ)"
              )}
            </div>
          </div>
          {props.light?.status === "ready" && props.light.url && (
            <a className="btn-secondary h-9 shrink-0 px-3" href={props.light.url} download={`${name} (лёгкий).mp4`}>Скачать</a>
          )}
        </div>
        {props.canEdit && !working && (
          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            {["45", "25"].map((v) => (
              <button key={v} className={`btn h-8 px-2 text-[12px] ${target === v ? "bg-ink text-white" : "border border-line"}`} onClick={() => setTarget(v)}>
                до {v} МБ
              </button>
            ))}
            <input value={target} onChange={(e) => setTarget(e.target.value.replace(/\D/g, ""))} className="input h-8 w-16 text-center text-[12px]" aria-label="Целевой размер, МБ" />
            <span className="text-[12px] text-ink-2">МБ</span>
            <button className="btn-primary h-8 px-3 text-[12px]" disabled={pending || !Number(target) || Number(target) >= props.main.bytes / 1024 / 1024} onClick={() => run(() => lightenAction(props.videoId, Number(target)))}>
              Облегчить
            </button>
          </div>
        )}
      </div>

      {props.canEdit && !props.hasPlan && (
        <div className="mt-4 border-t border-line pt-3">
          <p className="text-[12px] text-ink-2">Выкладка не обязательна. Когда решите выкладывать — агент напишет подписи под каждую площадку, а время выхода назначите в «Очереди».</p>
          <button className="btn-secondary mt-2 h-9 w-full" disabled={pending} onClick={() => run(() => planPublishAction(props.videoId))}>
            Спланировать выкладку
          </button>
        </div>
      )}
      {error && (
        <p className="mt-2 flex gap-1.5 text-[12px] text-accent">
          <IconWarn size={14} className="mt-0.5 shrink-0" /> {error}
        </p>
      )}
    </section>
  );
}
