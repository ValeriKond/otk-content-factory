"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { PreviewFrame } from "@/components/video/PreviewFrame";

/**
 * Фоновый рендер видео-превью стилей в браузере пользователя: по одному стилю за раз,
 * скрытая песочница → renderMediaOnWeb → загрузка MP4 на сервер. Сервер видео не рендерит.
 */
export function DemoRenderer({ queue }: { queue: { id: number; code: string; kit?: "comic" | null }[] }) {
  const router = useRouter();
  const [index, setIndex] = useState(0);
  const [secure, setSecure] = useState(true);
  useEffect(() => setSecure(window.isSecureContext), []);
  const [progress, setProgress] = useState(0);
  const [failed, setFailed] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const renderRef = useRef<((o: { scale?: number; onProgress?: (p: number) => void }) => Promise<Blob>) | null>(null);
  const started = useRef<number | null>(null);
  const current = queue[index];

  const [waiting, setWaiting] = useState<string | null>(null);

  const run = async () => {
    if (!current || started.current === current.id) return;
    started.current = current.id;
    setProgress(0);
    try {
      // Рендерит одна вкладка за раз и только видимая: в фоне Chrome не рисует кадры — получится пустое видео
      // navigator.locks есть только по HTTPS; по IP (http) рендерим без блокировки
      const lock = <T,>(fn: () => Promise<T>): Promise<T> => (navigator.locks ? (navigator.locks.request("otk-demo-render", fn) as Promise<T>) : fn());
      const blob = await lock(async () => {
        while (document.visibilityState !== "visible") {
          setWaiting("Вкладка в фоне — рендер на паузе, вернитесь на неё");
          await new Promise((ok) => setTimeout(ok, 1000));
        }
        setWaiting(null);
        return renderRef.current!({ scale: 0.5, onProgress: setProgress });
      });
      if (document.visibilityState !== "visible") throw new Error("Вкладку свернули во время рендера — повторите, не уходя с вкладки");
      const res = await fetch(`/api/styles/${current.id}/demo-video`, {
        method: "POST",
        headers: { "Content-Type": "video/mp4", "x-demo-code-length": String(current.code.length) },
        body: blob,
      });
      if (!res.ok && res.status !== 409) throw new Error(`Загрузка видео: HTTP ${res.status}`);
    } catch (e) {
      // Любая ошибка — останавливаемся, не перебираем остальные стили впустую
      setFailed(e instanceof Error ? e.message : String(e));
      return;
    }
    setIndex((i) => i + 1);
    router.refresh();
  };

  if (!queue.length || !current) return null;
  // Кодирование видео в браузере (WebCodecs) доступно только по HTTPS; по IP показываем живые примеры без MP4
  if (!secure) {
    return (
      <p className="mt-4 text-[12px] text-ink-2">
        Видео-превью стилей собираются только при входе по HTTPS (после подключения content.otk.su). Живые примеры работают и сейчас.
      </p>
    );
  }

  if (failed) {
    return (
      <div className="mt-3 flex items-center gap-3 rounded-[8px] border border-line bg-surface px-4 py-2.5 text-[13px]">
        <span className="flex-1 text-accent">Не удалось отрендерить превью стиля: {failed}</span>
        <button
          className="btn-secondary h-8"
          onClick={() => {
            started.current = null;
            setFailed(null);
            setAttempt((a) => a + 1); // новый iframe — новый запуск
            router.refresh();
          }}
        >
          Повторить
        </button>
      </div>
    );
  }

  return (
    <div className="mt-3 flex items-center gap-3 rounded-[8px] border border-line bg-surface px-4 py-2.5 text-[13px]">
      <span className="text-ink-2">
        {waiting ?? `Готовлю видео-превью стилей в вашем браузере (не уходите с вкладки): ${index + 1} из ${queue.length} · ${Math.round(progress * 100)}%`}
      </span>
      <div className="h-1.5 flex-1 overflow-hidden rounded bg-line">
        <div className="h-full bg-accent transition-all" style={{ width: `${Math.round(((index + progress) / queue.length) * 100)}%` }} />
      </div>
      {/* Окошко рендера видно на экране: Chrome тормозит отрисовку iframe за пределами экрана */}
      <div className="pointer-events-none h-16 w-9 shrink-0 overflow-hidden rounded bg-[#1A1A1A]" aria-hidden>
        <PreviewFrame
          key={`${current.id}-${attempt}`}
          scenes={[{ id: 1, idx: 0, code: current.code, durationInFrames: 180 }]}
          width={1080}
          height={1920}
          fps={30}
          focusSceneId={null}
          overlays={[]}
          logoSources={{}}
          kit={current.kit ?? null}
          player={{ controls: false, autoPlay: false }}
          renderRef={renderRef}
          onReady={run}
          className="h-full"
        />
      </div>
    </div>
  );
}
