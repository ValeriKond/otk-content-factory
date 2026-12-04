"use client";

import { useEffect, useRef, useState, useTransition, type ComponentProps } from "react";
import { useRouter } from "next/navigation";
import { VisualStage } from "./VisualStage";
import { approveFinalAction, setSpeedAction } from "@/app/(app)/videos/actions";
import { IconCheck, IconSpinner, IconWarn } from "@/components/icons";
import { KeepTabOpen, playBell } from "@/components/Attention";

const SPEEDS = [1, 1.1, 1.15, 1.2, 1.25, 1.3, 1.5];

type RenderFn = (opts: { scale?: number; onProgress?: (p: number) => void }) => Promise<Blob>;

/**
 * Финал: превью всего ролика с логотипами и субтитрами, скорость, сборка MP4 в браузере
 * (WebCodecs — только по HTTPS), просмотр/скачивание и утверждение.
 */
export function FinalStage(props: {
  visual: Omit<ComponentProps<typeof VisualStage>, "speed" | "renderRef">;
  videoId: number;
  code: string;
  title: string;
  speed: number;
  editable: boolean;
  canApprove: boolean;
  final: { url: string; bytes: number; durationSec: number; speed: number } | null;
}) {
  const router = useRouter();
  const renderRef = useRef<RenderFn | null>(null);
  const [pending, start] = useTransition();
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [secure, setSecure] = useState(true);
  const [upload, setUpload] = useState<number | null>(null);
  // Собранный файл держим в памяти: если загрузка сорвётся, её можно продолжить или скачать файл без пересборки
  const built = useRef<Blob | null>(null);
  const [hasBuilt, setHasBuilt] = useState(false);
  const uploadId = useRef("");
  useEffect(() => setSecure(window.isSecureContext && typeof VideoEncoder !== "undefined"), []);

  const baseSec = props.visual.scenes.reduce((n, s) => n + s.duration_sec, 0);
  const outSec = baseSec / props.speed;
  const busy = pending || progress !== null;
  // MP4 собран с другой скоростью: файл остаётся (вернёте скорость — снова актуален), но утвердить нельзя
  const stale = !!props.final && Math.abs(props.final.speed - props.speed) > 0.001;

  /** Загрузка на сервер кусками по 1 МБ (на медленном канале один запрос — меньше минуты); каждый кусок — до 4 попыток. Продолжает с того места, где сервер остановился. */
  const send = async (blob: Blob) => {
    const CHUNK = 1024 * 1024;
    let offset = 0;
    setUpload(0);
    while (offset < blob.size) {
      const piece = blob.slice(offset, Math.min(blob.size, offset + CHUNK));
      let done = false;
      for (let attempt = 1; !done; attempt++) {
        try {
          const r = await fetch(`/api/videos/${props.videoId}/final?u=${uploadId.current}&offset=${offset}`, { method: "POST", body: piece });
          const j = (await r.json().catch(() => ({}))) as { size?: number; error?: string };
          if (r.status === 409 && typeof j.size === "number") {
            offset = j.size; // сервер уже принял больше/меньше — продолжаем с его места
            done = true;
            continue;
          }
          if (!r.ok) throw new Error(j.error ?? `Ошибка загрузки (${r.status})`);
          offset = j.size ?? offset + piece.size;
          done = true;
        } catch (e) {
          if (attempt >= 4) throw new Error(`Связь с сервером прервалась при загрузке (${Math.round((offset / blob.size) * 100)}%). Нажмите «Продолжить загрузку».`);
          await new Promise((ok) => setTimeout(ok, 1500 * attempt));
          void e;
        }
      }
      setUpload(offset / blob.size);
    }
    const res = await fetch(`/api/videos/${props.videoId}/final?u=${uploadId.current}&finish=1`, {
      method: "POST",
      headers: { "x-speed": String(props.speed), "x-duration": String(outSec), "x-bytes": String(blob.size) },
    });
    if (!res.ok) throw new Error(((await res.json().catch(() => ({}))) as { error?: string }).error ?? `Ошибка загрузки (${res.status})`);
    built.current = null;
    setHasBuilt(false);
    router.refresh();
  };

  // Загрузка копии на сервер — в фоне: из дальних стран канал до сервера бывает очень медленным,
  // а скачать готовый файл можно сразу из браузера.
  const [uploading, setUploading] = useState(false);
  const upload_ = async () => {
    if (!built.current) return;
    setError(null);
    setUploading(true);
    try {
      await send(built.current);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setUploading(false);
      setUpload(null);
    }
  };

  const build = async () => {
    setError(null);
    setProgress(0);
    let ok = false;
    try {
      if (!renderRef.current) throw new Error("Превью ещё не готово — подождите пару секунд");
      const blob = await renderRef.current({ onProgress: (p) => setProgress(p) });
      built.current = blob;
      setHasBuilt(true);
      // Готово — колокольчик: человек мог отвлечься, пока шла сборка
      playBell();
      uploadId.current = Math.random().toString(36).slice(2, 12) + Date.now().toString(36);
      ok = true;
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setProgress(null);
    }
    if (ok) void upload_();
  };

  const saveLocal = () => {
    if (!built.current) return;
    const a = document.createElement("a");
    a.href = URL.createObjectURL(built.current);
    a.download = `${props.code} ${props.title}.mp4`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 60_000);
  };

  return (
    <>
      <KeepTabOpen active={progress !== null} what="сборка MP4" guardUnload />
      <VisualStage {...props.visual} speed={props.speed} renderRef={renderRef} />

      <section className="card mt-4 p-5">
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
          <div>
            <h2 className="text-[17px] font-normal">Скорость</h2>
            <p className="mt-1 text-[12px] text-ink-2">
              Ускоряет и анимацию, и голос — тон голоса не меняется. Превью выше сразу показывает результат.
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              {SPEEDS.map((v) => (
                <button
                  key={v}
                  disabled={!props.editable || busy}
                  onClick={() => start(() => setSpeedAction(props.videoId, v))}
                  className={`btn h-8 px-3 text-[13px] ${Math.abs(props.speed - v) < 0.001 ? "bg-accent text-white" : "border border-line"}`}
                >
                  {String(v).replace(".", ",")}×
                </button>
              ))}
            </div>
            <p className="num mt-3 text-[13px] text-ink-2">
              Длительность: {fmt(baseSec)}
              {props.speed !== 1 ? <> → <span className="text-ink">{fmt(outSec)}</span></> : null}
            </p>
          </div>

          <div>
            <h2 className="text-[17px] font-normal">Готовый ролик</h2>
            {props.final ? (
              <div className="mt-3 flex flex-col gap-3 sm:flex-row sm:items-start">
                <video
                  src={props.final.url}
                  controls
                  preload="metadata"
                  className="w-full max-w-[220px] rounded-[8px] bg-[#1A1A1A]"
                />
                <div className="text-[13px]">
                  <p className="num text-ink-2">
                    {(props.final.bytes / 1024 / 1024).toFixed(1)} МБ · {fmt(props.final.durationSec)} · {String(props.final.speed).replace(".", ",")}×
                  </p>
                  <a className="btn-secondary mt-2 inline-flex h-9 items-center px-3" href={props.final.url} download={`${props.code} ${props.title}.mp4`}>
                    Скачать MP4
                  </a>
                  {stale && (
                    <p className="mt-2 max-w-[260px] text-[12px] text-accent">
                      Собран со скоростью {String(props.final.speed).replace(".", ",")}×, сейчас выбрана {String(props.speed).replace(".", ",")}×.
                      Верните скорость или соберите заново.
                    </p>
                  )}
                </div>
              </div>
            ) : (
              <p className="mt-1 text-[12px] text-ink-2">MP4 ещё не собран. Сборка идёт в этом браузере, сервер видео не рендерит.</p>
            )}

            {props.editable && (
              <div className="mt-4">
                {!secure ? (
                  <p className="flex gap-1.5 text-[12px] text-accent">
                    <IconWarn size={14} className="mt-0.5 shrink-0" />
                    Сборка MP4 работает только по защищённому адресу — откройте https://content.otk.su
                  </p>
                ) : progress !== null ? (
                  <div>
                    <div className="flex items-center gap-2 text-[13px] text-ink-2">
                      <IconSpinner /> Собираю MP4: {Math.round(progress * 100)}%
                    </div>
                    <div className="mt-2 h-1.5 w-full overflow-hidden rounded bg-line">
                      <div className="h-full bg-accent transition-[width]" style={{ width: `${Math.round(progress * 100)}%` }} />
                    </div>
                    <p className="mt-1 text-[12px] text-ink-2">Не закрывайте и не сворачивайте вкладку — иначе кадры получатся пустыми.</p>
                  </div>
                ) : (
                  <button className={(props.final && !stale) || hasBuilt ? "btn-secondary h-10 px-4" : "btn-primary h-10 px-4"} disabled={busy || uploading} onClick={build}>
                    {props.final || hasBuilt ? "Собрать заново" : "Собрать MP4"}
                  </button>
                )}
                {error && (
                  <p className="mt-2 flex gap-1.5 text-[12px] text-accent">
                    <IconWarn size={14} className="mt-0.5 shrink-0" /> {error}
                  </p>
                )}
                {hasBuilt && progress === null && built.current && (
                  <div className="mt-3 rounded-[8px] border border-line p-3 text-[13px]">
                    <div className="flex flex-wrap items-center gap-2">
                      <span>MP4 собран: {(built.current.size / 1024 / 1024).toFixed(1)} МБ</span>
                      <button className="btn-primary h-9 px-3 text-[13px]" onClick={saveLocal}>Скачать MP4</button>
                    </div>
                    {uploading ? (
                      <div className="mt-2">
                        <div className="flex items-center gap-2 text-[12px] text-ink-2">
                          <IconSpinner /> Копия на сервер: {Math.round((upload ?? 0) * 100)}%
                        </div>
                        <div className="mt-1.5 h-1 w-full overflow-hidden rounded bg-line">
                          <div className="h-full bg-accent transition-[width]" style={{ width: `${Math.round((upload ?? 0) * 100)}%` }} />
                        </div>
                        <p className="mt-1 text-[12px] text-ink-2">
                          Файл уже можно скачать. Копия на сервер нужна для утверждения и коллег; если канал медленный (например, из-за границы),
                          это займёт время — держите вкладку открытой, сборка повторно не понадобится.
                        </p>
                      </div>
                    ) : (
                      <button className="btn-secondary mt-2 h-8 px-3 text-[12px]" onClick={upload_}>Продолжить загрузку на сервер</button>
                    )}
                  </div>
                )}
              </div>
            )}

            {props.editable && props.canApprove && (
              <button
                className="btn-primary mt-4 h-10 px-4"
                disabled={!props.final || stale || busy}
                title={!props.final ? "Сначала соберите MP4" : stale ? "MP4 собран с другой скоростью" : ""}
                onClick={() => start(() => approveFinalAction(props.videoId))}
              >
                <IconCheck /> Утвердить финал
              </button>
            )}
          </div>
        </div>
      </section>
    </>
  );
}

function fmt(sec: number) {
  const s = Math.round(sec);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}
